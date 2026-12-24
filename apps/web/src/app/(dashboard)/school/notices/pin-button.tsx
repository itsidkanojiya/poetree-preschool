'use client';

import { useFormStatus } from 'react-dom';

/** Pin, or Unpin when it is already at the top. Sits in a form of its own. */
export function PinButton({ pinned, title }: { pinned: boolean; title: string }) {
  const { pending } = useFormStatus();
  const label = pinned ? 'Unpin' : 'Pin';

  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={`${label} “${title}”`}
      className="rounded-lg px-2.5 py-1 text-xs font-medium text-navy-800 ring-1 ring-inset ring-navy-200 transition-colors hover:bg-navy-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-600 disabled:opacity-60"
    >
      {pending ? 'Saving…' : label}
    </button>
  );
}
