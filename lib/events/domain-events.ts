/**
 * Domain Events - Event Sourcing Foundation
 * Every state change becomes an immutable event
 * Enables: time-travel debugging, full audit trail, event replay
 */

import { z } from 'zod';

// Base Event Schema
export const BaseEventSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  aggregateId: z.string(),
  aggregateType: z.string(),
  version: z.number().int().positive(),
  timestamp: z.string().datetime(),
  userId: z.string().uuid().nullable(),
  metadata: z.record(z.unknown()).optional(),
});

export type BaseEvent = z.infer<typeof BaseEventSchema>;

// Customer Events
export const CustomerCreatedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.created'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    organizationId: z.string().uuid(),
    email: z.string().email(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    inviteToken: z.string().optional(),
  }),
});

export const CustomerProfileUpdatedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.profile.updated'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    changes: z.record(z.unknown()),
    previousValues: z.record(z.unknown()),
  }),
});

export const CustomerOnboardingStepCompletedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.onboarding.step.completed'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    step: z.number().int().min(1).max(6),
    completedAt: z.string().datetime(),
    data: z.record(z.unknown()),
  }),
});

export const CustomerFinancialDataUpdatedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.financial.updated'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    financialData: z.object({
      annualIncome: z.number().int().optional(),
      monthlyDebt: z.number().int().optional(),
      creditScore: z.number().int().optional(),
      dti: z.number().optional(),
    }),
    calculated: z.object({
      debtToIncomeRatio: z.number().optional(),
      affordability: z.object({
        affordable: z.boolean(),
        maxRecommended: z.number(),
      }).optional(),
    }),
  }),
});

export const CustomerDocumentUploadedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.document.uploaded'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    documentId: z.string().uuid(),
    filename: z.string(),
    documentType: z.string(),
    fileSize: z.number().int(),
    uploadedAt: z.string().datetime(),
  }),
});

export const CustomerDocumentProcessedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.document.processed'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    documentId: z.string().uuid(),
    ocrText: z.string().optional(),
    aiExtractedData: z.record(z.unknown()).optional(),
    confidence: z.number().min(0).max(1).optional(),
    processingTimeMs: z.number().int(),
  }),
});

export const CustomerCreditCheckInitiatedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.credit-check.initiated'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    provider: z.string(),
    requestId: z.string(),
    initiatedAt: z.string().datetime(),
  }),
});

export const CustomerCreditCheckCompletedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.credit-check.completed'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    provider: z.string(),
    requestId: z.string(),
    creditScore: z.number().int(),
    rating: z.enum(['excellent', 'good', 'fair', 'poor', 'very_poor']),
    completedAt: z.string().datetime(),
    durationMs: z.number().int(),
  }),
});

export const CustomerStatusChangedEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.status.changed'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    previousStatus: z.string(),
    newStatus: z.string(),
    reason: z.string().optional(),
    changedBy: z.string().uuid().optional(),
  }),
});

export const CustomerMessageSentEventSchema = BaseEventSchema.extend({
  type: z.literal('customer.message.sent'),
  aggregateType: z.literal('customer'),
  payload: z.object({
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
    content: z.string(),
    senderType: z.enum(['customer', 'onboarder']),
    sentAt: z.string().datetime(),
  }),
});

// Organization Events
export const OrganizationCreatedEventSchema = BaseEventSchema.extend({
  type: z.literal('organization.created'),
  aggregateType: z.literal('organization'),
  payload: z.object({
    name: z.string(),
    slug: z.string(),
    plan: z.string(),
  }),
});

// User Events
export const UserInvitedEventSchema = BaseEventSchema.extend({
  type: z.literal('user.invited'),
  aggregateType: z.literal('user'),
  payload: z.object({
    organizationId: z.string().uuid(),
    email: z.string().email(),
    role: z.string(),
    invitedBy: z.string().uuid(),
  }),
});

// Union type of all events
export type DomainEvent =
  | z.infer<typeof CustomerCreatedEventSchema>
  | z.infer<typeof CustomerProfileUpdatedEventSchema>
  | z.infer<typeof CustomerOnboardingStepCompletedEventSchema>
  | z.infer<typeof CustomerFinancialDataUpdatedEventSchema>
  | z.infer<typeof CustomerDocumentUploadedEventSchema>
  | z.infer<typeof CustomerDocumentProcessedEventSchema>
  | z.infer<typeof CustomerCreditCheckInitiatedEventSchema>
  | z.infer<typeof CustomerCreditCheckCompletedEventSchema>
  | z.infer<typeof CustomerStatusChangedEventSchema>
  | z.infer<typeof CustomerMessageSentEventSchema>
  | z.infer<typeof OrganizationCreatedEventSchema>
  | z.infer<typeof UserInvitedEventSchema>;

// Event validation map
export const eventSchemas = {
  'customer.created': CustomerCreatedEventSchema,
  'customer.profile.updated': CustomerProfileUpdatedEventSchema,
  'customer.onboarding.step.completed': CustomerOnboardingStepCompletedEventSchema,
  'customer.financial.updated': CustomerFinancialDataUpdatedEventSchema,
  'customer.document.uploaded': CustomerDocumentUploadedEventSchema,
  'customer.document.processed': CustomerDocumentProcessedEventSchema,
  'customer.credit-check.initiated': CustomerCreditCheckInitiatedEventSchema,
  'customer.credit-check.completed': CustomerCreditCheckCompletedEventSchema,
  'customer.status.changed': CustomerStatusChangedEventSchema,
  'customer.message.sent': CustomerMessageSentEventSchema,
  'organization.created': OrganizationCreatedEventSchema,
  'user.invited': UserInvitedEventSchema,
} as const;

export type EventType = keyof typeof eventSchemas;
