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
 * A teacher given some of the office's modules, one switch each.
 *
 * In the portal (which asks as the office) a switched-on module is the
 * office's, for the whole school. The app never asks that way, so a teacher's
 * app is the same with or without switches. Deletes, passwords, the teachers
 * and settings stay with the School Admin.
 */
describe.skipIf(!dbUp)('office modules for a teacher', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let teacher: Session;
  let parent: Session;
  let otherAdmin: Session;
  let otherClassChildId: string;

  const OFFICE = { 'x-poetree-office': '1' };
  const asOffice = (session: Session) => ({ ...auth(session), ...OFFICE });
  const setModules = (session: Session, teacherId: string, modules: unknown) =>
    api.put(`${BASE}/teachers/${teacherId}/office-modules`).set(auth(session)).send({ modules });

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
        admissionNo: 'OM-2',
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

  it('opens nothing of the office while no switch is on', async () => {
    const res = await api.get(`${BASE}/students`).set(asOffice(teacher));
    expect(res.status).toBe(403);

    const me = await api.get(`${BASE}/auth/me`).set(auth(teacher));
    expect(me.body.user.officeModules).toEqual([]);
  });

  it('is set by the School Admin, recorded, and shown on the teacher', async () => {
    const res = await setModules(admin, school.teacherId, ['fees', 'students']);
    expect(res.status).toBe(200);
    expect(res.body.officeModules).toEqual(['students', 'fees']);

    const shown = await api.get(`${BASE}/teachers/${school.teacherId}`).set(auth(admin));
    expect(shown.body.officeModules).toEqual(['students', 'fees']);

    const me = await api.get(`${BASE}/auth/me`).set(auth(teacher));
    expect(me.body.user.officeModules).toEqual(['students', 'fees']);

    const audit = await db.auditLog.findFirst({
      where: { schoolId: school.id, action: 'TEACHER_ACCESS_CHANGED' },
    });
    expect(audit?.actorUserId).toBe(school.adminId);
  });

  it('gives the office’s rights in a switched-on module, for the whole school', async () => {
    const list = await api.get(`${BASE}/students`).set(asOffice(teacher)).query({ pageSize: 100 });
    expect(list.status).toBe(200);
    const ids = list.body.items.map((s: { id: string }) => s.id);
    expect(ids).toContain(otherClassChildId);

    const edit = await api
      .patch(`${BASE}/students/${otherClassChildId}`)
      .set(asOffice(teacher))
      .send({ lastName: 'Changed' });
    expect(edit.status).toBe(200);

    // The edit is the teacher's, not the admin's.
    const audit = await db.auditLog.findFirst({
      where: { schoolId: school.id, entityId: otherClassChildId },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.actorUserId).toBe(school.teacherId);

    const fees = await api.get(`${BASE}/fees/structures`).set(asOffice(teacher));
    expect(fees.status).toBe(200);
  });

  it('opens nothing else', async () => {
    expect((await api.get(`${BASE}/gallery/events`).set(asOffice(teacher))).status).toBe(403);
    expect((await api.get(`${BASE}/registrations`).set(asOffice(teacher))).status).toBe(403);
    expect((await api.get(`${BASE}/teachers`).set(asOffice(teacher))).status).toBe(403);
    expect((await api.patch(`${BASE}/school/profile`).set(asOffice(teacher)).send({})).status).toBe(
      403,
    );
    // Not even their own switches.
    expect((await setModules(teacher, school.teacherId, ['gallery'])).status).toBe(403);
  });

  it('keeps deletes and passwords for the School Admin', async () => {
    const remove = await api.delete(`${BASE}/students/${otherClassChildId}`).set(asOffice(teacher));
    expect(remove.status).toBe(403);
    expect(remove.body.error.message).toMatch(/school admin/i);

    const reset = await api
      .post(`${BASE}/parents/${school.parentProfileId}/reset-password`)
      .set(asOffice(teacher))
      .send({});
    expect(reset.status).toBe(403);
  });

  it('leaves the teacher’s app as it was: it does not ask as the office', async () => {
    expect((await api.get(`${BASE}/students`).set(auth(teacher))).status).toBe(403);
    // Their own classes still work the teacher's way.
    expect((await api.get(`${BASE}/me/classrooms`).set(auth(teacher))).status).toBe(200);
  });

  it('ends at once when switched off', async () => {
    expect((await setModules(admin, school.teacherId, [])).status).toBe(200);
    expect((await api.get(`${BASE}/students`).set(asOffice(teacher))).status).toBe(403);
  });

  it('is for this school’s admin, about this school’s teachers, and nothing else', async () => {
    expect((await setModules(otherAdmin, school.teacherId, ['fees'])).status).toBe(404);
    expect((await setModules(admin, school.teacherId, ['everything'])).status).toBe(400);
    // A parent asking as the office is still a parent.
    expect((await api.get(`${BASE}/students`).set(asOffice(parent))).status).toBe(403);
  });
});
