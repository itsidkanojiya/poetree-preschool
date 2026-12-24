import { beforeAll, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  type TestSchool,
} from '../helpers/db.js';
import { api, auth, BASE, login, type Session } from '../helpers/api.js';
import { prismaUnscoped as db } from '../../src/db/prisma.js';

const dbUp = await isDatabaseReachable();

/** An announcement's place at the top, given or taken away after it was sent. */
describe.skipIf(!dbUp)('pinning an announcement', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let oldPinned: string;
  let newer: string;

  const pin = (session: Session, id: string, pinned: unknown) =>
    api.put(`${BASE}/notices/${id}/pin`).set(auth(session)).send({ pinned });

  const titles = async (session: Session) => {
    const res = await api.get(`${BASE}/notices`).set(auth(session));
    expect(res.status).toBe(200);
    return res.body.items.map((n: { title: string }) => n.title);
  };

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(school.adminEmail);
    const add = async (title: string, day: string, pinned: boolean) => {
      const row = await db.notice.create({
        data: {
          schoolId: school.id,
          title,
          body: 'x',
          pinned,
          status: 'PUBLISHED',
          publishAt: new Date(day),
          createdById: school.adminId,
        },
      });
      return row.id;
    };
    oldPinned = await add('Old', '2026-06-01', true);
    newer = await add('Newer', '2026-06-20', false);
  });

  it('unpins: back to its place by date, for the office and for families, telling nobody', async () => {
    expect(await titles(admin)).toEqual(['Old', 'Newer']);
    const told = await db.notification.count();

    const res = await pin(admin, oldPinned, false);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: oldPinned, title: 'Old', pinned: false });

    expect(await titles(admin)).toEqual(['Newer', 'Old']);
    expect(await titles(await login(school.parentPhone))).toEqual(['Newer', 'Old']);
    expect(await db.notification.count()).toBe(told);
    expect(
      await db.auditLog.count({ where: { action: 'NOTICE_UPDATED', entityId: oldPinned } }),
    ).toBe(1);
  });

  it('pins one already sent, and doing it twice is one change', async () => {
    expect((await pin(admin, oldPinned, true)).status).toBe(200);
    expect((await pin(admin, oldPinned, true)).status).toBe(200);
    expect(await titles(admin)).toEqual(['Old', 'Newer']);
    expect(
      await db.auditLog.count({ where: { action: 'NOTICE_UPDATED', entityId: oldPinned } }),
    ).toBe(2);
  });

  it('lets a teacher whose Announcements switch is on, working in the portal', async () => {
    const teacher = await login(school.teacherEmail);
    const office = () =>
      api
        .put(`${BASE}/notices/${newer}/pin`)
        .set({ ...auth(teacher), 'x-poetree-office': '1' })
        .send({ pinned: false });
    expect((await office()).status).toBe(403);

    await db.teacherProfile.updateMany({
      where: { user: { email: school.teacherEmail } },
      data: { officeModules: ['notices'] },
    });
    expect((await office()).status).toBe(200);
  });

  it('refuses a teacher, a parent, another school and a missing answer', async () => {
    expect((await pin(await login(school.teacherEmail), newer, true)).status).toBe(403);
    expect((await pin(await login(school.parentPhone), newer, true)).status).toBe(403);
    expect((await pin(await login(other.adminEmail), newer, true)).status).toBe(404);
    expect((await pin(admin, newer, undefined)).status).toBe(400);
    expect((await db.notice.findUniqueOrThrow({ where: { id: newer } })).pinned).toBe(false);
  });
});
