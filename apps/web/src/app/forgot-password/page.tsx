import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgotPasswordForm } from './forgot-password-form';

export const metadata: Metadata = {
  title: 'Forgotten your password · Poetree',
  robots: { index: false, follow: false },
};

/**
 * Setting a new password without the office.
 *
 * Public: somebody who cannot sign in cannot be asked to sign in first. The
 * code goes to the address already on the account, so this page never has to
 * be told where to send it.
 */
export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto w-full max-w-md px-5 py-12 sm:py-16">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-navy-950">
          Forgotten your password
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
          We will send a code to the email address on your account. If there is none, the school
          office can set a new password for you.
        </p>
      </header>

      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-navy-950/10 sm:p-8">
        <ForgotPasswordForm />
      </div>

      <p className="mt-6 text-center text-sm text-slate-500">
        <Link href="/login" className="font-medium underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </main>
  );
}
