'use client';

import { useActionState, useState } from 'react';
import {
  FAMILY_MESSAGE_KINDS,
  FAMILY_MESSAGE_KIND_LABELS,
  FAMILY_MESSAGE_MAX_LENGTH,
  FAMILY_MESSAGE_TEMPLATES,
  type FamilyMessageKind,
} from '@poetree/shared';
import { Dialog } from '@/components/ui/dialog';
import { FormError, Textarea } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { sendFamilyMessageAction, type MessageState } from './actions';

/**
 * "Message parents": a button that opens the composer for one child's family.
 * Pick what it is about — the words start from a template — change them, send.
 */
export function MessageParentsButton({
  studentId,
  childName,
  className,
}: {
  studentId: string;
  childName: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FamilyMessageKind>('FEES');
  const [text, setText] = useState(FAMILY_MESSAGE_TEMPLATES.FEES);
  const [state, formAction, pending] = useActionState<MessageState, FormData>(
    async (previous, formData) => {
      const next = await sendFamilyMessageAction(studentId, previous, formData);
      if (next.success) setOpen(false);
      return next;
    },
    {},
  );

  const choose = (next: FamilyMessageKind) => {
    setKind(next);
    // A template replaces the words only while they are still a template's.
    const isTemplate = Object.values(FAMILY_MESSAGE_TEMPLATES).includes(text) || text === '';
    if (isTemplate) setText(FAMILY_MESSAGE_TEMPLATES[next]);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          'inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-3.5 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-navy-50'
        }
      >
        Message parents
      </button>
      <Toast message={state.success} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Message ${childName}’s parents`}
        description="Shown at the top of their app until they open it, with a notification on their phone. You will see when they read it."
      >
        <KeptForm action={formAction} className="space-y-4">
          <FormError message={state.error} />
          <input type="hidden" name="kind" value={kind} />
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-navy-950">About</legend>
            <div className="flex flex-wrap gap-2">
              {FAMILY_MESSAGE_KINDS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={kind === option}
                  onClick={() => choose(option)}
                  className={`min-h-[40px] rounded-full px-4 text-sm font-semibold transition-colors ${
                    kind === option
                      ? 'bg-rose-600 text-white'
                      : 'bg-white text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-rose-50'
                  }`}
                >
                  {FAMILY_MESSAGE_KIND_LABELS[option]}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-navy-950">Message</span>
            <Textarea
              name="body"
              rows={5}
              required
              minLength={2}
              maxLength={FAMILY_MESSAGE_MAX_LENGTH}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <span className="mt-1 block text-right text-xs text-slate-500">
              {text.length} / {FAMILY_MESSAGE_MAX_LENGTH}
            </span>
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <PendingButton pending={pending} pendingLabel="Sending…">
              Send message
            </PendingButton>
          </div>
        </KeptForm>
      </Dialog>
    </>
  );
}
