import Link from 'next/link';
import type { Metadata } from 'next';
import type { AcademicYearSummary, ClassroomSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { formatDate } from '@/lib/format';
import { IconCalendar, IconClassroom, IconIdCard, IconPlus } from '@/components/icons';
import { ExcelExportButton } from '@/components/excel-export';
import { DeleteButton } from '@/components/ui/delete-button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { deleteClassroomAction } from '../delete-actions';
import { OutcomeToast } from '../outcome-toast';
import { deleteAcademicYearAction, makeCurrentYearAction } from './actions';

export const metadata: Metadata = { title: 'Classrooms · Poetree' };

const SMALL_BUTTON =
  'inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-navy-50';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Children against places, as a bar; no bar when the class has no limit. */
function Seats({ classroom }: { classroom: ClassroomSummary }) {
  const { studentCount, capacity } = classroom;
  if (!capacity) {
    return <p className="text-sm text-slate-600">{plural(studentCount, 'child', 'children')}</p>;
  }
  const share = Math.min(100, Math.round((studentCount / capacity) * 100));
  const full = studentCount >= capacity;
  return (
    <div>
      <p className="text-sm text-slate-600">
        <span className="font-semibold text-navy-950">{studentCount}</span> of {capacity} places
        {full && <span className="ml-1 font-semibold text-amber-700">· full</span>}
      </p>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-violet-100"
        role="img"
        aria-label={`${studentCount} of ${capacity} places taken`}
      >
        <div
          className={`h-full rounded-full ${full ? 'bg-amber-500' : 'bg-violet-500'}`}
          style={{ width: `${share}%` }}
        />
      </div>
    </div>
  );
}

function ClassroomCard({ classroom }: { classroom: ClassroomSummary }) {
  const name = `${classroom.classLevel.name} ${classroom.section}`;
  return (
    <li className="flex flex-col rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-950/[0.07]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-extrabold text-navy-950">
            {classroom.classLevel.name}
          </p>
          <p className="mt-0.5 text-sm text-slate-600">
            {classroom.classTeacher?.name ?? (
              <span className="text-slate-500">No class teacher yet</span>
            )}
          </p>
        </div>
        <span className="shrink-0 rounded-xl bg-violet-100 px-3 py-1 text-sm font-bold text-violet-800">
          {classroom.section}
        </span>
      </div>

      <div className="mt-4">
        <Seats classroom={classroom} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-navy-950/[0.06] pt-4">
        <Link href={`/school/classrooms/${classroom.id}/edit`} className={SMALL_BUTTON}>
          Edit
        </Link>
        {classroom.studentCount > 0 && (
          <Link href={`/school/id-cards?classroomId=${classroom.id}`} className={SMALL_BUTTON}>
            <IconIdCard size={16} />
            ID cards
          </Link>
        )}
        {classroom.studentCount === 0 ? (
          <DeleteButton
            action={deleteClassroomAction.bind(null, classroom.id)}
            title={`Delete ${name}?`}
            body={
              <>
                <p>
                  The class is erased with its timetable, homework, attendance registers and report
                  cards. Nobody is in it now.
                </p>
                <p>
                  Children who were in it before keep their own records, but no longer show that
                  they were in this class.
                </p>
              </>
            }
          />
        ) : (
          // Why there is no Delete, rather than a button that only says no.
          <span className="text-xs text-slate-500">
            To delete it, move its {plural(classroom.studentCount, 'child', 'children')} first.
          </span>
        )}
      </div>
    </li>
  );
}

/** A year's heading: its dates, whether it is current, and what can be done with it. */
function YearHeader({ year }: { year: AcademicYearSummary }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={`year-${year.id}`} className="font-display text-xl font-extrabold text-navy-950">
          {year.name}
        </h2>
        {year.isCurrent && <Pill tone="gold">Current year</Pill>}
        <span className="text-sm text-slate-600">
          {formatDate(year.startDate)} – {formatDate(year.endDate)} ·{' '}
          {plural(year.classroomCount, 'class', 'classes')}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!year.isCurrent && (
          <ConfirmButton
            action={makeCurrentYearAction.bind(null, year.id)}
            label="Make current"
            title={`Make ${year.name} the current year?`}
            body="New children, registrations and the attendance register use the current year. The year that is current now stops being it; nothing in it changes."
            confirmLabel="Make current"
            className={SMALL_BUTTON}
          />
        )}
        <Link href={`/school/classrooms/academic-years/${year.id}/edit`} className={SMALL_BUTTON}>
          Edit
        </Link>
        {year.classroomCount === 0 && !year.isCurrent && (
          <DeleteButton
            action={deleteAcademicYearAction.bind(null, year.id)}
            title={`Delete ${year.name}?`}
            body="The year is deleted with its holidays. It has no classes; a year with children, fees or registers cannot be deleted."
          />
        )}
      </div>
    </div>
  );
}

export default async function ClassroomsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; who?: string; problem?: string }>;
}) {
  const [classrooms, academicYears, standards, outcome] = await Promise.all([
    apiFetch<ClassroomSummary[]>('/classrooms'),
    apiFetch<AcademicYearSummary[]>('/academic-years'),
    apiFetch<Array<{ id: string; name: string }>>('/class-levels'),
    searchParams,
  ]);

  // The current year first, then the rest newest first.
  const years = [...academicYears].sort(
    (a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.startDate.localeCompare(a.startDate),
  );
  const byYear = (yearId: string) =>
    classrooms
      .filter((classroom) => classroom.academicYear.id === yearId)
      .sort(
        (a, b) =>
          a.classLevel.name.localeCompare(b.classLevel.name) || a.section.localeCompare(b.section),
      );

  return (
    <>
      <PageHeader
        title="Classrooms"
        icon={<IconClassroom size={22} />}
        area="classes"
        description="Each year's classes, their teachers and places. Children, registers and fees belong to a class in a year."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ExcelExportButton
              endpoint="/school/exports"
              type="classes"
              title="Export classes to Excel"
              filters={[
                {
                  name: 'academicYearId',
                  label: 'Academic year',
                  allLabel: 'This year',
                  initial: academicYears.find((y) => y.isCurrent)?.id,
                  options: academicYears.map((y) => ({ value: y.id, label: y.name })),
                },
                {
                  name: 'classLevelId',
                  label: 'Standard',
                  allLabel: 'All standards',
                  options: standards.map((s) => ({ value: s.id, label: s.name })),
                },
              ]}
            />
            <Link
              href="/school/classrooms/academic-years/new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-navy-50"
            >
              <IconCalendar size={17} />
              Add academic year
            </Link>
            <Link
              href="/school/classrooms/new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-semibold text-white shadow-raised transition-colors hover:bg-violet-700"
            >
              <IconPlus size={17} />
              Add classroom
            </Link>
          </div>
        }
      />

      <OutcomeToast
        outcome={outcome}
        removed={(name) => `${name} is removed.`}
        restored={(name) => `${name} is back.`}
        messages={{
          'class-saved': (name) => `${name} is saved.`,
          'year-saved': (name) => `${name} is saved.`,
          'year-current': (name) => `${name} is the current year now.`,
        }}
      />

      {years.length === 0 ? (
        <Card>
          <EmptyState
            title="No academic year yet"
            description="Add the school's year first — 2026-27 — then its classes."
          />
        </Card>
      ) : (
        <div className="space-y-10">
          {years.map((year) => {
            const rooms = byYear(year.id);
            return (
              <section key={year.id} aria-labelledby={`year-${year.id}`}>
                <YearHeader year={year} />
                {rooms.length === 0 ? (
                  <div className="rounded-3xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-6 py-8 text-center">
                    <p className="text-sm text-slate-600">No classes in {year.name} yet.</p>
                    <Link
                      href="/school/classrooms/new"
                      className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-violet-700 hover:text-violet-900"
                    >
                      <IconPlus size={16} />
                      Add a classroom
                    </Link>
                  </div>
                ) : (
                  <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {rooms.map((classroom) => (
                      <ClassroomCard key={classroom.id} classroom={classroom} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
