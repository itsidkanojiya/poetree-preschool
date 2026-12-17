'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { LEAD_STATUSES, type LeadSummary } from '@poetree/shared';
import { Input, Select, Textarea } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { updateLeadStatusAction, type LeadState } from './actions';

const LABELS: Record<string, string> = {
  INQUIRED: 'Nobody has rung them yet',
  CONTACTED: 'Rung them',
  INTERESTED: 'Interested',
  READY_TO_ADMIT: 'Ready to admit',
  CONVERTED: 'Joined the school',
  REJECTED: 'Not coming',
};

/**
 * One family's row: where the office has got to, what was said, and the way
 * through to admitting them.
 *
 * Admitting opens the ordinary Add-student form. Nothing here creates a child
 * or an account — that form does, the way it always has, so a family admitted
 * from an enquiry is no different from one admitted at the counter. The name
 * and number are on the card above it to copy from.
 */
export function FollowUp({ lead }: { lead: LeadSummary }) {
  const [state, formAction, isPending] = useActionState<LeadState, FormData>(
    updateLeadStatusAction.bind(null, lead.id),
    {},
  );

  return (
    <KeptForm action={formAction} className="space-y-3">
      <Select name="status" defaultValue={lead.status} aria-label="Where you have got to">
        {LEAD_STATUSES.map((status) => (
          <option key={status} value={status}>
            {LABELS[status]}
          </option>
        ))}
      </Select>

      <Textarea
        name="followUpNotes"
        rows={2}
        maxLength={500}
        placeholder="What was said when you rang."
        defaultValue={lead.followUpNotes ?? ''}
        aria-label="Notes"
      />

      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-500">Ring them back on</span>
        <Input
          type="date"
          name="remindOn"
          defaultValue={lead.remindOn ?? ''}
          aria-label="Ring them back on"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <PendingButton pending={isPending}>Save</PendingButton>
        <Link
          href={`/school/students/new?from=${lead.id}`}
          className="text-sm font-medium text-navy-700 underline underline-offset-4 hover:text-navy-900"
        >
          Admit this family
        </Link>
        {state.error ? <span className="text-xs text-rose-600">{state.error}</span> : null}
        {state.success ? <span className="text-xs text-leaf-700">{state.success}</span> : null}
      </div>
    </KeptForm>
  );
}
