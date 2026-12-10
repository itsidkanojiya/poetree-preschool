import Link from 'next/link';
import type { ChatDetail, ChatSummary } from '@poetree/shared';
import { Card, EmptyState, PageHeader } from '@/components/ui/layout';
import { IconInbox } from '@/components/icons';
import { ReplyForm } from './reply';
import { removeChatMessageAction } from './actions';
import { CHAT_FILTERS, type ChatFilter } from './load';

const FILTER_LABELS: Record<ChatFilter, string> = {
  all: 'All',
  unread: 'Unread',
  waiting: 'Waiting for a reply',
};

/** "9 Dec, 10:42", in India's time. */
function when(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * The chats between families and staff. The office sees every chat of the school
 * and can reply and remove messages. A teacher sees their own chats, read-only.
 */
export function ConversationsScreen({
  base,
  chats,
  open,
  filter,
  term,
  canWrite,
}: {
  base: '/school/conversations' | '/teacher/conversations';
  chats: ChatSummary[];
  open: ChatDetail | null;
  filter: ChatFilter;
  term: string;
  /** The office replies and removes; a teacher only reads. */
  canWrite: boolean;
}) {
  const link = (params: Record<string, string | undefined>) => {
    const query = new URLSearchParams(
      Object.entries(params).filter((entry): entry is [string, string] => !!entry[1]),
    ).toString();
    return query ? `${base}?${query}` : base;
  };

  return (
    <>
      <PageHeader
        title="Conversations"
        icon={<IconInbox size={22} />}
        area="office"
        description={
          canWrite
            ? 'Chats between families and the school, about one child. You can read every chat and reply in any of them.'
            : 'Your chats with families, about your classes. You can read them here; reply from the app.'
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
        <Card title="Chats">
          <form action={base} className="mb-3 flex gap-2">
            {filter !== 'all' && <input type="hidden" name="filter" value={filter} />}
            <label className="sr-only" htmlFor="chat-search">
              Search chats
            </label>
            <input
              id="chat-search"
              name="q"
              defaultValue={term}
              placeholder="Search by child or name"
              className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-navy-950/15 bg-white px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-navy-900 px-4 text-sm font-semibold text-white"
            >
              Search
            </button>
          </form>

          <nav aria-label="Filter chats" className="mb-4 flex flex-wrap gap-2">
            {CHAT_FILTERS.map((option) => {
              const active = option === filter;
              return (
                <Link
                  key={option}
                  href={link({
                    filter: option === 'all' ? undefined : option,
                    q: term || undefined,
                  })}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[40px] items-center rounded-full px-4 text-sm font-semibold ${
                    active
                      ? 'bg-navy-900 text-white'
                      : 'text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-navy-50'
                  }`}
                >
                  {FILTER_LABELS[option]}
                </Link>
              );
            })}
          </nav>

          {chats.length === 0 ? (
            <EmptyState
              title="No chats yet"
              description="A chat starts when a parent or teacher writes to the other about a child."
            />
          ) : (
            <ul className="divide-y divide-navy-950/[0.06]">
              {chats.map((chat) => {
                const active = open?.id === chat.id;
                return (
                  <li key={chat.id}>
                    <Link
                      href={link({
                        chat: chat.id,
                        filter: filter === 'all' ? undefined : filter,
                        q: term || undefined,
                      })}
                      aria-current={active ? 'true' : undefined}
                      className={`flex min-h-[56px] items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-navy-50 ${
                        active ? 'bg-navy-50' : ''
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-navy-950">
                          {chat.student.name}
                        </span>
                        <span className="block truncate text-xs text-slate-600">
                          {chat.parent.name} · {chat.staff.name}
                        </span>
                        {chat.waitingForReply && (
                          <span className="mt-0.5 inline-block text-xs font-semibold text-amber-700">
                            Waiting for a reply
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-slate-600">
                        {chat.lastMessageAt && <span>{when(chat.lastMessageAt)}</span>}
                        {chat.unreadCount > 0 && (
                          <span
                            aria-label={`${chat.unreadCount} unread`}
                            className="rounded-full bg-amber-500 px-2 py-0.5 font-bold text-white"
                          >
                            {chat.unreadCount}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={open ? open.student.name : 'Open a chat'}>
          {!open ? (
            <EmptyState title="Choose a chat" description="Pick one on the left to read it here." />
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-slate-600">
                {open.parent.name} (parent) · {open.staff.name}
              </p>

              <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                {open.messages.length === 0 && (
                  <p className="text-sm text-slate-600">No messages yet.</p>
                )}
                {open.messages.map((message) => {
                  const fromParent = message.sender?.id === open.parent.id;
                  return (
                    <div
                      key={message.id}
                      className={`flex flex-col ${fromParent ? 'items-start' : 'items-end'}`}
                    >
                      <p className="mb-1 text-xs text-slate-600">
                        {message.sender?.name ?? 'Removed'}
                        {fromParent ? ' (parent)' : ''} · {when(message.createdAt)}
                      </p>
                      <div
                        className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-sm ${
                          message.deleted
                            ? 'italic text-slate-600 ring-1 ring-inset ring-navy-950/15'
                            : fromParent
                              ? 'bg-white text-navy-950 ring-1 ring-inset ring-navy-950/10'
                              : 'bg-navy-900 text-white'
                        }`}
                      >
                        {message.deleted ? 'Message removed' : message.body}
                      </div>
                      {canWrite && !message.deleted && (
                        <form
                          action={removeChatMessageAction.bind(null, message.id)}
                          className="mt-1"
                        >
                          <button
                            type="submit"
                            className="text-xs font-semibold text-red-700 underline-offset-2 hover:underline"
                          >
                            Remove message
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>

              {canWrite ? (
                <ReplyForm chatId={open.id} />
              ) : (
                <p className="text-sm text-slate-600">
                  Read only here. Replies are written from the app.
                </p>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
