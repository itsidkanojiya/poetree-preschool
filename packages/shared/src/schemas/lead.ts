import { z } from 'zod';
import { LEAD_STATUSES, type LeadStatus } from '../enums.js';
import { emailSchema, idSchema, paginationQuerySchema, phoneSchema } from './common.js';

/**
 * An admission enquiry: a family who scanned the school's QR code at the gate
 * and left their number, before any account or registration exists.
 *
 * Deliberately shorter than a registration. A parent standing in a corridor
 * with a pushchair will not type a date of birth and three names, so this asks
 * for a number to ring back on and treats everything else as a bonus. The
 * office turns a promising enquiry into a registration later, where the full
 * form is asked for properly.
 */

/** A form posts "" for a box left empty; treat that as not answered. */
const blankToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === '' || value === null ? undefined : value), schema.optional());

export const createLeadSchema = z.object({
  parentName: z.string().trim().min(1, 'Enter your name').max(120),
  parentPhone: phoneSchema,
  parentEmail: blankToUndefined(emailSchema),
  childName: blankToUndefined(z.string().trim().max(120)),
  /** The standard the family asked about. */
  classLevelId: blankToUndefined(idSchema),
  /** Roughly how old the child is, to help the office place them. */
  childAgeMonths: blankToUndefined(z.coerce.number().int().min(0).max(240)),
});

export const updateLeadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  followUpNotes: blankToUndefined(z.string().trim().max(500)),
});

export const listLeadsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(LEAD_STATUSES).optional(),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadStatusInput = z.infer<typeof updateLeadStatusSchema>;
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

/**
 * "+91 98200 00000", "098200 00000" and "9820000000" are one family ringing
 * once. Stored in this form so the unique index per school actually catches a
 * second enquiry from the same number.
 */
export function normalisePhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export interface LeadSummary {
  id: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string | null;
  childName: string | null;
  classLevel: { id: string; name: string } | null;
  childAgeMonths: number | null;
  status: LeadStatus;
  followUpNotes: string | null;
  lastContactedAt: string | null;
  convertedAt: string | null;
  createdAt: string;
}
