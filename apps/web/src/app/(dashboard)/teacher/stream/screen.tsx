import type { ClassroomPostSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { DeleteButton } from '@/components/ui/delete-button';
import { IconInbox } from '@/components/icons';
import { deletePostAction } from './actions';
import { NewPostForm } from './forms';

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/**
 * A class's stream, for whoever writes to it: a teacher for their own
 * classes, or the school office for any class. One screen, opened from either
 * menu; `base` is the page it lives at.
 */
export async function StreamScreen({
  base,
  classrooms,
  description,
  classroomId,
}: {
  base: '/teacher/stream' | '/school/stream';
  classrooms: Array<{ id: string; label: string }>;
  description: string;
  classroomId?: string;
}) {
  const selected =
    classrooms.find((c) => classroomId && ID.test(classroomId) && c.id === classroomId) ??
    classrooms[0];

  const posts = selected
    ? await apiFetch<ClassroomPostSummary[]>('/classroom-posts', {
        query: { classroomId: selected.id },
      })
    : [];

  return (
    <>
      <PageHeader
        title="Class stream"
        icon={<IconInbox size={22} />}
        area="classes"
        description={description}
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_1.1fr]">
        <Card title="Post to the class">
          <NewPostForm classrooms={classrooms} selectedId={selected?.id} />
        </Card>

        <Card
          title={selected ? selected.label : 'Stream'}
          description="Newest first. Parents read it in the app; there are no comments."
        >
          {/* A plain GET form: this is a server component, so it cannot carry
              an onChange handler. The button does the work instead. */}
          {classrooms.length > 1 && (
            <form action={base} className="mb-4 flex flex-wrap items-center gap-2">
              <label htmlFor="stream-class" className="text-sm text-slate-600">
                Class
              </label>
              <select
                id="stream-class"
                name="classroomId"
                defaultValue={selected?.id}
                className="min-h-[40px] rounded-lg border-0 bg-white py-1.5 pl-2.5 pr-8 text-sm ring-1 ring-inset ring-navy-950/15"
              >
                {classrooms.map((classroom) => (
                  <option key={classroom.id} value={classroom.id}>
                    {classroom.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-white px-3 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-navy-50"
              >
                Show
              </button>
            </form>
          )}

          {posts.length === 0 ? (
            <EmptyState
              title="Nothing posted yet"
              description="Share what the class is doing, or a note for parents."
            />
          ) : (
            <ul className="space-y-2.5">
              {posts.map((post) => (
                <li
                  key={post.id}
                  className="flex items-start gap-3 rounded-xl px-3 py-3 ring-1 ring-navy-950/[0.06]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-navy-950">{post.title}</span>
                      {post.type === 'MATERIAL' && <Pill tone="brand">Material</Pill>}
                    </div>
                    {post.body && (
                      <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{post.body}</p>
                    )}
                    <p className="mt-1.5 text-xs text-slate-500">
                      {post.createdBy} · {timeAgo(post.publishedAt)}
                    </p>
                  </div>
                  <DeleteButton
                    action={deletePostAction.bind(null, post.id)}
                    title={`Delete “${post.title}”?`}
                    body="The post is taken off the class stream. Parents no longer see it."
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
