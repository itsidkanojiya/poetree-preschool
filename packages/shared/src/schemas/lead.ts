import { z } from 'zod';
import { LEAD_STATUSES } from '../enums.js';

export const createLeadSchema = z.object({
  parentName: z.string().min(1).max(120).trim(),
  parentPhone: z.string().regex(/^\d{10,20}$/, 'Phone must be 10-20 digits'),
  parentEmail: z.string().email().optional().or(z.literal('')).nullable(),
  childName: z.string().max(120).optional().or(z.literal('')).nullable(),
  classLevelInterest: z.string().optional().or(z.literal('')).nullable(),
  childAgeMonths: z.number().int().min(0).max(240).optional().nullable(),
});

export const updateLeadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  followUpNotes: z.string().max(500).optional().or(z.literal('')).nullable(),
});

export const listLeadsQuerySchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadStatusInput = z.infer<typeof updateLeadStatusSchema>;
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export interface Lead {
  id: string;
  schoolId: string;
  parentName: string;
  parentPhone: string;
  parentEmail?: string | null;
  childName?: string | null;
  classLevelInterest?: string | null;
  childAgeMonths?: number | null;
  status: string; // LeadStatus
  followUpNotes?: string | null;
  lastContactedAt?: Date | null;
  convertedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LeadDetail extends Lead {
  convertedToRegistration?: {
    id: string;
    guardianName: string;
    phone: string;
    status: string;
  } | null;
}
