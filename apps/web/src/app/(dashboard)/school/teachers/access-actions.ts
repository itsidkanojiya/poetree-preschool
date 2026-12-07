'use server';

import { revalidatePath } from 'next/cache';
import { OFFICE_MODULES, type OfficeModule } from '@poetree/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export interface AccessState {
  error?: string;
  success?: string;
}

/**
 * The office modules a teacher may open, as the switches were left: every
 * module ticked is on, every other one off.
 */
export async function setOfficeModulesAction(
  userId: string,
  name: string,
  _prev: AccessState,
  formData: FormData,
): Promise<AccessState> {
  if (!ID.test(userId)) return { error: 'Not a teacher here.' };
  const ticked = formData.getAll('module').map(String);
  const modules = OFFICE_MODULES.filter((module): module is OfficeModule =>
    ticked.includes(module),
  );

  try {
    await apiFetch(`/teachers/${userId}/office-modules`, {
      method: 'PUT',
      redirectOnAuthFailure: false,
      body: { modules },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not save what they can open.') };
  }

  revalidatePath('/school/teachers');
  return {
    success:
      modules.length === 0
        ? `${name} works only with their own classes now.`
        : `Saved. ${name} sees ${modules.length === 1 ? 'it' : 'them'} the next time a page opens.`,
  };
}
