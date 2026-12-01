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

const inDays = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Homework as a teacher sets it from the app: created, then published — the
 * two calls the app makes — and there for the family at once.
 */
describe.skipIf(!dbUp)('setting homework', () => {
  let school: TestSchool;
  let teacher: Session;
  let parent: Session;

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('is published when set, and publishing it again is not an error', async () => {
    // What the app sends: no `publish`, so the work is published on creation…
    const created = await api
      .post(`${BASE}/homework`)
      .set(auth(teacher))
      .send({
        classroomId: school.classroomId,
        title: 'Colour the apple',
        dueDate: inDays(2),
        allowsSubmission: true,
      });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('PUBLISHED');

    // …and then the app asks for it to be published. Refusing that told the
    // teacher the homework had failed when it had not.
    const published = await api
      .post(`${BASE}/homework/${created.body.id}/publish`)
      .set(auth(teacher));
    expect(published.status).toBe(200);
    expect(published.body.status).toBe('PUBLISHED');

    // One row per child, not two.
    expect(await db.homeworkSubmission.count({ where: { homeworkId: created.body.id } })).toBe(1);

    const forFamily = await api
      .get(`${BASE}/homework`)
      .query({ classroomId: school.classroomId, studentId: school.studentId })
      .set(auth(parent));
    expect(forFamily.body.items.map((h: { title: string }) => h.title)).toEqual([
      'Colour the apple',
    ]);
  });
});
