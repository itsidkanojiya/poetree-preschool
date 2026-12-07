import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  type TestSchool,
} from '../helpers/db.js';
import { api, auth, BASE, login, type Session } from '../helpers/api.js';
import { disconnectPrisma, prismaUnscoped as db } from '../../src/db/prisma.js';

const dbUp = await isDatabaseReachable();

/**
 * A message from the school to one child's family — "please pay the fees",
 * "about your child's behaviour" — one way, read by the parent, with the
 * sender told when it was read.
 */
describe.skipIf(!dbUp)('messages to a family', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let teacher: Session;
  let parent: Session;
  let otherAdmin: Session;
  let otherClassChildId: string;

  const send = (session: Session, body: Record<string, unknown>) =>
    api.post(`${BASE}/family-messages`).set(auth(session)).send(body);

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(school.adminEmail);
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);
    otherAdmin = await login(other.adminEmail);

    // A child in a class the teacher does not take.
    const level = await db.classLevel.findFirstOrThrow({ where: { code: 'JUNIOR_KG' } });
    const room = await db.classroom.create({
      data: {
        schoolId: school.id,
        academicYearId: school.academicYearId,
        classLevelId: level.id,
        section: 'B',
      },
    });
    const child = await db.student.create({
      data: {
        schoolId: school.id,
        admissionNo: 'FM-2',
        firstName: 'Other',
        dateOfBirth: new Date('2022-01-01'),
        gender: 'MALE',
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
    otherClassChildId = child.id;
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('goes from the office to the child’s parents, who are told at once', async () => {
    const sent = await send(admin, {
      studentId: school.studentId,
      kind: 'FEES',
      body: 'Please pay the pending fees as soon as possible.',
    });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ kind: 'FEES', student: { id: school.studentId } });
    expect(sent.body.recipients).toHaveLength(1);
    expect(sent.body.recipients[0].readAt).toBeNull();

    const mine = await api.get(`${BASE}/family-messages/mine`).set(auth(parent));
    expect(mine.status).toBe(200);
    expect(mine.body[0]).toMatchObject({
      id: sent.body.id,
      body: 'Please pay the pending fees as soon as possible.',
      readAt: null,
    });
    expect(mine.body[0].sender.name).toBeTruthy();

    expect(
      await db.notification.count({
        where: { entityId: sent.body.id, type: 'FAMILY_MESSAGE' },
      }),
    ).toBe(1);
    expect(
      await db.auditLog.count({ where: { action: 'FAMILY_MESSAGE_SENT', entityId: sent.body.id } }),
    ).toBe(1);
  });

  it('is read by the parent, and the sender sees when', async () => {
    const sent = await send(admin, {
      studentId: school.studentId,
      kind: 'BEHAVIOUR',
      body: 'Please meet the class teacher tomorrow.',
    });

    const read = await api.post(`${BASE}/family-messages/${sent.body.id}/read`).set(auth(parent));
    expect(read.status).toBe(204);

    const list = await api.get(`${BASE}/family-messages`).set(auth(admin));
    const row = list.body.items.find((m: { id: string }) => m.id === sent.body.id);
    expect(row.recipients[0].readAt).not.toBeNull();

    const unread = await api
      .get(`${BASE}/family-messages`)
      .query({ unread: 'true' })
      .set(auth(admin));
    expect(unread.body.items.map((m: { id: string }) => m.id)).not.toContain(sent.body.id);

    // Nobody else marks it read for the parent.
    expect(
      (await api.post(`${BASE}/family-messages/${sent.body.id}/read`).set(auth(otherAdmin))).status,
    ).toBe(404);
  });

  it('goes from a teacher only to families of their own classes', async () => {
    const own = await send(teacher, {
      studentId: school.studentId,
      kind: 'CONTACT',
      body: 'Please call me after school.',
    });
    expect(own.status).toBe(201);

    const notTheirs = await send(teacher, {
      studentId: otherClassChildId,
      kind: 'GENERAL',
      body: 'Not my class.',
    });
    expect(notTheirs.status).toBe(404);

    // A teacher sees what they sent, not the office's messages.
    const list = await api.get(`${BASE}/family-messages`).set(auth(teacher));
    expect(
      list.body.items.every((m: { sender: { id: string } }) => m.sender.id === school.teacherId),
    ).toBe(true);
  });

  it('is not for parents to send, nor another school', async () => {
    expect((await send(parent, { studentId: school.studentId, body: 'Hello' })).status).toBe(403);
    expect((await send(otherAdmin, { studentId: school.studentId, body: 'Hello' })).status).toBe(
      404,
    );
  });

  it('has something to say, and not too much', async () => {
    expect((await send(admin, { studentId: school.studentId, body: ' ' })).status).toBe(400);
    expect(
      (await send(admin, { studentId: school.studentId, body: 'x'.repeat(1001) })).status,
    ).toBe(400);
  });
});
