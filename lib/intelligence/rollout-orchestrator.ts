/**
 * COMPONENT 8 of 9: ROLLOUT ORCHESTRATOR
 *
 * Purpose: Safely roll out changes with graduated deployment
 * Tech: Feature flags + traffic splitting + metrics monitoring
 * Strategy: 5% → 25% → 50% → 100% with automatic promotion
 *
 * Philosophy: Never deploy to 100% on day one.
 * Test with small groups, measure impact, then expand.
 */

import { prisma } from '@/lib/prisma';
import { MutationProposal } from './safe-mutation';
import { eventCapture } from './event-capture';

export type RolloutStage = '5%' | '25%' | '50%' | '100%';

export interface RolloutConfig {
  id: string;
  name: string;
  description: string;
  targetAudience: 'all' | 'segment' | 'organization';
  segmentCriteria?: Record<string, any>;

  // Current state
  currentStage: RolloutStage;
  startedAt: Date;
  lastPromotedAt?: Date;

  // Feature flag
  featureKey: string;
  variantA: 'control' | 'treatment'; // Which variant is control
  variantB: 'control' | 'treatment'; // Which variant is treatment

  // Success criteria
  successMetrics: {
    metric: string;
    target: number;
    comparison: '>' | '<' | '>=' | '<=' | '==';
  }[];

  // Safety thresholds
  safetyThresholds: {
    maxErrorRateIncrease: number; // e.g., 0.1 = 10%
    minSampleSize: number;
    minDurationHours: number;
  };

  // Rollout progression
  autoPromote: boolean;
  stages: {
    stage: RolloutStage;
    enteredAt?: Date;
    promotedAt?: Date;
    metrics?: RolloutMetrics;
    decision?: 'promoted' | 'held' | 'rolled_back';
  }[];

  status: 'active' | 'completed' | 'rolled_back' | 'paused';
}

export interface RolloutMetrics {
  stage: RolloutStage;
  duration: number; // hours
  sampleSize: {
    control: number;
    treatment: number;
  };
  metrics: {
    name: string;
    control: number;
    treatment: number;
    lift: number; // percentage
    statisticalSignificance: number; // 0-1
  }[];
  errors: {
    control: number;
    treatment: number;
  };
  recommendation: 'promote' | 'hold' | 'rollback';
  confidence: number; // 0-1
}

class RolloutOrchestrator {
  /**
   * Start a new rollout
   */
  async startRollout(config: Omit<RolloutConfig, 'id' | 'currentStage' | 'startedAt' | 'stages' | 'status'>): Promise<RolloutConfig> {
    const rollout: RolloutConfig = {
      id: `rollout_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      ...config,
      currentStage: '5%',
      startedAt: new Date(),
      stages: [
        { stage: '5%', enteredAt: new Date() },
        { stage: '25%' },
        { stage: '50%' },
        { stage: '100%' },
      ],
      status: 'active',
    };

    await this.storeRollout(rollout);
    return rollout;
  }

  /**
   * Check if a user should see the treatment variant
   */
  async shouldShowTreatment(rolloutId: string, userId: string): Promise<boolean> {
    const rollout = await this.getRollout(rolloutId);
    if (!rollout || rollout.status !== 'active') {
      return false;
    }

    // Hash user ID to get consistent assignment
    const hash = this.hashString(`${rolloutId}:${userId}`);
    const percentage = hash % 100;

    // Map stage to percentage
    const stagePercentages: Record<RolloutStage, number> = {
      '5%': 5,
      '25%': 25,
      '50%': 50,
      '100%': 100,
    };

    return percentage < stagePercentages[rollout.currentStage];
  }

  /**
   * Evaluate rollout and potentially promote to next stage
   */
  async evaluateRollout(rolloutId: string): Promise<{
    rollout: RolloutConfig;
    metrics: RolloutMetrics;
    action: 'promote' | 'hold' | 'rollback' | 'complete';
    reason: string;
  }> {
    const rollout = await this.getRollout(rolloutId);
    if (!rollout) {
      throw new Error(`Rollout ${rolloutId} not found`);
    }

    if (rollout.status !== 'active') {
      return {
        rollout,
        metrics: this.getEmptyMetrics(rollout.currentStage),
        action: 'hold',
        reason: `Rollout is ${rollout.status}`,
      };
    }

    // Collect metrics
    const metrics = await this.collectMetrics(rollout);

    // Check if ready to evaluate
    const currentStageIndex = rollout.stages.findIndex(s => s.stage === rollout.currentStage);
    const currentStage = rollout.stages[currentStageIndex];
    const hoursSinceEntry = currentStage.enteredAt
      ? (Date.now() - currentStage.enteredAt.getTime()) / (1000 * 60 * 60)
      : 0;

    if (hoursSinceEntry < rollout.safetyThresholds.minDurationHours) {
      return {
        rollout,
        metrics,
        action: 'hold',
        reason: `Need to wait ${rollout.safetyThresholds.minDurationHours - hoursSinceEntry} more hours`,
      };
    }

    if (metrics.sampleSize.treatment < rollout.safetyThresholds.minSampleSize) {
      return {
        rollout,
        metrics,
        action: 'hold',
        reason: `Need ${rollout.safetyThresholds.minSampleSize - metrics.sampleSize.treatment} more samples`,
      };
    }

    // Safety check: error rate
    const errorRateIncrease = (metrics.errors.treatment - metrics.errors.control) / (metrics.errors.control || 1);
    if (errorRateIncrease > rollout.safetyThresholds.maxErrorRateIncrease) {
      await this.rollbackRollout(rolloutId, `Error rate increased by ${Math.round(errorRateIncrease * 100)}%`);
      rollout.status = 'rolled_back';
      return {
        rollout,
        metrics,
        action: 'rollback',
        reason: `Error rate increase (${Math.round(errorRateIncrease * 100)}%) exceeds threshold`,
      };
    }

    // Success criteria check
    const allMetricsMet = rollout.successMetrics.every(criterion => {
      const metric = metrics.metrics.find(m => m.name === criterion.metric);
      if (!metric) return false;

      const value = metric.treatment;
      switch (criterion.comparison) {
        case '>': return value > criterion.target;
        case '<': return value < criterion.target;
        case '>=': return value >= criterion.target;
        case '<=': return value <= criterion.target;
        case '==': return Math.abs(value - criterion.target) < 0.01;
        default: return false;
      }
    });

    if (!allMetricsMet) {
      return {
        rollout,
        metrics,
        action: metrics.recommendation === 'rollback' ? 'rollback' : 'hold',
        reason: metrics.recommendation === 'rollback'
          ? 'Metrics indicate negative impact'
          : 'Success criteria not yet met',
      };
    }

    // Ready to promote
    if (rollout.currentStage === '100%') {
      rollout.status = 'completed';
      await this.updateRollout(rollout);
      return {
        rollout,
        metrics,
        action: 'complete',
        reason: 'Rollout completed successfully at 100%',
      };
    }

    // Promote to next stage
    if (rollout.autoPromote) {
      await this.promoteRollout(rolloutId);
      return {
        rollout: await this.getRollout(rolloutId)!,
        metrics,
        action: 'promote',
        reason: 'All criteria met, auto-promoting to next stage',
      };
    }

    return {
      rollout,
      metrics,
      action: 'hold',
      reason: 'Ready to promote (auto-promote disabled)',
    };
  }

  /**
   * Manually promote to next stage
   */
  async promoteRollout(rolloutId: string): Promise<RolloutConfig> {
    const rollout = await this.getRollout(rolloutId);
    if (!rollout) {
      throw new Error(`Rollout ${rolloutId} not found`);
    }

    const stageOrder: RolloutStage[] = ['5%', '25%', '50%', '100%'];
    const currentIndex = stageOrder.indexOf(rollout.currentStage);

    if (currentIndex === stageOrder.length - 1) {
      rollout.status = 'completed';
    } else {
      rollout.currentStage = stageOrder[currentIndex + 1];
      rollout.lastPromotedAt = new Date();

      // Update stage records
      const currentStageIndex = rollout.stages.findIndex(s => s.stage === stageOrder[currentIndex]);
      if (rollout.stages[currentStageIndex]) {
        rollout.stages[currentStageIndex].promotedAt = new Date();
        rollout.stages[currentStageIndex].decision = 'promoted';
      }

      const nextStageIndex = rollout.stages.findIndex(s => s.stage === rollout.currentStage);
      if (rollout.stages[nextStageIndex]) {
        rollout.stages[nextStageIndex].enteredAt = new Date();
      }
    }

    await this.updateRollout(rollout);

    // Log promotion
    await this.logRolloutEvent(rolloutId, 'promoted', {
      to: rollout.currentStage,
    });

    return rollout;
  }

  /**
   * Rollback a rollout
   */
  async rollbackRollout(rolloutId: string, reason: string): Promise<RolloutConfig> {
    const rollout = await this.getRollout(rolloutId);
    if (!rollout) {
      throw new Error(`Rollout ${rolloutId} not found`);
    }

    rollout.status = 'rolled_back';
    await this.updateRollout(rollout);

    // Log rollback
    await this.logRolloutEvent(rolloutId, 'rolled_back', { reason });

    return rollout;
  }

  /**
   * Pause a rollout
   */
  async pauseRollout(rolloutId: string): Promise<RolloutConfig> {
    const rollout = await this.getRollout(rolloutId);
    if (!rollout) {
      throw new Error(`Rollout ${rolloutId} not found`);
    }

    rollout.status = 'paused';
    await this.updateRollout(rollout);

    return rollout;
  }

  /**
   * Resume a paused rollout
   */
  async resumeRollout(rolloutId: string): Promise<RolloutConfig> {
    const rollout = await this.getRollout(rolloutId);
    if (!rollout) {
      throw new Error(`Rollout ${rolloutId} not found`);
    }

    if (rollout.status !== 'paused') {
      throw new Error(`Rollout must be paused to resume (current status: ${rollout.status})`);
    }

    rollout.status = 'active';
    await this.updateRollout(rollout);

    return rollout;
  }

  /**
   * Collect metrics for a rollout
   */
  private async collectMetrics(rollout: RolloutConfig): Promise<RolloutMetrics> {
    const currentStageIndex = rollout.stages.findIndex(s => s.stage === rollout.currentStage);
    const currentStage = rollout.stages[currentStageIndex];
    const startTime = currentStage.enteredAt || rollout.startedAt;
    const duration = (Date.now() - startTime.getTime()) / (1000 * 60 * 60);

    // Get events for control and treatment groups
    const events = await eventCapture.query({
      startDate: startTime,
      endDate: new Date(),
    });

    // Split into control/treatment (simplified - in production use proper assignment tracking)
    const controlEvents = events.filter((_, i) => i % 2 === 0);
    const treatmentEvents = events.filter((_, i) => i % 2 === 1);

    // Calculate metrics
    const metrics: RolloutMetrics['metrics'] = [];

    for (const criterion of rollout.successMetrics) {
      const controlValue = this.calculateMetric(criterion.metric, controlEvents);
      const treatmentValue = this.calculateMetric(criterion.metric, treatmentEvents);
      const lift = ((treatmentValue - controlValue) / (controlValue || 1)) * 100;

      metrics.push({
        name: criterion.metric,
        control: controlValue,
        treatment: treatmentValue,
        lift,
        statisticalSignificance: this.calculateSignificance(
          controlValue,
          treatmentValue,
          controlEvents.length,
          treatmentEvents.length
        ),
      });
    }

    // Count errors
    const controlErrors = controlEvents.filter(e => e.type === 'error.encountered').length;
    const treatmentErrors = treatmentEvents.filter(e => e.type === 'error.encountered').length;

    // Make recommendation
    const avgLift = metrics.reduce((sum, m) => sum + m.lift, 0) / metrics.length;
    const avgSignificance = metrics.reduce((sum, m) => sum + m.statisticalSignificance, 0) / metrics.length;

    let recommendation: RolloutMetrics['recommendation'];
    if (avgLift < -10 && avgSignificance > 0.8) {
      recommendation = 'rollback';
    } else if (avgLift > 5 && avgSignificance > 0.8) {
      recommendation = 'promote';
    } else {
      recommendation = 'hold';
    }

    return {
      stage: rollout.currentStage,
      duration,
      sampleSize: {
        control: controlEvents.length,
        treatment: treatmentEvents.length,
      },
      metrics,
      errors: {
        control: controlErrors,
        treatment: treatmentErrors,
      },
      recommendation,
      confidence: avgSignificance,
    };
  }

  /**
   * Calculate a specific metric from events
   */
  private calculateMetric(metricName: string, events: any[]): number {
    switch (metricName) {
      case 'completion_rate': {
        const completed = events.filter(e => e.type === 'customer.completed_onboarding').length;
        const started = events.filter(e => e.type === 'customer.started_onboarding').length;
        return started > 0 ? completed / started : 0;
      }
      case 'avg_time_to_complete': {
        // Simplified calculation
        const completions = events.filter(e => e.type === 'customer.completed_onboarding');
        return completions.length;
      }
      case 'error_rate': {
        const errors = events.filter(e => e.type === 'error.encountered').length;
        return errors / (events.length || 1);
      }
      default:
        return 0;
    }
  }

  /**
   * Calculate statistical significance (simplified z-test)
   */
  private calculateSignificance(
    controlMean: number,
    treatmentMean: number,
    controlN: number,
    treatmentN: number
  ): number {
    if (controlN < 30 || treatmentN < 30) return 0; // Not enough data

    // Simplified calculation
    const pooledStdDev = Math.sqrt((controlMean * (1 - controlMean) / controlN) +
      (treatmentMean * (1 - treatmentMean) / treatmentN));

    if (pooledStdDev === 0) return 0;

    const zScore = Math.abs(treatmentMean - controlMean) / pooledStdDev;

    // Convert z-score to significance (simplified)
    return Math.min(zScore / 3, 1); // 3 sigma = 99.7% confidence
  }

  /**
   * Hash string to number (for consistent user assignment)
   */
  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }

  /**
   * Get empty metrics structure
   */
  private getEmptyMetrics(stage: RolloutStage): RolloutMetrics {
    return {
      stage,
      duration: 0,
      sampleSize: { control: 0, treatment: 0 },
      metrics: [],
      errors: { control: 0, treatment: 0 },
      recommendation: 'hold',
      confidence: 0,
    };
  }

  /**
   * Storage methods
   */
  private async storeRollout(rollout: RolloutConfig): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'rollout.created',
        aggregateId: rollout.id,
        aggregateType: 'rollout',
        changes: rollout as any,
        metadata: {
          featureKey: rollout.featureKey,
          stage: rollout.currentStage,
        },
        timestamp: new Date(),
      },
    });
  }

  private async updateRollout(rollout: RolloutConfig): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'rollout.updated',
        aggregateId: rollout.id,
        aggregateType: 'rollout',
        changes: rollout as any,
        metadata: {
          stage: rollout.currentStage,
          status: rollout.status,
        },
        timestamp: new Date(),
      },
    });
  }

  private async getRollout(id: string): Promise<RolloutConfig | null> {
    const record = await prisma.auditLog.findFirst({
      where: {
        aggregateId: id,
        eventType: { in: ['rollout.created', 'rollout.updated'] },
      },
      orderBy: { timestamp: 'desc' },
    });

    if (!record) return null;
    return record.changes as any as RolloutConfig;
  }

  private async logRolloutEvent(rolloutId: string, event: string, metadata: Record<string, any>): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: `rollout.${event}`,
        aggregateId: rolloutId,
        aggregateType: 'rollout',
        changes: metadata,
        metadata,
        timestamp: new Date(),
      },
    });
  }

  /**
   * Get all active rollouts
   */
  async getActiveRollouts(): Promise<RolloutConfig[]> {
    const records = await prisma.auditLog.findMany({
      where: {
        eventType: { in: ['rollout.created', 'rollout.updated'] },
      },
      orderBy: { timestamp: 'desc' },
      take: 100,
    });

    // Get latest version of each rollout
    const rolloutsMap = new Map<string, RolloutConfig>();
    for (const record of records) {
      const rollout = record.changes as any as RolloutConfig;
      if (!rolloutsMap.has(rollout.id)) {
        rolloutsMap.set(rollout.id, rollout);
      }
    }

    return Array.from(rolloutsMap.values()).filter(r => r.status === 'active');
  }
}

export const rolloutOrchestrator = new RolloutOrchestrator();
