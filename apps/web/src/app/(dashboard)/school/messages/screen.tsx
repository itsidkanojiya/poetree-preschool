import Link from 'next/link';
import {
  FAMILY_MESSAGE_KIND_LABELS,
  type FamilyMessageSummary,
  type Paginated,
} from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { Card, EmptyState, PageHeader } from '@/components/ui/layout';
import { IconInbox } from '@/components/icons';
import { MessageParentsButton } from './compose';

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
 * Messages to families, for whoever sends them: the office for any class, a
 * teacher for their own. Choose a class, message a child's parents, and see
 * every message sent with whether each parent has read it.
 */
export async function MessagesScreen({
  base,
  classrooms,
  childrenOf,
  classroomId,
  unread,
}: {
  base: '/school/messages' | '/teacher/messages';
  classrooms: Array<{ id: string; label: string }>;
  /** The children of a class, as this sender may see them. */
  childrenOf: (classroomId: string) => Promise<Array<{ id: string; name: string }>>;
  classroomId?: string;
  unread?: string;
}) {
  const selected =
    classrooms.find((c) => classroomId && ID.test(classroomId) && c.id === classroomId) ??
    classrooms[0];
  const onlyUnread = unread === 'true';

  const [children, sent] = await Promise.all([
    selected ? childrenOf(selected.id) : Promise.resolve([]),
    apiFetch<Paginated<FamilyMessageSummary>>('/family-messages', {
      query: { pageSize: 50, ...(onlyUnread ? { unread: 'true' } : {}) },
    }),
  ]);

  const link = (params: Record<string, string | undefined>) => {
    const query = new URLSearchParams(
      Object.entries(params).filter((entry): entry is [string, string] => !!entry[1]),
    ).toString();
    return query ? `${base}?${query}` : base;
  };

  return (
    <>
      <PageHeader
        title="Messages"
        icon={<IconInbox size={22} />}
        area="office"
        description="A message to one child's parents — unpaid fees, a word about their child. It stays at the top of their app until they open it, and you see when they read it."
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_1.3fr]">
        <Card title="Message a family">
          {classrooms.length === 0 ? (
            <EmptyState
              title="No classes yet"
              description="Messages go to a child's parents, class by class."
            />
          ) : (
            <>
              <nav aria-label="Classes" className="mb-4 flex flex-wrap gap-2">
                {classrooms.map((classroom) => {
                  const active = classroom.id === selected?.id;
                  return (
                    <Link
                      key={classroom.id}
                      href={link({ classroomId: classroom.id, unread })}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex min-h-[40px] items-center rounded-full px-4 text-sm font-semibold ${
                        active
                          ? 'bg-amber-500 text-white'
                          : 'bg-white text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-amber-50'
                      }`}
                    >
                      {classroom.label}
                    </Link>
                  );
                })}
              </nav>
              {children.length === 0 ? (
                <p className="text-sm text-slate-600">No children in this class.</p>
              ) : (
                <ul className="divide-y divide-navy-950/[0.06]">
                  {children.map((child) => (
                    <li key={child.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 truncate text-sm font-medium text-navy-950">
                        {child.name}
                      </span>
                      <MessageParentsButton studentId={child.id} childName={child.name} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Card>

        <Card
          title="Sent"
          action={
            <div className="flex gap-2">
              <Link
                href={link({ classroomId: selected?.id })}
                aria-current={!onlyUnread ? 'page' : undefined}
                className={`inline-flex min-h-[36px] items-center rounded-full px-3 text-sm font-semibold ${
                  !onlyUnread
                    ? 'bg-navy-900 text-white'
                    : 'text-navy-900 ring-1 ring-inset ring-navy-950/15'
                }`}
              >
                All
              </Link>
              <Link
                href={link({ classroomId: selected?.id, unread: 'true' })}
                aria-current={onlyUnread ? 'page' : undefined}
                className={`inline-flex min-h-[36px] items-center rounded-full px-3 text-sm font-semibold ${
                  onlyUnread
                    ? 'bg-navy-900 text-white'
                    : 'text-navy-900 ring-1 ring-inset ring-navy-950/15'
                }`}
              >
                Not read
              </Link>
            </div>
          }
        >
          {sent.items.length === 0 ? (
            <EmptyState
              title={onlyUnread ? 'Everything has been read' : 'No messages yet'}
              description={
                onlyUnread
                  ? 'Every parent has opened what was sent.'
                  : 'Messages you send appear here.'
              }
            />
          ) : (
            <ul className="space-y-3">
              {sent.items.map((message) => (
                <li key={message.id} className="rounded-2xl p-4 ring-1 ring-inset ring-navy-950/10">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold text-navy-950">{message.student.name}</span>
                    {message.student.classroom && (
                      <span className="text-xs text-slate-500">{message.student.classroom}</span>
                    )}
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                      {FAMILY_MESSAGE_KIND_LABELS[message.kind]}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{message.body}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {message.sender.name} · {when(message.createdAt)}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {message.recipients.map((recipient) => (
                      <li
                        key={recipient.userId}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          recipient.readAt
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {recipient.name}:{' '}
                        {recipient.readAt ? `Read ${when(recipient.readAt)}` : 'Not read yet'}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
