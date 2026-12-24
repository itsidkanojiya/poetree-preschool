'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { NoticeSummary } from '@poetree/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export interface NoticeState {
  error?: string;
  success?: string;
}

export async function createNoticeAction(
  _prev: NoticeState,
  formData: FormData,
): Promise<NoticeState> {
  const title = String(formData.get('title') ?? '').trim();
  const body = String(formData.get('body') ?? '').trim();
  const audience = String(formData.get('audience') ?? 'ALL');
  const classroomIds = formData.getAll('classroomIds').map(String).filter(Boolean);

  if (title.length < 2) return { error: 'Give the announcement a title.' };
  if (body.length < 2) return { error: 'Write the announcement.' };
  if (audience === 'CLASSROOMS' && classroomIds.length === 0) {
    return { error: 'Choose at least one class for a class-specific announcement.' };
  }

  const expiresAt = String(formData.get('expiresAt') ?? '').trim();

  try {
    await apiFetch('/notices', {
      method: 'POST',
      redirectOnAuthFailure: false,
      body: {
        title,
        body,
        type: String(formData.get('type') ?? 'GENERAL'),
        audience,
        classroomIds: audience === 'CLASSROOMS' ? classroomIds : undefined,
        pinned: formData.get('pinned') === 'on',
        expiresAt: expiresAt || null,
        publish: formData.get('publish') === 'on',
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not publish the announcement.') };
  }

  revalidatePath('/school/notices');

  return {
    success:
      formData.get('publish') === 'on'
        ? 'Published. Everyone in the audience can see it now.'
        : 'Saved as a draft. Nobody can see it yet.',
  };
}

/** Pin or unpin: the row moves, so the outcome comes back in the address, as a toast. */
export async function pinNoticeAction(noticeId: string, pinned: boolean): Promise<void> {
  let outcome: Record<string, string>;
  if (!ID.test(noticeId)) {
    outcome = { problem: 'Not an announcement.' };
  } else {
    try {
      const notice = await apiFetch<NoticeSummary>(`/notices/${noticeId}/pin`, {
        method: 'PUT',
        redirectOnAuthFailure: false,
        body: { pinned },
      });
      outcome = { done: pinned ? 'pinned' : 'unpinned', who: notice.title };
    } catch (error) {
      const fallback = `Could not ${pinned ? 'pin' : 'unpin'} the announcement.`;
      outcome = { problem: errorMessage(error, fallback).slice(0, 300) };
    }
  }
  revalidatePath('/school/notices');
  redirect(`/school/notices?${new URLSearchParams(outcome).toString()}`);
}
