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
 * Admission enquiries from the QR code on the school's gate: a family fills in
 * what a registration asks for, less the password, without signing in — and
 * the office works through the list.
 */
describe.skipIf(!dbUp)('admission enquiries', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let teacher: Session;
  let parent: Session;

  const enquire = (code: string, body: Record<string, unknown>) =>
    api.post(`${BASE}/public/schools/${code}/leads`).send(body);

  /** Everything the form demands, as a family would send it. */
  const form = (over: Record<string, unknown> = {}) => ({
    studentFirstName: 'Aarav',
    studentMiddleName: 'Nikhil',
    studentLastName: 'Shah',
    studentDateOfBirth: '2022-04-05',
    bloodGroup: 'O+',
    guardianName: 'Nikhil Shah',
    relation: 'FATHER',
    phone: '+91 98200 00001',
    email: 'shah@example.test',
    address: '12 Lake Road, Pune',
    secondContactRelation: 'MOTHER',
    motherName: 'Meera Shah',
    motherPhone: '+91 98200 00002',
    motherEmail: 'meera@example.test',
    ...over,
  });

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(school.adminEmail);
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);
  });

  it('takes a whole enquiry from a family who is not signed in', async () => {
    const res = await enquire(school.code, form());

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ received: true });

    const row = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    expect(row.studentFirstName).toBe('Aarav');
    expect(row.studentLastName).toBe('Shah');
    expect(row.studentDateOfBirth?.toISOString().slice(0, 10)).toBe('2022-04-05');
    expect(row.bloodGroup).toBe('O+');
    expect(row.guardianName).toBe('Nikhil Shah');
    expect(row.address).toBe('12 Lake Road, Pune');
    expect(row.secondContactRelation).toBe('MOTHER');
    expect(row.motherName).toBe('Meera Shah');
    expect(row.status).toBe('INQUIRED');
  });

  /** "+91 98200 00001" and "9820000001" are one family. */
  it('stores both numbers as their last ten digits', async () => {
    const row = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    expect(row.phone).toBe('9820000001');
    expect(row.motherPhone).toBe('9820000002');
  });

  it('lets a family send it again to put right what they mistyped', async () => {
    const res = await enquire(
      school.code,
      form({ studentFirstName: 'Aarohi', address: '14 Lake Road, Pune' }),
    );
    expect(res.status).toBe(202);

    const rows = await db.lead.findMany({ where: { schoolId: school.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.studentFirstName).toBe('Aarohi');
    expect(rows[0]!.address).toBe('14 Lake Road, Pune');
  });

  it('leaves what the office has done with it alone when it is amended', async () => {
    const before = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    await db.lead.update({
      where: { id: before.id },
      data: { status: 'CONTACTED', followUpNotes: 'Rang, visiting Friday.' },
    });

    await enquire(school.code, form({ studentFirstName: 'Aarav' }));

    const after = await db.lead.findFirstOrThrow({ where: { id: before.id } });
    expect(after.studentFirstName).toBe('Aarav');
    expect(after.status).toBe('CONTACTED');
    expect(after.followUpNotes).toBe('Rang, visiting Friday.');
  });

  it('keeps the same number at another school apart', async () => {
    await enquire(other.code, form());

    expect(await db.lead.count({ where: { schoolId: other.id } })).toBe(1);
  });

  it('refuses a number that is not one', async () => {
    expect((await enquire(school.code, form({ phone: 'ring me' }))).status).toBe(400);
  });

  it('refuses a birthday in the future', async () => {
    expect((await enquire(school.code, form({ studentDateOfBirth: '2099-01-01' }))).status).toBe(
      400,
    );
  });

  it('refuses a second number that is the first one again', async () => {
    const res = await enquire(school.code, form({ motherPhone: '98200 00001' }));
    expect(res.status).toBe(400);
  });

  it('wants the guardian’s name when the second contact is a guardian', async () => {
    const res = await enquire(
      school.code,
      form({ secondContactRelation: 'GUARDIAN', motherName: '' }),
    );
    expect(res.status).toBe(400);
  });

  it('refuses an enquiry for a school that does not exist', async () => {
    expect((await enquire('nosuchschool', form())).status).toBe(404);
  });

  it('shows the office its own enquiries and nobody else’s', async () => {
    const res = await api.get(`${BASE}/leads`).set(auth(admin));

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].guardianName).toBe('Nikhil Shah');
    expect(res.body.items[0].phone).toBe('9820000001');
    expect(res.body.items[0].student.firstName).toBe('Aarav');
    expect(res.body.items[0].secondContact.phone).toBe('9820000002');
  });

  it('finds an enquiry by a number typed with spaces, or by the child', async () => {
    const byNumber = await api.get(`${BASE}/leads?search=98200 00001`).set(auth(admin));
    expect(byNumber.body.items).toHaveLength(1);

    const byChild = await api.get(`${BASE}/leads?search=Aarav`).set(auth(admin));
    expect(byChild.body.items).toHaveLength(1);
  });

  it('records who the office has rung, and when', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    const res = await api
      .put(`${BASE}/leads/${lead.id}/status`)
      .set(auth(admin))
      .send({ status: 'INTERESTED', followUpNotes: 'Visiting on Friday.' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('INTERESTED');
    expect(res.body.followUpNotes).toBe('Visiting on Friday.');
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

  it('keeps a day to ring them back, and clears it when emptied', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });

    const set = await api
      .put(`${BASE}/leads/${lead.id}/status`)
      .set(auth(admin))
      .send({ status: 'CONTACTED', remindOn: '2027-01-05' });
    expect(set.body.remindOn).toBe('2027-01-05');

    const cleared = await api
      .put(`${BASE}/leads/${lead.id}/status`)
      .set(auth(admin))
      .send({ status: 'CONTACTED', remindOn: '' });
    expect(cleared.body.remindOn).toBeNull();
  });

  it('lets the office correct what a family typed', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: school.id } });
    const res = await api
      .put(`${BASE}/leads/${lead.id}`)
      .set(auth(admin))
      .send(form({ studentFirstName: 'Aarav', guardianName: 'Nikhil R Shah' }));

    expect(res.status).toBe(200);
    expect(res.body.guardianName).toBe('Nikhil R Shah');
  });

  it('refuses an edit onto a number another enquiry already has', async () => {
    await enquire(school.code, form({ phone: '98200 00009', motherPhone: '98200 00010' }));
    const [first, second] = await db.lead.findMany({
      where: { schoolId: school.id },
      orderBy: { createdAt: 'asc' },
    });

    const res = await api
      .put(`${BASE}/leads/${second!.id}`)
      .set(auth(admin))
      .send(form({ phone: first!.phone, motherPhone: '98200 00011' }));

    expect(res.status).toBe(409);
  });

  it('deletes an enquiry for good', async () => {
    const lead = await db.lead.findFirstOrThrow({
      where: { schoolId: school.id, phone: '9820000009' },
    });

    expect((await api.delete(`${BASE}/leads/${lead.id}`).set(auth(admin))).status).toBe(204);
    expect(await db.lead.count({ where: { id: lead.id } })).toBe(0);
  });

  it('will not delete another school’s enquiry', async () => {
    const theirs = await db.lead.findFirstOrThrow({ where: { schoolId: other.id } });
    expect((await api.delete(`${BASE}/leads/${theirs.id}`).set(auth(admin))).status).toBe(404);
    expect(await db.lead.count({ where: { id: theirs.id } })).toBe(1);
  });

  it('will not show one school’s enquiry to another school', async () => {
    const lead = await db.lead.findFirstOrThrow({ where: { schoolId: other.id } });
    expect((await api.get(`${BASE}/leads/${lead.id}`).set(auth(admin))).status).toBe(404);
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
