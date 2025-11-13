/**
 * COMPONENT 9 of 9: FEEDBACK LOOP CLOSER
 *
 * Purpose: Measure outcomes, learn from results, close the intelligence loop
 * Tech: Impact measurement + learning pipeline + continuous improvement
 * Cycle: Predict → Act → Measure → Learn → Improve
 *
 * Philosophy: Intelligence without learning is static.
 * This component ensures every action teaches the system something new.
 */

import { prisma } from '@/lib/prisma';
import { knowledgeGraph } from './knowledge-graph';
import { eventCapture } from './event-capture';
import { safeMutation, MutationProposal } from './safe-mutation';
import { rolloutOrchestrator, RolloutConfig } from './rollout-orchestrator';

export interface FeedbackMeasurement {
  id: string;
  type: 'intervention' | 'mutation' | 'rollout' | 'prediction';
  targetId: string; // ID of the thing being measured

  // What was predicted
  prediction: {
    metric: string;
    expectedValue: number;
    confidence: number;
    predictedAt: Date;
  };

  // What actually happened
  actual: {
    metric: string;
    actualValue: number;
    measuredAt: Date;
  };

  // Accuracy
  accuracy: {
    absoluteError: number;
    percentageError: number;
    accuracyScore: number; // 0-1, higher is better
  };

  // Learning
  lessons: {
    whatWorked: string[];
    whatDidntWork: string[];
    surprises: string[];
    recommendations: string[];
  };

  measuredAt: Date;
}

export interface LearningInsight {
  id: string;
  category: 'pattern' | 'intervention' | 'prediction' | 'system';
  insight: string;
  confidence: number;
  evidence: {
    measurements: number;
    successRate: number;
    avgImpact: number;
  };
  actionable: boolean;
  suggestedAction?: string;
  appliedAt?: Date;
}

class FeedbackLoopCloser {
  /**
   * Measure the impact of an intervention
   */
  async measureInterventionImpact(
    interventionId: string,
    customerId: string,
    expectedImpact: { metric: string; expectedValue: number; confidence: number },
    timeWindowHours: number = 72
  ): Promise<FeedbackMeasurement> {
    const measurementStart = new Date();
    const measurementEnd = new Date(measurementStart.getTime() + timeWindowHours * 60 * 60 * 1000);

    // Wait for measurement window (in production, this would be scheduled)
    // For now, get current data
    const actualValue = await this.measureMetric(customerId, expectedImpact.metric);

    const absoluteError = Math.abs(actualValue - expectedImpact.expectedValue);
    const percentageError = (absoluteError / Math.abs(expectedImpact.expectedValue || 1)) * 100;
    const accuracyScore = Math.max(0, 1 - percentageError / 100);

    const measurement: FeedbackMeasurement = {
      id: `feedback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: 'intervention',
      targetId: interventionId,
      prediction: {
        metric: expectedImpact.metric,
        expectedValue: expectedImpact.expectedValue,
        confidence: expectedImpact.confidence,
        predictedAt: measurementStart,
      },
      actual: {
        metric: expectedImpact.metric,
        actualValue,
        measuredAt: new Date(),
      },
      accuracy: {
        absoluteError,
        percentageError,
        accuracyScore,
      },
      lessons: this.extractLessons(expectedImpact, actualValue, accuracyScore),
      measuredAt: new Date(),
    };

    // Store measurement
    await this.storeMeasurement(measurement);

    // Learn from this outcome
    await this.learnFromMeasurement(measurement);

    return measurement;
  }

  /**
   * Measure the impact of a mutation
   */
  async measureMutationImpact(
    proposal: MutationProposal,
    measurementWindowDays: number = 7
  ): Promise<FeedbackMeasurement> {
    if (!proposal.appliedAt) {
      throw new Error('Cannot measure impact of unapplied mutation');
    }

    const startDate = proposal.appliedAt;
    const endDate = new Date(startDate.getTime() + measurementWindowDays * 24 * 60 * 60 * 1000);

    // Get events during measurement window
    const events = await eventCapture.query({
      startDate,
      endDate,
    });

    // Extract expected metric from proposal
    const expectedMetric = this.extractExpectedMetricFromProposal(proposal);
    const actualValue = this.calculateMetricFromEvents(expectedMetric.metric, events);

    const absoluteError = Math.abs(actualValue - expectedMetric.value);
    const percentageError = (absoluteError / Math.abs(expectedMetric.value || 1)) * 100;
    const accuracyScore = Math.max(0, 1 - percentageError / 100);

    const measurement: FeedbackMeasurement = {
      id: `feedback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: 'mutation',
      targetId: proposal.id,
      prediction: {
        metric: expectedMetric.metric,
        expectedValue: expectedMetric.value,
        confidence: 0.7,
        predictedAt: proposal.appliedAt,
      },
      actual: {
        metric: expectedMetric.metric,
        actualValue,
        measuredAt: new Date(),
      },
      accuracy: {
        absoluteError,
        percentageError,
        accuracyScore,
      },
      lessons: this.extractLessons(
        { metric: expectedMetric.metric, expectedValue: expectedMetric.value, confidence: 0.7 },
        actualValue,
        accuracyScore
      ),
      measuredAt: new Date(),
    };

    await this.storeMeasurement(measurement);
    await this.learnFromMeasurement(measurement);

    // If mutation underperformed, consider rollback
    if (accuracyScore < 0.5 && actualValue < expectedMetric.value) {
      await safeMutation.rollback(
        proposal.id,
        `Performance below expectations: ${Math.round(percentageError)}% error`
      );
    }

    return measurement;
  }

  /**
   * Measure prediction accuracy
   */
  async measurePredictionAccuracy(
    predictionId: string,
    prediction: { metric: string; value: number; confidence: number; date: Date },
    actualOutcome: { metric: string; value: number; date: Date }
  ): Promise<FeedbackMeasurement> {
    const absoluteError = Math.abs(actualOutcome.value - prediction.value);
    const percentageError = (absoluteError / Math.abs(prediction.value || 1)) * 100;
    const accuracyScore = Math.max(0, 1 - percentageError / 100);

    const measurement: FeedbackMeasurement = {
      id: `feedback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: 'prediction',
      targetId: predictionId,
      prediction: {
        metric: prediction.metric,
        expectedValue: prediction.value,
        confidence: prediction.confidence,
        predictedAt: prediction.date,
      },
      actual: {
        metric: actualOutcome.metric,
        actualValue: actualOutcome.value,
        measuredAt: actualOutcome.date,
      },
      accuracy: {
        absoluteError,
        percentageError,
        accuracyScore,
      },
      lessons: this.extractLessons(prediction, actualOutcome.value, accuracyScore),
      measuredAt: new Date(),
    };

    await this.storeMeasurement(measurement);
    await this.learnFromMeasurement(measurement);

    return measurement;
  }

  /**
   * Learn from a measurement and update the knowledge graph
   */
  private async learnFromMeasurement(measurement: FeedbackMeasurement): Promise<void> {
    // Add measurement to knowledge graph
    const measurementEntity = await knowledgeGraph.addEntity({
      type: 'outcome',
      name: `${measurement.type}_measurement`,
      properties: {
        type: measurement.type,
        targetId: measurement.targetId,
        accuracyScore: measurement.accuracy.accuracyScore,
        metric: measurement.prediction.metric,
        expectedValue: measurement.prediction.expectedValue,
        actualValue: measurement.actual.actualValue,
      },
    });

    // Link to original action
    await knowledgeGraph.addRelationship(
      measurement.targetId,
      measurementEntity.id,
      'resulted_in',
      measurement.accuracy.accuracyScore,
      { measurement: measurement.id }
    );

    // Update pattern confidence if this was a pattern-based prediction
    if (measurement.type === 'prediction') {
      await this.updatePatternConfidence(measurement);
    }

    // Generate learning insights
    const insights = await this.generateLearningInsights([measurement]);
    for (const insight of insights) {
      await this.storeInsight(insight);

      // Auto-apply high-confidence insights
      if (insight.actionable && insight.confidence > 0.85 && insight.suggestedAction) {
        await this.applyInsight(insight);
      }
    }
  }

  /**
   * Generate learning insights from measurements
   */
  async generateLearningInsights(measurements: FeedbackMeasurement[]): Promise<LearningInsight[]> {
    const insights: LearningInsight[] = [];

    // Group by type
    const byType = measurements.reduce((acc, m) => {
      if (!acc[m.type]) acc[m.type] = [];
      acc[m.type].push(m);
      return acc;
    }, {} as Record<string, FeedbackMeasurement[]>);

    // Analyze each type
    for (const [type, typeMeasurements] of Object.entries(byType)) {
      const successRate = typeMeasurements.filter(m => m.accuracy.accuracyScore > 0.7).length / typeMeasurements.length;
      const avgImpact = typeMeasurements.reduce((sum, m) => sum + m.actual.actualValue, 0) / typeMeasurements.length;
      const avgAccuracy = typeMeasurements.reduce((sum, m) => sum + m.accuracy.accuracyScore, 0) / typeMeasurements.length;

      // Insight: Is this type of action effective?
      if (typeMeasurements.length >= 5) {
        insights.push({
          id: `insight_${Date.now()}_${type}`,
          category: type as any,
          insight: successRate > 0.7
            ? `${type} actions are highly effective (${Math.round(successRate * 100)}% success rate)`
            : `${type} actions need improvement (only ${Math.round(successRate * 100)}% success rate)`,
          confidence: Math.min(typeMeasurements.length / 20, 1),
          evidence: {
            measurements: typeMeasurements.length,
            successRate,
            avgImpact,
          },
          actionable: successRate < 0.5,
          suggestedAction: successRate < 0.5
            ? `Review and improve ${type} prediction models`
            : undefined,
        });
      }

      // Insight: Are predictions accurate?
      if (type === 'prediction' && avgAccuracy < 0.6) {
        insights.push({
          id: `insight_${Date.now()}_prediction_accuracy`,
          category: 'prediction',
          insight: `Prediction accuracy is below target (${Math.round(avgAccuracy * 100)}%)`,
          confidence: 0.9,
          evidence: {
            measurements: typeMeasurements.length,
            successRate: avgAccuracy,
            avgImpact: 0,
          },
          actionable: true,
          suggestedAction: 'Retrain prediction models with recent data',
        });
      }
    }

    // Cross-type insights
    if (measurements.length >= 10) {
      const overallAccuracy = measurements.reduce((sum, m) => sum + m.accuracy.accuracyScore, 0) / measurements.length;

      if (overallAccuracy > 0.8) {
        insights.push({
          id: `insight_${Date.now()}_system_health`,
          category: 'system',
          insight: `System predictions are highly accurate (${Math.round(overallAccuracy * 100)}%)`,
          confidence: 0.95,
          evidence: {
            measurements: measurements.length,
            successRate: overallAccuracy,
            avgImpact: 0,
          },
          actionable: false,
        });
      }
    }

    return insights;
  }

  /**
   * Apply a learning insight
   */
  private async applyInsight(insight: LearningInsight): Promise<void> {
    // Mark as applied
    insight.appliedAt = new Date();
    await this.updateInsight(insight);

    // Take action based on insight
    if (insight.suggestedAction?.includes('Retrain')) {
      // Trigger model retraining (in production)
      await this.logAction('retrain_models', { reason: insight.insight });
    } else if (insight.suggestedAction?.includes('Review')) {
      // Create task for human review
      await this.logAction('review_required', {
        category: insight.category,
        reason: insight.insight,
      });
    }
  }

  /**
   * Update pattern confidence based on measurement accuracy
   */
  private async updatePatternConfidence(measurement: FeedbackMeasurement): Promise<void> {
    // In production, this would update the confidence scores in the pattern recognition engine
    // For now, just log it
    await this.logAction('update_pattern_confidence', {
      patternId: measurement.targetId,
      newConfidence: measurement.accuracy.accuracyScore,
      reason: `Measured accuracy: ${Math.round(measurement.accuracy.accuracyScore * 100)}%`,
    });
  }

  /**
   * Extract lessons from a measurement
   */
  private extractLessons(
    prediction: { metric: string; expectedValue: number; confidence: number },
    actualValue: number,
    accuracyScore: number
  ): FeedbackMeasurement['lessons'] {
    const whatWorked: string[] = [];
    const whatDidntWork: string[] = [];
    const surprises: string[] = [];
    const recommendations: string[] = [];

    if (accuracyScore > 0.8) {
      whatWorked.push('Prediction was highly accurate');
      recommendations.push('Continue using this prediction approach');
    } else if (accuracyScore < 0.5) {
      whatDidntWork.push(`Prediction was ${Math.round((1 - accuracyScore) * 100)}% off`);
      recommendations.push('Investigate why prediction missed the mark');
    }

    const direction = actualValue > prediction.expectedValue ? 'higher' : 'lower';
    if (Math.abs(actualValue - prediction.expectedValue) > prediction.expectedValue * 0.2) {
      surprises.push(`Actual value was ${direction} than expected by ${Math.round(Math.abs(actualValue - prediction.expectedValue))} units`);
    }

    if (prediction.confidence < 0.5 && accuracyScore > 0.8) {
      whatWorked.push('Despite low confidence, prediction was accurate');
      recommendations.push('Consider increasing confidence threshold for this type of prediction');
    }

    if (prediction.confidence > 0.8 && accuracyScore < 0.5) {
      whatDidntWork.push('High confidence prediction was inaccurate');
      recommendations.push('Review confidence calibration');
    }

    return { whatWorked, whatDidntWork, surprises, recommendations };
  }

  /**
   * Measure a specific metric for a customer
   */
  private async measureMetric(customerId: string, metricName: string): Promise<number> {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
    });

    if (!customer) return 0;

    switch (metricName) {
      case 'completion_probability':
        return customer.status === 'completed' ? 1 : 0;
      case 'time_to_complete':
        if (customer.completedAt) {
          return (customer.completedAt.getTime() - customer.createdAt.getTime()) / (1000 * 60 * 60);
        }
        return 0;
      case 'current_step':
        return customer.onboardingStep;
      default:
        return 0;
    }
  }

  /**
   * Calculate metric from events
   */
  private calculateMetricFromEvents(metric: string, events: any[]): number {
    switch (metric) {
      case 'completion_rate':
        const completed = events.filter(e => e.type === 'customer.completed_onboarding').length;
        const started = events.filter(e => e.type === 'customer.invited').length;
        return started > 0 ? completed / started : 0;
      case 'error_rate':
        const errors = events.filter(e => e.type === 'error.encountered').length;
        return events.length > 0 ? errors / events.length : 0;
      default:
        return 0;
    }
  }

  /**
   * Extract expected metric from mutation proposal
   */
  private extractExpectedMetricFromProposal(proposal: MutationProposal): { metric: string; value: number } {
    // Parse expected impact string (e.g., "Increase completion rate by 10%")
    const impactText = proposal.reasoning.expectedImpact.toLowerCase();

    if (impactText.includes('completion rate')) {
      const match = impactText.match(/(\d+)%/);
      const percentage = match ? parseInt(match[1]) : 5;
      return { metric: 'completion_rate', value: 0.5 + percentage / 100 };
    }

    if (impactText.includes('error rate')) {
      const match = impactText.match(/(\d+)%/);
      const percentage = match ? parseInt(match[1]) : 5;
      return { metric: 'error_rate', value: 0.1 - percentage / 100 };
    }

    return { metric: 'unknown', value: 0 };
  }

  /**
   * Get system-wide learning statistics
   */
  async getLearningStats(): Promise<{
    totalMeasurements: number;
    avgAccuracy: number;
    topInsights: LearningInsight[];
    improvementTrend: number; // positive = getting better
  }> {
    const measurements = await this.getAllMeasurements();
    const insights = await this.getAllInsights();

    const avgAccuracy = measurements.length > 0
      ? measurements.reduce((sum, m) => sum + m.accuracy.accuracyScore, 0) / measurements.length
      : 0;

    // Calculate improvement trend (comparing recent vs older measurements)
    const midpoint = Math.floor(measurements.length / 2);
    const recentAccuracy = measurements.slice(0, midpoint).reduce((sum, m) => sum + m.accuracy.accuracyScore, 0) / (midpoint || 1);
    const olderAccuracy = measurements.slice(midpoint).reduce((sum, m) => sum + m.accuracy.accuracyScore, 0) / (measurements.length - midpoint || 1);
    const improvementTrend = recentAccuracy - olderAccuracy;

    return {
      totalMeasurements: measurements.length,
      avgAccuracy,
      topInsights: insights.filter(i => i.confidence > 0.8).slice(0, 5),
      improvementTrend,
    };
  }

  /**
   * Storage methods
   */
  private async storeMeasurement(measurement: FeedbackMeasurement): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'feedback.measurement',
        aggregateId: measurement.id,
        aggregateType: 'feedback',
        changes: measurement as any,
        metadata: {
          type: measurement.type,
          accuracyScore: measurement.accuracy.accuracyScore,
        },
        timestamp: new Date(),
      },
    });
  }

  private async storeInsight(insight: LearningInsight): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'learning.insight',
        aggregateId: insight.id,
        aggregateType: 'learning',
        changes: insight as any,
        metadata: {
          category: insight.category,
          confidence: insight.confidence,
        },
        timestamp: new Date(),
      },
    });
  }

  private async updateInsight(insight: LearningInsight): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: 'learning.insight.updated',
        aggregateId: insight.id,
        aggregateType: 'learning',
        changes: insight as any,
        metadata: {
          appliedAt: insight.appliedAt?.toISOString(),
        },
        timestamp: new Date(),
      },
    });
  }

  private async logAction(action: string, metadata: Record<string, any>): Promise<void> {
    await prisma.auditLog.create({
      data: {
        eventType: `feedback.action.${action}`,
        aggregateId: `action_${Date.now()}`,
        aggregateType: 'feedback',
        changes: metadata,
        metadata,
        timestamp: new Date(),
      },
    });
  }

  private async getAllMeasurements(): Promise<FeedbackMeasurement[]> {
    const records = await prisma.auditLog.findMany({
      where: {
        eventType: 'feedback.measurement',
      },
      orderBy: { timestamp: 'desc' },
      take: 1000,
    });

    return records.map(r => r.changes as any as FeedbackMeasurement);
  }

  private async getAllInsights(): Promise<LearningInsight[]> {
    const records = await prisma.auditLog.findMany({
      where: {
        eventType: { in: ['learning.insight', 'learning.insight.updated'] },
      },
      orderBy: { timestamp: 'desc' },
      take: 100,
    });

    // Get latest version of each insight
    const insightsMap = new Map<string, LearningInsight>();
    for (const record of records) {
      const insight = record.changes as any as LearningInsight;
      if (!insightsMap.has(insight.id)) {
        insightsMap.set(insight.id, insight);
      }
    }

    return Array.from(insightsMap.values());
  }
}

export const feedbackLoop = new FeedbackLoopCloser();
