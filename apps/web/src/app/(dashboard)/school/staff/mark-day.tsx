'use client';

import { useActionState, useState } from 'react';
import type { StaffDay } from '@poetree/shared';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Select, Textarea } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { formatDate } from '@/lib/format';
import { markDayAction, type StaffState } from './actions';

/** The office's own word on a day: it outranks what the phone recorded. */
export function MarkDayButton({
  userId,
  name,
  day,
}: {
  userId: string;
  name: string;
  day: StaffDay;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<StaffState, FormData>(
    async (previous, formData) => {
      const next = await markDayAction(userId, day.date, previous, formData);
      if (next.success) setOpen(false);
      return next;
    },
    {},
  );
  const marked = day.officeNote !== null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Mark ${name} on ${formatDate(day.date)}`}
        className="inline-flex min-h-[36px] items-center rounded-full bg-white px-3 text-sm font-semibold text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-slate-50"
      >
        {marked ? 'Change' : 'Mark'}
      </button>
      <Toast message={state.success} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`${name}, ${formatDate(day.date)}`}
        description="Your mark replaces what the phone recorded for this day. They can see it, and the reason."
      >
        <KeptForm action={formAction} className="space-y-4">
          <FormError message={state.error} />
          <Field label="They were">
            <Select
              name="mark"
              defaultValue={
                marked && ['PRESENT', 'HALF_DAY', 'ABSENT'].includes(day.status)
                  ? day.status
                  : 'PRESENT'
              }
            >
              <option value="PRESENT">Present</option>
              <option value="HALF_DAY">Here half the day</option>
              <option value="ABSENT">Absent</option>
              {marked && <option value="">Take my mark off</option>}
            </Select>
          </Field>
          <Field label="Reason" hint="Such as: phone was flat, checked in at the desk.">
            <Textarea name="note" rows={2} maxLength={300} defaultValue={day.officeNote ?? ''} />
          </Field>
          <PendingButton pending={pending} pendingLabel="Saving…">
            Save
          </PendingButton>
        </KeptForm>
      </Dialog>
    </>
  );
}
