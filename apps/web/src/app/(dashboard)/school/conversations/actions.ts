'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export interface ChatState {
  error?: string;
  success?: string;
}

/** Both sides' pages refresh: the office's and the teacher's read-only view. */
function refreshChats() {
  revalidatePath('/school/conversations');
  revalidatePath('/teacher/conversations');
}

/** A reply in a chat. The API checks again that the sender may write in it. */
export async function sendChatMessageAction(
  chatId: string,
  _prev: ChatState,
  formData: FormData,
): Promise<ChatState> {
  if (!ID.test(chatId)) return { error: 'Not a chat here.' };
  const body = String(formData.get('body') ?? '').trim();
  if (body.length < 2) return { error: 'Write the message first.' };
  if (body.length > 1000) return { error: 'Keep it under 1000 characters.' };

  try {
    await apiFetch(`/chats/${chatId}/messages`, {
      method: 'POST',
      redirectOnAuthFailure: false,
      body: { body },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not send the message.') };
  }

  refreshChats();
  return { success: 'Sent.' };
}

/**
 * Removes a message from a chat. It stays in place, shown as removed. Only the
 * office gets this button; the API decides the rest.
 */
export async function removeChatMessageAction(
  messageId: string,
  formData: FormData,
): Promise<void> {
  void formData;
  if (!ID.test(messageId)) return;
  await apiFetch(`/chats/messages/${messageId}`, {
    method: 'DELETE',
    redirectOnAuthFailure: false,
  });
  refreshChats();
}
