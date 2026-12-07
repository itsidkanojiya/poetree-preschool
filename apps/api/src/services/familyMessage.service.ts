import type { Prisma } from '@prisma/client';
import type {
  FamilyMessageSummary,
  ListFamilyMessagesQuery,
  MyFamilyMessage,
  Paginated,
  SendFamilyMessageInput,
} from '@poetree/shared';
import { prisma } from '../db/prisma.js';
import { getRequestContext, requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { studentName } from '../lib/names.js';
import { paginate, toSkipTake } from '../lib/pagination.js';
import { writeAuditLog } from './audit.service.js';
import { guardianUserIdsFor, notifySafe } from './notification.service.js';
import { assertCanReadStudent } from './scope.service.js';

/**
 * Messages from the school to one child's family.
 *
 * For what notices and reminders have not settled — fees still unpaid after
 * every reminder, a word about a child's behaviour. One way: the office or the
 * child's teacher writes, every parent of the child is told at once (in the
 * app, on the phone), and the sender sees when each of them read it.
 *
 * A teacher writes only to families of children in their own classes; the
 * office to any family of the school.
 */

const summarySelect = {
  id: true,
  kind: true,
  body: true,
  createdAt: true,
  senderId: true,
  senderName: true,
  student: {
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      enrolments: {
        where: { status: 'ACTIVE' as const },
        take: 1,
        select: {
          classroom: { select: { section: true, classLevel: { select: { name: true } } } },
        },
      },
    },
  },
  recipients: {
    select: { userId: true, readAt: true, user: { select: { name: true } } },
    orderBy: { userId: 'asc' as const },
  },
} satisfies Prisma.FamilyMessageSelect;

type SummaryRow = Prisma.FamilyMessageGetPayload<{ select: typeof summarySelect }>;

function toSummary(row: SummaryRow): FamilyMessageSummary {
  const room = row.student.enrolments[0]?.classroom;
  return {
    id: row.id,
    kind: row.kind,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    sender: { id: row.senderId, name: row.senderName },
    student: {
      id: row.student.id,
      name: studentName(row.student),
      classroom: room ? `${room.classLevel.name} ${room.section}` : null,
    },
    recipients: row.recipients.map((r) => ({
      userId: r.userId,
      name: r.user.name,
      readAt: r.readAt?.toISOString() ?? null,
    })),
  };
}

/** The first words, for the phone's notification. */
function preview(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > 140 ? `${flat.slice(0, 137)}…` : flat;
}

export async function sendFamilyMessage(
  input: SendFamilyMessageInput,
  actorUserId: string,
): Promise<FamilyMessageSummary> {
  const schoolId = requireSchoolId();
  // The office: any child of the school. A teacher: only children in their
  // own classes — anyone else's child is "not found", as everywhere.
  await assertCanReadStudent(input.studentId);

  const student = await prisma.student.findFirst({
    where: { id: input.studentId },
    select: { id: true, firstName: true },
  });
  if (!student) throw ApiError.notFound('Student not found');

  const parents = await guardianUserIdsFor([student.id]);
  if (parents.length === 0) {
    throw ApiError.badRequest('This child has no parent at the school to send it to.');
  }

  const sender = await prisma.user.findFirst({
    where: { id: actorUserId },
    select: { name: true },
  });

  const created = await prisma.familyMessage.create({
    data: {
      schoolId,
      studentId: student.id,
      senderId: actorUserId,
      senderName: sender?.name ?? 'The school',
      kind: input.kind,
      body: input.body,
      recipients: {
        create: parents.map((userId) => ({ schoolId, userId })),
      },
    },
    select: summarySelect,
  });

  await writeAuditLog({
    action: 'FAMILY_MESSAGE_SENT',
    entity: 'FamilyMessage',
    entityId: created.id,
    schoolId,
    actorUserId,
    metadata: { studentId: student.id, kind: input.kind, recipients: parents.length },
  });

  notifySafe({
    schoolId,
    userIds: parents,
    type: 'FAMILY_MESSAGE',
    title: `Message from ${created.senderName}`,
    body: preview(input.body),
    entityType: 'FamilyMessage',
    entityId: created.id,
    data: { studentId: student.id },
  });

  return toSummary(created);
}

/** What was sent: by the office, everything; by a teacher, what they sent. */
export async function listFamilyMessages(
  query: ListFamilyMessagesQuery,
): Promise<Paginated<FamilyMessageSummary>> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();

  const where: Prisma.FamilyMessageWhereInput = {};
  if (context.role === 'TEACHER') where.senderId = context.userId;
  if (query.studentId) where.studentId = query.studentId;
  if (query.unread === 'true') where.recipients = { some: { readAt: null } };

  const [rows, total] = await Promise.all([
    prisma.familyMessage.findMany({
      where,
      select: summarySelect,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake(query),
    }),
    prisma.familyMessage.count({ where }),
  ]);
  return paginate(rows.map(toSummary), total, query);
}

/** A parent's messages: unread first, then the newest. */
export async function myFamilyMessages(userId: string): Promise<MyFamilyMessage[]> {
  const rows = await prisma.familyMessageRecipient.findMany({
    where: { userId },
    select: {
      readAt: true,
      message: {
        select: {
          id: true,
          kind: true,
          body: true,
          createdAt: true,
          senderName: true,
          student: { select: { id: true, firstName: true, middleName: true, lastName: true } },
        },
      },
    },
    orderBy: { message: { createdAt: 'desc' } },
    take: 50,
  });

  return rows
    .map((row) => ({
      id: row.message.id,
      kind: row.message.kind,
      body: row.message.body,
      createdAt: row.message.createdAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
      sender: { name: row.message.senderName },
      student: { id: row.message.student.id, name: studentName(row.message.student) },
    }))
    .sort((a, b) => Number(a.readAt !== null) - Number(b.readAt !== null));
}

/** The parent has read it. Only theirs to mark; a second read keeps the first time. */
export async function markFamilyMessageRead(messageId: string, userId: string): Promise<void> {
  const recipient = await prisma.familyMessageRecipient.findFirst({
    where: { messageId, userId },
    select: { id: true, readAt: true },
  });
  if (!recipient) throw ApiError.notFound('Message not found');
  if (recipient.readAt) return;
  await prisma.familyMessageRecipient.update({
    where: { id: recipient.id },
    data: { readAt: new Date() },
  });
}
