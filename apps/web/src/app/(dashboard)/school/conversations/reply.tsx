'use client';

import { useActionState, useEffect, useState } from 'react';
import { FormError, Textarea } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { sendChatMessageAction, type ChatState } from './actions';

/**
 * The reply box at the foot of an open chat. A refused reply keeps its words;
 * a sent one clears the box.
 */
export function ReplyForm({ chatId }: { chatId: string }) {
  const [state, formAction, pending] = useActionState<ChatState, FormData>(
    (previous, formData) => sendChatMessageAction(chatId, previous, formData),
    {},
  );
  const [draft, setDraft] = useState(0);

  useEffect(() => {
    if (state.success) setDraft((n) => n + 1);
  }, [state]);

  return (
    <KeptForm action={formAction} className="space-y-2">
      <FormError message={state.error} />
      <Textarea
        key={draft}
        name="body"
        aria-label="Reply"
        maxLength={1000}
        rows={2}
        placeholder="Write a reply…"
      />
      <div className="flex items-center justify-between gap-3">
        <Toast message={state.success} />
        <PendingButton pending={pending}>Send</PendingButton>
      </div>
    </KeptForm>
  );
}
