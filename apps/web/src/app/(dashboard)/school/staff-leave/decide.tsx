'use client';

import { useActionState, type ReactNode } from 'react';
import { FormError, Input } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { decideAction, type StaffState } from '../staff/actions';

/**
 * One request with its answer. The confirmation lives here, outside the
 * buttons, which go once it is answered.
 */
export function RequestRow({
  kind,
  id,
  pending: waiting,
  children,
}: {
  kind: 'leave' | 'corrections';
  id: string;
  pending: boolean;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState<StaffState, FormData>(
    decideAction.bind(null, kind, id),
    {},
  );

  return (
    <li className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 text-sm text-slate-600">{children}</div>
      <Toast message={state.success} />
      {waiting && (
        <KeptForm action={formAction} className="w-full space-y-2 lg:max-w-sm">
          <FormError message={state.error} />
          <Input
            name="note"
            maxLength={300}
            placeholder="Note to them (needed to refuse)"
            aria-label="Note to them"
          />
          <div className="flex gap-2">
            <PendingButton pending={pending} name="decision" value="approve">
              Approve
            </PendingButton>
            <PendingButton pending={pending} name="decision" value="refuse" variant="secondary">
              Refuse
            </PendingButton>
          </div>
        </KeptForm>
      )}
    </li>
  );
}
