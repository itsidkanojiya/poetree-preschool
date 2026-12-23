import type { Prisma } from '@prisma/client';
import type {
  ApplyLeaveInput,
  DecideStaffRequestInput,
  LeaveBalance,
  ListStaffRequestsQuery,
  MyLeave,
  Paginated,
  StaffLeaveView,
} from '@poetree/shared';
import { prisma, type TenantTransactionClient } from '../db/prisma.js';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { addDays, schoolToday } from '../lib/feeSchedule.js';
import { paginate, toSkipTake } from '../lib/pagination.js';
import { writeAuditLog } from './audit.service.js';
import { holdsTeacher } from './roles.service.js';
import { asDate, asDay, assertNotSelf, lockStaff, toSettings } from './staff.service.js';

/**
 * Staff leave: asked for in the app, answered in the portal.
 *
 * Days are counted in halves so that half a day is a whole number, and only
 * working days count: a Sunday or a holiday inside a leave costs nothing.
 */

const leaveInclude = {
  user: { select: { id: true, name: true } },
  leaveType: { select: { id: true, name: true, paid: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.StaffLeaveInclude;

type LeaveRow = Prisma.StaffLeaveGetPayload<{ include: typeof leaveInclude }>;

const toLeave = (row: LeaveRow): StaffLeaveView => ({
  id: row.id,
  staff: row.user,
  leaveType: row.leaveType,
  startDate: asDay(row.startDate),
  endDate: asDay(row.endDate),
  days: row.halfDays / 2,
  isHalfDay: row.isHalfDay,
  reason: row.reason,
  status: row.status,
  decidedBy: row.decidedBy?.name ?? null,
  decidedAt: row.decidedAt?.toISOString() ?? null,
  decisionNote: row.decisionNote,
  createdAt: row.createdAt.toISOString(),
});

/**
 * The year an allowance runs over: the school's academic year holding this
 * day, or the calendar year when it has none. A leave across two years counts
 * against the one it starts in.
 */
async function leaveYear(day: string): Promise<{ from: Date; to: Date }> {
  const date = asDate(day);
  const year = await prisma.academicYear.findFirst({
    where: { startDate: { lte: date }, endDate: { gte: date } },
    select: { startDate: true, endDate: true },
    orderBy: { startDate: 'desc' },
  });
  if (year) return { from: year.startDate, to: year.endDate };
  const calendar = day.slice(0, 4);
  return { from: asDate(`${calendar}-01-01`), to: asDate(`${calendar}-12-31`) };
}

/** Half-days of one leave taken or asked for in a year. */
async function usedHalfDays(
  tx: TenantTransactionClient,
  userId: string,
  leaveTypeId: string,
  year: { from: Date; to: Date },
  statuses: Array<'PENDING' | 'APPROVED'>,
): Promise<number> {
  const sum = await tx.staffLeave.aggregate({
    where: {
      schoolId: requireSchoolId(),
      userId,
      leaveTypeId,
      status: { in: statuses },
      startDate: { gte: year.from, lte: year.to },
    },
    _sum: { halfDays: true },
  });
  return sum._sum.halfDays ?? 0;
}

const inDays = (halfDays: number): string => {
  const days = halfDays / 2;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
};

export async function apply(userId: string, input: ApplyLeaveInput): Promise<StaffLeaveView> {
  const schoolId = requireSchoolId();
  const [settings, type] = await Promise.all([
    prisma.staffSettings.findFirst(),
    prisma.leaveType.findFirst({ where: { id: input.leaveTypeId, isActive: true } }),
  ]);
  if (!settings) throw ApiError.conflict('Your school has not set up staff leave yet.');
  if (!type) throw ApiError.badRequest('Choose a leave from the list.');

  const startDate = asDate(input.startDate);
  const endDate = asDate(input.endDate);
  const holidays = await prisma.schoolHoliday.findMany({
    where: { startDate: { lte: endDate }, endDate: { gte: startDate } },
    select: { startDate: true, endDate: true },
  });
  const { weeklyOff } = toSettings(settings);
  let workingDays = 0;
  for (let day = input.startDate; day <= input.endDate; day = addDays(day, 1)) {
    const date = asDate(day);
    const off =
      weeklyOff.includes(date.getUTCDay()) ||
      holidays.some((row) => row.startDate <= date && date <= row.endDate);
    if (!off) workingDays += 1;
  }
  if (workingDays === 0) {
    throw ApiError.badRequest('The school is closed then, so no leave is needed.');
  }
  const halfDays = input.isHalfDay ? 1 : workingDays * 2;
  const year = await leaveYear(input.startDate);

  const row = await prisma.$transaction(async (tx) => {
    // The overlap and the balance are both read here, so two requests sent
    // together cannot each miss the other.
    await lockStaff(tx, userId);
    const clash = await tx.staffLeave.findFirst({
      where: {
        schoolId,
        userId,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      select: { id: true },
    });
    if (clash) throw ApiError.conflict('You already have leave on one of those days.');

    if (type.daysPerYear !== null) {
      const used = await usedHalfDays(tx, userId, type.id, year, ['PENDING', 'APPROVED']);
      const left = Math.max(0, type.daysPerYear * 2 - used);
      if (halfDays > left) {
        throw ApiError.conflict(
          `You have ${inDays(left)} of ${type.name} left this year, and this needs ${inDays(halfDays)}.`,
        );
      }
    }
    return tx.staffLeave.create({
      data: {
        schoolId,
        userId,
        leaveTypeId: type.id,
        startDate,
        endDate,
        halfDays,
        isHalfDay: input.isHalfDay,
        reason: input.reason,
      },
      include: leaveInclude,
    });
  });

  await writeAuditLog({
    action: 'STAFF_LEAVE_ASKED',
    entity: 'StaffLeave',
    entityId: row.id,
    schoolId,
    actorUserId: userId,
    metadata: { from: input.startDate, to: input.endDate, days: halfDays / 2 },
  });
  return toLeave(row);
}

export async function mine(userId: string): Promise<MyLeave> {
  const year = await leaveYear(schoolToday(new Date()));
  const [settings, types, requests, sums] = await Promise.all([
    prisma.staffSettings.findFirst({ select: { id: true } }),
    prisma.leaveType.findMany({
      where: { isActive: true },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    }),
    prisma.staffLeave.findMany({
      where: { userId },
      include: leaveInclude,
      orderBy: { startDate: 'desc' },
      take: 100,
    }),
    prisma.staffLeave.groupBy({
      by: ['leaveTypeId', 'status'],
      where: {
        userId,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { gte: year.from, lte: year.to },
      },
      _sum: { halfDays: true },
    }),
  ]);

  const total = (leaveTypeId: string, status: string): number =>
    (sums.find((row) => row.leaveTypeId === leaveTypeId && row.status === status)?._sum.halfDays ??
      0) / 2;
  const balances: LeaveBalance[] = types.map((type) => {
    const used = total(type.id, 'APPROVED');
    const pending = total(type.id, 'PENDING');
    return {
      leaveTypeId: type.id,
      name: type.name,
      paid: type.paid,
      allowance: type.daysPerYear,
      used,
      pending,
      remaining: type.daysPerYear === null ? null : Math.max(0, type.daysPerYear - used - pending),
    };
  });
  return { ready: settings !== null, balances, requests: requests.map(toLeave) };
}

/** Theirs to take back while it waits, or before it begins. */
export async function cancel(userId: string, id: string): Promise<StaffLeaveView> {
  const schoolId = requireSchoolId();
  const existing = await prisma.staffLeave.findFirst({ where: { id, userId } });
  if (!existing) throw ApiError.notFound('Leave not found');

  const cancelled = await prisma.staffLeave.updateMany({
    where: {
      id,
      userId,
      OR: [
        { status: 'PENDING' },
        { status: 'APPROVED', startDate: { gt: asDate(schoolToday(new Date())) } },
      ],
    },
    data: { status: 'CANCELLED' },
  });
  if (cancelled.count === 0) {
    throw ApiError.conflict('This leave can no longer be cancelled. Speak to the office.');
  }

  await writeAuditLog({
    action: 'STAFF_LEAVE_CANCELLED',
    entity: 'StaffLeave',
    entityId: id,
    schoolId,
    actorUserId: userId,
    metadata: { was: existing.status },
  });
  return toLeave(
    await prisma.staffLeave.findFirstOrThrow({ where: { id }, include: leaveInclude }),
  );
}

export async function list(query: ListStaffRequestsQuery): Promise<Paginated<StaffLeaveView>> {
  const where: Prisma.StaffLeaveWhereInput = {
    user: holdsTeacher,
    ...(query.status ? { status: query.status } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.staffLeave.findMany({
      where,
      include: leaveInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      ...toSkipTake(query),
    }),
    prisma.staffLeave.count({ where }),
  ]);
  return paginate(rows.map(toLeave), total, query);
}

export async function decide(
  id: string,
  input: DecideStaffRequestInput,
  actorUserId: string,
): Promise<StaffLeaveView> {
  const schoolId = requireSchoolId();
  const existing = await prisma.staffLeave.findFirst({
    where: { id },
    include: { leaveType: true },
  });
  if (!existing) throw ApiError.notFound('Leave not found');
  assertNotSelf(existing.userId, actorUserId, 'answer your leave');
  const year = await leaveYear(asDay(existing.startDate));

  await prisma.$transaction(async (tx) => {
    await lockStaff(tx, existing.userId);
    // The allowance may have been cut since they asked.
    const { daysPerYear, name } = existing.leaveType;
    if (input.approve && daysPerYear !== null) {
      const used = await usedHalfDays(tx, existing.userId, existing.leaveTypeId, year, [
        'APPROVED',
      ]);
      if (used + existing.halfDays > daysPerYear * 2) {
        throw ApiError.conflict(
          `They have ${inDays(Math.max(0, daysPerYear * 2 - used))} of ${name} left this year.`,
        );
      }
    }
    const decided = await tx.staffLeave.updateMany({
      where: { id, schoolId, status: 'PENDING' },
      data: {
        status: input.approve ? 'APPROVED' : 'REJECTED',
        decidedById: actorUserId,
        decidedAt: new Date(),
        decisionNote: input.note || null,
      },
    });
    if (decided.count === 0) throw ApiError.conflict('This has already been answered.');
  });

  await writeAuditLog({
    action: 'STAFF_LEAVE_DECIDED',
    entity: 'StaffLeave',
    entityId: id,
    schoolId,
    actorUserId,
    metadata: { approved: input.approve, days: existing.halfDays / 2 },
  });
  return toLeave(
    await prisma.staffLeave.findFirstOrThrow({ where: { id }, include: leaveInclude }),
  );
}
