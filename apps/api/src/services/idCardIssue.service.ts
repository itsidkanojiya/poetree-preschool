import type { Prisma } from '@prisma/client';
import type {
  ClassIdCards,
  IdCardRecord,
  IssueIdCardsInput,
  IssueIdCardsResponse,
  UpdateIdCardInput,
} from '@poetree/shared';
import { prisma, type TenantTransactionClient } from '../db/prisma.js';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { studentName } from '../lib/names.js';
import { writeAuditLog } from './audit.service.js';
import { nextDocumentNumber } from './sequence.service.js';

/**
 * The ID cards a school has issued.
 *
 * Printing a card to look at it makes no record; issuing one does — a number
 * from the school's own series (IDC-0001, never reused, even after a delete),
 * the day it was issued and until when it is valid. Only a child's ACTIVE card
 * is printed with its number; a lost or cancelled one stays on record, and a
 * replacement names the card it replaced.
 */

const recordSelect = {
  id: true,
  studentId: true,
  cardNo: true,
  issuedOn: true,
  validUntil: true,
  status: true,
  note: true,
  replacesCardNo: true,
  issuedById: true,
} satisfies Prisma.IdCardIssueSelect;

type RecordRow = Prisma.IdCardIssueGetPayload<{ select: typeof recordSelect }>;

/** Who issued each card, by name, for the records the office reads. */
async function issuerNames(rows: RecordRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((row) => row.issuedById).filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, deletedAt: undefined },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, user.name]));
}

function toRecord(row: RecordRow, names: Map<string, string>): IdCardRecord {
  return {
    id: row.id,
    studentId: row.studentId,
    cardNo: row.cardNo,
    issuedOn: row.issuedOn.toISOString(),
    validUntil: row.validUntil.toISOString(),
    status: row.status,
    note: row.note,
    replacesCardNo: row.replacesCardNo,
    issuedBy: row.issuedById ? (names.get(row.issuedById) ?? null) : null,
  };
}

async function toRecords(rows: RecordRow[]): Promise<IdCardRecord[]> {
  const names = await issuerNames(rows);
  return rows.map((row) => toRecord(row, names));
}

/** Newest first: the card the child carries now, then the ones before it. */
const newestFirst = [
  { createdAt: 'desc' as const },
  { cardNo: 'desc' as const },
] satisfies Prisma.IdCardIssueOrderByWithRelationInput[];

/** The card printed on a child's ID card and shown in the app: the active one. */
export async function activeCard(
  studentId: string,
): Promise<{ cardNo: string; validUntil: Date } | null> {
  return prisma.idCardIssue.findFirst({
    where: { studentId, status: 'ACTIVE' },
    orderBy: newestFirst,
    select: { cardNo: true, validUntil: true },
  });
}

/** A class on the ID cards page: each child on the roll and their latest card. */
export async function classCards(classroomId: string): Promise<ClassIdCards> {
  const classroom = await prisma.classroom.findFirst({
    where: { id: classroomId },
    select: {
      id: true,
      section: true,
      classLevel: { select: { name: true } },
      academicYear: { select: { name: true } },
      enrolments: {
        where: { status: 'ACTIVE', student: { deletedAt: null } },
        select: {
          student: {
            select: {
              id: true,
              firstName: true,
              middleName: true,
              lastName: true,
              admissionNo: true,
              photoFileId: true,
            },
          },
        },
      },
    },
  });
  if (!classroom) throw ApiError.notFound('Classroom not found');

  const students = classroom.enrolments
    .map((enrolment) => enrolment.student)
    .sort((a, b) => a.firstName.localeCompare(b.firstName));
  const rows = await prisma.idCardIssue.findMany({
    where: { studentId: { in: students.map((s) => s.id) } },
    orderBy: newestFirst,
    select: recordSelect,
  });
  const records = await toRecords(rows);
  const latest = new Map<string, IdCardRecord>();
  for (const record of records) {
    if (!latest.has(record.studentId)) latest.set(record.studentId, record);
  }

  return {
    classroom: {
      id: classroom.id,
      label: `${classroom.classLevel.name} ${classroom.section}`,
      academicYear: classroom.academicYear.name,
    },
    children: students.map((student) => ({
      studentId: student.id,
      name: studentName(student),
      admissionNo: student.admissionNo,
      photoUrl: student.photoFileId ? `/api/v1/files/${student.photoFileId}` : null,
      card: latest.get(student.id) ?? null,
    })),
  };
}

/** One child's cards, newest first. */
export async function studentCards(studentId: string): Promise<IdCardRecord[]> {
  const student = await prisma.student.findFirst({
    where: { id: studentId, deletedAt: undefined },
    select: { id: true },
  });
  if (!student) throw ApiError.notFound('Student not found');
  const rows = await prisma.idCardIssue.findMany({
    where: { studentId },
    orderBy: newestFirst,
    select: recordSelect,
  });
  return toRecords(rows);
}

/**
 * Until when a new card is valid: the end of the child's academic year, else
 * the school's current year, else a year from today.
 */
async function defaultValidUntil(studentId: string): Promise<Date> {
  const enrolment = await prisma.studentEnrolment.findFirst({
    where: { studentId, status: 'ACTIVE' },
    orderBy: { enrolledOn: 'desc' },
    select: { academicYear: { select: { endDate: true } } },
  });
  if (enrolment) return enrolment.academicYear.endDate;
  const current = await prisma.academicYear.findFirst({
    where: { isCurrent: true },
    select: { endDate: true },
  });
  if (current) return current.endDate;
  const inAYear = new Date();
  inAYear.setUTCFullYear(inAYear.getUTCFullYear() + 1);
  return inAYear;
}

async function createCard(
  tx: TenantTransactionClient,
  input: {
    schoolId: string;
    studentId: string;
    validUntil: Date;
    actorUserId: string;
    replacesCardNo?: string;
  },
): Promise<RecordRow> {
  const cardNo = await nextDocumentNumber(tx, {
    schoolId: input.schoolId,
    kind: 'ID_CARD',
    academicYearId: null,
    defaultPrefix: 'IDC-',
  });
  return tx.idCardIssue.create({
    data: {
      schoolId: input.schoolId,
      studentId: input.studentId,
      cardNo,
      issuedOn: new Date(),
      validUntil: input.validUntil,
      replacesCardNo: input.replacesCardNo ?? null,
      issuedById: input.actorUserId,
    },
    select: recordSelect,
  });
}

/** Cards for these children, in the order given; a child with an active card is skipped. */
export async function issueCards(
  input: IssueIdCardsInput,
  actorUserId: string,
): Promise<IssueIdCardsResponse> {
  const schoolId = requireSchoolId();
  const ids = [...new Set(input.studentIds)];
  const students = await prisma.student.findMany({
    where: { id: { in: ids } },
    select: { id: true, idCardIssues: { where: { status: 'ACTIVE' }, select: { id: true } } },
  });
  if (students.length !== ids.length) throw ApiError.notFound('Student not found');

  const holding = new Set(students.filter((s) => s.idCardIssues.length > 0).map((s) => s.id));
  const toIssue = ids.filter((id) => !holding.has(id));

  const dates = new Map<string, Date>();
  for (const studentId of toIssue) {
    dates.set(studentId, input.validUntil ?? (await defaultValidUntil(studentId)));
  }

  const rows = await prisma.$transaction(async (tx) => {
    const created: RecordRow[] = [];
    for (const studentId of toIssue) {
      created.push(
        await createCard(tx, {
          schoolId,
          studentId,
          validUntil: dates.get(studentId)!,
          actorUserId,
        }),
      );
    }
    return created;
  });

  for (const row of rows) {
    await writeAuditLog({
      action: 'ID_CARD_ISSUED',
      entity: 'IdCardIssue',
      entityId: row.id,
      schoolId,
      actorUserId,
      metadata: { cardNo: row.cardNo, studentId: row.studentId },
    });
  }

  return { issued: await toRecords(rows), skipped: holding.size };
}

async function findCard(cardId: string): Promise<RecordRow> {
  const card = await prisma.idCardIssue.findFirst({ where: { id: cardId }, select: recordSelect });
  if (!card) throw ApiError.notFound('ID card not found');
  return card;
}

/** The date and note; or an active card marked lost or cancelled. */
export async function updateCard(
  cardId: string,
  input: UpdateIdCardInput,
  actorUserId: string,
): Promise<IdCardRecord> {
  const schoolId = requireSchoolId();
  const card = await findCard(cardId);
  if (input.status && card.status !== 'ACTIVE') {
    throw ApiError.conflict(`Card ${card.cardNo} is not in use any more.`);
  }

  const updated = await prisma.idCardIssue.update({
    where: { id: cardId, schoolId },
    data: { validUntil: input.validUntil, note: input.note, status: input.status },
    select: recordSelect,
  });
  await writeAuditLog({
    action: 'ID_CARD_UPDATED',
    entity: 'IdCardIssue',
    entityId: cardId,
    schoolId,
    actorUserId,
    before: { validUntil: card.validUntil, note: card.note, status: card.status },
    after: input,
    metadata: { cardNo: card.cardNo },
  });
  return (await toRecords([updated]))[0]!;
}

/**
 * A new card in place of this one — lost, damaged, or with details that have
 * changed. The new card has its own number; this one reads Replaced.
 */
export async function reissueCard(cardId: string, actorUserId: string): Promise<IdCardRecord> {
  const schoolId = requireSchoolId();
  const card = await findCard(cardId);
  if (card.status === 'REPLACED' || card.status === 'CANCELLED') {
    throw ApiError.conflict(
      card.status === 'REPLACED'
        ? `Card ${card.cardNo} has already been replaced.`
        : `Card ${card.cardNo} was cancelled. Issue the child a new card instead.`,
    );
  }

  // The new card lasts as long as the old one would have, unless that has passed.
  const validUntil =
    card.validUntil > new Date() ? card.validUntil : await defaultValidUntil(card.studentId);

  const created = await prisma.$transaction(async (tx) => {
    await tx.idCardIssue.update({
      where: { id: cardId, schoolId },
      data: { status: 'REPLACED' },
    });
    return createCard(tx, {
      schoolId,
      studentId: card.studentId,
      validUntil,
      actorUserId,
      replacesCardNo: card.cardNo,
    });
  });

  await writeAuditLog({
    action: 'ID_CARD_ISSUED',
    entity: 'IdCardIssue',
    entityId: created.id,
    schoolId,
    actorUserId,
    metadata: { cardNo: created.cardNo, studentId: created.studentId, replaces: card.cardNo },
  });
  return (await toRecords([created]))[0]!;
}

/** A card record, for good — a mistake. The card number is typed back. */
export async function deleteCard(
  cardId: string,
  confirm: string,
  actorUserId: string,
): Promise<void> {
  const schoolId = requireSchoolId();
  const card = await findCard(cardId);
  if (confirm.trim().toLowerCase() !== card.cardNo.toLowerCase()) {
    throw ApiError.badRequest(`Type the card number, ${card.cardNo}, to confirm.`);
  }
  await prisma.idCardIssue.deleteMany({ where: { id: cardId } });
  await writeAuditLog({
    action: 'ID_CARD_DELETED',
    entity: 'IdCardIssue',
    entityId: cardId,
    schoolId,
    actorUserId,
    before: { cardNo: card.cardNo, status: card.status, studentId: card.studentId },
  });
}
