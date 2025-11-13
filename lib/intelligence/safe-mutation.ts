/**
 * COMPONENT 7 of 9: SAFE MUTATION LAYER
 *
 * Purpose: Make system changes safely with full auditability and rollback
 * Tech: Configuration-as-code + versioning + validation + rollback
 * Safety: Every change is validated, approved, and reversible
 *
 * Philosophy: Intelligence without safety is dangerous.
 * This layer ensures the AI can evolve the system without breaking it.
 */

import { prisma } from '@/lib/prisma';
import { z } from 'zod';

// Types of mutations the system can make
export type MutationType =
  | 'onboarding_flow'     // Change step order, add/remove steps
  | 'intervention_rule'   // When/how to intervene with customers
  | 'email_template'      // Modify communication templates
  | 'ui_configuration'    // Change UI elements, copy, styling
  | 'business_rule'       // Modify business logic rules
  | 'threshold'           // Change numeric thresholds
  | 'feature_flag';       // Enable/disable features

export type MutationStatus =
  | 'proposed'      // AI proposed this change
  | 'validated'     // Passed validation checks
  | 'approved'      // Human approved
  | 'applied'       // Currently active
  | 'rolled_back'   // Was active, now reverted
  | 'rejected';     // Human rejected

export interface MutationProposal {
  id: string;
  type: MutationType;
  status: MutationStatus;
  title: string;
  description: string;

  // What changes
  changes: {
    before: Record<string, any>;
    after: Record<string, any>;
  };

  // Why this change
  reasoning: {
    trigger: string;
    evidence: string[];
    expectedImpact: string;
    riskAssessment: 'low' | 'medium' | 'high';
  };

  // Safety checks
  validation: {
    passed: boolean;
    checks: Array<{ name: string; passed: boolean; message: string }>;
  };

  // Metadata
  proposedBy: 'ai' | 'human';
  proposedAt: Date;
  approvedBy?: string;
  approvedAt?: Date;
  appliedAt?: Date;
  rolledBackAt?: Date;

  // Rollback plan
  rollbackPlan: {
    automatic: boolean;
    triggerConditions: string[];
    rollbackScript: string;
  };
}

export interface SafetyCheck {
  name: string;
  check: (proposal: MutationProposal) => Promise<{ passed: boolean; message: string }>;
}

class SafeMutationLayer {
  private safetyChecks: SafetyCheck[] = [];

  constructor() {
    this.initializeSafetyChecks();
  }

  /**
   * Propose a mutation (AI or human initiated)
   */
  async propose(proposal: Omit<MutationProposal, 'id' | 'status' | 'proposedAt' | 'validation'>): Promise<MutationProposal> {
    // Validate the proposal
    const validation = await this.validate(proposal as MutationProposal);

    const fullProposal: MutationProposal = {
      id: `mutation_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      status: validation.passed ? 'validated' : 'proposed',
      ...proposal,
      proposedAt: new Date(),
      validation,
    };

    // Store proposal
    await this.storeProposal(fullProposal);

    return fullProposal;
  }

  /**
   * Validate a proposal against all safety checks
   */
  async validate(proposal: MutationProposal): Promise<MutationProposal['validation']> {
    const checks = [];

    for (const safetyCheck of this.safetyChecks) {
      const result = await safetyCheck.check(proposal);
      checks.push({
        name: safetyCheck.name,
        passed: result.passed,
        message: result.message,
      });
    }

    const allPassed = checks.every(c => c.passed);

    return {
      passed: allPassed,
      checks,
    };
  }

  /**
   * Approve a proposal (human decision)
   */
  async approve(proposalId: string, approvedBy: string): Promise<MutationProposal> {
    const proposal = await this.getProposal(proposalId);
    if (!proposal) {
      throw new Error(`Proposal ${proposalId} not found`);
    }

    if (proposal.status !== 'validated') {
      throw new Error(`Proposal must be validated before approval (current status: ${proposal.status})`);
    }

    proposal.status = 'approved';
    proposal.approvedBy = approvedBy;
    proposal.approvedAt = new Date();

    await this.updateProposal(proposal);

    return proposal;
  }

  /**
   * Apply an approved proposal to production
   */
  async apply(proposalId: string): Promise<{
    success: boolean;
    proposal: MutationProposal;
    error?: string;
  }> {
    const proposal = await this.getProposal(proposalId);
    if (!proposal) {
      throw new Error(`Proposal ${proposalId} not found`);
    }

    if (proposal.status !== 'approved') {
      throw new Error(`Proposal must be approved before applying (current status: ${proposal.status})`);
    }

    try {
      // Apply the change based on type
      await this.applyChange(proposal);

      // Update status
      proposal.status = 'applied';
      proposal.appliedAt = new Date();
      await this.updateProposal(proposal);

      // Set up automatic rollback if configured
      if (proposal.rollbackPlan.automatic) {
        await this.setupAutomaticRollback(proposal);
      }

      return { success: true, proposal };
    } catch (error) {
      return {
        success: false,
        proposal,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Rollback a mutation
   */
  async rollback(proposalId: string, reason: string): Promise<{
    success: boolean;
    proposal: MutationProposal;
    error?: string;
  }> {
    const proposal = await this.getProposal(proposalId);
    if (!proposal) {
      throw new Error(`Proposal ${proposalId} not found`);
    }

    if (proposal.status !== 'applied') {
      throw new Error(`Can only rollback applied proposals (current status: ${proposal.status})`);
    }

    try {
      // Restore previous configuration
      await this.applyChange({
        ...proposal,
        changes: {
          before: proposal.changes.after,
          after: proposal.changes.before,
        },
      });

      // Update status
      proposal.status = 'rolled_back';
      proposal.rolledBackAt = new Date();
      await this.updateProposal(proposal);

      // Log the rollback
      await this.logRollback(proposalId, reason);

      return { success: true, proposal };
    } catch (error) {
      return {
        success: false,
        proposal,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get all proposals with filters
   */
  async getProposals(filters?: {
    type?: MutationType;
    status?: MutationStatus;
    proposedBy?: 'ai' | 'human';
    since?: Date;
  }): Promise<MutationProposal[]> {
    const where: any = {
      eventType: 'mutation.proposal',
    };

    if (filters?.since) {
      where.timestamp = { gte: filters.since };
    }

    const records = await prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: 100,
    });

    let proposals = records.map(r => (r.changes as any) as MutationProposal);

    if (filters?.type) {
      proposals = proposals.filter(p => p.type === filters.type);
    }
    if (filters?.status) {
      proposals = proposals.filter(p => p.status === filters.status);
    }
    if (filters?.proposedBy) {
      proposals = proposals.filter(p => p.proposedBy === filters.proposedBy);
    }

    return proposals;
  }

  /**
   * Initialize safety checks
   */
  private initializeSafetyChecks() {
    this.safetyChecks = [
      {
        name: 'schema_validation',
        check: async (proposal) => {
          try {
            // Ensure before/after schemas match
            const beforeKeys = Object.keys(proposal.changes.before);
            const afterKeys = Object.keys(proposal.changes.after);
            const sameKeys = beforeKeys.length === afterKeys.length &&
              beforeKeys.every(k => afterKeys.includes(k));

            return {
              passed: sameKeys,
              message: sameKeys
                ? 'Schema validation passed'
                : 'Schema mismatch: keys in before and after must match',
            };
          } catch (error) {
            return { passed: false, message: 'Schema validation failed' };
          }
        },
      },
      {
        name: 'breaking_change_detection',
        check: async (proposal) => {
          // Check for potentially breaking changes
          const breakingPatterns = [
            'delete', 'remove', 'deprecate', 'breaking',
          ];

          const description = proposal.description.toLowerCase();
          const hasBreakingKeyword = breakingPatterns.some(p => description.includes(p));

          if (hasBreakingKeyword && proposal.reasoning.riskAssessment !== 'high') {
            return {
              passed: false,
              message: 'Detected potential breaking change but risk not marked as high',
            };
          }

          return {
            passed: true,
            message: 'No breaking changes detected',
          };
        },
      },
      {
        name: 'rollback_plan_required',
        check: async (proposal) => {
          const hasRollbackPlan = proposal.rollbackPlan &&
            proposal.rollbackPlan.rollbackScript.length > 0;

          return {
            passed: hasRollbackPlan,
            message: hasRollbackPlan
              ? 'Rollback plan is defined'
              : 'Rollback plan is required for all changes',
          };
        },
      },
      {
        name: 'impact_assessment',
        check: async (proposal) => {
          const hasImpact = proposal.reasoning.expectedImpact.length > 10;

          return {
            passed: hasImpact,
            message: hasImpact
              ? 'Impact assessment provided'
              : 'Impact assessment must be detailed (>10 chars)',
          };
        },
      },
      {
        name: 'evidence_required',
        check: async (proposal) => {
          const hasEvidence = proposal.reasoning.evidence.length > 0;

          return {
            passed: hasEvidence,
            message: hasEvidence
              ? `Evidence provided: ${proposal.reasoning.evidence.length} items`
              : 'At least one piece of evidence is required',
          };
        },
      },
    ];
  }

  /**
   * Apply a change based on type
   */
  private async applyChange(proposal: MutationProposal): Promise<void> {
    switch (proposal.type) {
      case 'threshold':
        await this.applyThresholdChange(proposal);
        break;
      case 'intervention_rule':
        await this.applyInterventionRuleChange(proposal);
        break;
      case 'email_template':
        await this.applyEmailTemplateChange(proposal);
        break;
      case 'ui_configuration':
        await this.applyUIConfigChange(proposal);
        break;
      case 'feature_flag':
        await this.applyFeatureFlagChange(proposal);
        break;
      default:
        throw new Error(`Unsupported mutation type: ${proposal.type}`);
    }
  }

  private async applyThresholdChange(proposal: MutationProposal): Promise<void> {
    // Store threshold configuration
    await prisma.auditLog.create({
      data: {
        eventType: 'config.threshold.updated',
        aggregateId: proposal.id,
        aggregateType: 'configuration',
        changes: proposal.changes.after,
        metadata: {
          proposalId: proposal.id,
          appliedAt: new Date().toISOString(),
        },
        timestamp: new Date(),
      },
    });
  }

  private async applyInterventionRuleChange(proposal: MutationProposal): Promise<void> {
    // Store intervention rule
    await prisma.auditLog.create({
      data: {
        eventType: 'config.intervention_rule.updated',
        aggregateId: proposal.id,
        aggregateType: 'configuration',
        changes: proposal.changes.after,
        metadata: {
          proposalId: proposal.id,
          appliedAt: new Date().toISOString(),
        },
        timestamp: new Date(),
      },
    });
  }

  private async applyEmailTemplateChange(proposal: MutationProposal): Promise<void> {
    // Store email template
    await prisma.auditLog.create({
      data: {
        eventType: 'config.email_template.updated',
        aggregateId: proposal.id,
        aggregateType: 'configuration',
        changes: proposal.changes.after,
        metadata: {
          proposalId: proposal.id,
          appliedAt: new Date().toISOString(),
        },
        timestamp: new Date(),
      },
    });
  }

  private async applyUIConfigChange(proposal: MutationProposal): Promise<void> {
    // Store UI configuration
    await prisma.auditLog.create({
      data: {
        eventType: 'config.ui.updated',
        aggregateId: proposal.id,
        aggregateType: 'configuration',
        changes: proposal.changes.after,
        metadata: {
          proposalId: proposal.id,
          appliedAt: new Date().toISOString(),
        },
        timestamp: new Date(),
      },
    });
  }

  private async applyFeatureFlagChange(proposal: MutationProposal): Promise<void> {
    // Store feature flag
    await prisma.auditLog.create({
      data: {
        eventType: 'config.feature_flag.updated',
        aggregateId: proposal.id,
        aggregateType: 'configuration',
        changes: proposal.changes.after,
        metadata: {
          proposalId: proposal.id,
          appliedAt: new Date().toISOString(),
        },
        timestamp: new Date(),
      },
    });
  }

  /**
   * Set up automatic rollback monitoring
   */
  private async setupAutomaticRollback(proposal: MutationProposal): Promise<void> {
    // In production, this would set up monitoring that checks trigger conditions
    // and automatically rolls back if conditions are met
    await prisma.auditLog.create({
      data: {
        eventType: 'mutation.automatic_rollback.configured',
        aggregateId: proposal.id,
        aggregateType: 'mutation',
        changes: {
          proposalId: proposal.id,
          triggerConditions: proposal.rollbackPlan.triggerConditions,
        },
        metadata: { configuredAt: new Date().toISOString() },
        timestamp: new Date(),
      },
    });
  }

  /**
   * Storage methods
   */
  private async storeProposal(proposal: MutationProposal): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'mutation.proposal',
        aggregateId: proposal.id,
        aggregateType: 'mutation',
        changes: proposal as any,
        metadata: {
          type: proposal.type,
          status: proposal.status,
        },
        timestamp: new Date(),
      },
    });
  }

  private async updateProposal(proposal: MutationProposal): Promise<void> {
    // Find the original proposal record
    const original = await prisma.auditLog.findFirst({
      where: {
        eventType: 'mutation.proposal',
        aggregateId: proposal.id,
      },
    });

    if (!original) {
      throw new Error(`Proposal ${proposal.id} not found in database`);
    }

    // Create update record
    await prisma.auditLog.create({
      data: {
        eventType: 'mutation.proposal.updated',
        aggregateId: proposal.id,
        aggregateType: 'mutation',
        changes: proposal as any,
        metadata: {
          type: proposal.type,
          status: proposal.status,
          updatedFrom: original.id,
        },
        timestamp: new Date(),
      },
    });
  }

  private async getProposal(id: string): Promise<MutationProposal | null> {
    // Get most recent version of proposal
    const record = await prisma.auditLog.findFirst({
      where: {
        aggregateId: id,
        eventType: { in: ['mutation.proposal', 'mutation.proposal.updated'] },
      },
      orderBy: { timestamp: 'desc' },
    });

    if (!record) return null;

    return record.changes as any as MutationProposal;
  }

  private async logRollback(proposalId: string, reason: string): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'mutation.rolled_back',
        aggregateId: proposalId,
        aggregateType: 'mutation',
        changes: { reason },
        metadata: { rolledBackAt: new Date().toISOString() },
        timestamp: new Date(),
      },
    });
  }

  /**
   * Convenience methods for common mutations
   */
  async proposeThresholdChange(
    thresholdName: string,
    currentValue: number,
    newValue: number,
    reasoning: string
  ): Promise<MutationProposal> {
    return this.propose({
      type: 'threshold',
      title: `Update ${thresholdName} threshold`,
      description: `Change ${thresholdName} from ${currentValue} to ${newValue}`,
      changes: {
        before: { [thresholdName]: currentValue },
        after: { [thresholdName]: newValue },
      },
      reasoning: {
        trigger: 'AI optimization',
        evidence: [reasoning],
        expectedImpact: `Threshold will change by ${Math.abs(newValue - currentValue)}`,
        riskAssessment: Math.abs((newValue - currentValue) / currentValue) > 0.5 ? 'high' : 'low',
      },
      proposedBy: 'ai',
      rollbackPlan: {
        automatic: true,
        triggerConditions: ['Performance degrades by >10%', 'Error rate increases by >20%'],
        rollbackScript: `Revert ${thresholdName} to ${currentValue}`,
      },
    });
  }

  async proposeInterventionRule(
    ruleName: string,
    ruleConfig: Record<string, any>,
    expectedImpact: string
  ): Promise<MutationProposal> {
    return this.propose({
      type: 'intervention_rule',
      title: `Add intervention rule: ${ruleName}`,
      description: `New rule to improve customer outcomes`,
      changes: {
        before: {},
        after: { [ruleName]: ruleConfig },
      },
      reasoning: {
        trigger: 'Pattern analysis',
        evidence: ['Historical data shows this intervention type is effective'],
        expectedImpact,
        riskAssessment: 'low',
      },
      proposedBy: 'ai',
      rollbackPlan: {
        automatic: true,
        triggerConditions: ['Completion rate does not improve within 7 days'],
        rollbackScript: `Remove rule ${ruleName}`,
      },
    });
  }
}

export const safeMutation = new SafeMutationLayer();
