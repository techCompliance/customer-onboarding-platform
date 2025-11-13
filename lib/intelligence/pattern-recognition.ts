/**
 * COMPONENT 2 of 9: PATTERN RECOGNITION ENGINE
 *
 * Purpose: Find meaningful patterns in event data
 * Tech: Statistical analysis + time series + cohort analysis
 *
 * Philosophy: Data becomes intelligence when you see patterns.
 * This is how the system "notices" things.
 */

import { eventCapture, EventType } from './event-capture';
import { prisma } from '@/lib/prisma';

export interface Pattern {
  id: string;
  type: 'anomaly' | 'trend' | 'correlation' | 'segment';
  description: string;
  confidence: number; // 0-1
  evidence: {
    sampleSize: number;
    timeRange: { start: Date; end: Date };
    dataPoints: any[];
  };
  actionable: boolean;
  suggestedAction?: string;
}

class PatternRecognitionEngine {
  /**
   * Detect customers who are likely to abandon
   * Returns list of at-risk customers with reasons
   */
  async detectAbandonmentRisk(organizationId: string): Promise<{
    customerId: string;
    riskScore: number; // 0-1
    reasons: string[];
    suggestedIntervention: string;
  }[]> {
    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    // Get customers in progress
    const inProgressCustomers = await prisma.customer.findMany({
      where: {
        organizationId,
        status: 'in_progress',
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        onboardingStep: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const atRisk = [];

    for (const customer of inProgressCustomers) {
      const reasons: string[] = [];
      let riskScore = 0;

      // Risk factor 1: Time since last activity
      const hoursSinceUpdate = (now.getTime() - customer.updatedAt.getTime()) / (1000 * 60 * 60);
      if (hoursSinceUpdate > 48) {
        reasons.push(`No activity for ${Math.floor(hoursSinceUpdate)} hours`);
        riskScore += 0.4;
      } else if (hoursSinceUpdate > 24) {
        reasons.push(`Inactive for ${Math.floor(hoursSinceUpdate)} hours`);
        riskScore += 0.2;
      }

      // Risk factor 2: Stuck on difficult step
      const difficultSteps = [4]; // employment verification
      if (difficultSteps.includes(customer.onboardingStep)) {
        reasons.push(`Stuck at step ${customer.onboardingStep} (known difficulty)`);
        riskScore += 0.3;
      }

      // Risk factor 3: Check event history for error patterns
      const recentEvents = await eventCapture.query({
        actorId: customer.id,
        startDate: threeDaysAgo,
        type: ['error.encountered', 'form.submitted'],
      });

      const errors = recentEvents.filter(e => e.type === 'error.encountered');
      if (errors.length > 3) {
        reasons.push(`${errors.length} errors encountered`);
        riskScore += 0.3;
      }

      // Risk factor 4: Compare to successful cohort
      const averageTimeToStep = await this.getAverageTimeToStep(
        organizationId,
        customer.onboardingStep
      );
      const customerTimeToStep = (now.getTime() - customer.createdAt.getTime()) / (1000 * 60 * 60);

      if (customerTimeToStep > averageTimeToStep * 2) {
        reasons.push(`Taking 2x longer than average for step ${customer.onboardingStep}`);
        riskScore += 0.2;
      }

      if (riskScore > 0.3) {
        atRisk.push({
          customerId: customer.id,
          riskScore: Math.min(riskScore, 1),
          reasons,
          suggestedIntervention: this.generateIntervention(customer, reasons),
        });
      }
    }

    return atRisk.sort((a, b) => b.riskScore - a.riskScore);
  }

  private generateIntervention(customer: any, reasons: string[]): string {
    if (reasons.some(r => r.includes('errors'))) {
      return 'Send technical support email offering help with form issues';
    }
    if (reasons.some(r => r.includes('step 4'))) {
      return 'Offer alternative: "Skip employment verification, we can verify later"';
    }
    if (reasons.some(r => r.includes('No activity'))) {
      return 'Send re-engagement email: "Need help completing your application?"';
    }
    return 'Send personalized follow-up from account manager';
  }

  /**
   * Find successful patterns (what's working)
   */
  async findSuccessPatterns(organizationId: string): Promise<Pattern[]> {
    const completedCustomers = await prisma.customer.findMany({
      where: {
        organizationId,
        status: 'completed',
        completedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
      select: {
        id: true,
        createdAt: true,
        completedAt: true,
        onboardingStep: true,
      },
    });

    const patterns: Pattern[] = [];

    // Pattern: Fast completers
    const completionTimes = completedCustomers.map(c =>
      (c.completedAt!.getTime() - c.createdAt.getTime()) / (1000 * 60)
    );
    const avgCompletionTime = completionTimes.reduce((a, b) => a + b, 0) / completionTimes.length;
    const fastCompleters = completionTimes.filter(t => t < avgCompletionTime * 0.7);

    if (fastCompleters.length > 5) {
      patterns.push({
        id: 'fast-completers',
        type: 'segment',
        description: `${fastCompleters.length} customers completed in under ${Math.floor(avgCompletionTime * 0.7)} minutes`,
        confidence: 0.85,
        evidence: {
          sampleSize: fastCompleters.length,
          timeRange: { start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), end: new Date() },
          dataPoints: fastCompleters,
        },
        actionable: true,
        suggestedAction: 'Analyze what these fast completers have in common (industry, role, etc.)',
      });
    }

    return patterns;
  }

  /**
   * Detect anomalies in real-time
   */
  async detectAnomalies(organizationId: string): Promise<Pattern[]> {
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const last7days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // Get baseline metrics (last 7 days)
    const baseline = await eventCapture.getStats(organizationId, {
      start: last7days,
      end: last24h,
    });

    // Get current metrics (last 24h)
    const current = await eventCapture.getStats(organizationId, {
      start: last24h,
      end: new Date(),
    });

    const anomalies: Pattern[] = [];

    // Detect significant drops
    if (current.metrics.completionRate < baseline.metrics.completionRate * 0.7) {
      anomalies.push({
        id: 'completion-rate-drop',
        type: 'anomaly',
        description: `Completion rate dropped ${Math.floor((1 - current.metrics.completionRate / baseline.metrics.completionRate) * 100)}%`,
        confidence: 0.92,
        evidence: {
          sampleSize: current.totalEvents,
          timeRange: { start: last24h, end: new Date() },
          dataPoints: [
            { metric: 'baseline', value: baseline.metrics.completionRate },
            { metric: 'current', value: current.metrics.completionRate },
          ],
        },
        actionable: true,
        suggestedAction: 'Investigate recent changes: deployments, email deliverability, form changes',
      });
    }

    return anomalies;
  }

  /**
   * Helper: Get average time to reach a step
   */
  private async getAverageTimeToStep(organizationId: string, step: number): Promise<number> {
    const completedAtStep = await prisma.customer.findMany({
      where: {
        organizationId,
        onboardingStep: { gte: step },
        status: { in: ['in_progress', 'completed'] },
      },
      select: {
        createdAt: true,
        updatedAt: true,
      },
      take: 50,
    });

    if (completedAtStep.length === 0) return 24; // default 24 hours

    const times = completedAtStep.map(c =>
      (c.updatedAt.getTime() - c.createdAt.getTime()) / (1000 * 60 * 60)
    );

    return times.reduce((a, b) => a + b, 0) / times.length;
  }

  /**
   * Segment customers by behavior
   */
  async segmentCustomers(organizationId: string): Promise<{
    segment: string;
    customers: string[];
    characteristics: string[];
  }[]> {
    // This would use clustering algorithms in production
    // For now, simple rule-based segmentation

    const customers = await prisma.customer.findMany({
      where: { organizationId, deletedAt: null },
      select: {
        id: true,
        email: true,
        status: true,
        onboardingStep: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const segments = [];

    // Segment 1: Fast completers
    const fastCompleters = customers.filter(c => {
      if (c.status !== 'completed') return false;
      const timeToComplete = (c.updatedAt.getTime() - c.createdAt.getTime()) / (1000 * 60);
      return timeToComplete < 10; // completed in under 10 minutes
    });

    if (fastCompleters.length > 0) {
      segments.push({
        segment: 'fast-completers',
        customers: fastCompleters.map(c => c.id),
        characteristics: [
          'Complete onboarding in under 10 minutes',
          'High engagement',
          'Low error rate',
        ],
      });
    }

    // Segment 2: At-risk
    const atRisk = customers.filter(c => {
      if (c.status !== 'in_progress') return false;
      const hoursSinceUpdate = (Date.now() - c.updatedAt.getTime()) / (1000 * 60 * 60);
      return hoursSinceUpdate > 24;
    });

    if (atRisk.length > 0) {
      segments.push({
        segment: 'at-risk',
        customers: atRisk.map(c => c.id),
        characteristics: [
          'Inactive for >24 hours',
          'Likely to abandon',
          'Needs intervention',
        ],
      });
    }

    return segments;
  }
}

export const patternRecognition = new PatternRecognitionEngine();
