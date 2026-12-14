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

/**
 * Admission enquiries from the QR code on the school's gate: a family leaves a
 * name and a number without signing in, and the office works through the list.
 */
describe.skipIf(!dbUp)('admission enquiries', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let teacher: Session;
  let parent: Session;

  const enquire = (code: string, body: Record<string, unknown>) =>
    api.post(`${BASE}/public/schools/${code}/leads`).send(body);

  const valid = {
    parentName: 'Meera Shah',
    parentPhone: '+91 98200 00001',
    childName: 'Aarav Shah',
  };

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(school.adminEmail);
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);
  });

  it('takes an enquiry from a family who is not signed in', async () => {
    const res = await enquire(school.code, valid);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ received: true });

    const row = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    expect(row.parentName).toBe('Meera Shah');
    expect(row.childName).toBe('Aarav Shah');
    expect(row.status).toBe('INQUIRED');
  });

  /**
   * "+91 98200 00001" and "9820000001" are one family. Stored as the last ten
   * digits so the office does not get the same number twice.
   */
  it('stores the number as its last ten digits', async () => {
    const row = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    expect(row.parentPhone).toBe('9820000001');
  });

  it('accepts a repeat enquiry without adding a second row or rewriting the first', async () => {
    const res = await enquire(school.code, {
      parentName: 'Somebody Else',
      parentPhone: '9820000001',
    });

    expect(res.status).toBe(202);
    const rows = await db.lead.findMany({ where: { schoolId: school.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.parentName).toBe('Meera Shah');
  });

  it('keeps the same number at another school apart', async () => {
    await enquire(other.code, { parentName: 'Meera Shah', parentPhone: '9820000001' });

    expect(await db.lead.count({ where: { schoolId: other.id } })).toBe(1);
  });

  it('refuses a number that is not one', async () => {
    const res = await enquire(school.code, { parentName: 'Nobody', parentPhone: 'ring me' });

    expect(res.status).toBe(400);
  });

  it('refuses an enquiry for a school that does not exist', async () => {
    const res = await enquire('nosuchschool', valid);

    expect(res.status).toBe(404);
  });

  it('shows the office its own enquiries and nobody else’s', async () => {
    const res = await api.get(`${BASE}/leads`).set(auth(admin));

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].parentName).toBe('Meera Shah');
    expect(res.body.items[0].parentPhone).toBe('9820000001');
  });

  it('finds an enquiry by a number typed with spaces', async () => {
    const res = await api.get(`${BASE}/leads?search=98200 00001`).set(auth(admin));

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
  });

  it('records who the office has rung, and when', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    const res = await api
      .put(`${BASE}/leads/${lead.id}/status`)
      .set(auth(admin))
      .send({ status: 'CONTACTED', followUpNotes: 'Rang, visiting Friday.' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CONTACTED');
    expect(res.body.followUpNotes).toBe('Rang, visiting Friday.');
    expect(res.body.lastContactedAt).not.toBeNull();
    expect(res.body.convertedAt).toBeNull();
  });

  it('dates the admission when the family joins', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    const res = await api
      .put(`${BASE}/leads/${lead.id}/status`)
      .set(auth(admin))
      .send({ status: 'CONVERTED' });

    expect(res.status).toBe(200);
    expect(res.body.convertedAt).not.toBeNull();
  });

  it('will not show one school’s enquiry to another school', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: other.id } });
    const res = await api.get(`${BASE}/leads/${lead.id}`).set(auth(admin));

    expect(res.status).toBe(404);
  });

  it('keeps parents out of the list', async () => {
    expect((await api.get(`${BASE}/leads`).set(auth(parent))).status).toBe(403);
  });

  it('keeps a teacher without the office switch out of the list', async () => {
    expect((await api.get(`${BASE}/leads`).set(auth(teacher))).status).toBe(403);
  });

  it('asks anyone else to sign in', async () => {
    expect((await api.get(`${BASE}/leads`)).status).toBe(401);
  });
});
