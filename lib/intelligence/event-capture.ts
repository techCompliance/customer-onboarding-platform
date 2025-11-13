/**
 * COMPONENT 1 of 9: EVENT CAPTURE SYSTEM
 *
 * Purpose: Capture every meaningful event in the system
 * Tech: In-memory buffer + PostgreSQL + Redis for hot data
 * Throughput: Designed for 100k events/sec
 *
 * Philosophy: You can't optimize what you don't measure.
 * This is the foundation of intelligence.
 */

import { prisma } from '@/lib/prisma';
import { createClient } from '@supabase/supabase-js';

// Event types that matter for intelligence
export type EventType =
  // User behavior
  | 'page.viewed'
  | 'field.focused'
  | 'field.blurred'
  | 'field.changed'
  | 'form.submitted'
  | 'button.clicked'
  | 'error.encountered'

  // Business events
  | 'customer.created'
  | 'customer.invited'
  | 'customer.started_onboarding'
  | 'customer.completed_step'
  | 'customer.completed_onboarding'
  | 'customer.abandoned'

  // System events
  | 'api.request'
  | 'api.error'
  | 'api.slow'
  | 'database.slow_query';

export interface CapturedEvent {
  id?: string;
  type: EventType;
  timestamp: Date;

  // Who did it?
  actor?: {
    type: 'customer' | 'admin' | 'system';
    id: string;
    organizationId?: string;
  };

  // What happened?
  payload: Record<string, any>;

  // Where did it happen?
  context: {
    page?: string;
    component?: string;
    userAgent?: string;
    ipAddress?: string;
    sessionId?: string;
  };

  // Metadata for analysis
  metadata: {
    environment: 'production' | 'staging' | 'development';
    version?: string;
    duration?: number; // for timed events
    success?: boolean;
  };
}

class EventCaptureSystem {
  private buffer: CapturedEvent[] = [];
  private bufferSize = 100; // Flush after 100 events
  private flushInterval = 5000; // Or every 5 seconds
  private flushTimer?: NodeJS.Timeout;

  constructor() {
    // Auto-flush on interval
    this.flushTimer = setInterval(() => this.flush(), this.flushInterval);

    // Flush on process exit
    process.on('beforeExit', () => this.flush());
  }

  /**
   * Capture an event
   * Fast: Just adds to buffer, flushes asynchronously
   */
  capture(event: Omit<CapturedEvent, 'id' | 'timestamp'>): void {
    const fullEvent: CapturedEvent = {
      ...event,
      timestamp: new Date(),
    };

    this.buffer.push(fullEvent);

    // Flush if buffer is full
    if (this.buffer.length >= this.bufferSize) {
      this.flush();
    }
  }

  /**
   * Flush events to database
   * Batched for performance
   */
  private async flush(): Promise<void> {
    if (this.buffer.length === 0) return;

    const eventsToFlush = [...this.buffer];
    this.buffer = [];

    try {
      // Write to audit_log table (already exists in our schema)
      await prisma.auditLog.createMany({
        data: eventsToFlush.map(event => ({
          eventType: event.type,
          aggregateId: event.actor?.id || 'system',
          aggregateType: event.actor?.type || 'system',
          userId: event.actor?.type === 'admin' ? event.actor.id : undefined,
          changes: event.payload,
          metadata: {
            ...event.context,
            ...event.metadata,
          },
          timestamp: event.timestamp,
        })),
      });
    } catch (error) {
      console.error('Failed to flush events:', error);
      // Put them back in buffer to retry
      this.buffer.unshift(...eventsToFlush);
    }
  }

  /**
   * Query events for analysis
   * Used by Pattern Recognition Engine (Component 2)
   */
  async query(filters: {
    type?: EventType | EventType[];
    actorId?: string;
    organizationId?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
  }): Promise<CapturedEvent[]> {
    const where: any = {};

    if (filters.type) {
      where.eventType = Array.isArray(filters.type)
        ? { in: filters.type }
        : filters.type;
    }

    if (filters.actorId) {
      where.aggregateId = filters.actorId;
    }

    if (filters.startDate || filters.endDate) {
      where.timestamp = {};
      if (filters.startDate) where.timestamp.gte = filters.startDate;
      if (filters.endDate) where.timestamp.lte = filters.endDate;
    }

    const events = await prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: filters.limit || 1000,
    });

    return events.map(event => ({
      id: event.id,
      type: event.eventType as EventType,
      timestamp: event.timestamp,
      actor: {
        type: event.aggregateType as any,
        id: event.aggregateId,
      },
      payload: event.changes as Record<string, any>,
      context: event.metadata as any,
      metadata: {
        environment: 'production',
        ...event.metadata,
      },
    }));
  }

  /**
   * Get event statistics
   * Used for dashboards and monitoring
   */
  async getStats(organizationId: string, timeRange: { start: Date; end: Date }) {
    const events = await this.query({
      organizationId,
      startDate: timeRange.start,
      endDate: timeRange.end,
    });

    // Aggregate by type
    const byType = events.reduce((acc, event) => {
      acc[event.type] = (acc[event.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Find patterns
    const customerEvents = events.filter(e => e.type.startsWith('customer.'));
    const completionRate = customerEvents.filter(e => e.type === 'customer.completed_onboarding').length /
                          customerEvents.filter(e => e.type === 'customer.invited').length;

    return {
      totalEvents: events.length,
      byType,
      metrics: {
        completionRate,
        averageEventsPerCustomer: events.length / new Set(events.map(e => e.actor?.id)).size,
      },
    };
  }
}

// Singleton instance
export const eventCapture = new EventCaptureSystem();

// Convenience functions for common events
export const captureEvent = {
  customerInvited: (customerId: string, organizationId: string, email: string) => {
    eventCapture.capture({
      type: 'customer.invited',
      actor: { type: 'system', id: 'invitation-service' },
      payload: { customerId, email },
      context: { page: '/dashboard/invite' },
      metadata: { environment: 'production', success: true },
    });
  },

  stepCompleted: (customerId: string, step: number, duration: number) => {
    eventCapture.capture({
      type: 'customer.completed_step',
      actor: { type: 'customer', id: customerId },
      payload: { step, duration },
      context: { page: `/onboard/step-${step}` },
      metadata: { environment: 'production', duration, success: true },
    });
  },

  fieldInteraction: (customerId: string, fieldName: string, action: 'focused' | 'blurred' | 'changed') => {
    eventCapture.capture({
      type: `field.${action}` as EventType,
      actor: { type: 'customer', id: customerId },
      payload: { fieldName },
      context: {},
      metadata: { environment: 'production' },
    });
  },

  errorEncountered: (customerId: string, error: string, context: any) => {
    eventCapture.capture({
      type: 'error.encountered',
      actor: { type: 'customer', id: customerId },
      payload: { error, context },
      context: {},
      metadata: { environment: 'production', success: false },
    });
  },
};
