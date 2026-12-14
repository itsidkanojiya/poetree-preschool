import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  TEST_PASSWORD,
  type TestSchool,
} from '../helpers/db.js';
import { api, auth, BASE, login, type Session } from '../helpers/api.js';
import { disconnectPrisma, prismaUnscoped as db } from '../../src/db/prisma.js';

const dbUp = await isDatabaseReachable();

/**
 * Parent and teacher chat, step 3: the API. One chat per child, staff member
 * and parent; the parent and the staff member write in it; the office can read
 * and reply in every chat of its school.
 */
describe.skipIf(!dbUp)('parent and teacher chat', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let teacher: Session;
  let secondTeacher: Session;
  let parent: Session;
  let otherAdmin: Session;
  let parentUserId: string;
  let secondTeacherId: string;
  let subjectTeacher: Session;
  let subjectTeacherId: string;
  let outsiderChildId: string;

  /** The chat between the seeded teacher and parent, made in the first test. */
  let teacherChatId: string;
  /** The office's chat with the same parent, made in its own test. */
  let officeChatId: string;

  const start = (session: Session, body: Record<string, unknown>) =>
    api.post(`${BASE}/chats`).set(auth(session)).send(body);
  const send = (session: Session, id: string, body: string) =>
    api.post(`${BASE}/chats/${id}/messages`).set(auth(session)).send({ body });
  const open = (session: Session, id: string) => api.get(`${BASE}/chats/${id}`).set(auth(session));

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(school.adminEmail);
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);
    otherAdmin = await login(other.adminEmail);

    const parentProfile = await db.parentProfile.findUniqueOrThrow({
      where: { id: school.parentProfileId },
      select: { userId: true },
    });
    parentUserId = parentProfile.userId;

    // A second teacher at the school, who teaches none of these children.
    const second = await db.user.create({
      data: {
        schoolId: school.id,
        scopeKey: school.id,
        name: 'Second Teacher',
        email: 'second@alpha.test',
        passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4),
        role: 'TEACHER',
        status: 'ACTIVE',
      },
    });
    await db.teacherProfile.create({ data: { userId: second.id, schoolId: school.id } });
    secondTeacherId = second.id;
    secondTeacher = await login('second@alpha.test');

    // Someone who takes the child's own class but is not its class teacher.
    // A parent writes to the class teacher, not to everyone who teaches them.
    const subject = await db.user.create({
      data: {
        schoolId: school.id,
        scopeKey: school.id,
        name: 'Subject Teacher',
        email: 'subject@alpha.test',
        passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4),
        role: 'TEACHER',
        status: 'ACTIVE',
      },
    });
    await db.teacherProfile.create({ data: { userId: subject.id, schoolId: school.id } });
    await db.classroomTeacher.create({
      data: {
        schoolId: school.id,
        classroomId: school.classroomId,
        userId: subject.id,
        role: 'SUBJECT_TEACHER',
      },
    });
    subjectTeacherId = subject.id;
    subjectTeacher = await login('subject@alpha.test');

    // A child in a class this teacher does not take, with no parent at all.
    const level = await db.classLevel.findFirstOrThrow({ where: { code: 'JUNIOR_KG' } });
    const room = await db.classroom.create({
      data: {
        schoolId: school.id,
        academicYearId: school.academicYearId,
        classLevelId: level.id,
        section: 'C',
      },
    });
    const child = await db.student.create({
      data: {
        schoolId: school.id,
        admissionNo: 'CH-2',
        firstName: 'Outsider',
        dateOfBirth: new Date('2022-01-01'),
        gender: 'FEMALE',
      },
    });
    await db.studentEnrolment.create({
      data: {
        schoolId: school.id,
        studentId: child.id,
        academicYearId: school.academicYearId,
        classroomId: room.id,
        status: 'ACTIVE',
      },
    });
    outsiderChildId = child.id;
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  describe('starting a chat', () => {
    it('lets a parent start a chat with their child’s teacher', async () => {
      const res = await start(parent, { studentId: school.studentId, userId: school.teacherId });
      expect(res.status).toBe(201);
      expect(res.body.staff.id).toBe(school.teacherId);
      expect(res.body.parent.id).toBe(parentUserId);
      expect(res.body.student.id).toBe(school.studentId);
      teacherChatId = res.body.id;
    });

    it('gives back the same chat when it is started again, from either side', async () => {
      const again = await start(parent, { studentId: school.studentId, userId: school.teacherId });
      expect(again.status).toBe(200);
      expect(again.body.id).toBe(teacherChatId);

      const fromTeacher = await start(teacher, {
        studentId: school.studentId,
        userId: parentUserId,
      });
      expect(fromTeacher.status).toBe(200);
      expect(fromTeacher.body.id).toBe(teacherChatId);
    });

    it('refuses a parent a chat about a child who is not theirs', async () => {
      const res = await start(parent, { studentId: outsiderChildId, userId: school.teacherId });
      expect(res.status).toBe(404);
    });

    it('refuses a parent a chat with a subject teacher of their child’s class', async () => {
      const res = await start(parent, { studentId: school.studentId, userId: subjectTeacherId });
      expect(res.status).toBe(404);
    });

    it('still lets a subject teacher write to the family first', async () => {
      const res = await start(subjectTeacher, {
        studentId: school.studentId,
        userId: parentUserId,
      });
      expect(res.status).toBe(201);
      expect(res.body.staff.id).toBe(subjectTeacherId);
    });

    it('refuses a teacher a chat about a child outside their classes', async () => {
      const res = await start(teacher, { studentId: outsiderChildId, userId: parentUserId });
      expect(res.status).toBe(404);
    });

    it('lets the office start a chat with a parent, as its own chat', async () => {
      const res = await start(admin, { studentId: school.studentId, userId: parentUserId });
      expect(res.status).toBe(201);
      expect(res.body.staff.id).toBe(school.adminId);
      officeChatId = res.body.id;
    });

    it('is audited with who started it', async () => {
      const row = await db.auditLog.findFirst({
        where: { schoolId: school.id, action: 'CHAT_STARTED', entityId: teacherChatId },
      });
      expect(row?.actorUserId).toBe(parentUserId);
    });
  });

  describe('who a parent can start a chat with', () => {
    it('lists the child’s teacher and the school office', async () => {
      const res = await api.get(`${BASE}/chats/staff/${school.studentId}`).set(auth(parent));
      expect(res.status).toBe(200);
      const ids = res.body.items.map((p: { userId: string }) => p.userId);
      expect(ids).toContain(school.teacherId);
      expect(ids).toContain(school.adminId);
      const office = res.body.items.find((p: { userId: string }) => p.userId === school.adminId);
      expect(office.role).toBe('OFFICE');
      const teacherRow = res.body.items.find(
        (p: { userId: string }) => p.userId === school.teacherId,
      );
      expect(teacherRow.role).toBe('TEACHER');
    });

    it('lists only the class teacher, not everyone who takes the class', async () => {
      const res = await api.get(`${BASE}/chats/staff/${school.studentId}`).set(auth(parent));
      const ids = res.body.items.map((p: { userId: string }) => p.userId);
      expect(ids).toContain(school.teacherId);
      expect(ids).not.toContain(subjectTeacherId);
    });

    it('does not list a teacher who does not teach the child', async () => {
      const res = await api.get(`${BASE}/chats/staff/${school.studentId}`).set(auth(parent));
      const ids = res.body.items.map((p: { userId: string }) => p.userId);
      expect(ids).not.toContain(secondTeacherId);
    });

    it('does not answer about a child who is not theirs', async () => {
      const res = await api.get(`${BASE}/chats/staff/${outsiderChildId}`).set(auth(parent));
      expect(res.status).toBe(404);
    });

    it('is only for parents', async () => {
      const res = await api.get(`${BASE}/chats/staff/${school.studentId}`).set(auth(teacher));
      expect(res.status).toBe(403);
    });
  });

  describe('who a child’s family is, for starting a chat', () => {
    it('lets a teacher of the class see the child’s parents, with their ids', async () => {
      const res = await api.get(`${BASE}/chats/family/${school.studentId}`).set(auth(teacher));
      expect(res.status).toBe(200);
      expect(res.body.items.map((g: { userId: string }) => g.userId)).toContain(parentUserId);
    });

    it('does not show a child outside the teacher’s classes', async () => {
      const res = await api.get(`${BASE}/chats/family/${outsiderChildId}`).set(auth(teacher));
      expect(res.status).toBe(404);
    });

    it('does not show a family to a teacher of another class', async () => {
      const res = await api
        .get(`${BASE}/chats/family/${school.studentId}`)
        .set(auth(secondTeacher));
      expect(res.status).toBe(404);
    });

    it('does not show it to a parent', async () => {
      const res = await api.get(`${BASE}/chats/family/${school.studentId}`).set(auth(parent));
      expect(res.status).toBe(403);
    });
  });

  describe('messages', () => {
    it('lets a parent write, trimmed, and the teacher read it', async () => {
      const sent = await send(parent, teacherChatId, '   Thank you, see you Monday.  ');
      expect(sent.status).toBe(201);
      expect(sent.body.body).toBe('Thank you, see you Monday.');
      expect(sent.body.sender.id).toBe(parentUserId);

      const read = await open(teacher, teacherChatId);
      expect(read.status).toBe(200);
      expect(read.body.messages.map((m: { body: string }) => m.body)).toContain(
        'Thank you, see you Monday.',
      );
    });

    it('refuses a message over 1000 characters', async () => {
      const res = await send(parent, teacherChatId, 'a'.repeat(1001));
      expect(res.status).toBe(400);
    });

    it('tells the other person, and never the sender', async () => {
      const notes = await db.notification.findMany({
        where: { schoolId: school.id, type: 'CHAT_MESSAGE' },
        select: { userId: true },
      });
      expect(notes.map((n) => n.userId)).toContain(school.teacherId);
      expect(notes.map((n) => n.userId)).not.toContain(parentUserId);
    });

    it('is audited without its words', async () => {
      const row = await db.auditLog.findFirst({
        where: { schoolId: school.id, action: 'CHAT_MESSAGE_SENT' },
        orderBy: { createdAt: 'desc' },
      });
      expect(row?.actorUserId).toBe(parentUserId);
      expect(JSON.stringify(row?.metadata ?? {})).not.toContain('Monday');
    });
  });

  describe('who can see what', () => {
    it('lets the office read every chat in its school', async () => {
      const list = await api.get(`${BASE}/chats`).set(auth(admin));
      const ids = list.body.items.map((c: { id: string }) => c.id);
      expect(ids).toEqual(expect.arrayContaining([teacherChatId, officeChatId]));
    });

    it('shows a parent their own chats, with their teacher and with the office', async () => {
      const list = await api.get(`${BASE}/chats`).set(auth(parent));
      const ids = list.body.items.map((c: { id: string }) => c.id);
      expect(ids).toEqual(expect.arrayContaining([teacherChatId, officeChatId]));
    });

    it('never shows a parent a chat between other people', async () => {
      const list = await api.get(`${BASE}/chats`).set(auth(secondTeacher));
      const ids = list.body.items.map((c: { id: string }) => c.id);
      expect(ids).not.toContain(teacherChatId);
      expect(ids).not.toContain(officeChatId);
      // A chat between two other people, made directly.
      const outside = await db.chatConversation.create({
        data: {
          schoolId: school.id,
          studentId: outsiderChildId,
          staffUserId: secondTeacherId,
          parentUserId: school.adminId,
        },
      });
      const detail = await open(parent, outside.id);
      expect(detail.status).toBe(404);
    });

    it('shows a teacher only their own chats', async () => {
      const list = await api.get(`${BASE}/chats`).set(auth(teacher));
      const ids = list.body.items.map((c: { id: string }) => c.id);
      expect(ids).toContain(teacherChatId);
      expect(ids).not.toContain(officeChatId);
    });

    it('does not open another teacher’s chat', async () => {
      expect((await open(secondTeacher, teacherChatId)).status).toBe(404);
    });

    it('does not open a chat in another school', async () => {
      expect((await open(otherAdmin, teacherChatId)).status).toBe(404);
      expect((await send(otherAdmin, teacherChatId, 'Hello there')).status).toBe(404);
    });

    it('lets the office write in any chat of its school', async () => {
      const res = await send(admin, teacherChatId, 'The office will call you today.');
      expect(res.status).toBe(201);
    });
  });

  describe('read receipts and unread counts', () => {
    it('counts what the other side has written and not read', async () => {
      const list = await api.get(`${BASE}/chats`).set(auth(teacher));
      const chat = list.body.items.find((c: { id: string }) => c.id === teacherChatId);
      expect(chat.unreadCount).toBeGreaterThan(0);
    });

    it('says whether the last word was the parent’s, so the office knows who is waiting', async () => {
      // The teacher wrote last in the teacher's chat, so the parent is not
      // waiting on the teacher; the parent wrote last in none of them yet.
      await send(parent, teacherChatId, 'Is there anything to bring tomorrow?');
      const list = await api.get(`${BASE}/chats`).set(auth(teacher));
      const chat = list.body.items.find((c: { id: string }) => c.id === teacherChatId);
      expect(chat.waitingForReply).toBe(true);

      await send(teacher, teacherChatId, 'Nothing, thank you for asking.');
      const after = await api.get(`${BASE}/chats`).set(auth(teacher));
      const answered = after.body.items.find((c: { id: string }) => c.id === teacherChatId);
      expect(answered.waitingForReply).toBe(false);
    });

    it('clears the count once the person has read the chat', async () => {
      const read = await api.post(`${BASE}/chats/${teacherChatId}/read`).set(auth(teacher));
      expect(read.status).toBe(204);

      const list = await api.get(`${BASE}/chats`).set(auth(teacher));
      const chat = list.body.items.find((c: { id: string }) => c.id === teacherChatId);
      expect(chat.unreadCount).toBe(0);
    });
  });

  describe('deleting a message', () => {
    let mine: string;

    beforeAll(async () => {
      const res = await send(parent, teacherChatId, 'A message to take back.');
      mine = res.body.id;
    });

    it('does not let the other side remove it', async () => {
      const res = await api.delete(`${BASE}/chats/messages/${mine}`).set(auth(teacher));
      expect(res.status).toBe(403);
    });

    it('lets the sender remove it, and shows it as removed', async () => {
      const res = await api.delete(`${BASE}/chats/messages/${mine}`).set(auth(parent));
      expect(res.status).toBe(204);

      const read = await open(teacher, teacherChatId);
      const removed = read.body.messages.find((m: { id: string }) => m.id === mine);
      expect(removed.deleted).toBe(true);
      expect(removed.body).toBeNull();
    });

    it('lets the office remove any message in its school', async () => {
      const sent = await send(teacher, teacherChatId, 'A note the office may remove.');
      const res = await api.delete(`${BASE}/chats/messages/${sent.body.id}`).set(auth(admin));
      expect(res.status).toBe(204);
    });
  });
});
