'use server';

import { isApiErrorBody, type PasswordResetStarted } from '@poetree/shared';
import { API_BASE_URL } from '@/lib/api';

export interface ResetState {
  error?: string;
  /** Kept so a refusal does not empty the box they already filled. */
  identifier?: string;
  schoolCode?: string;
  /** The schools this identifier signs in at, when it is more than one. */
  schoolCodes?: string[];
  /** Set once a code has gone out: the form moves to its second step. */
  started?: PasswordResetStarted;
  done?: boolean;
}

async function post(path: string, body: unknown): Promise<{ ok: boolean; payload: unknown }> {
  const response = await fetch(`${API_BASE_URL}/public/password-reset/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  return { ok: response.ok, payload: await response.json().catch(() => null) };
}

const messageOf = (payload: unknown, fallback: string) =>
  isApiErrorBody(payload) ? payload.error.message : fallback;

/** Step one: say who you are, and a code goes to the address on the account. */
export async function startResetAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const identifier = String(formData.get('identifier') ?? '').trim();
  const schoolCode = String(formData.get('schoolCode') ?? '').trim();

  if (!identifier) {
    return { error: 'Enter the phone number or email address you sign in with.' };
  }

  try {
    const { ok, payload } = await post('start', {
      identifier,
      ...(schoolCode ? { schoolCode } : {}),
    });

    if (!ok) {
      const codes =
        isApiErrorBody(payload) &&
        (payload.error.details as { schoolCodes?: unknown })?.schoolCodes;
      return {
        identifier,
        schoolCode,
        error: messageOf(payload, 'Could not send a code. Please try again.'),
        ...(Array.isArray(codes) && codes.length > 0 ? { schoolCodes: codes.map(String) } : {}),
      };
    }

    return { identifier, schoolCode, started: payload as PasswordResetStarted };
  } catch {
    return { identifier, schoolCode, error: 'Cannot reach the server. Try again in a moment.' };
  }
}

/** Step two: the code, and the new password with it. */
export async function completeResetAction(
  prev: ResetState,
  formData: FormData,
): Promise<ResetState> {
  const code = String(formData.get('code') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirmPassword') ?? '');

  if (password !== confirmPassword) {
    return { ...prev, error: 'The two passwords do not match.' };
  }

  try {
    const { ok, payload } = await post('complete', {
      identifier: prev.identifier,
      ...(prev.schoolCode ? { schoolCode: prev.schoolCode } : {}),
      challengeId: prev.started?.challengeId,
      code,
      password,
      confirmPassword,
    });

    if (!ok) {
      return { ...prev, error: messageOf(payload, 'That did not work. Ask for a new code.') };
    }
    return { done: true };
  } catch {
    return { ...prev, error: 'Cannot reach the server. Try again in a moment.' };
  }
}
