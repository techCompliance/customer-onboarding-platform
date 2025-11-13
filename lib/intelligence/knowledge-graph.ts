/**
 * COMPONENT 5 of 9: KNOWLEDGE GRAPH
 *
 * Purpose: Build and query a graph of knowledge about customers and patterns
 * Tech: PostgreSQL + pgvector for embeddings + graph queries
 * Growth: Learns continuously as more data flows through
 *
 * Philosophy: Intelligence is about connections. This graph stores
 * relationships: which customers are similar, which patterns predict outcomes,
 * which interventions work for which segments.
 */

import { prisma } from '@/lib/prisma';
import Anthropic from '@anthropic-ai/sdk';

// Entity types in our knowledge graph
export type EntityType =
  | 'customer'
  | 'organization'
  | 'pattern'
  | 'intervention'
  | 'outcome';

// Relationship types between entities
export type RelationType =
  | 'similar_to'        // Customer A is similar to Customer B
  | 'belongs_to'        // Customer belongs to Organization
  | 'exhibits'          // Customer exhibits Pattern
  | 'received'          // Customer received Intervention
  | 'resulted_in'       // Intervention resulted in Outcome
  | 'predicts'          // Pattern predicts Outcome
  | 'correlates_with'   // Pattern A correlates with Pattern B
  | 'caused_by';        // Outcome was caused by Intervention

export interface KnowledgeEntity {
  id: string;
  type: EntityType;
  name: string;
  properties: Record<string, any>;
  embedding?: number[]; // Vector embedding for similarity search
  createdAt: Date;
  updatedAt: Date;
}

export interface KnowledgeRelationship {
  id: string;
  fromId: string;
  toId: string;
  type: RelationType;
  strength: number; // 0-1, confidence in this relationship
  properties: Record<string, any>;
  createdAt: Date;
}

export interface GraphQuery {
  startEntity: string;
  relationshipTypes?: RelationType[];
  maxDepth?: number;
  minStrength?: number;
}

export interface GraphPath {
  entities: KnowledgeEntity[];
  relationships: KnowledgeRelationship[];
  totalStrength: number;
}

class KnowledgeGraphEngine {
  private anthropic: Anthropic;
  private embeddingCache = new Map<string, number[]>();

  constructor() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    this.anthropic = new Anthropic({
      apiKey: apiKey || 'dummy-key',
    });
  }

  /**
   * Add a new entity to the knowledge graph
   */
  async addEntity(entity: Omit<KnowledgeEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<KnowledgeEntity> {
    // Generate embedding if not provided
    let embedding = entity.embedding;
    if (!embedding) {
      embedding = await this.generateEmbedding(this.entityToText(entity));
    }

    // Store in database (using AuditLog for now, would use dedicated table in production)
    const stored = await prisma.auditLog.create({
      data: {
        eventType: `knowledge.entity.${entity.type}`,
        aggregateId: `${entity.type}:${Date.now()}`,
        aggregateType: entity.type,
        changes: {
          name: entity.name,
          properties: entity.properties,
          embedding: embedding,
        },
        metadata: { knowledgeGraph: true },
        timestamp: new Date(),
      },
    });

    return {
      id: stored.id,
      type: entity.type,
      name: entity.name,
      properties: entity.properties,
      embedding: embedding,
      createdAt: stored.timestamp,
      updatedAt: stored.timestamp,
    };
  }

  /**
   * Add a relationship between two entities
   */
  async addRelationship(
    fromId: string,
    toId: string,
    type: RelationType,
    strength: number,
    properties: Record<string, any> = {}
  ): Promise<KnowledgeRelationship> {
    const relationship = await prisma.auditLog.create({
      data: {
        eventType: `knowledge.relationship.${type}`,
        aggregateId: fromId,
        aggregateType: 'relationship',
        changes: {
          fromId,
          toId,
          type,
          strength,
          properties,
        },
        metadata: { knowledgeGraph: true },
        timestamp: new Date(),
      },
    });

    return {
      id: relationship.id,
      fromId,
      toId,
      type,
      strength,
      properties,
      createdAt: relationship.timestamp,
    };
  }

  /**
   * Find similar entities using vector similarity
   */
  async findSimilar(
    entityId: string,
    limit: number = 10,
    minSimilarity: number = 0.7
  ): Promise<Array<{ entity: KnowledgeEntity; similarity: number }>> {
    // Get the target entity
    const target = await this.getEntity(entityId);
    if (!target || !target.embedding) {
      return [];
    }

    // Get all entities of the same type
    const candidates = await this.getEntitiesByType(target.type);

    // Calculate similarity scores
    const similarities = candidates
      .filter(c => c.id !== entityId && c.embedding)
      .map(candidate => ({
        entity: candidate,
        similarity: this.cosineSimilarity(target.embedding!, candidate.embedding!),
      }))
      .filter(s => s.similarity >= minSimilarity)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);

    return similarities;
  }

  /**
   * Traverse the graph to find connections
   */
  async traverse(query: GraphQuery): Promise<GraphPath[]> {
    const maxDepth = query.maxDepth || 3;
    const minStrength = query.minStrength || 0.5;

    const startEntity = await this.getEntity(query.startEntity);
    if (!startEntity) return [];

    const paths: GraphPath[] = [];
    const visited = new Set<string>();

    await this.traverseRecursive(
      startEntity,
      [],
      [],
      0,
      maxDepth,
      minStrength,
      query.relationshipTypes,
      visited,
      paths
    );

    return paths.sort((a, b) => b.totalStrength - a.totalStrength);
  }

  private async traverseRecursive(
    current: KnowledgeEntity,
    pathEntities: KnowledgeEntity[],
    pathRelationships: KnowledgeRelationship[],
    depth: number,
    maxDepth: number,
    minStrength: number,
    allowedTypes: RelationType[] | undefined,
    visited: Set<string>,
    results: GraphPath[]
  ): Promise<void> {
    // Add current entity to path
    const newPath = [...pathEntities, current];
    visited.add(current.id);

    // If we've gone deep enough, save this path
    if (depth > 0) {
      results.push({
        entities: newPath,
        relationships: pathRelationships,
        totalStrength: pathRelationships.reduce((sum, r) => sum + r.strength, 0) / pathRelationships.length,
      });
    }

    // Stop if max depth reached
    if (depth >= maxDepth) return;

    // Get outgoing relationships
    const relationships = await this.getRelationshipsFrom(current.id);

    for (const rel of relationships) {
      // Filter by type and strength
      if (allowedTypes && !allowedTypes.includes(rel.type)) continue;
      if (rel.strength < minStrength) continue;

      // Avoid cycles
      if (visited.has(rel.toId)) continue;

      // Get next entity
      const nextEntity = await this.getEntity(rel.toId);
      if (!nextEntity) continue;

      // Recurse
      await this.traverseRecursive(
        nextEntity,
        newPath,
        [...pathRelationships, rel],
        depth + 1,
        maxDepth,
        minStrength,
        allowedTypes,
        new Set(visited),
        results
      );
    }
  }

  /**
   * Learn from a successful outcome
   * This builds knowledge over time
   */
  async learnFromOutcome(
    customerId: string,
    outcome: 'completed' | 'abandoned',
    interventions: string[]
  ): Promise<void> {
    // Get customer entity
    const customer = await this.getCustomerEntity(customerId);
    if (!customer) return;

    // Create outcome entity
    const outcomeEntity = await this.addEntity({
      type: 'outcome',
      name: outcome,
      properties: {
        customerId,
        timestamp: new Date().toISOString(),
      },
    });

    // Link customer to outcome
    await this.addRelationship(
      customer.id,
      outcomeEntity.id,
      'resulted_in',
      1.0
    );

    // Link interventions to outcome
    for (const interventionId of interventions) {
      await this.addRelationship(
        interventionId,
        outcomeEntity.id,
        'resulted_in',
        0.8, // Slightly lower confidence as causation is uncertain
        { customerId }
      );
    }

    // Find similar customers and their outcomes
    // This helps predict future outcomes
    const similar = await this.findSimilar(customer.id, 5);
    for (const { entity: similarCustomer, similarity } of similar) {
      const similarOutcomes = await this.getRelationshipsFrom(similarCustomer.id, ['resulted_in']);
      if (similarOutcomes.length > 0) {
        // This pattern predicts this type of outcome
        await this.addRelationship(
          customer.id,
          outcomeEntity.id,
          'predicts',
          similarity * 0.7,
          { basedOnSimilarCustomer: similarCustomer.id }
        );
      }
    }
  }

  /**
   * Get intervention recommendations based on similar successful cases
   */
  async getRecommendedInterventions(customerId: string): Promise<Array<{
    intervention: string;
    confidence: number;
    reasoning: string;
  }>> {
    const customer = await this.getCustomerEntity(customerId);
    if (!customer) return [];

    // Find similar customers who completed successfully
    const similar = await this.findSimilar(customer.id, 10, 0.6);

    const interventionScores = new Map<string, { count: number; avgSimilarity: number; examples: string[] }>();

    for (const { entity: similarCustomer, similarity } of similar) {
      // Get interventions that led to completion
      const outcomes = await this.getRelationshipsFrom(similarCustomer.id, ['resulted_in']);
      const completions = outcomes.filter(o => o.properties.outcome === 'completed');

      if (completions.length > 0) {
        // Find what interventions were used
        const interventions = await this.getRelationshipsFrom(similarCustomer.id, ['received']);

        for (const intervention of interventions) {
          const key = intervention.properties.interventionType || intervention.toId;
          const existing = interventionScores.get(key) || { count: 0, avgSimilarity: 0, examples: [] };

          existing.count++;
          existing.avgSimilarity = (existing.avgSimilarity * (existing.count - 1) + similarity) / existing.count;
          existing.examples.push(similarCustomer.id);

          interventionScores.set(key, existing);
        }
      }
    }

    // Convert to recommendations
    const recommendations = Array.from(interventionScores.entries())
      .map(([intervention, stats]) => ({
        intervention,
        confidence: (stats.avgSimilarity * stats.count) / similar.length,
        reasoning: `${stats.count} similar customers succeeded with this intervention (avg similarity: ${Math.round(stats.avgSimilarity * 100)}%)`,
      }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);

    return recommendations;
  }

  /**
   * Helper: Generate text embedding using Claude
   */
  private async generateEmbedding(text: string): Promise<number[]> {
    // Check cache
    const cached = this.embeddingCache.get(text);
    if (cached) return cached;

    try {
      // In production, use a dedicated embedding model
      // For now, create a simple hash-based pseudo-embedding
      const embedding = this.simplePseudoEmbedding(text);
      this.embeddingCache.set(text, embedding);
      return embedding;
    } catch (error) {
      console.error('Failed to generate embedding:', error);
      return this.simplePseudoEmbedding(text);
    }
  }

  /**
   * Simple pseudo-embedding for development
   * In production, use actual embedding model
   */
  private simplePseudoEmbedding(text: string): number[] {
    const dimensions = 384; // Common embedding dimension
    const embedding = new Array(dimensions).fill(0);

    // Hash text into embedding space
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      const pos = (char * i) % dimensions;
      embedding[pos] += Math.sin(char + i) * 0.1;
    }

    // Normalize
    const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
    return embedding.map(val => val / (magnitude || 1));
  }

  /**
   * Cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let magA = 0;
    let magB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }

    const magnitude = Math.sqrt(magA) * Math.sqrt(magB);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
  }

  /**
   * Convert entity to text for embedding
   */
  private entityToText(entity: Partial<KnowledgeEntity>): string {
    const parts = [
      entity.name,
      entity.type,
      JSON.stringify(entity.properties),
    ];
    return parts.filter(Boolean).join(' ');
  }

  /**
   * Database queries
   */
  private async getEntity(id: string): Promise<KnowledgeEntity | null> {
    const record = await prisma.auditLog.findFirst({
      where: {
        id,
        metadata: { path: ['knowledgeGraph'], equals: true },
      },
    });

    if (!record) return null;

    return {
      id: record.id,
      type: record.aggregateType as EntityType,
      name: (record.changes as any).name || '',
      properties: (record.changes as any).properties || {},
      embedding: (record.changes as any).embedding,
      createdAt: record.timestamp,
      updatedAt: record.timestamp,
    };
  }

  private async getEntitiesByType(type: EntityType): Promise<KnowledgeEntity[]> {
    const records = await prisma.auditLog.findMany({
      where: {
        eventType: `knowledge.entity.${type}`,
        metadata: { path: ['knowledgeGraph'], equals: true },
      },
      take: 100,
    });

    return records.map(record => ({
      id: record.id,
      type: type,
      name: (record.changes as any).name || '',
      properties: (record.changes as any).properties || {},
      embedding: (record.changes as any).embedding,
      createdAt: record.timestamp,
      updatedAt: record.timestamp,
    }));
  }

  private async getRelationshipsFrom(
    entityId: string,
    types?: RelationType[]
  ): Promise<KnowledgeRelationship[]> {
    const where: any = {
      aggregateId: entityId,
      aggregateType: 'relationship',
      metadata: { path: ['knowledgeGraph'], equals: true },
    };

    if (types) {
      where.eventType = {
        in: types.map(t => `knowledge.relationship.${t}`),
      };
    }

    const records = await prisma.auditLog.findMany({
      where,
      take: 50,
    });

    return records.map(record => {
      const changes = record.changes as any;
      return {
        id: record.id,
        fromId: changes.fromId,
        toId: changes.toId,
        type: changes.type,
        strength: changes.strength,
        properties: changes.properties || {},
        createdAt: record.timestamp,
      };
    });
  }

  private async getCustomerEntity(customerId: string): Promise<KnowledgeEntity | null> {
    // First check if entity exists
    const existing = await prisma.auditLog.findFirst({
      where: {
        eventType: 'knowledge.entity.customer',
        changes: { path: ['properties', 'customerId'], equals: customerId },
        metadata: { path: ['knowledgeGraph'], equals: true },
      },
    });

    if (existing) {
      return this.getEntity(existing.id);
    }

    // Create entity from customer data
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: { finances: true },
    });

    if (!customer) return null;

    return await this.addEntity({
      type: 'customer',
      name: `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || customer.email || 'Unknown',
      properties: {
        customerId: customer.id,
        email: customer.email,
        status: customer.status,
        step: customer.onboardingStep,
        hasFinances: !!customer.finances,
      },
    });
  }

  /**
   * Analyze the knowledge graph for insights
   */
  async analyzeGraph(organizationId: string): Promise<{
    totalEntities: number;
    totalRelationships: number;
    strongestPatterns: Array<{ description: string; strength: number }>;
    recommendations: string[];
  }> {
    const entities = await prisma.auditLog.count({
      where: {
        eventType: { startsWith: 'knowledge.entity.' },
        metadata: { path: ['knowledgeGraph'], equals: true },
      },
    });

    const relationships = await prisma.auditLog.count({
      where: {
        eventType: { startsWith: 'knowledge.relationship.' },
        metadata: { path: ['knowledgeGraph'], equals: true },
      },
    });

    // Find strongest patterns
    const strongRelationships = await prisma.auditLog.findMany({
      where: {
        eventType: { startsWith: 'knowledge.relationship.' },
        metadata: { path: ['knowledgeGraph'], equals: true },
      },
      orderBy: { timestamp: 'desc' },
      take: 10,
    });

    const patterns = strongRelationships
      .map(rel => {
        const changes = rel.changes as any;
        return {
          description: `${rel.eventType.replace('knowledge.relationship.', '')} (${changes.fromId} → ${changes.toId})`,
          strength: changes.strength || 0,
        };
      })
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 5);

    return {
      totalEntities: entities,
      totalRelationships: relationships,
      strongestPatterns: patterns,
      recommendations: [
        entities < 10 ? 'Graph is still building - needs more data' : 'Graph has sufficient data for insights',
        relationships < 20 ? 'Need more relationship data for predictions' : 'Relationship data is sufficient',
        'Continue collecting outcome data to improve predictions',
      ],
    };
  }
}

export const knowledgeGraph = new KnowledgeGraphEngine();
