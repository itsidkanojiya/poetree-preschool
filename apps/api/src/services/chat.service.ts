import type {
  ChatDetail,
  ChatMessageView,
  ChatPerson,
  ChatSummary,
  ListChatsQuery,
  Paginated,
  SendChatMessageInput,
  StartChatInput,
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
 * Parent and teacher chat.
 *
 * One chat is one child, one staff member (their teacher, or the office) and
 * one parent. The two of them write in it; the office reads and writes in every
 * chat of its school. A teacher sees only their own chats.
 *
 * A message can be removed by the person who wrote it or by the office. It is
 * never edited, and a removed message keeps its place in the chat as removed.
 */

const conversationSelect = {
  id: true,
  studentId: true,
  staffUserId: true,
  parentUserId: true,
  lastMessageAt: true,
  student: { select: { id: true, firstName: true, middleName: true, lastName: true } },
  staff: { select: { id: true, name: true } },
  parent: { select: { id: true, name: true } },
  // The newest message, for whether the family is waiting for an answer.
  messages: {
    select: { senderUserId: true },
    orderBy: { createdAt: 'desc' as const },
    take: 1,
  },
} as const;

type ConversationRow = {
  id: string;
  studentId: string;
  staffUserId: string;
  parentUserId: string;
  lastMessageAt: Date | null;
  student: { id: string; firstName: string; middleName: string | null; lastName: string | null };
  staff: { id: string; name: string };
  parent: { id: string; name: string };
  messages: Array<{ senderUserId: string | null }>;
};

function person(user: { id: string; name: string }): ChatPerson {
  return { id: user.id, name: user.name };
}

function toSummary(row: ConversationRow, unreadCount: number): ChatSummary {
  return {
    id: row.id,
    student: { id: row.student.id, name: studentName(row.student) },
    staff: person(row.staff),
    parent: person(row.parent),
    lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
    unreadCount,
    waitingForReply: row.messages[0]?.senderUserId === row.parentUserId && row.messages.length > 0,
  };
}

/** Whether the signed-in person may open this chat at all. */
function mayOpen(
  row: { staffUserId: string; parentUserId: string },
  context: { role: string; userId: string },
): boolean {
  return (
    context.role === 'SCHOOL_ADMIN' ||
    row.staffUserId === context.userId ||
    row.parentUserId === context.userId
  );
}

/** A chat the person may open, or "not found" — never "forbidden", so another school's or another teacher's chats are not even confirmed to exist. */
async function openableChat(conversationId: string): Promise<ConversationRow> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();

  const row = await prisma.chatConversation.findFirst({
    where: { id: conversationId },
    select: conversationSelect,
  });
  if (!row || !mayOpen(row, context)) throw ApiError.notFound('Chat not found');
  return row;
}

/** Messages from the other side that this person has not read yet, per chat. */
async function unreadCounts(
  conversationIds: string[],
  userId: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (conversationIds.length === 0) return counts;

  const reads = await prisma.chatReadState.findMany({
    where: { conversationId: { in: conversationIds }, userId },
    select: { conversationId: true, lastReadAt: true },
  });
  const readAt = new Map(reads.map((r) => [r.conversationId, r.lastReadAt]));

  for (const conversationId of conversationIds) {
    const since = readAt.get(conversationId) ?? new Date(0);
    const count = await prisma.chatMessage.count({
      where: {
        conversationId,
        deletedAt: null,
        createdAt: { gt: since },
        // Not their own: a message to yourself is never unread.
        OR: [{ senderUserId: null }, { senderUserId: { not: userId } }],
      },
    });
    counts.set(conversationId, count);
  }
  return counts;
}

/** The chats the signed-in person can see, newest first. */
export async function listChats(query: ListChatsQuery): Promise<Paginated<ChatSummary>> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();

  const where: Record<string, unknown> = {};
  if (context.role !== 'SCHOOL_ADMIN') {
    where.OR = [{ parentUserId: context.userId }, { staffUserId: context.userId }];
  }
  if (query.studentId) where.studentId = query.studentId;

  const [rows, total] = await Promise.all([
    prisma.chatConversation.findMany({
      where,
      select: conversationSelect,
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      ...toSkipTake(query),
    }),
    prisma.chatConversation.count({ where }),
  ]);

  const counts = await unreadCounts(
    rows.map((r) => r.id),
    context.userId,
  );
  return paginate(
    rows.map((row) => toSummary(row, counts.get(row.id) ?? 0)),
    total,
    query,
  );
}

/**
 * Starts a chat, or returns the one already there. The second result says
 * whether it was made just now.
 *
 * - A parent starts one with a teacher of their child's class, or with the office.
 * - A teacher or the office starts one with a parent of a child in their classes
 *   (for the office, any child of the school).
 */
export async function startChat(
  input: StartChatInput,
): Promise<{ chat: ChatSummary; created: boolean }> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  const schoolId = requireSchoolId();

  let staffUserId: string;
  let parentUserId: string;

  if (context.role === 'PARENT') {
    await assertCanReadStudent(input.studentId);
    parentUserId = context.userId;
    staffUserId = input.userId;
    await assertStaffTeachesChild(staffUserId, input.studentId);
  } else if (context.role === 'TEACHER' || context.role === 'SCHOOL_ADMIN') {
    if (context.role === 'SCHOOL_ADMIN') {
      const exists = await prisma.student.findFirst({
        where: { id: input.studentId },
        select: { id: true },
      });
      if (!exists) throw ApiError.notFound('Student not found');
    } else {
      await assertCanReadStudent(input.studentId);
    }
    staffUserId = context.userId;
    parentUserId = input.userId;
    const guardians = await guardianUserIdsFor([input.studentId]);
    if (!guardians.includes(parentUserId)) {
      throw ApiError.notFound('Parent not found for this child');
    }
  } else {
    throw ApiError.forbidden('Only parents, teachers and the school office can start a chat');
  }

  const existing = await prisma.chatConversation.findFirst({
    where: { studentId: input.studentId, staffUserId, parentUserId },
    select: conversationSelect,
  });
  if (existing) {
    return { chat: toSummary(existing, 0), created: false };
  }

  const row = await prisma.chatConversation.create({
    data: {
      schoolId,
      studentId: input.studentId,
      staffUserId,
      parentUserId,
    },
    select: conversationSelect,
  });

  await writeAuditLog({
    action: 'CHAT_STARTED',
    entity: 'ChatConversation',
    entityId: row.id,
    schoolId,
    actorUserId: context.userId,
    metadata: { studentId: input.studentId },
  });

  return { chat: toSummary(row, 0), created: true };
}

/**
 * A parent may chat with a teacher only if that teacher teaches their child now
 * (a live class assignment); with the office, always.
 */
async function assertStaffTeachesChild(staffUserId: string, studentId: string): Promise<void> {
  const staff = await prisma.user.findFirst({
    where: { id: staffUserId, status: 'ACTIVE' },
    select: { role: true },
  });
  if (!staff) throw ApiError.notFound('Teacher not found for this child');
  if (staff.role === 'SCHOOL_ADMIN') return;
  if (staff.role !== 'TEACHER') throw ApiError.notFound('Teacher not found for this child');

  const enrolments = await prisma.studentEnrolment.findMany({
    where: { studentId, status: 'ACTIVE' },
    select: { classroomId: true },
  });
  // The class teacher only. An assistant and the subject teachers take the
  // same class, and a family writing to the school should have one teacher to
  // write to rather than a list of staff to choose between. The teachers this
  // leaves out can still write to the family first — that path is
  // assertCanReadStudent, not this one.
  const teaches = await prisma.classroomTeacher.findFirst({
    where: {
      userId: staffUserId,
      endedOn: null,
      role: 'CLASS_TEACHER',
      classroomId: { in: enrolments.map((e) => e.classroomId) },
    },
    select: { id: true },
  });
  if (!teaches) throw ApiError.notFound('Teacher not found for this child');
}

/** One chat with its messages, oldest first. The newest 200 at most. */
export async function chatDetail(conversationId: string): Promise<ChatDetail> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();

  const row = await openableChat(conversationId);
  const newest = await prisma.chatMessage.findMany({
    where: { conversationId },
    select: messageSelect,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  const counts = await unreadCounts([row.id], context.userId);

  return {
    ...toSummary(row, counts.get(row.id) ?? 0),
    messages: newest.reverse().map(toMessageView),
  };
}

const messageSelect = {
  id: true,
  body: true,
  createdAt: true,
  deletedAt: true,
  sender: { select: { id: true, name: true } },
} as const;

type MessageRow = {
  id: string;
  body: string;
  createdAt: Date;
  deletedAt: Date | null;
  sender: { id: string; name: string } | null;
};

function toMessageView(row: MessageRow): ChatMessageView {
  const removed = row.deletedAt !== null;
  return {
    id: row.id,
    body: removed ? null : row.body,
    deleted: removed,
    sender: row.sender ? person(row.sender) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The first words, for the phone's notification. */
function preview(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > 140 ? `${flat.slice(0, 137)}…` : flat;
}

/**
 * Writes a message, marks it read by its writer, and tells the other people in
 * the chat. Nothing is told to the writer.
 */
export async function sendChatMessage(
  conversationId: string,
  input: SendChatMessageInput,
): Promise<ChatMessageView> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  const schoolId = requireSchoolId();

  const chat = await openableChat(conversationId);

  const message = await prisma.chatMessage.create({
    data: {
      schoolId,
      conversationId,
      senderUserId: context.userId,
      body: input.body,
    },
    select: messageSelect,
  });

  await prisma.chatConversation.update({
    where: { id: conversationId },
    data: { lastMessageAt: message.createdAt },
  });
  await prisma.chatReadState.upsert({
    where: { conversationId_userId: { conversationId, userId: context.userId } },
    create: { schoolId, conversationId, userId: context.userId, lastReadAt: message.createdAt },
    update: { lastReadAt: message.createdAt },
  });

  await writeAuditLog({
    action: 'CHAT_MESSAGE_SENT',
    entity: 'ChatMessage',
    entityId: message.id,
    schoolId,
    actorUserId: context.userId,
    // The words are not in the audit trail, only where they went.
    metadata: { conversationId },
  });

  const others = [chat.parentUserId, chat.staffUserId].filter((id) => id !== context.userId);
  if (others.length > 0) {
    notifySafe({
      schoolId,
      userIds: [...new Set(others)],
      type: 'CHAT_MESSAGE',
      title: `Message from ${message.sender?.name ?? 'the school'}`,
      body: preview(input.body),
      entityType: 'ChatConversation',
      entityId: conversationId,
    });
  }

  return toMessageView(message);
}

/** The signed-in person has read the chat. */
export async function markChatRead(conversationId: string): Promise<void> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  const schoolId = requireSchoolId();

  await openableChat(conversationId);
  const now = new Date();
  await prisma.chatReadState.upsert({
    where: { conversationId_userId: { conversationId, userId: context.userId } },
    create: { schoolId, conversationId, userId: context.userId, lastReadAt: now },
    update: { lastReadAt: now },
  });
}

/**
 * Removes a message. Its writer may, and so may the office. Removing one that
 * is already removed does nothing.
 */
export async function removeChatMessage(messageId: string): Promise<void> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  const schoolId = requireSchoolId();

  const message = await prisma.chatMessage.findFirst({
    where: { id: messageId },
    select: {
      id: true,
      senderUserId: true,
      deletedAt: true,
      conversation: { select: { staffUserId: true, parentUserId: true } },
    },
  });
  // Not a chat they may open: "not found", as for the chat itself.
  if (!message || !mayOpen(message.conversation, context)) {
    throw ApiError.notFound('Message not found');
  }

  const isWriter = message.senderUserId === context.userId;
  if (!isWriter && context.role !== 'SCHOOL_ADMIN') {
    throw ApiError.forbidden('Only the sender or the school office can remove a message');
  }
  if (message.deletedAt) return;

  await prisma.chatMessage.update({
    where: { id: messageId },
    data: { deletedAt: new Date(), deletedByUserId: context.userId },
  });
  await writeAuditLog({
    action: 'CHAT_MESSAGE_DELETED',
    entity: 'ChatMessage',
    entityId: messageId,
    schoolId,
    actorUserId: context.userId,
    metadata: { byOffice: !isWriter },
  });
}

/**
 * The parents of a child, for a teacher or the office who may start a chat with
 * them. A parent never sees another family's list.
 */
export async function childFamily(
  studentId: string,
): Promise<{ items: Array<{ userId: string; name: string; isPrimary: boolean }> }> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  if (context.role === 'PARENT') {
    throw ApiError.forbidden('Only the school can see a child’s family list');
  }
  await assertCanReadStudent(studentId);

  const links = await prisma.studentGuardian.findMany({
    where: {
      studentId,
      parentProfile: { removedAt: null, user: { deletedAt: null, status: 'ACTIVE' } },
    },
    select: {
      isPrimary: true,
      parentProfile: { select: { user: { select: { id: true, name: true } } } },
    },
    orderBy: { isPrimary: 'desc' },
  });

  return {
    items: links.map((link) => ({
      userId: link.parentProfile.user.id,
      name: link.parentProfile.user.name,
      isPrimary: link.isPrimary,
    })),
  };
}

/**
 * Who a parent can start a chat with about their child: their class teacher,
 * and the school office. Only for the child's own parents.
 *
 * Not the assistant or the subject teachers, who take the same class — a
 * family should have one teacher to write to, not a staff list to pick from.
 * Any of them may still write to the family first.
 */
export async function chatStaffFor(studentId: string): Promise<{
  items: Array<{ userId: string; name: string; role: 'TEACHER' | 'OFFICE' }>;
}> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  if (context.role !== 'PARENT') {
    throw ApiError.forbidden('Only a parent picks who to chat with');
  }
  await assertCanReadStudent(studentId);

  const enrolments = await prisma.studentEnrolment.findMany({
    where: { studentId, status: 'ACTIVE' },
    select: { classroomId: true },
  });
  // Their class teacher, not everyone who takes the class — the same rule the
  // guard above applies when the chat is actually started.
  const assignments = await prisma.classroomTeacher.findMany({
    where: {
      endedOn: null,
      role: 'CLASS_TEACHER',
      classroomId: { in: enrolments.map((e) => e.classroomId) },
    },
    select: { userId: true },
  });
  const teacherIds = [...new Set(assignments.map((a) => a.userId))];

  const [teachers, office] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: teacherIds }, role: 'TEACHER', status: 'ACTIVE' },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    // The office is one person to the family: the school's first admin.
    prisma.user.findFirst({
      where: { role: 'SCHOOL_ADMIN', status: 'ACTIVE' },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  return {
    items: [
      ...teachers.map((t) => ({ userId: t.id, name: t.name, role: 'TEACHER' as const })),
      ...(office ? [{ userId: office.id, name: 'School office', role: 'OFFICE' as const }] : []),
    ],
  };
}
