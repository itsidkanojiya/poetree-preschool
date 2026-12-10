import type { ChatDetail, ChatSummary, Paginated } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export const CHAT_FILTERS = ['all', 'unread', 'waiting'] as const;
export type ChatFilter = (typeof CHAT_FILTERS)[number];

export interface ConversationsParams {
  chat?: string;
  filter?: string;
  q?: string;
}

/**
 * The chats this person may see, filtered and searched, and the one open. The
 * open chat is marked read as it is shown. Nothing here writes a reply.
 */
export async function loadConversations(params: ConversationsParams) {
  const filter: ChatFilter = (CHAT_FILTERS as readonly string[]).includes(params.filter ?? '')
    ? (params.filter as ChatFilter)
    : 'all';
  const chatId = params.chat && ID.test(params.chat) ? params.chat : undefined;

  let open: ChatDetail | null = null;
  if (chatId) {
    try {
      await apiFetch(`/chats/${chatId}/read`, { method: 'POST', redirectOnAuthFailure: false });
      open = await apiFetch<ChatDetail>(`/chats/${chatId}`);
    } catch {
      // Not theirs, or gone: the list still shows, with nothing open.
      open = null;
    }
  }

  const page = await apiFetch<Paginated<ChatSummary>>('/chats', { query: { pageSize: 100 } });
  const term = (params.q ?? '').trim().toLowerCase();
  const chats = page.items.filter((chat) => {
    if (filter === 'unread' && chat.unreadCount === 0) return false;
    if (filter === 'waiting' && !chat.waitingForReply) return false;
    if (!term) return true;
    return `${chat.student.name} ${chat.parent.name} ${chat.staff.name}`
      .toLowerCase()
      .includes(term);
  });

  return { chats, open, filter, term: params.q?.trim() ?? '' };
}
