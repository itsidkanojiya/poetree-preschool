'use server';

import { isApiErrorBody } from '@poetree/shared';
import { API_BASE_URL } from '@/lib/api';

export interface EnquiryState {
  error?: string;
  received?: boolean;
  /** Kept so a refusal does not empty the boxes the family already filled. */
  values?: {
    parentName?: string;
    parentPhone?: string;
    parentEmail?: string;
    childName?: string;
    classLevelId?: string;
    childAgeMonths?: string;
  };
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
  const values = {
    parentName: String(formData.get('parentName') ?? '').trim(),
    parentPhone: String(formData.get('parentPhone') ?? '').trim(),
    parentEmail: String(formData.get('parentEmail') ?? '').trim(),
    childName: String(formData.get('childName') ?? '').trim(),
    classLevelId: String(formData.get('classLevelId') ?? '').trim(),
    childAgeMonths: String(formData.get('childAgeMonths') ?? '').trim(),
  };

  if (!values.parentName) return { values, error: 'Please tell us your name.' };
  if (!values.parentPhone) return { values, error: 'Please leave a number we can ring you on.' };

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
      return {
        values,
        error: isApiErrorBody(payload)
          ? payload.error.message
          : 'We could not send that. Please try again.',
      };
    }

    return { received: true };
  } catch {
    return { values, error: 'Cannot reach the school just now. Please try again in a moment.' };
  }
}
