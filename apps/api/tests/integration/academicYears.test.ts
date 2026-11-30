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
 * Academic years and classrooms, edited and deleted from the Classrooms page.
 * A year is deleted only when nothing but its holidays hangs off it — every
 * record of a year goes with it, so a year in use is never offered.
 */
describe.skipIf(!dbUp)('academic years and classrooms', () => {
  let alpha: TestSchool;
  let beta: TestSchool;
  let admin: Session;
  let betaAdmin: Session;
  let teacher: Session;

  const addYear = (name: string, startDate: string, endDate: string) =>
    api.post(`${BASE}/academic-years`).set(auth(admin)).send({ name, startDate, endDate });

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    alpha = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    beta = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(alpha.adminEmail);
    betaAdmin = await login(beta.adminEmail);
    teacher = await login(alpha.teacherEmail);
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  describe('a year', () => {
    it('is edited: name and dates', async () => {
      const made = await addYear('2027-28', '2027-06-01', '2028-04-30');
      expect(made.status).toBe(201);

      const edited = await api
        .patch(`${BASE}/academic-years/${made.body.id}`)
        .set(auth(admin))
        .send({ name: '2027–28', endDate: '2028-05-15' });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ name: '2027–28', isCurrent: false });
      expect(edited.body.endDate.slice(0, 10)).toBe('2028-05-15');
    });

    it('refuses an end before the start, a taken name and an overlap', async () => {
      const made = await addYear('2029-30', '2029-06-01', '2030-04-30');

      const backwards = await api
        .patch(`${BASE}/academic-years/${made.body.id}`)
        .set(auth(admin))
        .send({ endDate: '2029-01-01' });
      expect(backwards.status).toBe(400);

      const taken = await api
        .patch(`${BASE}/academic-years/${made.body.id}`)
        .set(auth(admin))
        .send({ name: '2026-27' });
      expect(taken.status).toBe(409);

      // Into the seeded 2026-27 (June 2026 – April 2027) and nothing else.
      const overlap = await api
        .patch(`${BASE}/academic-years/${made.body.id}`)
        .set(auth(admin))
        .send({ startDate: '2026-10-01', endDate: '2027-02-01' });
      expect(overlap.status).toBe(409);
      expect(overlap.body.error.message).toContain('2026-27');
    });

    it('is made the current one, and only one is current', async () => {
      const made = await addYear('2031-32', '2031-06-01', '2032-04-30');
      const current = await api
        .post(`${BASE}/academic-years/${made.body.id}/current`)
        .set(auth(admin));
      expect(current.status).toBe(200);
      expect(current.body.isCurrent).toBe(true);

      const years = await api.get(`${BASE}/academic-years`).set(auth(admin));
      expect(years.body.filter((y: { isCurrent: boolean }) => y.isCurrent)).toHaveLength(1);

      // Back as it was, for the tests after.
      await api.post(`${BASE}/academic-years/${alpha.academicYearId}/current`).set(auth(admin));
    });

    it('is deleted when empty, with its holidays', async () => {
      const made = await addYear('2033-34', '2033-06-01', '2034-04-30');
      await db.schoolHoliday.create({
        data: {
          schoolId: alpha.id,
          academicYearId: made.body.id,
          title: 'Diwali',
          startDate: new Date('2033-10-20'),
          endDate: new Date('2033-10-24'),
        },
      });

      const removed = await api.delete(`${BASE}/academic-years/${made.body.id}`).set(auth(admin));
      expect(removed.status).toBe(204);
      expect(await db.academicYear.count({ where: { id: made.body.id } })).toBe(0);
      expect(await db.schoolHoliday.count({ where: { academicYearId: made.body.id } })).toBe(0);
      expect(
        await db.auditLog.count({
          where: { action: 'ACADEMIC_YEAR_DELETED', entityId: made.body.id },
        }),
      ).toBe(1);
    });

    it('is not deleted while it has classes, children or fees', async () => {
      const refused = await api
        .delete(`${BASE}/academic-years/${alpha.academicYearId}`)
        .set(auth(admin));
      expect(refused.status).toBe(409);
      expect(refused.body.error.message).toMatch(/class/i);
      expect(await db.academicYear.count({ where: { id: alpha.academicYearId } })).toBe(1);
    });

    it('is not deleted while it is the current year', async () => {
      const made = await addYear('2035-36', '2035-06-01', '2036-04-30');
      await api.post(`${BASE}/academic-years/${made.body.id}/current`).set(auth(admin));
      const refused = await api.delete(`${BASE}/academic-years/${made.body.id}`).set(auth(admin));
      expect(refused.status).toBe(409);
      await api.post(`${BASE}/academic-years/${alpha.academicYearId}/current`).set(auth(admin));
    });

    it('is this school’s office’s alone', async () => {
      const other = await api
        .patch(`${BASE}/academic-years/${alpha.academicYearId}`)
        .set(auth(betaAdmin))
        .send({ name: 'Taken over' });
      expect(other.status).toBe(404);
      const fromTeacher = await api
        .post(`${BASE}/academic-years/${alpha.academicYearId}/current`)
        .set(auth(teacher));
      expect(fromTeacher.status).toBe(403);
    });
  });

  describe('a classroom', () => {
    it('is edited: section, class teacher and capacity', async () => {
      const edited = await api
        .patch(`${BASE}/classrooms/${alpha.classroomId}`)
        .set(auth(admin))
        .send({ section: 'Sunflower', capacity: 20, classTeacherId: null });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ section: 'Sunflower', capacity: 20, classTeacher: null });
      expect(
        await db.auditLog.count({
          where: { action: 'CLASSROOM_UPDATED', entityId: alpha.classroomId },
        }),
      ).toBe(1);
    });

    it('cannot hold fewer places than the children in it', async () => {
      const tooSmall = await api
        .patch(`${BASE}/classrooms/${alpha.classroomId}`)
        .set(auth(admin))
        .send({ capacity: 1 });
      expect(tooSmall.status).toBe(200);

      // A second child, then a capacity of one is too small.
      const student = await db.student.create({
        data: {
          schoolId: alpha.id,
          admissionNo: 'AY-2',
          firstName: 'Second',
          dateOfBirth: new Date('2022-01-01'),
          gender: 'FEMALE',
        },
      });
      await db.studentEnrolment.create({
        data: {
          schoolId: alpha.id,
          studentId: student.id,
          academicYearId: alpha.academicYearId,
          classroomId: alpha.classroomId,
          status: 'ACTIVE',
        },
      });
      const refused = await api
        .patch(`${BASE}/classrooms/${alpha.classroomId}`)
        .set(auth(admin))
        .send({ capacity: 1 });
      expect(refused.status).toBe(409);
      expect(refused.body.error.message).toContain('2 children');
    });

    it('counts only the children in it now', async () => {
      const withdrawn = await db.student.create({
        data: {
          schoolId: alpha.id,
          admissionNo: 'AY-3',
          firstName: 'Left',
          dateOfBirth: new Date('2022-01-01'),
          gender: 'MALE',
        },
      });
      await db.studentEnrolment.create({
        data: {
          schoolId: alpha.id,
          studentId: withdrawn.id,
          academicYearId: alpha.academicYearId,
          classroomId: alpha.classroomId,
          status: 'WITHDRAWN',
        },
      });
      const room = await api.get(`${BASE}/classrooms/${alpha.classroomId}`).set(auth(admin));
      expect(room.body.studentCount).toBe(2);
    });
  });
});
