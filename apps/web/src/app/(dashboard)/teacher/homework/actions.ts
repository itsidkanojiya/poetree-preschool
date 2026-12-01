'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { HOMEWORK_MAX_FILES, type HomeworkSummary, type SubmissionStatus } from '@poetree/shared';
import { API_BASE_URL, apiFetch, errorMessage } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/auth-cookies';
import { ID } from '@/lib/document-proxy';
import type { DeleteState } from '@/components/ui/delete-button';

export interface HomeworkState {
  error?: string;
  success?: string;
}

/**
 * Uploads one worksheet and returns its id.
 *
 * Same two-step shape as a student document: POST /files owns the sniffing,
 * the size caps and where the bytes land, and doing it here rather than in the
 * browser keeps the access token in its httpOnly cookie.
 */
async function uploadWorksheet(file: File): Promise<string> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  const upload = new FormData();
  upload.append('file', file);

  const response = await fetch(`${API_BASE_URL}/files`, {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: upload,
    cache: 'no-store',
  });

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: { message?: string } }).error.message ?? 'Upload failed')
        : 'Upload failed';
    throw new Error(message);
  }

  return (data as { id: string }).id;
}

/** Homework is set by teachers and by the school office: both lists refresh. */
function refresh(): void {
  revalidatePath('/teacher/homework');
  revalidatePath('/school/homework');
}

/** Where a form came from; only ever one of the two homework pages. */
const pageOf = (base: string) =>
  base === '/school/homework' ? '/school/homework' : '/teacher/homework';

/**
 * One picture or page, sent on its own as soon as it is chosen.
 *
 * Fifteen photographs in one form would pass the size a single request may
 * carry; one at a time, each is small, and a file the school refuses is said
 * so beside it instead of failing the whole homework.
 */
export async function uploadHomeworkFileAction(
  formData: FormData,
): Promise<{ id?: string; error?: string }> {
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'No file was sent.' };
  try {
    return { id: await uploadWorksheet(file) };
  } catch (error) {
    return { error: errorMessage(error, 'Could not upload the file.') };
  }
}

/** The ids the form holds: already uploaded, checked to be ids, no more than allowed. */
function fileIdsOf(formData: FormData): string[] | { error: string } {
  const ids = [...new Set(formData.getAll('fileIds').map(String))].filter((id) => ID.test(id));
  if (ids.length > HOMEWORK_MAX_FILES) {
    return { error: `Homework can carry up to ${HOMEWORK_MAX_FILES} pictures or pages.` };
  }
  return ids;
}

export async function updateHomeworkAction(
  homeworkId: string,
  base: string,
  _prev: HomeworkState,
  formData: FormData,
): Promise<HomeworkState> {
  if (!ID.test(homeworkId)) return { error: 'Not a piece of homework.' };
  const title = String(formData.get('title') ?? '').trim();
  if (title.length < 2) return { error: 'Give the homework a title.' };
  const fileIds = fileIdsOf(formData);
  if (!Array.isArray(fileIds)) return fileIds;

  let saved: HomeworkSummary;
  try {
    saved = await apiFetch<HomeworkSummary>(`/homework/${homeworkId}`, {
      method: 'PATCH',
      redirectOnAuthFailure: false,
      body: {
        title,
        description: String(formData.get('description') ?? '').trim(),
        dueDate: String(formData.get('dueDate') ?? ''),
        allowsSubmission: formData.get('allowsSubmission') === 'on',
        // The whole set: what was kept and what was added.
        fileIds,
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not save the homework.') };
  }

  refresh();
  redirect(`${pageOf(base)}?open=${saved.id}&saved=1`);
}

/** Homework set by mistake. Refused by the school once a child has sent work in. */
export async function deleteHomeworkAction(
  homeworkId: string,
  base: string,
  _prev: DeleteState,
): Promise<DeleteState> {
  if (!ID.test(homeworkId)) return { error: 'Not a piece of homework.' };
  try {
    await apiFetch(`/homework/${homeworkId}`, { method: 'DELETE', redirectOnAuthFailure: false });
  } catch (error) {
    return { error: errorMessage(error, 'Could not delete the homework.') };
  }
  refresh();
  redirect(`${pageOf(base)}?deleted=1`);
}

export async function createHomeworkAction(
  _prev: HomeworkState,
  formData: FormData,
): Promise<HomeworkState> {
  const classroomId = String(formData.get('classroomId') ?? '');
  const title = String(formData.get('title') ?? '').trim();
  const publish = formData.get('publish') === 'on';

  if (!classroomId) return { error: 'Choose a class.' };
  if (title.length < 2) return { error: 'Give the homework a title.' };

  // The pictures and pages were uploaded as they were chosen, before the
  // homework exists — so a rejected file costs nothing, and the form only
  // carries their ids.
  const fileIds = fileIdsOf(formData);
  if (!Array.isArray(fileIds)) return fileIds;

  try {
    await apiFetch('/homework', {
      method: 'POST',
      redirectOnAuthFailure: false,
      body: {
        classroomId,
        title,
        description: String(formData.get('description') ?? '').trim() || undefined,
        dueDate: String(formData.get('dueDate') ?? ''),
        allowsSubmission: formData.get('allowsSubmission') === 'on',
        // Homework that is an activity closes itself when the child plays it.
        learningActivityId: String(formData.get('learningActivityId') ?? '').trim() || null,
        publish,
        fileIds: fileIds.length > 0 ? fileIds : undefined,
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not save the homework.') };
  }

  refresh();

  // Publishing is what creates a row per child, so the wording distinguishes the
  // two states rather than saying "saved" for both.
  return {
    success: publish
      ? 'Published. Every child in the class now has it.'
      : 'Saved as a draft. The class cannot see it yet.',
  };
}

export async function publishHomeworkAction(homeworkId: string): Promise<void> {
  await apiFetch(`/homework/${homeworkId}/publish`, { method: 'POST' });
  refresh();
}

export async function reviewSubmissionAction(
  submissionId: string,
  status: SubmissionStatus,
): Promise<void> {
  await apiFetch(`/homework/submissions/${submissionId}`, {
    method: 'PATCH',
    body: { status },
  });
  refresh();
}
