import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { StaffMonth, StaffRecordList } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, PageHeader, StatTile } from '@/components/ui/layout';
import { TCell, THead, TRow, Table } from '@/components/ui/table';
import { DayStatus, clock, hours, schoolDay } from '../../day-status';
import { MarkDayButton } from '../../mark-day';
import { RecordForm } from './record-form';

export const metadata: Metadata = { title: 'Staff record · Poetree' };

const monthAway = (month: string, by: number): string => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthName = (month: string): string =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** One teacher: their month, then the details the school keeps on them. */
export default async function StaffRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { id } = await params;
  if (!ID.test(id)) notFound();
  const today = schoolDay();
  const thisMonth = today.slice(0, 7);
  const asked = (await searchParams).month;
  const month = asked && /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) ? asked : thisMonth;

  const list = await apiFetch<StaffRecordList>('/staff/records');
  const record = list.items.find((person) => person.userId === id);
  if (!record) notFound();
  const attendance = await apiFetch<StaffMonth>(`/staff/attendance/${id}`, { query: { month } });

  const used = (key: 'designation' | 'department') =>
    [...new Set(list.items.map((person) => person[key]).filter((v): v is string => !!v))].sort();
  const days = attendance.days.filter((day) => day.date <= today || day.status === 'ON_LEAVE');
  const base = `/school/staff/records/${id}`;
  const step = 'font-medium text-navy-700 underline underline-offset-4';

  return (
    <>
      <PageHeader
        title={record.name}
        eyebrow={
          <Link href="/school/staff/records" className="text-sm font-medium text-navy-700">
            ← Staff records
          </Link>
        }
        description={
          [record.designation, record.phone, record.email].filter(Boolean).join(' · ') || undefined
        }
      />
      <div className="space-y-5">
        <Card
          title={monthName(month)}
          action={
            <div className="flex gap-4 text-sm">
              <Link className={step} href={`${base}?month=${monthAway(month, -1)}`}>
                Month before
              </Link>
              {month < thisMonth && (
                <Link className={step} href={`${base}?month=${monthAway(month, 1)}`}>
                  Month after
                </Link>
              )}
            </div>
          }
        >
          {attendance.days.length === 0 ? (
            <EmptyState
              title="Nothing recorded"
              description="Set the school’s location under Check-in rules & leave to begin."
            />
          ) : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Days present" value={attendance.totals.present} tone="good" />
                <StatTile label="Absent" value={attendance.totals.absent} tone="critical" />
                <StatTile label="On leave" value={attendance.totals.leave} tone="sky" />
                <StatTile label="Late" value={attendance.totals.late} tone="warning" />
              </div>
              <Table>
                <THead
                  columns={[
                    'Date',
                    'Day',
                    'In',
                    'Out',
                    'At school',
                    { label: 'Mark', hidden: true },
                  ]}
                />
                <tbody>
                  {days.map((day) => (
                    <TRow key={day.date}>
                      <TCell>{formatDate(day.date)}</TCell>
                      <TCell>
                        <DayStatus day={day} />
                        {day.officeNote && (
                          <span className="mt-1 block text-xs text-slate-500">
                            {day.officeNote}
                          </span>
                        )}
                      </TCell>
                      <TCell>{clock(day.firstInAt)}</TCell>
                      <TCell>{clock(day.lastOutAt)}</TCell>
                      <TCell>{hours(day.workedMinutes)}</TCell>
                      <TCell numeric>
                        {day.date <= today && (
                          <MarkDayButton userId={id} name={record.name} day={day} />
                        )}
                      </TCell>
                    </TRow>
                  ))}
                </tbody>
              </Table>
            </>
          )}
        </Card>
        <Card
          title="Record"
          description="Seen by the school admin and whoever holds Staff records."
        >
          <RecordForm
            record={record}
            managers={list.managers}
            designations={used('designation')}
            departments={used('department')}
          />
        </Card>
      </div>
    </>
  );
}
