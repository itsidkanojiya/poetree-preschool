import type { Metadata } from 'next';
import type { Paginated, StaffCorrectionView, StaffLeaveView } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { Pagination } from '@/components/ui/table';
import { TabStrip } from '@/components/ui/tab-strip';
import { IconCalendar } from '@/components/icons';
import { RequestRow } from './decide';

export const metadata: Metadata = { title: 'Staff leave · Poetree' };

const STATUS = {
  PENDING: { label: 'Waiting', tone: 'gold' },
  APPROVED: { label: 'Approved', tone: 'good' },
  REJECTED: { label: 'Refused', tone: 'bad' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
} as const;

function Decision({ row }: { row: StaffLeaveView | StaffCorrectionView }) {
  if (!row.decidedAt) return null;
  return (
    <p className="mt-1 text-xs text-slate-500">
      {row.status === 'APPROVED' ? 'Approved' : 'Answered'} by {row.decidedBy ?? 'the office'},{' '}
      {formatDate(row.decidedAt)}
      {row.decisionNote ? `: ${row.decisionNote}` : ''}
    </p>
  );
}

/** Teachers asking for leave, or for a day's attendance to be put right. */
export default async function StaffLeavePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const { tab, page = '1' } = await searchParams;
  const kind = tab === 'corrections' ? 'corrections' : 'leave';
  const query = (forKind: string) => ({ page: kind === forKind ? page : '1', pageSize: 20 });
  const [leave, corrections, leaveWaiting, correctionsWaiting] = await Promise.all([
    apiFetch<Paginated<StaffLeaveView>>('/staff/leave', { query: query('leave') }),
    apiFetch<Paginated<StaffCorrectionView>>('/staff/corrections', {
      query: query('corrections'),
    }),
    apiFetch<Paginated<StaffLeaveView>>('/staff/leave', {
      query: { status: 'PENDING', pageSize: 1 },
    }),
    apiFetch<Paginated<StaffCorrectionView>>('/staff/corrections', {
      query: { status: 'PENDING', pageSize: 1 },
    }),
  ]);
  const shown = kind === 'leave' ? leave : corrections;

  return (
    <>
      <PageHeader
        title="Staff leave"
        icon={<IconCalendar size={22} />}
        description="Teachers ask in the app and see your answer there. Nobody can answer their own request."
      />
      <TabStrip
        current={kind}
        tabs={[
          {
            key: 'leave',
            label: 'Leave',
            href: '/school/staff-leave',
            badge: leaveWaiting.total || undefined,
          },
          {
            key: 'corrections',
            label: 'Attendance corrections',
            href: '/school/staff-leave?tab=corrections',
            badge: correctionsWaiting.total || undefined,
          },
        ]}
      />
      <Card>
        {shown.items.length === 0 ? (
          <EmptyState
            title={kind === 'leave' ? 'No leave asked for' : 'No corrections asked for'}
            description="When a teacher asks in the app, it appears here."
          />
        ) : (
          <ul className="divide-y divide-navy-950/[0.06]">
            {kind === 'leave'
              ? leave.items.map((row) => (
                  <RequestRow
                    key={row.id}
                    kind="leave"
                    id={row.id}
                    pending={row.status === 'PENDING'}
                  >
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-navy-950">{row.staff.name}</span>
                      <Pill tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Pill>
                    </p>
                    <p className="mt-1">
                      {row.leaveType.name}
                      {row.leaveType.paid ? '' : ' (unpaid)'}, {formatDate(row.startDate)}
                      {row.endDate === row.startDate ? '' : ` to ${formatDate(row.endDate)}`},{' '}
                      {row.isHalfDay
                        ? 'half a day'
                        : `${row.days} working ${row.days === 1 ? 'day' : 'days'}`}
                    </p>
                    <p className="mt-1">{row.reason}</p>
                    <Decision row={row} />
                  </RequestRow>
                ))
              : corrections.items.map((row) => (
                  <RequestRow
                    key={row.id}
                    kind="corrections"
                    id={row.id}
                    pending={row.status === 'PENDING'}
                  >
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-navy-950">{row.staff.name}</span>
                      <Pill tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Pill>
                    </p>
                    <p className="mt-1">
                      Asks to be marked {row.mark === 'HALF_DAY' ? 'here half the day' : 'present'}{' '}
                      on {formatDate(row.date)}
                    </p>
                    <p className="mt-1">{row.reason}</p>
                    <Decision row={row} />
                  </RequestRow>
                ))}
          </ul>
        )}
        <Pagination
          page={shown.page}
          totalPages={shown.totalPages}
          total={shown.total}
          basePath={
            kind === 'leave' ? '/school/staff-leave' : '/school/staff-leave?tab=corrections'
          }
          noun={['request', 'requests']}
        />
      </Card>
    </>
  );
}
