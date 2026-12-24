import { z } from 'zod';
import {
  CERTIFICATE_CATEGORIES,
  CERTIFICATE_DESIGNS,
  CERTIFICATE_FIELDS,
  CERTIFICATE_RESULTS,
  PICTURE_CERTIFICATE_DESIGNS,
  type CertificateCategory,
  type CertificateDesign,
  type CertificateField,
  type CertificateResult,
  type PictureCertificateDesign,
} from '../enums.js';
import { idSchema } from './common.js';

/**
 * Certificates the school awards — "Star of the Month", "Sports Day winner".
 *
 * One certificate, many children: the office writes it once, ticks the
 * children, and each gets their own numbered copy when it is issued. A draft is
 * invisible to families.
 */

/** Printed after "For actively participating in the", on two lines at most. */
export const CERTIFICATE_ACTIVITY_MAX = 160;

export function isPictureCertificate(
  design: CertificateDesign,
): design is PictureCertificateDesign {
  return (PICTURE_CERTIFICATE_DESIGNS as readonly string[]).includes(design);
}

/** The title and the line about it, read on as one: "Sports Day 2026 and has…". */
export function certificateActivity(certificate: { title: string; body: string }): string {
  return `${certificate.title} ${certificate.body}`.replace(/\s+/g, ' ').trim();
}

const blankFieldsSchema = z
  .array(z.enum(CERTIFICATE_FIELDS))
  .transform((fields) => CERTIFICATE_FIELDS.filter((field) => fields.includes(field)));

export const createCertificateSchema = z.object({
  title: z.string().trim().min(2, 'Give the certificate a title').max(120),
  /** The line under the child's name. */
  body: z.string().trim().max(400).default(''),
  design: z.enum(CERTIFICATE_DESIGNS).default('CLASSIC'),
  category: z.enum(CERTIFICATE_CATEGORIES).default('ACHIEVEMENT'),
  issuedOn: z.coerce.date(),
  /** Picture designs only: lines left empty, to be written by hand. */
  blankFields: blankFieldsSchema.default([]),
  studentIds: z.array(idSchema).max(500).default([]),
});
export type CreateCertificateInput = z.infer<typeof createCertificateSchema>;

export const updateCertificateSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  body: z.string().trim().max(400).optional(),
  design: z.enum(CERTIFICATE_DESIGNS).optional(),
  category: z.enum(CERTIFICATE_CATEGORIES).optional(),
  issuedOn: z.coerce.date().optional(),
  blankFields: blankFieldsSchema.optional(),
});
export type UpdateCertificateInput = z.infer<typeof updateCertificateSchema>;

export const setCertificateRecipientsSchema = z.object({
  studentIds: z.array(idSchema).max(500),
  /** What each child is ticked for, by student. A child not named keeps theirs. */
  results: z.record(idSchema, z.enum(CERTIFICATE_RESULTS).nullable()).default({}),
});
export type SetCertificateRecipientsInput = z.infer<typeof setCertificateRecipientsSchema>;

/** Points a signature at an uploaded picture. Null takes it off. */
export const setSignatureSchema = z.object({ fileId: idSchema.nullable() });
export type SetSignatureInput = z.infer<typeof setSignatureSchema>;

export interface CertificateSummary {
  id: string;
  title: string;
  body: string;
  design: CertificateDesign;
  category: CertificateCategory;
  issuedOn: string;
  blankFields: CertificateField[];
  issuedAt: string | null;
  status: 'DRAFT' | 'ISSUED';
  recipientCount: number;
  createdAt: string;
}

export interface CertificateRecipient {
  awardId: string;
  studentId: string;
  fullName: string;
  classroomLabel: string | null;
  result: CertificateResult | null;
  number: string | null;
  revokedAt: string | null;
}

export interface CertificateDetail extends CertificateSummary {
  recipients: CertificateRecipient[];
}

/** A certificate as the family sees it in the app. */
export interface ChildCertificate {
  awardId: string;
  title: string;
  body: string;
  design: CertificateDesign;
  category: CertificateCategory;
  issuedOn: string;
  number: string | null;
}
