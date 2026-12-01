import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { HomeworkSummary, Paginated, SubmissionSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { DeleteButton } from '@/components/ui/delete-button';
import { Toast } from '@/components/ui/toast';
import { IconArrowLeft, IconPlan } from '@/components/icons';
import { deleteHomeworkAction } from './actions';
import { EditHomeworkForm, NewHomeworkForm, SubmissionList } from './forms';

type Base = '/teacher/homework' | '/school/homework';

/**
 * Homework, for whoever sets it: a teacher for their own classes, or the
 * school office for any class. One screen, opened from either menu; `base` is
 * the page it lives at, so its links and saves come back to the same place.
 */
export async function HomeworkScreen({
  base,
  classrooms,
  description,
  open,
  saved,
  deleted,
}: {
  base: Base;
  classrooms: Array<{ id: string; label: string }>;
  description: string;
  open?: string;
  saved?: string;
  deleted?: string;
}) {
  const [homework, activities] = await Promise.all([
    apiFetch<Paginated<HomeworkSummary>>('/homework', { query: { pageSize: 25 } }),
    // The publisher's catalogue, as the school sees it: live activities only.
    apiFetch<Array<{ id: string; title: string; type: string }>>('/progress/activities'),
  ]);

  // Only fetch the submission list for the item actually expanded — thirty
  // children per class adds up quickly across a term of homework.
  const openId =
    (open && ID.test(open) && homework.items.some((item) => item.id === open) ? open : null) ??
    homework.items[0]?.id ??
    null;
  const submissions = openId
    ? await apiFetch<SubmissionSummary[]>(`/homework/${openId}/submissions`)
    : [];

  return (
    <>
      <PageHeader
        title="Homework"
        icon={<IconPlan size={22} />}
        area="classes"
        description={description}
      />
      {saved && <Toast message="Homework saved. Families who had it are told it changed." />}
      {deleted && <Toast message="Homework deleted." />}

      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <Card title="Set homework">
          <NewHomeworkForm classrooms={classrooms} activities={activities} />
        </Card>

        <Card
          title="Recent"
          description={homework.total > 0 ? 'Select one to mark who has done it.' : undefined}
        >
          {homework.items.length === 0 ? (
            <EmptyState title="No homework yet" description="Set the first one on the left." />
          ) : (
            <ul className="space-y-1.5">
              {homework.items.map((item) => {
                const active = item.id === openId;
                return (
                  <li
                    key={item.id}
                    className={`flex items-start gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                      active ? 'bg-violet-50 ring-1 ring-violet-200' : 'hover:bg-navy-50'
                    }`}
                  >
                    <a href={`${base}?open=${item.id}`} className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-navy-950">{item.title}</span>
                        {item.status === 'DRAFT' && <Pill tone="neutral">Draft</Pill>}
                        {item.activity && <Pill tone="gold">Activity</Pill>}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {item.classroom.label} · due {formatDate(item.dueDate)}
                        {item.progress.total > 0 &&
                          ` · ${item.progress.completed} of ${item.progress.total} done`}
                      </span>
                      {item.attachments.length > 0 && (
                        <span className="mt-1 block text-xs text-slate-500">
                          {item.attachments.length === 1
                            ? '1 picture or page'
                            : `${item.attachments.length} pictures or pages`}
                        </span>
                      )}
                    </a>
                    <Link
                      href={`${base}/${item.id}/edit`}
                      className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl bg-white px-3 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-navy-50"
                    >
                      Edit
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {openId && (
        <div className="mt-5">
          <Card title="Who has done it" description="One tap per child. Nothing else to open.">
            <SubmissionList submissions={submissions} />
          </Card>
        </div>
      )}
    </>
  );
}

/** One piece of homework, to correct or to delete. */
export async function EditHomeworkScreen({ base, id }: { base: Base; id: string }) {
  if (!ID.test(id)) notFound();
  const homework = await apiFetch<HomeworkSummary>(`/homework/${id}`);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href={base}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-navy-900"
          >
            <IconArrowLeft size={16} />
            All homework
          </Link>
        }
        icon={<IconPlan size={22} />}
        area="classes"
        title="Edit homework"
        description={`${homework.classroom.label} · set by ${homework.assignedBy} on ${formatDate(homework.assignedOn)}`}
      />
      <div className="max-w-3xl space-y-6">
        <Card>
          <EditHomeworkForm homework={homework} base={base} />
        </Card>
        <Card title="Delete this homework" tone="danger">
          <p className="mb-4 text-sm text-slate-600">
            For homework set by mistake. It cannot be deleted once a child has sent work in.
          </p>
          <DeleteButton
            action={deleteHomeworkAction.bind(null, homework.id, base)}
            label="Delete homework"
            title={`Delete “${homework.title}”?`}
            body="The homework is taken away from every family in the class."
          />
        </Card>
      </div>
    </>
  );
}
