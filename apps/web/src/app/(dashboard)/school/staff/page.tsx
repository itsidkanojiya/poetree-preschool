import type { Metadata } from 'next';
import Link from 'next/link';
import type { StaffAttendanceDay } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, PageHeader, Pill, StatTile } from '@/components/ui/layout';
import { TCell, THead, TPrimary, TRow, Table } from '@/components/ui/table';
import { Input } from '@/components/ui/form';
import { IconClock } from '@/components/icons';
import { DayStatus, clock, hours, schoolDay } from './day-status';
import { MarkDayButton } from './mark-day';
import { StaffTabs } from './tabs';

export const metadata: Metadata = { title: 'Staff attendance · Poetree' };

const metres = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(1)} km` : `${value} m`;

/** Who is in on one day, and who the phone turned away. */
export default async function StaffAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const today = schoolDay();
  const asked = (await searchParams).date;
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today;
  const result = await apiFetch<StaffAttendanceDay>('/staff/attendance', { query: { date } });

  const count = (...statuses: string[]) =>
    result.staff.filter((row) => statuses.includes(row.day.status)).length;

  return (
    <>
      <PageHeader
        title="Staff"
        icon={<IconClock size={22} />}
        description="Teachers check in and out from the app, only when they are at school."
      />
      <StaffTabs current="attendance" />

      {!result.ready ? (
        <EmptyState
          title="Set the school’s location first"
          description="Teachers can check in once you have saved where the school is and its hours."
          action={
            <Link
              href="/school/staff/settings"
              className="mt-4 inline-flex rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-medium text-white"
            >
              Set the location
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          <form className="flex max-w-xs items-end gap-2" action="/school/staff">
            <Input type="date" name="date" defaultValue={date} max={today} aria-label="Date" />
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-medium text-white"
            >
              Show
            </button>
          </form>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="In school"
              value={count('PRESENT', 'HALF_DAY', 'MISSING_CHECK_OUT')}
              tone="good"
            />
            <StatTile
              label={date === today ? 'Not in yet' : 'Absent'}
              value={count('NOT_YET', 'ABSENT')}
              tone="critical"
            />
            <StatTile label="On leave" value={count('ON_LEAVE')} tone="sky" />
            <StatTile
              label="Late"
              value={result.staff.filter((row) => row.day.late).length}
              tone="warning"
            />
          </div>

          <Card title={date === today ? 'Today' : formatDate(date)}>
            {result.staff.length === 0 ? (
              <EmptyState title="No staff yet" description="Add teachers under Teachers." />
            ) : (
              <Table>
                <THead
                  columns={[
                    'Name',
                    'Day',
                    'In',
                    'Out',
                    'At school',
                    { label: 'Mark', hidden: true },
                  ]}
                />
                <tbody>
                  {result.staff.map((row) => (
                    <TRow key={row.userId}>
                      <TCell>
                        <Link href={`/school/staff/records/${row.userId}`}>
                          <TPrimary sub={row.designation ?? undefined}>{row.name}</TPrimary>
                        </Link>
                      </TCell>
                      <TCell>
                        <DayStatus day={row.day} />
                        {row.mockLocation && (
                          <span className="mt-1 block">
                            <Pill tone="bad">Phone reported a fake location</Pill>
                          </span>
                        )}
                      </TCell>
                      <TCell>{clock(row.day.firstInAt)}</TCell>
                      <TCell>{clock(row.day.lastOutAt)}</TCell>
                      <TCell>{hours(row.day.workedMinutes)}</TCell>
                      <TCell numeric>
                        <MarkDayButton userId={row.userId} name={row.name} day={row.day} />
                      </TCell>
                    </TRow>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          {result.refused.length > 0 && (
            <Card
              title="Turned away"
              description="Tries the app refused. If someone was really at school, mark their day above."
            >
              <ul className="divide-y divide-navy-950/[0.06]">
                {result.refused.map((row) => (
                  <li key={row.id} className="py-2.5 text-sm text-slate-600">
                    <span className="font-medium text-navy-950">{row.name}</span>,{' '}
                    {row.kind === 'IN' ? 'checking in' : 'checking out'} at {clock(row.at)}:{' '}
                    {row.reason === 'TOO_FAR'
                      ? `${metres(row.distanceMetres)} from school`
                      : `the phone was only sure to within ${metres(row.accuracyMetres)}`}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
