'use client';

import { useActionState } from 'react';
import type { IdCardRecord } from '@poetree/shared';
import { Field, FormError, Input } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { DeleteButton } from '@/components/ui/delete-button';
import { Toast } from '@/components/ui/toast';
import {
  deleteCardAction,
  reissueCardAction,
  setCardStatusAction,
  updateCardAction,
  type CardFormState,
} from './actions';

const SMALL =
  'inline-flex min-h-[40px] items-center rounded-xl px-3 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-navy-50';

/** "In use", "Expired", "Lost"… — the word on the card's record, with its colour. */
export function CardStatus({ card }: { card: IdCardRecord }) {
  const expired = card.status === 'ACTIVE' && new Date(card.validUntil) < new Date();
  const [label, tone] = expired
    ? ['Expired', 'bg-amber-50 text-amber-800 ring-amber-200']
    : {
        ACTIVE: ['In use', 'bg-emerald-50 text-emerald-800 ring-emerald-200'],
        LOST: ['Lost', 'bg-rose-50 text-rose-700 ring-rose-200'],
        CANCELLED: ['Cancelled', 'bg-slate-100 text-slate-700 ring-slate-200'],
        REPLACED: ['Replaced', 'bg-slate-100 text-slate-700 ring-slate-200'],
      }[card.status];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${tone}`}
    >
      {label}
    </span>
  );
}

/**
 * Everything the office can do to one card: change its date or note, mark it
 * lost, cancel it, replace it, or delete the record of a mistake.
 */
export function CardManage({ card, back }: { card: IdCardRecord; back: string }) {
  const [state, formAction, pending] = useActionState<CardFormState, FormData>(
    updateCardAction.bind(null, card.id),
    {},
  );
  const inUse = card.status === 'ACTIVE';
  const replaceable = card.status === 'ACTIVE' || card.status === 'LOST';

  return (
    <details className="group rounded-2xl ring-1 ring-inset ring-navy-950/10 open:bg-slate-50/70">
      <summary className="flex min-h-[40px] cursor-pointer list-none items-center rounded-2xl px-3 text-sm font-medium text-navy-900 hover:bg-navy-50">
        Manage {card.cardNo}
        <span aria-hidden="true" className="ml-2 transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>

      <div className="space-y-4 p-4 pt-2">
        <Toast message={state.success} />
        <KeptForm
          action={formAction}
          className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end"
        >
          <Field label="Valid till">
            <Input
              name="validUntil"
              type="date"
              required
              defaultValue={card.validUntil.slice(0, 10)}
            />
          </Field>
          <Field label="Note">
            <Input
              name="note"
              maxLength={200}
              defaultValue={card.note ?? ''}
              placeholder="Laminated, collected by mother…"
            />
          </Field>
          <PendingButton pending={pending} pendingLabel="Saving…" variant="secondary">
            Save
          </PendingButton>
        </KeptForm>
        <FormError message={state.error} />

        <div className="flex flex-wrap items-center gap-2">
          {replaceable && (
            <ConfirmButton
              action={reissueCardAction.bind(null, card.id, back)}
              label="Replace card"
              title={`Replace card ${card.cardNo}?`}
              body={`A new card with a new number is issued; ${card.cardNo} reads Replaced and is no longer printed.`}
              confirmLabel="Issue new card"
              className={SMALL}
            />
          )}
          {inUse && (
            <>
              <ConfirmButton
                action={setCardStatusAction.bind(null, card.id, 'LOST', back)}
                label="Mark lost"
                title={`Mark ${card.cardNo} as lost?`}
                body="The card stays on record as lost. Replace it to print the child a new one."
                confirmLabel="Mark lost"
                className={SMALL}
              />
              <ConfirmButton
                action={setCardStatusAction.bind(null, card.id, 'CANCELLED', back)}
                label="Cancel card"
                title={`Cancel ${card.cardNo}?`}
                body="The card is no longer valid and stays on record as cancelled. A new card can be issued later."
                confirmLabel="Cancel card"
                className={SMALL}
              />
            </>
          )}
          <DeleteButton
            action={deleteCardAction.bind(null, card.id)}
            title={`Delete the record of ${card.cardNo}?`}
            body="For a card issued by mistake. The record is deleted for good; its number is not used again."
            confirmText={card.cardNo}
          />
        </div>
      </div>
    </details>
  );
}
