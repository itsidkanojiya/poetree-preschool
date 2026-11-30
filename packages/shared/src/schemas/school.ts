import { z } from 'zod';
import {
  ID_CARD_LAYOUT_CODES,
  ID_CARD_ORIENTATIONS,
  ADMISSION_NO_MODES,
  type IdCardOrientation,
  type AdmissionNoMode,
  ID_CARD_SIZE_CODES,
  SCHOOL_STATUSES,
  type IdCardLayout,
  type IdCardSize,
} from '../enums.js';
import {
  emailSchema,
  hexColorSchema,
  idSchema,
  nameSchema,
  paginationQuerySchema,
  passwordSchema,
  phoneSchema,
  schoolCodeSchema,
  urlSchema,
} from './common.js';

export const createSchoolSchema = z.object({
  name: nameSchema,
  /**
   * Immutable once created — it becomes the Android application id in Phase 2.
   *
   * Optional on the way in: left out, the API generates one from the name (and
   * from the organisation's code, for a branch). Typing it remains possible
   * because this ends up on the Play Store, and the publisher may want the
   * final say on what it is called.
   */
  code: schoolCodeSchema.optional(),
  /**
   * The group this school is a branch of, if it is one. Null for an
   * independent school, which is most of them.
   */
  organisationId: idSchema.nullable().optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  addressLine1: z.string().trim().max(200).optional(),
  addressLine2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  principalName: z.string().trim().max(120).optional(),
  logoUrl: urlSchema.optional(),
  primaryColor: hexColorSchema.optional(),
});
export type CreateSchoolInput = z.infer<typeof createSchoolSchema>;

/** `code` is deliberately absent — changing it would orphan the future app build. */
export const updateSchoolSchema = createSchoolSchema.omit({ code: true }).partial();
export type UpdateSchoolInput = z.infer<typeof updateSchoolSchema>;

/**
 * Deleting a school for good. The School ID is typed back as the
 * confirmation, and checked by the API, not only by the form.
 */
export const deleteSchoolSchema = z.object({
  confirmCode: z.string().trim().min(1).max(60),
});
export type DeleteSchoolInput = z.infer<typeof deleteSchoolSchema>;

/** What deleting a school took with it. */
export interface SchoolDeletedResponse {
  name: string;
  code: string;
  students: number;
  accounts: number;
  files: number;
}

/**
 * How long this school's access lasts.
 *
 * Null means no end date — they stay on until somebody sets one. A date in the
 * past locks them out immediately, which is the fastest way to stop a school
 * that has not paid without suspending them by hand.
 */
export const setSchoolValiditySchema = z.object({ validUntil: z.coerce.date().nullable() });
export type SetSchoolValidityInput = z.infer<typeof setSchoolValiditySchema>;

/**
 * What a school may change about itself.
 *
 * `updateSchoolSchema` is the publisher's form. This is the school's own, and
 * the difference is the point: no `code` (the mobile build is keyed on it and
 * changing it would orphan every installed app), no `status`, no `validUntil` —
 * a school cannot grant itself another year.
 *
 * Everything left is what the school prints on things: the name and address on
 * a letterhead, the logo on an ID card, and the card settings themselves.
 */
export const updateSchoolProfileSchema = z.object({
  name: nameSchema.optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  addressLine1: z.string().trim().max(200).optional(),
  addressLine2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  principalName: z.string().trim().max(120).optional(),
  primaryColor: hexColorSchema.optional(),

  idCardSize: z.enum(ID_CARD_SIZE_CODES).optional(),
  idCardLayout: z.enum(ID_CARD_LAYOUT_CODES).optional(),
  idCardShowBloodGroup: z.boolean().optional(),
  idCardShowGuardianPhone: z.boolean().optional(),
  idCardShowAddress: z.boolean().optional(),
  idCardShowDateOfBirth: z.boolean().optional(),
  idCardOrientation: z.enum(ID_CARD_ORIENTATIONS).optional(),
  idCardShowAdmissionNo: z.boolean().optional(),
  idCardShowGrNo: z.boolean().optional(),
  idCardShowSignature: z.boolean().optional(),
  admissionNoMode: z.enum(ADMISSION_NO_MODES).optional(),
  birthdayWishesEnabled: z.boolean().optional(),
});
export type UpdateSchoolProfileInput = z.infer<typeof updateSchoolProfileSchema>;

/** The school as it sees itself, including what it prints. */
export interface SchoolProfile {
  id: string;
  name: string;
  /** Shown but never editable here — the app build depends on it. */
  code: string;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  principalName: string | null;
  primaryColor: string | null;
  logoUrl: string | null;
  /** The principal's signature, printed on report cards and certificates. */
  principalSignatureUrl: string | null;

  idCardSize: IdCardSize;
  idCardLayout: IdCardLayout;
  idCardShowBloodGroup: boolean;
  idCardShowGuardianPhone: boolean;
  idCardShowAddress: boolean;
  idCardShowDateOfBirth: boolean;
  idCardOrientation: IdCardOrientation;
  idCardShowAdmissionNo: boolean;
  idCardShowGrNo: boolean;
  /** The principal's uploaded signature, on the card and in the app. */
  idCardShowSignature: boolean;
  admissionNoMode: AdmissionNoMode;
  /** A message to a child's parents on their birthday. */
  birthdayWishesEnabled: boolean;
}

/** Null clears it. */
export const setSchoolLogoSchema = z.object({ fileId: idSchema.nullable() });
export type SetSchoolLogoInput = z.infer<typeof setSchoolLogoSchema>;

export const listSchoolsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(SCHOOL_STATUSES).optional(),
});
export type ListSchoolsQuery = z.infer<typeof listSchoolsQuerySchema>;

export const createSchoolAdminSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema.optional(),
  password: passwordSchema,
});
export type CreateSchoolAdminInput = z.infer<typeof createSchoolAdminSchema>;

export const assignSubscriptionSchema = z
  .object({
    planId: idSchema,
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date(),
  })
  .refine((v) => !v.startsAt || v.expiresAt > v.startsAt, {
    message: 'Expiry must be after the start date',
    path: ['expiresAt'],
  });
export type AssignSubscriptionInput = z.infer<typeof assignSubscriptionSchema>;

export const suspendSchoolSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason — it is written to the audit log').max(500),
});
export type SuspendSchoolInput = z.infer<typeof suspendSchoolSchema>;

export const reactivateSchoolSchema = z.object({
  note: z.string().trim().max(500).optional(),
  /** Optionally extend the plan while reactivating. */
  expiresAt: z.coerce.date().optional(),
});
export type ReactivateSchoolInput = z.infer<typeof reactivateSchoolSchema>;

/**
 * One of a school's own administrators, as the publisher sees them.
 *
 * The portal could create these and never look at them: a support call about
 * "our login stopped working" had no screen to answer it from, and the Users
 * tile said 1 without saying who.
 */
export interface SchoolAdminSummary {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  /** Null until they have signed in once — which is the useful part. */
  lastLoginAt: string | null;
  createdAt: string;
}

export interface SchoolSummary {
  id: string;
  name: string;
  code: string;
  city: string | null;
  status: (typeof SCHOOL_STATUSES)[number];
  logoUrl: string | null;
  primaryColor: string | null;
  planName: string | null;
  expiresAt: string | null;
  /** The school's own end date, which is what actually gates them. */
  validUntil: string | null;
  counts: {
    users: number;
    teachers: number;
    students: number;
  };
  createdAt: string;
}
