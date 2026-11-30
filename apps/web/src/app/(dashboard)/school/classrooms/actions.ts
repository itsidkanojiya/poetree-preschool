'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { AcademicYearSummary, ClassroomSummary } from '@poetree/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import type { DeleteState } from '@/components/ui/delete-button';

/**
 * Editing classrooms and academic years, making a year the current one, and
 * deleting an unused year. Ids arrive from the browser and go into API paths,
 * so each is held to the shape of an id first; the API decides the rest.
 */

export interface EditState {
  error?: string;
}

function text(formData: FormData, key: string): string | undefined {
  const value = String(formData.get(key) ?? '').trim();
  return value === '' ? undefined : value;
}

function backTo(params: Record<string, string>): never {
  redirect(`/school/classrooms?${new URLSearchParams(params).toString()}`);
}

function refresh(): void {
  revalidatePath('/school/classrooms');
  revalidatePath('/school/id-cards');
  revalidatePath('/school/timetable');
  revalidatePath('/school/students');
  revalidatePath('/school');
}

export async function updateClassroomAction(
  classroomId: string,
  _prev: EditState,
  formData: FormData,
): Promise<EditState> {
  if (!ID.test(classroomId)) return { error: 'Not a classroom.' };
  const capacity = text(formData, 'capacity');
  let saved: ClassroomSummary;
  try {
    saved = await apiFetch<ClassroomSummary>(`/classrooms/${classroomId}`, {
      method: 'PATCH',
      redirectOnAuthFailure: false,
      body: {
        classLevelId: text(formData, 'classLevelId'),
        section: text(formData, 'section'),
        // An emptied box is no limit, not "keep what it was".
        capacity: capacity === undefined ? null : Number(capacity),
        classTeacherId: text(formData, 'classTeacherId') ?? null,
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not save the classroom.') };
  }
  refresh();
  backTo({ done: 'class-saved', who: `${saved.classLevel.name} ${saved.section}` });
}

export async function updateAcademicYearAction(
  academicYearId: string,
  _prev: EditState,
  formData: FormData,
): Promise<EditState> {
  if (!ID.test(academicYearId)) return { error: 'Not an academic year.' };
  let saved: AcademicYearSummary;
  try {
    saved = await apiFetch<AcademicYearSummary>(`/academic-years/${academicYearId}`, {
      method: 'PATCH',
      redirectOnAuthFailure: false,
      body: {
        name: text(formData, 'name'),
        startDate: text(formData, 'startDate'),
        endDate: text(formData, 'endDate'),
      },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not save the academic year.') };
  }
  refresh();
  backTo({ done: 'year-saved', who: saved.name });
}

/** For the confirm dialog: the outcome comes back in the address, as a toast. */
export async function makeCurrentYearAction(academicYearId: string): Promise<void> {
  if (!ID.test(academicYearId)) backTo({ problem: 'Not an academic year.' });
  let outcome: Record<string, string>;
  try {
    const year = await apiFetch<AcademicYearSummary>(`/academic-years/${academicYearId}/current`, {
      method: 'POST',
      redirectOnAuthFailure: false,
    });
    outcome = { done: 'year-current', who: year.name };
  } catch (error) {
    outcome = { problem: errorMessage(error, 'Could not change the current year.').slice(0, 300) };
  }
  refresh();
  backTo(outcome);
}

export async function deleteAcademicYearAction(
  academicYearId: string,
  _prev: DeleteState,
): Promise<DeleteState> {
  if (!ID.test(academicYearId)) return { error: 'Not an academic year.' };
  try {
    await apiFetch(`/academic-years/${academicYearId}`, {
      method: 'DELETE',
      redirectOnAuthFailure: false,
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not delete the academic year.') };
  }
  refresh();
  return { done: true };
}
