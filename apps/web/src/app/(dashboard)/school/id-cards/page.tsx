import Link from 'next/link';
import type { Metadata } from 'next';
import type { AcademicYearSummary, ClassIdCards, ClassroomSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, PageHeader, StatTile } from '@/components/ui/layout';
import { SubmitButton } from '@/components/ui/form';
import { IconEye, IconIdCard } from '@/components/icons';
import { OutcomeToast } from '../outcome-toast';
import { issueCardsAction } from './actions';
import { CardManage, CardStatus } from './manage';

export const metadata: Metadata = { title: 'ID cards · Poetree' };

const BUTTON =
  'inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-navy-50';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * The cards a school has handed out, one class at a time: who holds a card in
 * use, who does not, and the record of each — edited, marked lost, cancelled,
 * replaced or deleted here. Previewing prints nothing on record; issuing does.
 */
export default async function IdCardsPage({
  searchParams,
}: {
  searchParams: Promise<{
    classroomId?: string;
    done?: string;
    who?: string;
    problem?: string;
    issued?: string;
  }>;
}) {
  const params = await searchParams;
  const [classrooms, years] = await Promise.all([
    apiFetch<ClassroomSummary[]>('/classrooms'),
    apiFetch<AcademicYearSummary[]>('/academic-years'),
  ]);

  const currentYearId = years.find((year) => year.isCurrent)?.id;
  const withChildren = classrooms
    .filter((classroom) => classroom.studentCount > 0)
    .sort(
      (a, b) =>
        Number(b.academicYear.id === currentYearId) - Number(a.academicYear.id === currentYearId) ||
        a.classLevel.name.localeCompare(b.classLevel.name) ||
        a.section.localeCompare(b.section),
    );
  const chosenId =
    params.classroomId && ID.test(params.classroomId) ? params.classroomId : withChildren[0]?.id;
  const list = chosenId
    ? await apiFetch<ClassIdCards>('/id-cards', { query: { classroomId: chosenId } })
    : null;

  const back = chosenId ? `/school/id-cards?classroomId=${chosenId}` : '/school/id-cards';
  const children = list?.children ?? [];
  const inUse = children.filter((child) => child.card?.status === 'ACTIVE');
  const without = children.filter((child) => child.card?.status !== 'ACTIVE');
  const issuedNow = (params.issued ?? '').split(',').filter((id) => ID.test(id));

  return (
    <>
      <PageHeader
        title="ID cards"
        icon={<IconIdCard size={22} />}
        area="classes"
        description="Each card the school issues has a number and a date it is valid till. Lost, cancelled and replaced cards stay on record."
        action={
          <Link href="/school/settings" className={BUTTON}>
            Card design
          </Link>
        }
      />

      <OutcomeToast
        outcome={params}
        removed={(value) => `${value} is removed.`}
        restored={(value) => `${value} is back.`}
        messages={{
          issued: (count) => `${count === '1' ? 'One card' : `${count} cards`} issued.`,
          'none-issued': () => 'Everyone chosen already holds a card in use.',
          'card-lost': (no) => `${no} is marked lost.`,
          'card-cancelled': (no) => `${no} is cancelled.`,
          'card-replaced': (no) => `${no} is issued in its place.`,
        }}
      />

      {withChildren.length === 0 ? (
        <Card>
          <EmptyState
            title="No children in a class yet"
            description="Cards are issued class by class. Put children in a class first."
          />
        </Card>
      ) : (
        <>
          {/* The classes, the current year's first: one tap each. */}
          <nav aria-label="Classes" className="mb-6 flex flex-wrap gap-2">
            {withChildren.map((classroom) => {
              const active = classroom.id === chosenId;
              return (
                <Link
                  key={classroom.id}
                  href={`/school/id-cards?classroomId=${classroom.id}`}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[40px] items-center rounded-full px-4 text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-violet-600 text-white'
                      : 'bg-white text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-violet-50'
                  }`}
                >
                  {classroom.classLevel.name} {classroom.section}
                  {classroom.academicYear.id !== currentYearId && (
                    <span className="ml-1.5 text-xs font-medium opacity-75">
                      {classroom.academicYear.name}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {list && (
            <>
              <div className="mb-6 grid gap-4 sm:grid-cols-3">
                <StatTile label="Children" value={children.length} tone="violet" />
                <StatTile label="Cards in use" value={inUse.length} tone="good" />
                <StatTile
                  label="Without a card in use"
                  value={without.length}
                  tone={without.length > 0 ? 'warning' : 'default'}
                />
              </div>

              {issuedNow.length > 0 && (
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-emerald-50 px-5 py-4 ring-1 ring-emerald-200">
                  <p className="text-sm font-medium text-emerald-900">
                    {plural(issuedNow.length, 'new card is', 'new cards are')} ready to print.
                  </p>
                  <a
                    href={`/school/documents?kind=id-cards&id=${list.classroom.id}&studentIds=${issuedNow.join(',')}`}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Print the new {issuedNow.length === 1 ? 'card' : 'cards'}
                  </a>
                </div>
              )}

              <Card title={`${list.classroom.label} · ${list.classroom.academicYear}`}>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <a
                    href={`/school/documents?kind=id-cards&id=${list.classroom.id}`}
                    target="_blank"
                    rel="noopener"
                    className={BUTTON}
                  >
                    <IconEye size={16} />
                    Preview all
                  </a>
                  {without.length > 0 && (
                    <form
                      action={issueCardsAction.bind(
                        null,
                        without.map((child) => child.studentId),
                        back,
                      )}
                    >
                      <SubmitButton pendingLabel="Issuing…">
                        Issue {plural(without.length, 'card', 'cards')}
                      </SubmitButton>
                    </form>
                  )}
                </div>
                <p className="mb-4 text-sm text-slate-600">
                  Preview shows the cards without recording anything. Issuing gives each child
                  without a card in use a numbered card, valid till the end of the year.
                </p>
                <ul className="divide-y divide-navy-950/[0.06]">
                  {children.map((child) => (
                    <li key={child.studentId} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div className="min-w-[12rem] flex-1">
                          <Link
                            href={`/school/students/${child.studentId}`}
                            className="font-semibold text-navy-950 hover:text-violet-700"
                          >
                            {child.name}
                          </Link>
                          <p className="text-xs text-slate-500">{child.admissionNo}</p>
                        </div>
                        {child.card ? (
                          <div className="flex flex-wrap items-center gap-3 text-sm">
                            <span className="font-mono font-semibold text-navy-950">
                              {child.card.cardNo}
                            </span>
                            <span className="text-slate-600">
                              till {formatDate(child.card.validUntil)}
                            </span>
                            <CardStatus card={child.card} />
                          </div>
                        ) : (
                          <span className="text-sm text-slate-500">No card issued</span>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={`/school/documents?kind=id-card&id=${child.studentId}`}
                            target="_blank"
                            rel="noopener"
                            className="inline-flex min-h-[40px] items-center rounded-xl px-3 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 hover:bg-navy-50"
                          >
                            {child.card?.status === 'ACTIVE' ? 'Print' : 'Preview'}
                          </a>
                          {child.card?.status !== 'ACTIVE' && (
                            <form action={issueCardsAction.bind(null, [child.studentId], back)}>
                              <SubmitButton variant="secondary" pendingLabel="Issuing…">
                                Issue card
                              </SubmitButton>
                            </form>
                          )}
                        </div>
                      </div>
                      {child.card && <CardManage card={child.card} back={back} />}
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </>
      )}
    </>
  );
}
