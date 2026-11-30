import { z } from 'zod';
import { idSchema } from './common.js';

/* -------------------------------------------------------------------------- */
/* Issued ID cards                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Where an issued card stands. Only an ACTIVE card is printed with its number;
 * REPLACED means another card was issued in its place.
 */
export const ID_CARD_STATUSES = ['ACTIVE', 'LOST', 'CANCELLED', 'REPLACED'] as const;
export type IdCardStatus = (typeof ID_CARD_STATUSES)[number];

/** Cards for these children; a child who already holds an active card is skipped. */
export const issueIdCardsSchema = z.object({
  studentIds: z.array(idSchema).min(1).max(300),
  /** Defaults to the end of the child's academic year. */
  validUntil: z.coerce.date().optional(),
});
export type IssueIdCardsInput = z.infer<typeof issueIdCardsSchema>;

/** The date and note; or an active card marked lost or cancelled. */
export const updateIdCardSchema = z.object({
  validUntil: z.coerce.date().optional(),
  note: z.string().trim().max(200).nullable().optional(),
  status: z.enum(['LOST', 'CANCELLED']).optional(),
});
export type UpdateIdCardInput = z.infer<typeof updateIdCardSchema>;

export interface IdCardRecord {
  id: string;
  studentId: string;
  cardNo: string;
  issuedOn: string;
  validUntil: string;
  status: IdCardStatus;
  note: string | null;
  /** The number of the card this one replaced. */
  replacesCardNo: string | null;
  issuedBy: string | null;
}

export interface IssueIdCardsResponse {
  issued: IdCardRecord[];
  /** Children who already held an active card. */
  skipped: number;
}

/** A class on the ID cards page: each child with their latest card, if any. */
export interface ClassIdCards {
  classroom: { id: string; label: string; academicYear: string };
  children: Array<{
    studentId: string;
    name: string;
    admissionNo: string;
    photoUrl: string | null;
    card: IdCardRecord | null;
  }>;
}
