import type { StaffDay, StaffMark, StaffPunchKind } from '@poetree/shared';
import { schoolToday } from './feeSchedule.js';

/**
 * A staff member's day, worked out from what is known about it.
 *
 * Never stored: approving a leave, adding a holiday or correcting a check-out
 * puts the day right by itself, with nothing to go back and recalculate.
 */

export interface StaffDayRules {
  dayStartMinute: number;
  dayEndMinute: number;
  graceMinutes: number;
  halfDayMinutes: number;
  weeklyOff: number[];
}

export interface StaffDayFacts {
  /** YYYY-MM-DD, on the school's calendar. */
  date: string;
  now: Date;
  rules: StaffDayRules;
  /** The first day that counts: before it nobody can be absent. */
  countedFrom: string;
  /** Accepted ones only, oldest first. */
  punches: Array<{ kind: StaffPunchKind; at: Date }>;
  mark: { mark: StaffMark; note: string } | null;
  leave: { type: string; half: boolean } | null;
  holiday: string | null;
}

const IST_OFFSET_MINUTES = 5 * 60 + 30;

/** Minutes after midnight on the school's clock. */
function minuteOfDay(at: Date): number {
  const minutes = at.getUTCHours() * 60 + at.getUTCMinutes() + IST_OFFSET_MINUTES;
  return minutes % 1440;
}

export function staffDay(facts: StaffDayFacts): StaffDay {
  const { date, now, rules, punches, mark, leave, holiday } = facts;
  const today = schoolToday(now);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const weeklyOff = rules.weeklyOff.includes(weekday);

  // Minutes at school: each check-in to the check-out after it.
  let worked = 0;
  let openSince: Date | null = null;
  let lastOut: Date | null = null;
  for (const punch of punches) {
    if (punch.kind === 'IN') {
      openSince = punch.at;
    } else if (openSince) {
      worked += Math.floor((punch.at.getTime() - openSince.getTime()) / 60_000);
      openSince = null;
      lastOut = punch.at;
    }
  }
  const firstIn = punches.find((punch) => punch.kind === 'IN')?.at ?? null;

  const day: StaffDay = {
    date,
    status: 'NONE',
    late: false,
    leftEarly: false,
    halfDayLeave: leave?.half ?? false,
    leaveType: leave?.type ?? null,
    holiday,
    firstInAt: firstIn?.toISOString() ?? null,
    lastOutAt: openSince ? null : (lastOut?.toISOString() ?? null),
    workedMinutes: worked,
    officeNote: mark?.note ?? null,
  };

  // The office's word outranks what the phone recorded.
  if (mark) return { ...day, status: mark.mark };
  if (date < facts.countedFrom) return day;

  if (!firstIn) {
    if (holiday) return { ...day, status: 'HOLIDAY' };
    if (weeklyOff) return { ...day, status: 'WEEKLY_OFF' };
  }
  if (leave && !leave.half) return { ...day, status: 'ON_LEAVE' };

  if (!firstIn) {
    if (date > today) return day;
    return { ...day, status: date === today ? 'NOT_YET' : 'ABSENT' };
  }

  // Coming in on a day off is never late, and half a day of leave moves the
  // hours by an amount nobody has told us.
  const keepsHours = !holiday && !weeklyOff && !leave;
  const over = date < today || minuteOfDay(now) >= rules.dayEndMinute;

  day.late = keepsHours && minuteOfDay(firstIn) > rules.dayStartMinute + rules.graceMinutes;
  if (openSince) return { ...day, status: date < today ? 'MISSING_CHECK_OUT' : 'PRESENT' };

  day.leftEarly =
    keepsHours && over && lastOut !== null && minuteOfDay(lastOut) < rules.dayEndMinute;
  // Out for an hour in the middle of the day is not half a day until it ends.
  const half = leave?.half || (keepsHours && over && worked < rules.halfDayMinutes);
  return { ...day, status: half ? 'HALF_DAY' : 'PRESENT' };
}

const EARTH_RADIUS_METRES = 6_371_000;

/** Between two points, along the ground. */
export function distanceInMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (degrees: number): number => (degrees * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(a))));
}
