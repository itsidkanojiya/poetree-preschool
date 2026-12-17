import { z } from 'zod';
import {
  GUARDIAN_RELATIONS,
  LEAD_STATUSES,
  type GuardianRelation,
  type LeadStatus,
} from '../enums.js';
import { emailSchema, idSchema, nameSchema, paginationQuerySchema, phoneSchema } from './common.js';

/**
 * An admission enquiry: a family who scanned the school's QR code at the gate.
 *
 * It asks for what the registration form asks for, less the password — a
 * family at the gate gives the school everything it needs, and the office
 * admits them through Add student once it has rung them. Nothing here opens an
 * account, and nothing is verified: there are no codes, so a number and an
 * address are what the family typed, not facts.
 */

/** A form posts "" for a box left empty; treat that as not answered. */
const blankToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === '' || value === null ? undefined : value), schema.optional());

export const createLeadSchema = z
  .object({
    /** The child, in three parts. Only the given name is demanded. */
    studentFirstName: z.string().trim().min(1, 'Enter your child’s name').max(60),
    studentMiddleName: blankToUndefined(z.string().trim().max(60)),
    studentLastName: blankToUndefined(z.string().trim().max(60)),
    studentDateOfBirth: z.coerce
      .date()
      .refine((value) => value.getTime() < Date.now(), {
        message: 'A date of birth cannot be in the future',
      })
      .refine((value) => value.getTime() > Date.now() - 25 * 365 * 24 * 60 * 60 * 1000, {
        message: 'Check the year — that is not a preschool child',
      }),
    bloodGroup: blankToUndefined(z.string().trim().max(8)),
    /** Optional here, unlike a registration: a family at the gate may not know. */
    classLevelId: blankToUndefined(idSchema),

    guardianName: nameSchema,
    relation: z.enum(GUARDIAN_RELATIONS).default('FATHER'),
    phone: phoneSchema,
    email: emailSchema,
    address: z.string().trim().min(5, 'Enter your address').max(300),
    fatherName: blankToUndefined(z.string().trim().max(120)),

    secondContactRelation: z.enum(['MOTHER', 'GUARDIAN']).default('MOTHER'),
    motherName: blankToUndefined(z.string().trim().max(120)),
    motherPhone: phoneSchema,
    motherEmail: blankToUndefined(emailSchema),
  })
  .refine(
    (v) => v.secondContactRelation !== 'GUARDIAN' || (v.motherName?.trim().length ?? 0) >= 2,
    { message: 'Enter the guardian’s name', path: ['motherName'] },
  )
  .refine((v) => normalisePhone(v.motherPhone) !== normalisePhone(v.phone), {
    message: 'The second number must be a different phone from the first',
    path: ['motherPhone'],
  });

export const updateLeadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  followUpNotes: blankToUndefined(z.string().trim().max(500)),
  /**
   * The day to ring them back. Empty clears it, which is how the office says
   * "nothing more to do here" without changing where the enquiry has got to.
   */
  remindOn: z.preprocess(
    (value) => (value === '' || value === null ? null : value),
    z.coerce.date().nullable().optional(),
  ),
});

/**
 * The office correcting what a family typed — a misheard surname, a number
 * with a digit missing. The same fields the family filled in.
 */
export const updateLeadSchema = createLeadSchema;

export const listLeadsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(LEAD_STATUSES).optional(),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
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
  student: {
    firstName: string | null;
    middleName: string | null;
    lastName: string | null;
    dateOfBirth: string | null;
    bloodGroup: string | null;
    classLevel: { id: string; name: string } | null;
  };
  guardianName: string;
  relation: GuardianRelation;
  phone: string;
  email: string | null;
  address: string | null;
  fatherName: string | null;
  secondContact: {
    relation: GuardianRelation;
    name: string | null;
    phone: string | null;
    email: string | null;
  };
  status: LeadStatus;
  followUpNotes: string | null;
  /** The day the office means to ring them back, if it set one. */
  remindOn: string | null;
  lastContactedAt: string | null;
  convertedAt: string | null;
  createdAt: string;
}
