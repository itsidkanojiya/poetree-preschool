import type { Prisma, StaffSettings } from '@prisma/client';
import {
  DEFAULT_LEAVE_TYPES,
  type LeaveTypeInput,
  type LeaveTypeView,
  type StaffRecord,
  type StaffRecordList,
  type StaffSettingsInput,
  type StaffSettingsResponse,
  type StaffSettingsView,
  type UpdateStaffRecordInput,
} from '@poetree/shared';
import { prisma, type TenantTransactionClient } from '../db/prisma.js';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { writeAuditLog } from './audit.service.js';
import { holdsTeacher } from './roles.service.js';

/**
 * The teaching staff as employees: their record, and the rules their
 * attendance and leave follow. Attendance is in staffAttendance.service and
 * leave in staffLeave.service.
 */

/** YYYY-MM-DD as the DATE column holds it. */
export const asDate = (day: string): Date => new Date(`${day}T00:00:00Z`);
export const asDay = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Nobody writes their own record, marks their own day or answers their own
 * request — an HR teacher holds the office's rights over everyone but them.
 */
export function assertNotSelf(userId: string, actorUserId: string, what: string): void {
  if (userId === actorUserId) throw ApiError.forbidden(`Someone else has to ${what}.`);
}

/** Holds the person's row until the transaction ends, so two requests queue. */
export async function lockStaff(tx: TenantTransactionClient, userId: string): Promise<void> {
  const schoolId = requireSchoolId();
  await tx.$queryRaw`
    SELECT id FROM teacher_profiles
    WHERE userId = ${userId} AND schoolId = ${schoolId}
    FOR UPDATE
  `;
}

/* -------------------------------------------------------------------------- */
/* Records                                                                    */
/* -------------------------------------------------------------------------- */

const recordSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  teacherProfile: { include: { reportsTo: { select: { id: true, name: true } } } },
} satisfies Prisma.UserSelect;

type RecordRow = Prisma.UserGetPayload<{ select: typeof recordSelect }>;

function toRecord(user: RecordRow): StaffRecord {
  const profile = user.teacherProfile!;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    employeeCode: profile.employeeCode,
    qualification: profile.qualification,
    joinedAt: profile.joinedAt ? asDay(profile.joinedAt) : null,
    department: profile.department,
    designation: profile.designation,
    employmentType: profile.employmentType,
    employmentStatus: profile.employmentStatus,
    experience: profile.experience,
    address: profile.address,
    emergencyContactName: profile.emergencyContactName,
    emergencyContactPhone: profile.emergencyContactPhone,
    reportsTo: profile.reportsTo,
  };
}

/** Who somebody can report to: the staff, and the school's admins. */
const canManage: Prisma.UserWhereInput = { OR: [holdsTeacher, { role: 'SCHOOL_ADMIN' }] };

export async function listRecords(): Promise<StaffRecordList> {
  const [staff, managers] = await Promise.all([
    prisma.user.findMany({
      where: holdsTeacher,
      select: recordSelect,
      orderBy: { name: 'asc' },
    }),
    prisma.user.findMany({
      where: canManage,
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);
  return { items: staff.map(toRecord), managers };
}

export async function getRecord(userId: string): Promise<StaffRecord> {
  const user = await prisma.user.findFirst({
    where: { id: userId, ...holdsTeacher },
    select: recordSelect,
  });
  if (!user) throw ApiError.notFound('Staff member not found');
  return toRecord(user);
}

export async function updateRecord(
  userId: string,
  input: UpdateStaffRecordInput,
  actorUserId: string,
): Promise<StaffRecord> {
  const before = await getRecord(userId);
  assertNotSelf(userId, actorUserId, 'change your own record');

  if (input.employeeCode) {
    const clash = await prisma.teacherProfile.findFirst({
      where: { employeeCode: input.employeeCode, userId: { not: userId } },
      select: { user: { select: { name: true } } },
    });
    if (clash) {
      throw ApiError.conflict(
        `${clash.user.name} already has employee number ${input.employeeCode}.`,
      );
    }
  }
  if (input.reportsToId) {
    if (input.reportsToId === userId) {
      throw ApiError.badRequest('Nobody reports to themselves.');
    }
    const manager = await prisma.user.findFirst({
      where: { AND: [{ id: input.reportsToId }, canManage] },
      select: { id: true },
    });
    if (!manager) throw ApiError.badRequest('Choose who they report to from the list.');
  }

  const { joinedAt, ...rest } = input;
  await prisma.teacherProfile.updateMany({
    where: { userId },
    data: {
      ...rest,
      ...(joinedAt === undefined ? {} : { joinedAt: joinedAt ? asDate(joinedAt) : null }),
    },
  });

  // The names of what changed, not the home address itself.
  await writeAuditLog({
    action: 'STAFF_RECORD_UPDATED',
    entity: 'User',
    entityId: userId,
    schoolId: requireSchoolId(),
    actorUserId,
    metadata: {
      fields: Object.keys(input),
      ...(input.employmentStatus && input.employmentStatus !== before.employmentStatus
        ? { status: { from: before.employmentStatus, to: input.employmentStatus } }
        : {}),
    },
  });
  return getRecord(userId);
}

/* -------------------------------------------------------------------------- */
/* Settings and leave types                                                   */
/* -------------------------------------------------------------------------- */

export function toSettings(row: StaffSettings): StaffSettingsView {
  return {
    latitude: row.latitude,
    longitude: row.longitude,
    radiusMetres: row.radiusMetres,
    dayStartMinute: row.dayStartMinute,
    dayEndMinute: row.dayEndMinute,
    graceMinutes: row.graceMinutes,
    halfDayMinutes: row.halfDayMinutes,
    weeklyOff: Array.isArray(row.weeklyOff)
      ? row.weeklyOff.filter((day): day is number => typeof day === 'number')
      : [],
  };
}

const leaveTypeSelect = {
  id: true,
  name: true,
  daysPerYear: true,
  paid: true,
  isActive: true,
} satisfies Prisma.LeaveTypeSelect;

export async function getSettings(): Promise<StaffSettingsResponse> {
  const [row, leaveTypes] = await Promise.all([
    prisma.staffSettings.findFirst(),
    prisma.leaveType.findMany({
      select: leaveTypeSelect,
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    }),
  ]);
  return { settings: row ? toSettings(row) : null, leaveTypes };
}

/**
 * The first save opens staff attendance for the school, and gives it a set of
 * leave types to edit to its own policy.
 */
export async function saveSettings(
  input: StaffSettingsInput,
  actorUserId: string,
): Promise<StaffSettingsResponse> {
  const schoolId = requireSchoolId();
  const data = { ...input, weeklyOff: [...new Set(input.weeklyOff)].sort() };

  await prisma.$transaction(async (tx) => {
    await tx.staffSettings.upsert({
      where: { schoolId },
      create: { schoolId, ...data },
      update: data,
    });
    if ((await tx.leaveType.count({ where: { schoolId } })) === 0) {
      await tx.leaveType.createMany({
        data: DEFAULT_LEAVE_TYPES.map((type, position) => ({ schoolId, position, ...type })),
      });
    }
  });

  await writeAuditLog({
    action: 'STAFF_SETTINGS_UPDATED',
    entity: 'StaffSettings',
    entityId: schoolId,
    schoolId,
    actorUserId,
    after: data,
  });
  return getSettings();
}

/** Adds a leave type, or changes one. One no longer offered is switched off, never deleted. */
export async function saveLeaveType(
  id: string | null,
  input: LeaveTypeInput,
  actorUserId: string,
): Promise<LeaveTypeView> {
  const schoolId = requireSchoolId();
  if (id && !(await prisma.leaveType.findFirst({ where: { id }, select: { id: true } }))) {
    throw ApiError.notFound('Leave type not found');
  }
  const clash = await prisma.leaveType.findFirst({
    where: { name: input.name, ...(id ? { id: { not: id } } : {}) },
    select: { id: true },
  });
  if (clash) throw ApiError.conflict(`There is already a leave called ${input.name}.`);

  const saved = id
    ? await prisma.leaveType.update({ where: { id }, data: input, select: leaveTypeSelect })
    : await prisma.leaveType.create({
        data: { schoolId, position: await prisma.leaveType.count(), ...input },
        select: leaveTypeSelect,
      });

  await writeAuditLog({
    action: 'LEAVE_TYPE_SAVED',
    entity: 'LeaveType',
    entityId: saved.id,
    schoolId,
    actorUserId,
    after: { ...saved },
  });
  return saved;
}
