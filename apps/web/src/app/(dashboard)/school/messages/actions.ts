'use server';

import { revalidatePath } from 'next/cache';
import { FAMILY_MESSAGE_KINDS, type FamilyMessageKind } from '@poetree/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export interface MessageState {
  error?: string;
  success?: string;
}

/**
 * A message to one child's family, from the office or the child's teacher.
 * The school checks again that the sender may write to this family.
 */
export async function sendFamilyMessageAction(
  studentId: string,
  _prev: MessageState,
  formData: FormData,
): Promise<MessageState> {
  if (!ID.test(studentId)) return { error: 'Not a child on the roll.' };
  const kind = String(formData.get('kind') ?? 'GENERAL');
  const body = String(formData.get('body') ?? '').trim();
  if (body.length < 2) return { error: 'Write the message first.' };

  try {
    await apiFetch('/family-messages', {
      method: 'POST',
      redirectOnAuthFailure: false,
      body: {
        studentId,
        kind: (FAMILY_MESSAGE_KINDS as readonly string[]).includes(kind)
          ? (kind as FamilyMessageKind)
          : 'GENERAL',
        body,
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not send the message.') };
  }

  revalidatePath('/school/messages');
  revalidatePath('/teacher/messages');
  return {
    success: 'Sent. The parents are told on their phone, and you will see when they read it.',
  };
}
