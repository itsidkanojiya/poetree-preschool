import type { Metadata } from 'next';
import { loadConversations, type ConversationsParams } from './load';
import { ConversationsScreen } from './screen';

export const metadata: Metadata = { title: 'Conversations · Poetree' };

/** Chats between families and the school: every chat of the school, for the office. */
export default async function SchoolConversationsPage({
  searchParams,
}: {
  searchParams: Promise<ConversationsParams>;
}) {
  const params = await searchParams;
  const { chats, open, filter, term } = await loadConversations(params);

  return (
    <ConversationsScreen
      base="/school/conversations"
      chats={chats}
      open={open}
      filter={filter}
      term={term}
      canWrite
    />
  );
}
