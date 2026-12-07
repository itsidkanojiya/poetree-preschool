import { z } from 'zod';
import { idSchema } from './common.js';

/* -------------------------------------------------------------------------- */
/* Messages to a family                                                       */
/* -------------------------------------------------------------------------- */

/** What a message to a family is about. */
export const FAMILY_MESSAGE_KINDS = ['FEES', 'BEHAVIOUR', 'CONTACT', 'GENERAL'] as const;
export type FamilyMessageKind = (typeof FAMILY_MESSAGE_KINDS)[number];

export const FAMILY_MESSAGE_KIND_LABELS: Record<FamilyMessageKind, string> = {
  FEES: 'Fee reminder',
  BEHAVIOUR: 'Behaviour',
  CONTACT: 'Please contact us',
  GENERAL: 'Other',
};

/** The words each kind starts from, for the sender to change as they like. */
export const FAMILY_MESSAGE_TEMPLATES: Record<FamilyMessageKind, string> = {
  FEES: 'Dear parent, your child’s school fees are still pending. Please pay them as soon as possible, or contact the school office if you need help.',
  BEHAVIOUR:
    'Dear parent, we would like to talk to you about your child’s behaviour in class. Please contact the class teacher at your earliest convenience.',
  CONTACT: 'Dear parent, please contact the school office as soon as you can. Thank you.',
  GENERAL: '',
};

export const FAMILY_MESSAGE_MAX_LENGTH = 1000;

export const sendFamilyMessageSchema = z.object({
  studentId: idSchema,
  kind: z.enum(FAMILY_MESSAGE_KINDS).default('GENERAL'),
  body: z.string().trim().min(2).max(FAMILY_MESSAGE_MAX_LENGTH),
});
export type SendFamilyMessageInput = z.infer<typeof sendFamilyMessageSchema>;

export const listFamilyMessagesQuerySchema = z.object({
  studentId: idSchema.optional(),
  /** Only those not every parent has read yet. */
  unread: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});
export type ListFamilyMessagesQuery = z.infer<typeof listFamilyMessagesQuerySchema>;

/** A message as the office or teacher who sent it sees it. */
export interface FamilyMessageSummary {
  id: string;
  kind: FamilyMessageKind;
  body: string;
  createdAt: string;
  sender: { id: string | null; name: string };
  student: { id: string; name: string; classroom: string | null };
  /** Each parent it went to, and when they read it. */
  recipients: Array<{ userId: string; name: string; readAt: string | null }>;
}

/** A message as the parent who received it sees it. */
export interface MyFamilyMessage {
  id: string;
  kind: FamilyMessageKind;
  body: string;
  createdAt: string;
  readAt: string | null;
  sender: { name: string };
  student: { id: string; name: string };
}
