'use server';

import { revalidatePath } from 'next/cache';
import type { LeadStatus } from '@poetree/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export interface LeadState {
  error?: string;
  success?: string;
}

/**
 * Where the office has got to with a family who left their number.
 *
 * Marking one CONVERTED is how the school counts what the QR code at the gate
 * actually brought in, so the Overview is stale afterwards too.
 */
export async function updateLeadStatusAction(
  leadId: string,
  _prev: LeadState,
  formData: FormData,
): Promise<LeadState> {
  const status = String(formData.get('status') ?? '').trim() as LeadStatus;
  const followUpNotes = String(formData.get('followUpNotes') ?? '').trim();

  if (!ID.test(leadId)) return { error: 'Not an enquiry.' };
  if (!status) return { error: 'Choose where you have got to with this family.' };

  try {
    await apiFetch(`/leads/${leadId}/status`, {
      method: 'PUT',
      redirectOnAuthFailure: false,
      body: { status, followUpNotes },
    });
  } catch (error) {
    return { error: errorMessage(error) };
  }

  revalidatePath('/school/leads');
  revalidatePath('/school');
  return { success: 'Saved.' };
}
