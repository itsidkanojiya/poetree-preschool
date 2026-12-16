'use server';

import { isApiErrorBody } from '@poetree/shared';
import { API_BASE_URL } from '@/lib/api';

/** Every box on the form, so a refusal does not empty what was already typed. */
const FIELDS = [
  'studentFirstName',
  'studentMiddleName',
  'studentLastName',
  'studentDateOfBirth',
  'bloodGroup',
  'classLevelId',
  'guardianName',
  'relation',
  'phone',
  'email',
  'address',
  'fatherName',
  'secondContactRelation',
  'motherName',
  'motherPhone',
  'motherEmail',
] as const;

export type EnquiryValues = Partial<Record<(typeof FIELDS)[number], string>>;

export interface EnquiryState {
  error?: string;
  received?: boolean;
  values?: EnquiryValues;
}

/**
 * A family's enquiry from the QR code on the school's gate.
 *
 * Posted to the public API, which needs no token — the family has no account
 * and will not have one until the office admits them.
 */
export async function submitEnquiryAction(
  code: string,
  _prev: EnquiryState,
  formData: FormData,
): Promise<EnquiryState> {
  const values: EnquiryValues = {};
  for (const field of FIELDS) {
    values[field] = String(formData.get(field) ?? '').trim();
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/public/schools/${encodeURIComponent(code)}/leads`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
        cache: 'no-store',
      },
    );

    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      // The API answers a bad form with a path per field. One sentence naming
      // the box beats "Some fields need attention" over a form this long.
      const detail =
        isApiErrorBody(payload) && Array.isArray(payload.error.details)
          ? (payload.error.details as Array<{ path?: unknown; message?: unknown }>)[0]
          : undefined;

      return {
        values,
        error: detail?.message
          ? `${String(detail.message)}${detail.path ? ` (${String(detail.path)})` : ''}`
          : isApiErrorBody(payload)
            ? payload.error.message
            : 'We could not send that. Please try again.',
      };
    }

    return { received: true };
  } catch {
    return { values, error: 'Cannot reach the school just now. Please try again in a moment.' };
  }
}
