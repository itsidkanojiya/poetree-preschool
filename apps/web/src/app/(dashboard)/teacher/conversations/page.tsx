import type { Metadata } from 'next';
import { loadConversations, type ConversationsParams } from '../../school/conversations/load';
import { ConversationsScreen } from '../../school/conversations/screen';

export const metadata: Metadata = { title: 'Conversations · Poetree' };

/** A teacher's own chats with families, read-only in the portal. */
export default async function TeacherConversationsPage({
  searchParams,
}: {
  searchParams: Promise<ConversationsParams>;
}) {
  const params = await searchParams;
  const { chats, open, filter, term } = await loadConversations(params);

  return (
    <ConversationsScreen
      base="/teacher/conversations"
      chats={chats}
      open={open}
      filter={filter}
      term={term}
      canWrite={false}
    />
  );
}
