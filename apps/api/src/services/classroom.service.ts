import type { Prisma } from '@prisma/client';
import type {
  AcademicYearSummary,
  ClassroomSummary,
  CreateAcademicYearInput,
  CreateClassroomInput,
  UpdateAcademicYearInput,
  UpdateClassroomInput,
} from '@poetree/shared';
import { prisma, prismaUnscoped, type TenantTransactionClient } from '../db/prisma.js';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { holdsTeacher } from './roles.service.js';
import { writeAuditLog } from './audit.service.js';

/* -------------------------------------------------------------------------- */
/* Class levels — global reference data, shared by every school                */
/* -------------------------------------------------------------------------- */

export async function listClassLevels(): Promise<
  Array<{ id: string; code: string; name: string; sortOrder: number }>
> {
  // ClassLevel is publication-level reference data with no schoolId, so it is
  // read through the unscoped client by design.
  return prismaUnscoped.classLevel.findMany({
    orderBy: { sortOrder: 'asc' },
    select: { id: true, code: true, name: true, sortOrder: true },
  });
}

/* -------------------------------------------------------------------------- */
/* Academic years                                                             */
/* -------------------------------------------------------------------------- */

const academicYearSelect = {
  id: true,
  name: true,
  startDate: true,
  endDate: true,
  isCurrent: true,
  _count: { select: { classrooms: true } },
} satisfies Prisma.AcademicYearSelect;

type AcademicYearRow = Prisma.AcademicYearGetPayload<{ select: typeof academicYearSelect }>;

function toAcademicYearSummary(row: AcademicYearRow): AcademicYearSummary {
  return {
    id: row.id,
    name: row.name,
    startDate: row.startDate.toISOString(),
    endDate: row.endDate.toISOString(),
    isCurrent: row.isCurrent,
    classroomCount: row._count.classrooms,
  };
}

export async function listAcademicYears(): Promise<AcademicYearSummary[]> {
  const rows = await prisma.academicYear.findMany({
    select: academicYearSelect,
    orderBy: { startDate: 'desc' },
  });
  return rows.map(toAcademicYearSummary);
}

export async function createAcademicYear(
  input: CreateAcademicYearInput,
): Promise<AcademicYearSummary> {
  const schoolId = requireSchoolId();

  const duplicate = await prisma.academicYear.findFirst({
    where: { name: input.name },
    select: { id: true },
  });
  if (duplicate) throw ApiError.conflict(`Academic year "${input.name}" already exists`);

  const created = await prisma.$transaction(async (tx) => {
    if (input.isCurrent) {
      // Exactly one year may be current per school.
      await tx.academicYear.updateMany({ where: { schoolId }, data: { isCurrent: false } });
    }

    return tx.academicYear.create({
      data: {
        schoolId,
        name: input.name,
        startDate: input.startDate,
        endDate: input.endDate,
        isCurrent: input.isCurrent,
      },
      select: academicYearSelect,
    });
  });

  return toAcademicYearSummary(created);
}

/** "17 Jun 2026", for messages. */
const shortDate = (value: Date) =>
  value.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

async function getAcademicYear(academicYearId: string): Promise<AcademicYearSummary> {
  const row = await prisma.academicYear.findFirst({
    where: { id: academicYearId },
    select: academicYearSelect,
  });
  if (!row) throw ApiError.notFound('Academic year not found');
  return toAcademicYearSummary(row);
}

/**
 * A year's name and dates. Two years of one school never overlap: attendance,
 * fees and the timetable all ask "which year is this day in?".
 */
export async function updateAcademicYear(
  academicYearId: string,
  input: UpdateAcademicYearInput,
  actorUserId: string,
): Promise<AcademicYearSummary> {
  const schoolId = requireSchoolId();
  const year = await prisma.academicYear.findFirst({
    where: { id: academicYearId },
    select: { id: true, name: true, startDate: true, endDate: true },
  });
  if (!year) throw ApiError.notFound('Academic year not found');

  const name = input.name ?? year.name;
  const startDate = input.startDate ?? year.startDate;
  const endDate = input.endDate ?? year.endDate;
  if (endDate <= startDate) throw ApiError.badRequest('The end date must be after the start date.');

  if (name !== year.name) {
    const taken = await prisma.academicYear.findFirst({
      where: { name, NOT: { id: academicYearId } },
      select: { id: true },
    });
    if (taken) throw ApiError.conflict(`Academic year "${name}" already exists`);
  }

  const overlapping = await prisma.academicYear.findFirst({
    where: {
      NOT: { id: academicYearId },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
    // The earliest, so the message names the same year every time.
    orderBy: { startDate: 'asc' },
    select: { name: true, startDate: true, endDate: true },
  });
  if (overlapping) {
    throw ApiError.conflict(
      `These dates overlap ${overlapping.name} (${shortDate(overlapping.startDate)} – ${shortDate(
        overlapping.endDate,
      )}).`,
    );
  }

  await prisma.academicYear.update({
    where: { id: academicYearId, schoolId },
    data: { name, startDate, endDate },
  });
  await writeAuditLog({
    action: 'ACADEMIC_YEAR_UPDATED',
    entity: 'AcademicYear',
    entityId: academicYearId,
    schoolId,
    actorUserId,
    before: { name: year.name, startDate: year.startDate, endDate: year.endDate },
    after: { name, startDate, endDate },
  });
  return getAcademicYear(academicYearId);
}

/** This year becomes the current one; whichever was current stops being. */
export async function setCurrentAcademicYear(
  academicYearId: string,
  actorUserId: string,
): Promise<AcademicYearSummary> {
  const schoolId = requireSchoolId();
  const year = await prisma.academicYear.findFirst({
    where: { id: academicYearId },
    select: { id: true, name: true },
  });
  if (!year) throw ApiError.notFound('Academic year not found');

  await prisma.$transaction(async (tx) => {
    await tx.academicYear.updateMany({ where: { schoolId }, data: { isCurrent: false } });
    await tx.academicYear.update({
      where: { id: academicYearId, schoolId },
      data: { isCurrent: true },
    });
  });
  await writeAuditLog({
    action: 'ACADEMIC_YEAR_UPDATED',
    entity: 'AcademicYear',
    entityId: academicYearId,
    schoolId,
    actorUserId,
    after: { isCurrent: true },
    metadata: { name: year.name },
  });
  return getAcademicYear(academicYearId);
}

/**
 * A year, for good: only an unused one. Every record of a year (classes,
 * registers, fees, report cards) is deleted with it by the database, so a year
 * holding any of them is refused, naming what is in the way. Its holidays and
 * number series go with it.
 */
export async function deleteAcademicYear(
  academicYearId: string,
  actorUserId: string,
): Promise<void> {
  const schoolId = requireSchoolId();
  const year = await prisma.academicYear.findFirst({
    where: { id: academicYearId },
    select: {
      id: true,
      name: true,
      isCurrent: true,
      _count: {
        select: {
          classrooms: true,
          enrolments: true,
          attendanceSessions: true,
          homework: true,
          skillProgress: true,
          feeStructures: true,
          feeConcessions: true,
          feeInvoices: true,
          feePlans: true,
          studentFeePlans: true,
          paymentProofs: true,
          timetablePeriods: true,
          timetableEntries: true,
          terms: true,
          certificates: true,
        },
      },
    },
  });
  if (!year) throw ApiError.notFound('Academic year not found');

  const c = year._count;
  const inUse: Array<[number, string, string]> = [
    [c.classrooms, 'class', 'classes'],
    [c.enrolments, 'child placed in it', 'children placed in it'],
    [c.feeStructures + c.feePlans + c.feeConcessions, 'fee setting', 'fee settings'],
    [c.feeInvoices + c.studentFeePlans + c.paymentProofs, 'fee record', 'fee records'],
    [c.attendanceSessions, 'attendance register', 'attendance registers'],
    [c.homework, 'homework', 'homework'],
    [c.timetablePeriods + c.timetableEntries, 'timetable entry', 'timetable entries'],
    [
      c.terms + c.certificates + c.skillProgress,
      'result or certificate',
      'results and certificates',
    ],
  ];
  const blocking = inUse
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
  if (blocking.length > 0) {
    throw ApiError.conflict(
      `${year.name} is in use: it has ${blocking.join(', ')}. Only an unused year can be deleted.`,
    );
  }
  if (year.isCurrent) {
    throw ApiError.conflict(
      `${year.name} is the current year. Make another year current before deleting it.`,
    );
  }

  await prisma.academicYear.deleteMany({ where: { id: academicYearId } });
  await writeAuditLog({
    action: 'ACADEMIC_YEAR_DELETED',
    entity: 'AcademicYear',
    entityId: academicYearId,
    schoolId,
    actorUserId,
    metadata: { name: year.name },
  });
}

/* -------------------------------------------------------------------------- */
/* Classrooms                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * A classroom's teaching team lives in `ClassroomTeacher`, so a class teacher,
 * an assistant and a subject teacher can coexist. The summary surfaces the class
 * teacher because that is the one the roster screens name.
 *
 * Student count comes from enrolments — children belong to a classroom for one
 * academic year at a time.
 */
const classroomInclude = {
  classLevel: { select: { id: true, code: true, name: true } },
  academicYear: { select: { id: true, name: true, isCurrent: true } },
  teachers: {
    where: { role: 'CLASS_TEACHER' as const, endedOn: null },
    take: 1,
    include: { user: { select: { id: true, name: true } } },
  },
  // The children in it now; a child who left still has an enrolment here.
  _count: { select: { enrolments: { where: { status: 'ACTIVE' as const } } } },
} satisfies Prisma.ClassroomInclude;

type ClassroomRow = Prisma.ClassroomGetPayload<{ include: typeof classroomInclude }>;

function toClassroomSummary(row: ClassroomRow): ClassroomSummary {
  const classTeacher = row.teachers[0]?.user ?? null;

  return {
    id: row.id,
    section: row.section,
    capacity: row.capacity,
    classLevel: {
      id: row.classLevel.id,
      code: row.classLevel.code,
      name: row.classLevel.name,
    },
    academicYear: {
      id: row.academicYear.id,
      name: row.academicYear.name,
      isCurrent: row.academicYear.isCurrent,
    },
    classTeacher: classTeacher ? { id: classTeacher.id, name: classTeacher.name } : null,
    studentCount: row._count.enrolments,
  };
}

/**
 * Replaces whichever user currently holds the CLASS_TEACHER slot. Past
 * assignments are closed rather than deleted, so historical records keep naming
 * the teacher who actually taught the class.
 */
async function setClassTeacher(
  tx: TenantTransactionClient,
  schoolId: string,
  classroomId: string,
  userId: string | null,
): Promise<void> {
  await tx.classroomTeacher.updateMany({
    where: { schoolId, classroomId, role: 'CLASS_TEACHER', endedOn: null },
    data: { endedOn: new Date() },
  });

  if (!userId) return;

  // Not an upsert: the compound unique includes a nullable `subjectId`, and SQL
  // never matches NULL to NULL, so a unique lookup cannot target the class
  // teacher row. Find it explicitly instead.
  const existing = await tx.classroomTeacher.findFirst({
    where: { schoolId, classroomId, userId, subjectId: null },
    select: { id: true },
  });

  if (existing) {
    await tx.classroomTeacher.update({
      where: { id: existing.id },
      data: { role: 'CLASS_TEACHER', endedOn: null },
    });
    return;
  }

  await tx.classroomTeacher.create({
    data: { schoolId, classroomId, userId, role: 'CLASS_TEACHER' },
  });
}

export async function listClassrooms(academicYearId?: string): Promise<ClassroomSummary[]> {
  const rows = await prisma.classroom.findMany({
    where: academicYearId ? { academicYearId } : {},
    include: classroomInclude,
    orderBy: [{ classLevel: { sortOrder: 'asc' } }, { section: 'asc' }],
  });
  return rows.map(toClassroomSummary);
}

export async function getClassroom(classroomId: string): Promise<ClassroomSummary> {
  const row = await prisma.classroom.findFirst({
    where: { id: classroomId },
    include: classroomInclude,
  });
  if (!row) throw ApiError.notFound('Classroom not found');
  return toClassroomSummary(row);
}

/**
 * Standards are publication-owned rows, so this reads unscoped and checks the
 * one the school picked is real and still in use.
 */
async function assertClassLevelExists(classLevelId: string): Promise<void> {
  const level = await prismaUnscoped.classLevel.findFirst({
    where: { id: classLevelId, isActive: true },
    select: { id: true },
  });
  if (!level) throw ApiError.badRequest('Choose a class that exists');
}

async function assertTeacherBelongsToSchool(teacherId: string): Promise<void> {
  const teacher = await prisma.user.findFirst({
    where: { id: teacherId, ...holdsTeacher },
    select: { id: true },
  });
  if (!teacher) throw ApiError.badRequest('That teacher does not exist at your school');
}

export async function createClassroom(input: CreateClassroomInput): Promise<ClassroomSummary> {
  const schoolId = requireSchoolId();

  const academicYear = await prisma.academicYear.findFirst({
    where: { id: input.academicYearId },
    select: { id: true },
  });
  if (!academicYear) throw ApiError.badRequest('That academic year does not exist at your school');

  if (input.classTeacherId) await assertTeacherBelongsToSchool(input.classTeacherId);

  await assertClassLevelExists(input.classLevelId);
  const classLevelId = input.classLevelId;

  const duplicate = await prisma.classroom.findFirst({
    where: { academicYearId: input.academicYearId, classLevelId, section: input.section },
    select: { id: true },
  });
  if (duplicate) {
    throw ApiError.conflict(`Section "${input.section}" already exists for that class and year`);
  }

  const createdId = await prisma.$transaction(async (tx) => {
    const classroom = await tx.classroom.create({
      data: {
        schoolId,
        academicYearId: input.academicYearId,
        classLevelId,
        section: input.section,
        capacity: input.capacity ?? null,
      },
    });

    await setClassTeacher(tx, schoolId, classroom.id, input.classTeacherId ?? null);
    return classroom.id;
  });

  return getClassroom(createdId);
}

export async function updateClassroom(
  classroomId: string,
  input: UpdateClassroomInput,
  actorUserId: string,
): Promise<ClassroomSummary> {
  const existing = await prisma.classroom.findFirst({
    where: { id: classroomId },
    select: {
      id: true,
      academicYearId: true,
      classLevelId: true,
      section: true,
      capacity: true,
      _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
    },
  });
  if (!existing) throw ApiError.notFound('Classroom not found');

  const children = existing._count.enrolments;
  if (input.capacity != null && input.capacity < children) {
    throw ApiError.conflict(
      `This class has ${children} children, so it needs at least ${children} places.`,
    );
  }

  if (input.section !== undefined || input.classLevelId !== undefined) {
    const section = input.section ?? existing.section;
    const duplicate = await prisma.classroom.findFirst({
      where: {
        academicYearId: existing.academicYearId,
        classLevelId: input.classLevelId ?? existing.classLevelId,
        section,
        NOT: { id: classroomId },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw ApiError.conflict(`Section "${section}" already exists for that class and year`);
    }
  }

  if (input.classTeacherId) await assertTeacherBelongsToSchool(input.classTeacherId);

  if (input.classLevelId) await assertClassLevelExists(input.classLevelId);
  const classLevelId = input.classLevelId;

  const schoolId = requireSchoolId();

  await prisma.$transaction(async (tx) => {
    await tx.classroom.update({
      where: { id: classroomId, schoolId },
      data: {
        section: input.section,
        capacity: input.capacity,
        classLevelId,
      },
    });

    if (input.classTeacherId !== undefined) {
      await setClassTeacher(tx, schoolId, classroomId, input.classTeacherId ?? null);
    }
  });

  await writeAuditLog({
    action: 'CLASSROOM_UPDATED',
    entity: 'Classroom',
    entityId: classroomId,
    schoolId,
    actorUserId,
    before: {
      section: existing.section,
      capacity: existing.capacity,
      classLevelId: existing.classLevelId,
    },
    after: input,
  });
  return getClassroom(classroomId);
}
