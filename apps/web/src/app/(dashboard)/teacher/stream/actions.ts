'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import type { DeleteState } from '@/components/ui/delete-button';

export interface StreamState {
  error?: string;
  success?: string;
}

/** Teachers and the school office both write to the stream: both pages refresh. */
function refresh(): void {
  revalidatePath('/teacher/stream');
  revalidatePath('/school/stream');
}

export async function createPostAction(
  _prev: StreamState,
  formData: FormData,
): Promise<StreamState> {
  const classroomId = String(formData.get('classroomId') ?? '');
  const title = String(formData.get('title') ?? '').trim();

  if (!classroomId) return { error: 'Choose a class.' };
  if (title.length < 2) return { error: 'Give the post a title.' };

  try {
    await apiFetch('/classroom-posts', {
      method: 'POST',
      redirectOnAuthFailure: false,
      body: {
        classroomId,
        type: String(formData.get('type') ?? 'ANNOUNCEMENT'),
        title,
        body: String(formData.get('body') ?? '').trim() || undefined,
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not post to the class.') };
  }

  refresh();
  return { success: 'Posted. Parents of this class can see it now.' };
}

/** A post made by mistake, taken off the stream. */
export async function deletePostAction(postId: string, _prev: DeleteState): Promise<DeleteState> {
  if (!ID.test(postId)) return { error: 'Not a post.' };
  try {
    await apiFetch(`/classroom-posts/${postId}`, {
      method: 'DELETE',
      redirectOnAuthFailure: false,
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not delete the post.') };
  }
  refresh();
  return { done: true };
}
