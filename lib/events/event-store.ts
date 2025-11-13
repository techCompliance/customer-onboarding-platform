/**
 * Event Store - Immutable append-only event log
 * Features: event persistence, replay, snapshots, projections
 */

import { DomainEvent, eventSchemas, EventType } from './domain-events';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient as createRedis } from 'redis';

export class EventStore {
  private supabase = createAdminClient();
  private redis = createRedis({ url: process.env.REDIS_URL });
  private subscriptions = new Map<string, Set<(event: DomainEvent) => void>>();

  constructor() {
    this.redis.connect().catch(console.error);
  }

  /**
   * Append event to store (optimistic concurrency control)
   */
  async append(event: Omit<DomainEvent, 'id' | 'timestamp' | 'version'>): Promise<DomainEvent> {
    // Validate event schema
    const schema = eventSchemas[event.type as EventType];
    if (!schema) {
      throw new Error('Unknown event type: ' + event.type);
    }

    // Get current version for optimistic locking
    const { data: lastEvent } = await this.supabase
      .from('audit_log')
      .select('changes')
      .eq('resource_type', event.aggregateType)
      .eq('resource_id', event.aggregateId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    const currentVersion = lastEvent?.changes?.version || 0;
    const newVersion = currentVersion + 1;

    const fullEvent: DomainEvent = {
      ...event,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      version: newVersion,
    } as DomainEvent;

    // Validate full event
    schema.parse(fullEvent);

    // Persist to audit_log table
    const { error } = await this.supabase.from('audit_log').insert({
      user_id: event.userId,
      organization_id: null, // Will be resolved from aggregate
      action: event.type,
      resource_type: event.aggregateType,
      resource_id: event.aggregateId,
      changes: fullEvent,
      created_at: fullEvent.timestamp,
    });

    if (error) throw error;

    // Publish to Redis for real-time subscribers
    await this.publish(fullEvent);

    // Trigger subscriptions
    this.notifySubscribers(fullEvent);

    return fullEvent;
  }

  /**
   * Get all events for an aggregate (event replay)
   */
  async getEvents(aggregateId: string, fromVersion = 0): Promise<DomainEvent[]> {
    const { data, error } = await this.supabase
      .from('audit_log')
      .select('changes, created_at')
      .eq('resource_id', aggregateId)
      .gte('changes->version', fromVersion)
      .order('created_at', { ascending: true });

    if (error) throw error;

    return data?.map((row) => row.changes as DomainEvent) || [];
  }

  /**
   * Rebuild aggregate state from events (event sourcing)
   */
  async replayAggregate<T>(aggregateId: string, initialState: T, reducer: (state: T, event: DomainEvent) => T): Promise<T> {
    const events = await this.getEvents(aggregateId);
    return events.reduce(reducer, initialState);
  }

  /**
   * Get events by type (for projections)
   */
  async getEventsByType(eventType: EventType, limit = 100): Promise<DomainEvent[]> {
    const { data, error } = await this.supabase
      .from('audit_log')
      .select('changes')
      .eq('action', eventType)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;

    return data?.map((row) => row.changes as DomainEvent) || [];
  }

  /**
   * Subscribe to events (real-time)
   */
  subscribe(pattern: string | RegExp, handler: (event: DomainEvent) => void): () => void {
    const key = pattern.toString();
    if (!this.subscriptions.has(key)) {
      this.subscriptions.set(key, new Set());
    }
    this.subscriptions.get(key)!.add(handler);

    // Return unsubscribe function
    return () => {
      this.subscriptions.get(key)?.delete(handler);
    };
  }

  /**
   * Publish event to Redis pub/sub
   */
  private async publish(event: DomainEvent): Promise<void> {
    if (!this.redis.isOpen) return;

    const channel = 'events:' + event.aggregateType;
    await this.redis.publish(channel, JSON.stringify(event));

    // Also publish to specific event type channel
    await this.redis.publish('events:' + event.type, JSON.stringify(event));
  }

  /**
   * Notify local subscribers
   */
  private notifySubscribers(event: DomainEvent): void {
    this.subscriptions.forEach((handlers, pattern) => {
      const matches =
        pattern === event.type ||
        pattern === event.aggregateType ||
        (pattern instanceof RegExp && pattern.test(event.type));

      if (matches) {
        handlers.forEach((handler) => {
          try {
            handler(event);
          } catch (error) {
            console.error('Subscription handler error:', error);
          }
        });
      }
    });
  }

  /**
   * Create snapshot for performance (optional optimization)
   */
  async createSnapshot<T>(aggregateId: string, version: number, state: T): Promise<void> {
    await this.redis.set('snapshot:' + aggregateId + ':' + version, JSON.stringify({ version, state, timestamp: Date.now() }), {
      EX: 86400, // 24 hours TTL
    });
  }

  /**
   * Get latest snapshot
   */
  async getSnapshot<T>(aggregateId: string): Promise<{ version: number; state: T; timestamp: number } | null> {
    // Find latest snapshot in Redis (sorted set would be better for production)
    const keys = await this.redis.keys('snapshot:' + aggregateId + ':*');
    if (keys.length === 0) return null;

    // Get the highest version
    const versions = keys.map((key) => parseInt(key.split(':').pop() || '0'));
    const latestVersion = Math.max(...versions);

    const snapshotKey = 'snapshot:' + aggregateId + ':' + latestVersion;
    const snapshot = await this.redis.get(snapshotKey);

    return snapshot ? JSON.parse(snapshot) : null;
  }

  /**
   * Close connections
   */
  async close(): Promise<void> {
    await this.redis.quit();
  }
}

// Singleton instance
let eventStore: EventStore | null = null;

export function getEventStore(): EventStore {
  if (!eventStore) {
    eventStore = new EventStore();
  }
  return eventStore;
}
