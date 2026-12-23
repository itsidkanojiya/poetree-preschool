import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  type TestSchool,
} from '../helpers/db.js';
import { api, auth, BASE, login, type Session } from '../helpers/api.js';
import { disconnectPrisma, prismaUnscoped as db } from '../../src/db/prisma.js';
import { addDays, schoolToday } from '../../src/lib/feeSchedule.js';

const dbUp = await isDatabaseReachable();

/**
 * Staff: the record, checking in from the phone, and leave.
 *
 * Nobody decides on themselves: not their attendance, not their leave, not
 * their own record, whatever switches they hold.
 */
describe.skipIf(!dbUp)('staff', () => {
  let school: TestSchool;
  let other: TestSchool;
  let admin: Session;
  let otherAdmin: Session;
  let teacher: Session;
  let parent: Session;
  let hr: Session;
  let hrId: string;

  const HERE = { latitude: 18.5204, longitude: 73.8567 };
  /** About 1.1 km north. */
  const FAR = { latitude: 18.5304, longitude: 73.8567 };
  const today = schoolToday(new Date());
  const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

  const asOffice = (session: Session) => ({ ...auth(session), 'x-poetree-office': '1' });
  const punch = (session: Session, over: Record<string, unknown> = {}) =>
    api
      .post(`${BASE}/my-work/punch`)
      .set(auth(session))
      .send({ kind: 'IN', ...HERE, accuracyMetres: 12, ...over });
  const apply = (session: Session, over: Record<string, unknown>) =>
    api
      .post(`${BASE}/my-work/leave`)
      .set(auth(session))
      .send({ reason: 'Family function', ...over });
  const leaveType = async (name: string) =>
    (await db.leaveType.findFirstOrThrow({ where: { schoolId: school.id, name } })).id;
  const mine = async (session: Session, month: string) =>
    (await api.get(`${BASE}/my-work/attendance?month=${month}`).set(auth(session))).body;

  /** The next date on or after `from` that falls on this weekday (1 = Monday). */
  const weekday = (from: string, day: number) => {
    let date = from;
    while (asDate(date).getUTCDay() !== day) date = addDays(date, 1);
    return date;
  };
  const monday = weekday(addDays(today, 7), 1);

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
    // A year around today, whatever day the suite runs on.
    await db.academicYear.updateMany({
      data: { startDate: asDate(addDays(today, -200)), endDate: asDate(addDays(today, 400)) },
    });
    admin = await login(school.adminEmail);
    otherAdmin = await login(other.adminEmail);
    teacher = await login(school.teacherEmail);
    parent = await login(school.parentPhone);

    // A second teacher, who also holds both staff switches.
    const added = await api.post(`${BASE}/teachers`).set(auth(admin)).send({
      name: 'Hema Rao',
      email: 'hr@alpha.test',
      password: 'Passw0rd!23',
    });
    hrId = added.body.userId;
    await db.user.update({ where: { id: hrId }, data: { mustChangePassword: false } });
    await api
      .put(`${BASE}/teachers/${hrId}/office-modules`)
      .set(auth(admin))
      .send({ modules: ['staff', 'staff_leave'] });
    hr = await login('hr@alpha.test');
  });

  afterAll(disconnectPrisma);

  it('lets nobody check in until the school has set its place', async () => {
    const now = await api.get(`${BASE}/my-work/today`).set(auth(teacher));
    expect(now.status).toBe(200);
    expect(now.body).toMatchObject({ ready: false, next: 'IN' });
    expect((await punch(teacher)).status).toBe(409);
  });

  it('saves the place and hours, and starts the school with leave types to edit', async () => {
    const saved = await api
      .put(`${BASE}/staff/settings`)
      .set(auth(admin))
      .send({ ...HERE });
    expect(saved.status).toBe(200);
    expect(saved.body.settings).toMatchObject({ ...HERE, radiusMetres: 200, weeklyOff: [0] });
    expect(saved.body.leaveTypes.map((t: { name: string }) => t.name)).toContain('Casual leave');

    // Saving again changes the settings and leaves the school's leave types be.
    const casual = await leaveType('Casual leave');
    await api
      .put(`${BASE}/staff/leave-types/${casual}`)
      .set(auth(admin))
      .send({ name: 'Casual leave', daysPerYear: 2 });
    const again = await api
      .put(`${BASE}/staff/settings`)
      .set(auth(admin))
      .send({ ...HERE, radiusMetres: 300 });
    expect(again.body.settings.radiusMetres).toBe(300);
    expect(again.body.leaveTypes).toHaveLength(7);
    expect(again.body.leaveTypes.find((t: { id: string }) => t.id === casual).daysPerYear).toBe(2);
  });

  it('refuses coordinates left at zero, and a radius too small for a phone', async () => {
    const put = (body: object) => api.put(`${BASE}/staff/settings`).set(auth(admin)).send(body);
    expect((await put({ latitude: 0, longitude: 0 })).status).toBe(400);
    expect((await put({ ...HERE, radiusMetres: 10 })).status).toBe(400);
  });

  describe('checking in', () => {
    beforeEach(async () => {
      await db.staffPunch.deleteMany();
    });

    it('checks in at school, then out', async () => {
      const entered = await punch(teacher);
      expect(entered.status).toBe(200);
      expect(entered.body).toMatchObject({ accepted: true, reason: null });

      const now = await api.get(`${BASE}/my-work/today`).set(auth(teacher));
      expect(now.body).toMatchObject({ ready: true, next: 'OUT' });
      expect(now.body.day.firstInAt).not.toBeNull();

      expect((await punch(teacher, { kind: 'OUT' })).body.accepted).toBe(true);
      expect((await api.get(`${BASE}/my-work/today`).set(auth(teacher))).body.next).toBe('IN');
    });

    it('turns away a phone too far from school, says how far, and keeps the record', async () => {
      const res = await punch(teacher, FAR);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ accepted: false, reason: 'TOO_FAR' });
      expect(res.body.distanceMetres).toBeGreaterThan(1000);

      const office = await api.get(`${BASE}/staff/attendance?date=${today}`).set(auth(admin));
      expect(office.body.refused).toHaveLength(1);
      expect(office.body.refused[0]).toMatchObject({ userId: school.teacherId, reason: 'TOO_FAR' });
      expect((await api.get(`${BASE}/my-work/today`).set(auth(teacher))).body.next).toBe('IN');
    });

    it('turns away a phone that does not know where it is', async () => {
      const res = await punch(teacher, { accuracyMetres: 900 });
      expect(res.body).toMatchObject({ accepted: false, reason: 'UNSURE_LOCATION' });
    });

    it('takes a double tap once', async () => {
      const both = await Promise.all([punch(teacher), punch(teacher)]);
      expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await db.staffPunch.count({ where: { userId: school.teacherId } })).toBe(1);
    });

    it('flags a faked location for the office rather than refusing it', async () => {
      expect((await punch(teacher, { mockLocation: true })).body.accepted).toBe(true);
      const office = await api.get(`${BASE}/staff/attendance?date=${today}`).set(auth(admin));
      const row = office.body.staff.find((s: { userId: string }) => s.userId === school.teacherId);
      expect(row.mockLocation).toBe(true);
    });

    it('is for staff only, and stops when they have left', async () => {
      expect((await punch(parent)).status).toBe(403);
      expect((await punch(admin)).status).toBe(403);

      const profile = { userId: school.teacherId };
      await db.teacherProfile.update({ where: profile, data: { employmentStatus: 'RESIGNED' } });
      expect((await punch(teacher)).status).toBe(403);
      await db.teacherProfile.update({ where: profile, data: { employmentStatus: 'ACTIVE' } });
    });
  });

  describe('the record', () => {
    it('is kept by the office', async () => {
      const res = await api.put(`${BASE}/staff/records/${school.teacherId}`).set(auth(admin)).send({
        employeeCode: 'T-01',
        designation: 'Nursery teacher',
        department: 'Teaching',
        employmentType: 'PART_TIME',
        emergencyContactPhone: '+91 98200 11111',
        reportsToId: school.adminId,
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        employeeCode: 'T-01',
        designation: 'Nursery teacher',
        employmentType: 'PART_TIME',
        reportsTo: { id: school.adminId },
      });

      // A box left empty is cleared, one not sent is left alone.
      const cleared = await api
        .put(`${BASE}/staff/records/${school.teacherId}`)
        .set(auth(admin))
        .send({ department: '' });
      expect(cleared.body).toMatchObject({ department: null, designation: 'Nursery teacher' });
    });

    it('refuses a number already used, and reporting to oneself or another school', async () => {
      const put = (body: object) =>
        api.put(`${BASE}/staff/records/${hrId}`).set(auth(admin)).send(body);
      expect((await put({ employeeCode: 'T-01' })).status).toBe(409);
      expect((await put({ reportsToId: hrId })).status).toBe(400);
      expect((await put({ reportsToId: other.adminId })).status).toBe(400);
    });

    it('is another school’s business to nobody', async () => {
      const path = `${BASE}/staff/records/${school.teacherId}`;
      expect((await api.get(path).set(auth(otherAdmin))).status).toBe(404);
      expect((await api.put(path).set(auth(otherAdmin)).send({ designation: 'X' })).status).toBe(
        404,
      );
    });
  });

  describe('switches', () => {
    it('opens nothing to a teacher without them, or to the app', async () => {
      expect((await api.get(`${BASE}/staff/records`).set(asOffice(teacher))).status).toBe(403);
      expect((await api.get(`${BASE}/staff/records`).set(auth(hr))).status).toBe(403);
      expect((await api.get(`${BASE}/staff/records`).set(asOffice(hr))).status).toBe(200);
    });

    it('keeps home addresses from someone who only decides leave', async () => {
      const set = (modules: string[]) =>
        api.put(`${BASE}/teachers/${hrId}/office-modules`).set(auth(admin)).send({ modules });
      await set(['staff_leave']);
      expect((await api.get(`${BASE}/staff/leave`).set(asOffice(hr))).status).toBe(200);
      expect((await api.get(`${BASE}/staff/records`).set(asOffice(hr))).status).toBe(403);
      await set(['staff', 'staff_leave']);
    });

    it('never lets anyone write their own record or mark their own day', async () => {
      const record = await api
        .put(`${BASE}/staff/records/${hrId}`)
        .set(asOffice(hr))
        .send({ designation: 'Head' });
      expect(record.status).toBe(403);
      const mark = await api
        .put(`${BASE}/staff/attendance/${hrId}/mark`)
        .set(asOffice(hr))
        .send({ date: today, mark: 'PRESENT', note: 'I was here' });
      expect(mark.status).toBe(403);
    });
  });

  describe('attendance by hand', () => {
    it('marks a day with a reason, and takes the mark off again', async () => {
      const put = (body: object) =>
        api
          .put(`${BASE}/staff/attendance/${school.teacherId}/mark`)
          .set(auth(admin))
          .send({ date: today, ...body });
      expect((await put({ mark: 'PRESENT', note: '' })).status).toBe(400);
      expect((await put({ mark: 'HALF_DAY', note: 'Phone was flat' })).status).toBe(200);

      const month = await mine(teacher, today.slice(0, 7));
      const row = month.days.find((d: { date: string }) => d.date === today);
      expect(row).toMatchObject({ status: 'HALF_DAY', officeNote: 'Phone was flat' });
      expect(month.totals.present).toBe(0.5);

      expect((await put({ mark: null })).status).toBe(200);
      expect(await db.staffDayMark.count()).toBe(0);
    });

    it('cannot mark a day that has not come', async () => {
      const res = await api
        .put(`${BASE}/staff/attendance/${school.teacherId}/mark`)
        .set(auth(admin))
        .send({ date: addDays(today, 1), mark: 'PRESENT', note: 'Will come' });
      expect(res.status).toBe(400);
    });

    it('puts a day right when a correction is approved', async () => {
      const ask = () =>
        api
          .post(`${BASE}/my-work/corrections`)
          .set(auth(teacher))
          .send({ date: today, mark: 'PRESENT', reason: 'Forgot to check in' });
      const asked = await ask();
      expect(asked.status).toBe(201);
      expect((await ask()).status).toBe(409);

      const decide = (session: Session, body: object) =>
        api
          .post(`${BASE}/staff/corrections/${asked.body.id}/decide`)
          .set(asOffice(session))
          .send(body);
      expect((await decide(teacher, { approve: true })).status).toBe(403);
      expect((await decide(hr, { approve: false })).status).toBe(400);
      expect((await decide(hr, { approve: true })).body.status).toBe('APPROVED');
      expect((await decide(hr, { approve: true })).status).toBe(409);

      const month = await mine(teacher, today.slice(0, 7));
      expect(month.days.find((d: { date: string }) => d.date === today).status).toBe('PRESENT');
      await db.staffDayMark.deleteMany();
    });
  });

  describe('leave', () => {
    beforeEach(async () => {
      await db.staffLeave.deleteMany();
      await db.schoolHoliday.deleteMany();
    });

    it('counts working days only: not Sundays, not holidays', async () => {
      await db.schoolHoliday.create({
        data: {
          schoolId: school.id,
          academicYearId: school.academicYearId,
          title: 'Festival',
          startDate: asDate(addDays(monday, 1)),
          endDate: asDate(addDays(monday, 1)),
          type: 'HOLIDAY',
        },
      });
      // Monday to the next Monday: eight days, less a Sunday and a holiday.
      const res = await apply(teacher, {
        leaveTypeId: await leaveType('Unpaid leave'),
        startDate: monday,
        endDate: addDays(monday, 7),
      });
      expect(res.status).toBe(201);
      expect(res.body.days).toBe(6);

      const sunday = addDays(monday, 13);
      const none = await apply(teacher, {
        leaveTypeId: await leaveType('Unpaid leave'),
        startDate: sunday,
        endDate: sunday,
      });
      expect(none.status).toBe(400);
    });

    it('keeps to the allowance, pending requests included', async () => {
      const casual = await leaveType('Casual leave'); // two days a year, set above
      const one = (day: string, over = {}) =>
        apply(teacher, { leaveTypeId: casual, startDate: day, endDate: day, ...over });
      expect((await one(monday)).status).toBe(201);
      expect((await one(addDays(monday, 1), { isHalfDay: true })).body.days).toBe(0.5);

      const mineNow = await api.get(`${BASE}/my-work/leave`).set(auth(teacher));
      const balance = mineNow.body.balances.find(
        (b: { leaveTypeId: string }) => b.leaveTypeId === casual,
      );
      expect(balance).toMatchObject({ allowance: 2, used: 0, pending: 1.5, remaining: 0.5 });

      const over = await one(addDays(monday, 2));
      expect(over.status).toBe(409);
      expect(over.body.error.message).toContain('0.5');
    });

    it('refuses two leaves over the same day, even sent together', async () => {
      const body = {
        leaveTypeId: await leaveType('Unpaid leave'),
        startDate: monday,
        endDate: addDays(monday, 1),
      };
      const both = await Promise.all([apply(teacher, body), apply(teacher, body)]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('shows on the attendance once approved, and not before', async () => {
      const asked = await apply(teacher, {
        leaveTypeId: await leaveType('Unpaid leave'),
        startDate: monday,
        endDate: monday,
      });
      const status = async () =>
        (await mine(teacher, monday.slice(0, 7))).days.find(
          (d: { date: string }) => d.date === monday,
        ).status;
      expect(await status()).toBe('NONE');

      const res = await api
        .post(`${BASE}/staff/leave/${asked.body.id}/decide`)
        .set(asOffice(hr))
        .send({ approve: true });
      expect(res.body).toMatchObject({ status: 'APPROVED', decidedBy: 'Hema Rao' });
      expect(await status()).toBe('ON_LEAVE');
    });

    it('is never approved by the person asking', async () => {
      const own = await apply(hr, {
        leaveTypeId: await leaveType('Unpaid leave'),
        startDate: monday,
        endDate: monday,
      });
      const decide = (headers: Record<string, string>) =>
        api.post(`${BASE}/staff/leave/${own.body.id}/decide`).set(headers).send({ approve: true });
      expect((await decide(asOffice(hr))).status).toBe(403);
      expect((await decide(auth(otherAdmin))).status).toBe(404);
      expect((await decide(auth(admin))).status).toBe(200);
    });

    it('can be cancelled by the person who asked, until it has begun', async () => {
      const type = await leaveType('Unpaid leave');
      const asked = await apply(teacher, { leaveTypeId: type, startDate: monday, endDate: monday });
      const cancel = (session: Session, id: string) =>
        api.post(`${BASE}/my-work/leave/${id}/cancel`).set(auth(session));
      expect((await cancel(hr, asked.body.id)).status).toBe(404);
      expect((await cancel(teacher, asked.body.id)).body.status).toBe('CANCELLED');

      const begun = await db.staffLeave.create({
        data: {
          schoolId: school.id,
          userId: school.teacherId,
          leaveTypeId: type,
          startDate: asDate(addDays(today, -1)),
          endDate: asDate(addDays(today, 1)),
          halfDays: 4,
          reason: 'Unwell',
          status: 'APPROVED',
        },
      });
      expect((await cancel(teacher, begun.id)).status).toBe(409);
    });
  });

  it('keeps no address, whereabouts or leave reasons once the person is deleted', async () => {
    await punch(hr);
    await apply(hr, {
      leaveTypeId: await leaveType('Unpaid leave'),
      startDate: addDays(monday, 1),
      endDate: addDays(monday, 1),
      reason: 'An operation',
    });
    expect((await api.delete(`${BASE}/teachers/${hrId}`).set(auth(admin))).status).toBeLessThan(
      300,
    );

    expect(await db.teacherProfile.count({ where: { userId: hrId } })).toBe(0);
    const punches = await db.staffPunch.findMany({ where: { userId: hrId } });
    expect(punches.length).toBeGreaterThan(0);
    expect(punches.every((p) => p.latitude === 0 && p.longitude === 0)).toBe(true);
    const leaves = await db.staffLeave.findMany({ where: { userId: hrId } });
    expect(leaves.every((l) => l.reason === '')).toBe(true);
  });
});
