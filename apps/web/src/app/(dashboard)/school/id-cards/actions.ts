'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { IdCardRecord, IssueIdCardsResponse } from '@poetree/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import type { DeleteState } from '@/components/ui/delete-button';

/**
 * Issuing ID cards and keeping their records: edit, mark lost, cancel,
 * replace, delete. Used from the ID cards page and from a child's page, so
 * each action is told where to go back to — only ever a page of this portal.
 */

export interface CardFormState {
  error?: string;
  success?: string;
}

/** Back to the page it came from, with what happened for the toast. */
function backTo(back: string, params: Record<string, string>): never {
  const safe = back.startsWith('/school/') && !back.startsWith('//') ? back : '/school/id-cards';
  const [path, query = ''] = safe.split('?');
  const merged = new URLSearchParams(query);
  for (const key of ['done', 'who', 'problem', 'issued']) merged.delete(key);
  for (const [key, value] of Object.entries(params)) merged.set(key, value);
  redirect(`${path}?${merged.toString()}`);
}

function refresh(): void {
  revalidatePath('/school/id-cards');
  revalidatePath('/school/students', 'layout');
}

/**
 * Cards for these children; the page then offers the new cards to print. A
 * child who already holds an active card is skipped.
 */
export async function issueCardsAction(studentIds: string[], back: string): Promise<void> {
  if (studentIds.length === 0 || !studentIds.every((id) => ID.test(id))) {
    backTo(back, { problem: 'Choose the children to issue cards to.' });
  }
  let outcome: Record<string, string>;
  try {
    const result = await apiFetch<IssueIdCardsResponse>('/id-cards/issue', {
      method: 'POST',
      redirectOnAuthFailure: false,
      body: { studentIds },
    });
    outcome =
      result.issued.length === 0
        ? { done: 'none-issued', who: String(result.skipped) }
        : {
            done: 'issued',
            who: String(result.issued.length),
            issued: result.issued.map((card) => card.studentId).join(','),
          };
  } catch (error) {
    outcome = { problem: errorMessage(error, 'Could not issue the cards.').slice(0, 300) };
  }
  refresh();
  backTo(back, outcome);
}

export async function updateCardAction(
  cardId: string,
  _prev: CardFormState,
  formData: FormData,
): Promise<CardFormState> {
  if (!ID.test(cardId)) return { error: 'Not a card.' };
  const validUntil = String(formData.get('validUntil') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();
  try {
    const card = await apiFetch<IdCardRecord>(`/id-cards/${cardId}`, {
      method: 'PATCH',
      redirectOnAuthFailure: false,
      body: { ...(validUntil ? { validUntil } : {}), note: note || null },
    });
    refresh();
    return { success: `Card ${card.cardNo} is saved.` };
  } catch (error) {
    return { error: errorMessage(error, 'Could not save the card.') };
  }
}

/** An active card marked lost or cancelled. */
export async function setCardStatusAction(
  cardId: string,
  status: 'LOST' | 'CANCELLED',
  back: string,
): Promise<void> {
  if (!ID.test(cardId)) backTo(back, { problem: 'Not a card.' });
  let outcome: Record<string, string>;
  try {
    const card = await apiFetch<IdCardRecord>(`/id-cards/${cardId}`, {
      method: 'PATCH',
      redirectOnAuthFailure: false,
      body: { status },
    });
    outcome = { done: status === 'LOST' ? 'card-lost' : 'card-cancelled', who: card.cardNo };
  } catch (error) {
    outcome = { problem: errorMessage(error, 'Could not change the card.').slice(0, 300) };
  }
  refresh();
  backTo(back, outcome);
}

/** A new card in place of this one; the page then offers it to print. */
export async function reissueCardAction(cardId: string, back: string): Promise<void> {
  if (!ID.test(cardId)) backTo(back, { problem: 'Not a card.' });
  let outcome: Record<string, string>;
  try {
    const card = await apiFetch<IdCardRecord>(`/id-cards/${cardId}/reissue`, {
      method: 'POST',
      redirectOnAuthFailure: false,
    });
    outcome = { done: 'card-replaced', who: card.cardNo, issued: card.studentId };
  } catch (error) {
    outcome = { problem: errorMessage(error, 'Could not replace the card.').slice(0, 300) };
  }
  refresh();
  backTo(back, outcome);
}

export async function deleteCardAction(
  cardId: string,
  _prev: DeleteState,
  formData: FormData,
): Promise<DeleteState> {
  if (!ID.test(cardId)) return { error: 'Not a card.' };
  try {
    await apiFetch(`/id-cards/${cardId}`, {
      method: 'DELETE',
      redirectOnAuthFailure: false,
      body: { confirm: String(formData.get('confirm') ?? '').trim() },
    });
  } catch (error) {
    return { error: errorMessage(error, 'Could not delete the card.') };
  }
  refresh();
  return { done: true };
}
