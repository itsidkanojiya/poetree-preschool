'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { Field, FormError, Input, PasswordInput, SubmitButton } from '@/components/ui/form';
import { Notice } from '@/components/ui/layout';
import { completeResetAction, startResetAction, type ResetState } from './actions';

/**
 * Two steps in one form: say who you are, then type the code back with a new
 * password. Which step is showing is decided by whether a code has gone out,
 * so a refused second step never throws the family back to the first.
 */
export function ForgotPasswordForm() {
  const [state, formAction] = useActionState<ResetState, FormData>(
    async (prev, data) =>
      prev.started ? completeResetAction(prev, data) : startResetAction(prev, data),
    {},
  );

  if (state.done) {
    return (
      <Notice tone="success" title="Your password has been changed">
        <p>Sign in with the new one. Any other device that was signed in has been signed out.</p>
        <p className="mt-3">
          <Link href="/login" className="font-medium underline underline-offset-4">
            Go to sign in
          </Link>
        </p>
      </Notice>
    );
  }

  return (
    <form action={formAction} className="space-y-5">
      <FormError message={state.error} />

      {state.started ? (
        <>
          <Notice tone="info" title={`A code has gone to ${state.started.sentTo}`}>
            <p>
              {state.started.delivered
                ? 'It expires shortly. Check the spam folder if it is not there.'
                : 'No message is really sent on this server — the code is the fixed one.'}
            </p>
          </Notice>

          <Field label="The code" required>
            <Input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={8}
            />
          </Field>
          <Field
            label="New password"
            required
            hint="8 or more characters, with a letter and a number."
          >
            <PasswordInput name="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <Field label="New password again" required>
            <PasswordInput
              name="confirmPassword"
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
          <SubmitButton>Change my password</SubmitButton>
        </>
      ) : (
        <>
          <Field label="Phone number or email" required hint="Whichever you sign in with.">
            <Input
              name="identifier"
              required
              defaultValue={state.identifier}
              autoComplete="username"
            />
          </Field>

          {state.schoolCodes && state.schoolCodes.length > 0 ? (
            <Field label="School ID" required hint="That signs in at more than one school.">
              <Input
                name="schoolCode"
                required
                defaultValue={state.schoolCode}
                placeholder={state.schoolCodes.join(' or ')}
              />
            </Field>
          ) : null}

          <SubmitButton>Send me a code</SubmitButton>
        </>
      )}
    </form>
  );
}
