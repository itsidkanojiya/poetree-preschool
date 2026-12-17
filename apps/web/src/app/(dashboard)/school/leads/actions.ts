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
  const remindOn = String(formData.get('remindOn') ?? '').trim();

  if (!ID.test(leadId)) return { error: 'Not an enquiry.' };
  if (!status) return { error: 'Choose where you have got to with this family.' };

  try {
    await apiFetch(`/leads/${leadId}/status`, {
      method: 'PUT',
      redirectOnAuthFailure: false,
      body: { status, followUpNotes, remindOn },
    });
  } catch (error) {
    return { error: errorMessage(error) };
  }

  revalidatePath('/school/leads');
  revalidatePath('/school');
  return { success: 'Saved.' };
}

/** An enquiry, for good. */
export async function deleteLeadAction(
  leadId: string,
  _prev: LeadState,
  _formData: FormData,
): Promise<LeadState & { done?: boolean }> {
  if (!ID.test(leadId)) return { error: 'Not an enquiry.' };
  try {
    await apiFetch(`/leads/${leadId}`, { method: 'DELETE', redirectOnAuthFailure: false });
  } catch (error) {
    return { error: errorMessage(error) };
  }
  revalidatePath('/school/leads');
  revalidatePath('/school');
  return { done: true };
}
