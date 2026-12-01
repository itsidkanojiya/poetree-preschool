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

/** A real 1x1 PNG, so an upload is a file the API will take. */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const inDays = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Homework as a teacher sets it from the app: created, then published — the
 * two calls the app makes — and there for the family at once.
 */
describe.skipIf(!dbUp)('setting homework', () => {
  let school: TestSchool;
  let other: TestSchool;
  let teacher: Session;
  let parent: Session;
  let admin: Session;
  let otherAdmin: Session;

  const upload = async (session: Session, name: string) => {
    const sent = await api
      .post(`${BASE}/files`)
      .set(auth(session))
      .attach('file', TINY_PNG, { filename: name, contentType: 'image/png' });
    expect(sent.status).toBe(201);
    return sent.body.id as string;
  };

  const set = (session: Session, body: Record<string, unknown> = {}) =>
    api
      .post(`${BASE}/homework`)
      .set(auth(session))
      .send({
        classroomId: school.classroomId,
        title: 'Draw your family',
        dueDate: inDays(3),
        allowsSubmission: true,
        ...body,
      });

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);
    admin = await login(school.adminEmail);
    otherAdmin = await login(other.adminEmail);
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

  it('is edited: words, date and pictures, and the family is told', async () => {
    const [keep, drop] = [await upload(teacher, 'keep.png'), await upload(teacher, 'drop.png')];
    const created = await set(teacher, { fileIds: [keep, drop] });
    expect(created.body.attachments).toHaveLength(2);
    const before = await db.notification.count({ where: { entityId: created.body.id } });

    const added = await upload(teacher, 'added.png');
    const edited = await api
      .patch(`${BASE}/homework/${created.body.id}`)
      .set(auth(teacher))
      .send({ title: 'Draw your whole family', dueDate: inDays(5), fileIds: [keep, added] });
    expect(edited.status).toBe(200);
    expect(edited.body.title).toBe('Draw your whole family');
    expect(edited.body.dueDate).toBe(inDays(5));
    expect(edited.body.attachments.map((f: { id: string }) => f.id).sort()).toEqual(
      [keep, added].sort(),
    );

    // Left alone when the edit does not mention pictures.
    const words = await api
      .patch(`${BASE}/homework/${created.body.id}`)
      .set(auth(teacher))
      .send({ description: 'Everyone who lives with you.' });
    expect(words.body.attachments).toHaveLength(2);

    const forFamily = await api
      .get(`${BASE}/homework`)
      .query({ classroomId: school.classroomId, studentId: school.studentId })
      .set(auth(parent));
    expect(forFamily.body.items.map((h: { title: string }) => h.title)).toContain(
      'Draw your whole family',
    );
    const told = await db.notification.findMany({
      where: { entityId: created.body.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(told.length).toBeGreaterThan(before);
    expect(told.some((n) => n.title === 'Homework updated')).toBe(true);
  });

  it('carries up to fifteen pictures, and no more', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 16; i += 1) ids.push(await upload(teacher, `page-${i}.png`));

    const fifteen = await set(teacher, { fileIds: ids.slice(0, 15) });
    expect(fifteen.status).toBe(201);
    expect(fifteen.body.attachments).toHaveLength(15);

    expect((await set(teacher, { fileIds: ids })).status).toBe(400);
    const tooMany = await api
      .patch(`${BASE}/homework/${fifteen.body.id}`)
      .set(auth(teacher))
      .send({ fileIds: ids });
    expect(tooMany.status).toBe(400);
  });

  it('will not attach a picture somebody else uploaded', async () => {
    const created = await set(teacher);
    const theirs = await upload(parent, 'private.png');
    const refused = await api
      .patch(`${BASE}/homework/${created.body.id}`)
      .set(auth(teacher))
      .send({ fileIds: [theirs] });
    expect(refused.status).toBe(400);
  });

  it('keeps taking work in once a child has sent some', async () => {
    const created = await set(teacher);
    const sent = await api
      .post(`${BASE}/homework/${created.body.id}/submit`)
      .set(auth(parent))
      .send({ studentId: school.studentId });
    expect(sent.status).toBeLessThan(300);

    const off = await api
      .patch(`${BASE}/homework/${created.body.id}`)
      .set(auth(teacher))
      .send({ allowsSubmission: false });
    expect(off.status).toBe(409);
    // Everything else can still be corrected.
    const title = await api
      .patch(`${BASE}/homework/${created.body.id}`)
      .set(auth(teacher))
      .send({ title: 'Draw your family, in colour' });
    expect(title.status).toBe(200);
  });

  it('is the school office’s to set, edit and delete too — its own school’s', async () => {
    const created = await set(admin, { title: 'From the office' });
    expect(created.status).toBe(201);

    const edited = await api
      .patch(`${BASE}/homework/${created.body.id}`)
      .set(auth(admin))
      .send({ title: 'From the office, corrected' });
    expect(edited.status).toBe(200);
    expect(
      (await api.get(`${BASE}/homework/${created.body.id}/submissions`).set(auth(admin))).status,
    ).toBe(200);

    expect(
      (
        await api
          .patch(`${BASE}/homework/${created.body.id}`)
          .set(auth(otherAdmin))
          .send({ title: 'Not theirs' })
      ).status,
    ).toBe(404);
    expect(
      (
        await api
          .patch(`${BASE}/homework/${created.body.id}`)
          .set(auth(parent))
          .send({ title: 'No' })
      ).status,
    ).toBe(403);

    expect((await api.delete(`${BASE}/homework/${created.body.id}`).set(auth(admin))).status).toBe(
      204,
    );
  });
});
