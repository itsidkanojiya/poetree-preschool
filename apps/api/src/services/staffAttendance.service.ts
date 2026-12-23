import type { Prisma } from '@prisma/client';
import type {
  DecideStaffRequestInput,
  ListStaffRequestsQuery,
  MyWorkToday,
  Paginated,
  StaffAttendanceDay,
  StaffCorrectionInput,
  StaffCorrectionView,
  StaffDay,
  StaffDayMarkInput,
  StaffMonth,
  StaffPunchInput,
  StaffPunchRefusal,
  StaffPunchResult,
} from '@poetree/shared';
import { prisma, type TenantTransactionClient } from '../db/prisma.js';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { addDays, schoolToday } from '../lib/feeSchedule.js';
import { paginate, toSkipTake } from '../lib/pagination.js';
import { distanceInMetres, staffDay } from '../lib/staffDay.js';
import { writeAuditLog } from './audit.service.js';
import { holdsTeacher } from './roles.service.js';
import { asDate, asDay, assertNotSelf, lockStaff, toSettings } from './staff.service.js';

/**
 * Staff attendance: a check-in and check-out from the teacher's own phone,
 * taken only near the school.
 *
 * The place is read at the moment of the press and at no other time.
 */

/** A phone less sure than this could be anywhere from the gate to the next street. */
const MAX_ACCURACY_METRES = 100;

const NOT_SET_UP =
  'Your school has not set up staff attendance yet. Ask the office to add its location.';
const HAS_LEFT = new Set(['RESIGNED', 'TERMINATED']);

/* -------------------------------------------------------------------------- */
/* Working out days                                                           */
/* -------------------------------------------------------------------------- */

/** Every day from `from` to `to` for these people, by person. */
async function daysFor(
  userIds: string[],
  from: string,
  to: string,
  now: Date,
): Promise<Map<string, StaffDay[]>> {
  const range = { gte: asDate(from), lte: asDate(to) };
  const [settings, profiles, punches, marks, leaves, holidays] = await Promise.all([
    prisma.staffSettings.findFirst(),
    prisma.teacherProfile.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, joinedAt: true, createdAt: true },
    }),
    prisma.staffPunch.findMany({
      where: { userId: { in: userIds }, date: range, accepted: true },
      select: { userId: true, date: true, kind: true, at: true },
      orderBy: { at: 'asc' },
    }),
    prisma.staffDayMark.findMany({
      where: { userId: { in: userIds }, date: range },
      select: { userId: true, date: true, mark: true, note: true },
    }),
    prisma.staffLeave.findMany({
      where: {
        userId: { in: userIds },
        status: 'APPROVED',
        startDate: { lte: range.lte },
        endDate: { gte: range.gte },
      },
      select: {
        userId: true,
        startDate: true,
        endDate: true,
        isHalfDay: true,
        leaveType: { select: { name: true } },
      },
    }),
    prisma.schoolHoliday.findMany({
      where: { startDate: { lte: range.lte }, endDate: { gte: range.gte } },
      select: { startDate: true, endDate: true, title: true },
    }),
  ]);
  if (!settings) return new Map();

  const rules = toSettings(settings);
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  const covers = (row: { startDate: Date; endDate: Date }, date: string): boolean =>
    asDay(row.startDate) <= date && date <= asDay(row.endDate);

  return new Map(
    profiles.map((profile) => {
      // Nobody was absent before they joined, before they had an account to
      // check in with, or before the school began using this.
      const countedFrom = [
        schoolToday(settings.createdAt),
        schoolToday(profile.createdAt),
        ...(profile.joinedAt ? [asDay(profile.joinedAt)] : []),
      ]
        .sort()
        .at(-1)!;
      const own = <T extends { userId: string }>(rows: T[]): T[] =>
        rows.filter((row) => row.userId === profile.userId);
      const [myPunches, myMarks, myLeaves] = [own(punches), own(marks), own(leaves)];

      const days = dates.map((date) => {
        const leave = myLeaves.find((row) => covers(row, date));
        return staffDay({
          date,
          now,
          rules,
          countedFrom,
          punches: myPunches.filter((row) => asDay(row.date) === date),
          mark: myMarks.find((row) => asDay(row.date) === date) ?? null,
          leave: leave ? { type: leave.leaveType.name, half: leave.isHalfDay } : null,
          holiday: holidays.find((row) => covers(row, date))?.title ?? null,
        });
      });
      return [profile.userId, days] as const;
    }),
  );
}

export async function month(userId: string, monthKey: string): Promise<StaffMonth> {
  const staff = await prisma.user.findFirst({
    where: { id: userId, ...holdsTeacher },
    select: { id: true },
  });
  if (!staff) throw ApiError.notFound('Staff member not found');

  const from = `${monthKey}-01`;
  const [year, number] = monthKey.split('-').map(Number) as [number, number];
  const to = asDay(new Date(Date.UTC(year, number, 0)));
  const days = (await daysFor([userId], from, to, new Date())).get(userId) ?? [];

  const totals = { present: 0, absent: 0, leave: 0, late: 0, missingCheckOut: 0 };
  for (const day of days) {
    if (day.status === 'PRESENT' || day.status === 'MISSING_CHECK_OUT') totals.present += 1;
    if (day.status === 'HALF_DAY') totals.present += 0.5;
    if (day.status === 'ABSENT') totals.absent += day.halfDayLeave ? 0.5 : 1;
    if (day.status === 'ON_LEAVE') totals.leave += 1;
    else if (day.halfDayLeave && (day.status === 'HALF_DAY' || day.status === 'ABSENT')) {
      totals.leave += 0.5;
    }
    if (day.late) totals.late += 1;
    if (day.status === 'MISSING_CHECK_OUT') totals.missingCheckOut += 1;
  }
  return { month: monthKey, days, totals };
}

/** The whole staff on one day, and everyone the phone turned away. */
export async function onDate(date?: string): Promise<StaffAttendanceDay> {
  const now = new Date();
  const day = date ?? schoolToday(now);
  const [settings, staff, notable] = await Promise.all([
    prisma.staffSettings.findFirst({ select: { id: true } }),
    prisma.user.findMany({
      where: {
        teacherProfile: {
          is: { removedAt: null, employmentStatus: { notIn: ['RESIGNED', 'TERMINATED'] } },
        },
      },
      select: { id: true, name: true, teacherProfile: { select: { designation: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.staffPunch.findMany({
      where: { date: asDate(day), OR: [{ accepted: false }, { mockLocation: true }] },
      include: { user: { select: { name: true } } },
      orderBy: { at: 'desc' },
      take: 200,
    }),
  ]);

  const days = await daysFor(
    staff.map((person) => person.id),
    day,
    day,
    now,
  );
  return {
    date: day,
    ready: settings !== null,
    staff: staff.flatMap((person) => {
      const own = days.get(person.id)?.[0];
      if (!own) return [];
      return [
        {
          userId: person.id,
          name: person.name,
          designation: person.teacherProfile?.designation ?? null,
          day: own,
          mockLocation: notable.some((p) => p.userId === person.id && p.accepted),
        },
      ];
    }),
    refused: notable
      .filter((punch) => !punch.accepted)
      .map((punch) => ({
        id: punch.id,
        userId: punch.userId,
        name: punch.user.name,
        kind: punch.kind,
        at: punch.at.toISOString(),
        reason: punch.refusedReason as StaffPunchRefusal,
        distanceMetres: punch.distanceMetres,
        accuracyMetres: punch.accuracyMetres,
      })),
  };
}

/* -------------------------------------------------------------------------- */
/* Checking in and out                                                        */
/* -------------------------------------------------------------------------- */

const lastAccepted = (tx: TenantTransactionClient, userId: string, date: string) =>
  tx.staffPunch.findFirst({
    where: { userId, schoolId: requireSchoolId(), date: asDate(date), accepted: true },
    orderBy: { at: 'desc' },
    select: { kind: true },
  });

export async function myToday(userId: string): Promise<MyWorkToday> {
  const now = new Date();
  const today = schoolToday(now);
  const row = await prisma.staffSettings.findFirst();
  if (!row) return { ready: false, settings: null, day: null, next: 'IN' };

  const [days, last] = await Promise.all([
    daysFor([userId], today, today, now),
    prisma.staffPunch.findFirst({
      where: { userId, date: asDate(today), accepted: true },
      orderBy: { at: 'desc' },
      select: { kind: true },
    }),
  ]);
  const { radiusMetres, dayStartMinute, dayEndMinute, graceMinutes } = row;
  return {
    ready: true,
    settings: { radiusMetres, dayStartMinute, dayEndMinute, graceMinutes },
    day: days.get(userId)?.[0] ?? null,
    next: last?.kind === 'IN' ? 'OUT' : 'IN',
  };
}

export async function punch(userId: string, input: StaffPunchInput): Promise<StaffPunchResult> {
  const schoolId = requireSchoolId();
  const settings = await prisma.staffSettings.findFirst();
  if (!settings) throw ApiError.conflict(NOT_SET_UP);

  const profile = await prisma.teacherProfile.findFirst({
    where: { userId, removedAt: null },
    select: { employmentStatus: true },
  });
  if (!profile || HAS_LEFT.has(profile.employmentStatus)) {
    throw ApiError.forbidden('Only the school’s current staff can check in.');
  }

  const distanceMetres = distanceInMetres(
    settings.latitude,
    settings.longitude,
    input.latitude,
    input.longitude,
  );
  const accuracyMetres = Math.round(input.accuracyMetres);
  const reason: StaffPunchRefusal | null =
    accuracyMetres > MAX_ACCURACY_METRES
      ? 'UNSURE_LOCATION'
      : distanceMetres > settings.radiusMetres
        ? 'TOO_FAR'
        : null;

  const saved = await prisma.$transaction(async (tx) => {
    // Two taps, or two phones, one after the other: the second then sees what
    // the first did and is refused.
    await lockStaff(tx, userId);
    const at = new Date();
    const date = schoolToday(at);
    const last = await lastAccepted(tx, userId, date);
    const next = last?.kind === 'IN' ? 'OUT' : 'IN';
    if (input.kind !== next) {
      throw ApiError.conflict(
        next === 'OUT' ? 'You are already checked in.' : 'You are not checked in.',
      );
    }
    return tx.staffPunch.create({
      data: {
        schoolId,
        userId,
        date: asDate(date),
        kind: input.kind,
        at,
        latitude: input.latitude,
        longitude: input.longitude,
        accuracyMetres,
        distanceMetres,
        mockLocation: input.mockLocation,
        accepted: reason === null,
        refusedReason: reason,
      },
      select: { id: true },
    });
  });

  if (reason === null) {
    await writeAuditLog({
      action: input.kind === 'IN' ? 'STAFF_CHECKED_IN' : 'STAFF_CHECKED_OUT',
      entity: 'StaffPunch',
      entityId: saved.id,
      schoolId,
      actorUserId: userId,
    });
  }

  const away =
    distanceMetres >= 1000 ? `${(distanceMetres / 1000).toFixed(1)} km` : `${distanceMetres} m`;
  const message =
    reason === 'UNSURE_LOCATION'
      ? 'Your phone is not sure where it is. Allow precise location for the app, step outside or near a window, and try again.'
      : reason === 'TOO_FAR'
        ? `You are ${away} from school. Check in within ${settings.radiusMetres} m of it.`
        : input.kind === 'IN'
          ? 'Checked in.'
          : 'Checked out.';
  return { accepted: reason === null, reason, message, distanceMetres };
}

/* -------------------------------------------------------------------------- */
/* The office's mark, and corrections                                         */
/* -------------------------------------------------------------------------- */

export async function markDay(
  userId: string,
  input: StaffDayMarkInput,
  actorUserId: string,
): Promise<void> {
  const schoolId = requireSchoolId();
  const staff = await prisma.user.findFirst({
    where: { id: userId, ...holdsTeacher },
    select: { id: true },
  });
  if (!staff) throw ApiError.notFound('Staff member not found');
  assertNotSelf(userId, actorUserId, 'mark your attendance');
  if (input.date > schoolToday(new Date())) {
    throw ApiError.badRequest('That day has not come yet.');
  }
  if (input.mark && input.note.length < 3) {
    throw ApiError.badRequest('Say why you are marking this day by hand.');
  }

  const date = asDate(input.date);
  const before = await prisma.staffDayMark.findFirst({
    where: { userId, date },
    select: { mark: true },
  });
  if (input.mark) {
    const data = { mark: input.mark, note: input.note, markedById: actorUserId };
    await prisma.$transaction((tx) =>
      tx.staffDayMark.upsert({
        where: { userId_date: { userId, date } },
        create: { schoolId, userId, date, ...data },
        update: data,
      }),
    );
  } else {
    await prisma.staffDayMark.deleteMany({ where: { userId, date } });
  }

  await writeAuditLog({
    action: 'STAFF_DAY_MARKED',
    entity: 'User',
    entityId: userId,
    schoolId,
    actorUserId,
    metadata: { date: input.date, from: before?.mark ?? null, to: input.mark, note: input.note },
  });
}

const correctionInclude = {
  user: { select: { id: true, name: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.StaffCorrectionInclude;

type CorrectionRow = Prisma.StaffCorrectionGetPayload<{ include: typeof correctionInclude }>;

const toCorrection = (row: CorrectionRow): StaffCorrectionView => ({
  id: row.id,
  staff: row.user,
  date: asDay(row.date),
  mark: row.mark,
  reason: row.reason,
  status: row.status,
  decidedBy: row.decidedBy?.name ?? null,
  decidedAt: row.decidedAt?.toISOString() ?? null,
  decisionNote: row.decisionNote,
  createdAt: row.createdAt.toISOString(),
});

export async function askCorrection(
  userId: string,
  input: StaffCorrectionInput,
): Promise<StaffCorrectionView> {
  const schoolId = requireSchoolId();
  if (input.date > schoolToday(new Date())) {
    throw ApiError.badRequest('That day has not come yet.');
  }
  const date = asDate(input.date);

  const row = await prisma.$transaction(async (tx) => {
    await lockStaff(tx, userId);
    const waiting = await tx.staffCorrection.findFirst({
      where: { schoolId, userId, date, status: 'PENDING' },
      select: { id: true },
    });
    if (waiting) throw ApiError.conflict('You have already asked about that day.');
    return tx.staffCorrection.create({
      data: { schoolId, userId, date, mark: input.mark, reason: input.reason },
      include: correctionInclude,
    });
  });

  await writeAuditLog({
    action: 'STAFF_CORRECTION_ASKED',
    entity: 'StaffCorrection',
    entityId: row.id,
    schoolId,
    actorUserId: userId,
    metadata: { date: input.date, mark: input.mark },
  });
  return toCorrection(row);
}

export async function myCorrections(userId: string): Promise<StaffCorrectionView[]> {
  const rows = await prisma.staffCorrection.findMany({
    where: { userId },
    include: correctionInclude,
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return rows.map(toCorrection);
}

export async function listCorrections(
  query: ListStaffRequestsQuery,
): Promise<Paginated<StaffCorrectionView>> {
  const where: Prisma.StaffCorrectionWhereInput = {
    user: holdsTeacher,
    ...(query.status ? { status: query.status } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.staffCorrection.findMany({
      where,
      include: correctionInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      ...toSkipTake(query),
    }),
    prisma.staffCorrection.count({ where }),
  ]);
  return paginate(rows.map(toCorrection), total, query);
}

/** Approving one marks the day, as the office would by hand. */
export async function decideCorrection(
  id: string,
  input: DecideStaffRequestInput,
  actorUserId: string,
): Promise<StaffCorrectionView> {
  const schoolId = requireSchoolId();
  const existing = await prisma.staffCorrection.findFirst({ where: { id } });
  if (!existing) throw ApiError.notFound('Request not found');
  assertNotSelf(existing.userId, actorUserId, 'answer your request');

  await prisma.$transaction(async (tx) => {
    const decided = await tx.staffCorrection.updateMany({
      where: { id, schoolId, status: 'PENDING' },
      data: {
        status: input.approve ? 'APPROVED' : 'REJECTED',
        decidedById: actorUserId,
        decidedAt: new Date(),
        decisionNote: input.note || null,
      },
    });
    if (decided.count === 0) throw ApiError.conflict('This has already been answered.');

    if (input.approve) {
      const { userId, date } = existing;
      const data = { mark: existing.mark, note: existing.reason, markedById: actorUserId };
      await tx.staffDayMark.upsert({
        where: { userId_date: { userId, date } },
        create: { schoolId, userId, date, ...data },
        update: data,
      });
    }
  });

  await writeAuditLog({
    action: 'STAFF_CORRECTION_DECIDED',
    entity: 'StaffCorrection',
    entityId: id,
    schoolId,
    actorUserId,
    metadata: { approved: input.approve, date: asDay(existing.date), mark: existing.mark },
  });
  return toCorrection(
    await prisma.staffCorrection.findFirstOrThrow({ where: { id }, include: correctionInclude }),
  );
}
