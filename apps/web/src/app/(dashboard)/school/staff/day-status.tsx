import { STAFF_DAY_STATUS_LABELS, type StaffDay, type StaffDayStatus } from '@poetree/shared';
import { Pill } from '@/components/ui/layout';

const TONES: Record<StaffDayStatus, 'neutral' | 'brand' | 'gold' | 'good' | 'bad'> = {
  PRESENT: 'good',
  HALF_DAY: 'gold',
  ABSENT: 'bad',
  ON_LEAVE: 'brand',
  MISSING_CHECK_OUT: 'gold',
  NOT_YET: 'neutral',
  HOLIDAY: 'neutral',
  WEEKLY_OFF: 'neutral',
  NONE: 'neutral',
};

/** A day in words: its status, then whatever else is worth knowing about it. */
export function DayStatus({ day }: { day: StaffDay }) {
  if (day.status === 'NONE') return <span className="text-slate-400">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Pill tone={TONES[day.status]}>
        {day.holiday && day.status === 'HOLIDAY'
          ? day.holiday
          : day.status === 'ON_LEAVE' && day.leaveType
            ? day.leaveType
            : STAFF_DAY_STATUS_LABELS[day.status]}
      </Pill>
      {day.late && <Pill tone="gold">Late</Pill>}
      {day.leftEarly && <Pill tone="gold">Left early</Pill>}
      {day.halfDayLeave && <Pill tone="brand">Half on leave</Pill>}
      {day.officeNote !== null && <Pill>By the office</Pill>}
    </span>
  );
}

/** Times on the school's clock, wherever the server is. */
export const clock = (value: string | null): string =>
  value
    ? new Date(value).toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    : '—';

export const hours = (minutes: number): string =>
  minutes === 0 ? '—' : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

/** Today on the school's calendar, YYYY-MM-DD. */
export const schoolDay = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
