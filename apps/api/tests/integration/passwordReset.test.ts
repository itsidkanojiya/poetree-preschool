import { beforeAll, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  TEST_PASSWORD,
  type TestSchool,
} from '../helpers/db.js';
import { api, BASE, login } from '../helpers/api.js';
import { prismaUnscoped as db } from '../../src/db/prisma.js';

const dbUp = await isDatabaseReachable();

/**
 * Setting a new password after forgetting the old one.
 *
 * A code to the address on the account. No office, no ticket — but email
 * only: a code to a phone needs an SMS account the school may not have, and
 * an account with no address is told to ask the office rather than being sent
 * nothing at all.
 */
describe.skipIf(!dbUp)('forgetting a password', () => {
  let school: TestSchool;
  let other: TestSchool;

  const start = (body: Record<string, unknown>) =>
    api.post(`${BASE}/public/password-reset/start`).send(body);
  const complete = (body: Record<string, unknown>) =>
    api.post(`${BASE}/public/password-reset/complete`).send(body);

  /** The static provider answers 1234 to everybody; that is what it is for. */
  const CODE = '1234';
  const NEW_PASSWORD = 'Brandnew@2027';

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    other = await seedSchool(baseline, 'beta', 'Beta Preschool');
  });

  it('sends a code to the address on the account, masked in the reply', async () => {
    const res = await start({ identifier: school.teacherEmail });

    expect(res.status).toBe(200);
    expect(res.body.challengeId).toBeTruthy();
    expect(res.body.sentTo).toMatch(/\*\*\*/);
    // The whole address is never handed back to whoever asked.
    expect(res.body.sentTo).not.toBe(school.teacherEmail);
  });

  it('sets the new password, and it signs in', async () => {
    const started = await start({ identifier: school.teacherEmail });
    const res = await complete({
      identifier: school.teacherEmail,
      challengeId: started.body.challengeId,
      code: CODE,
      password: NEW_PASSWORD,
      confirmPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(200);
    await expect(login(school.teacherEmail, NEW_PASSWORD)).resolves.toBeTruthy();
  });

  it('ends every session that was already signed in', async () => {
    const teacher = await db.user.findFirstOrThrow({ where: { email: school.teacherEmail } });
    await login(school.teacherEmail, NEW_PASSWORD);
    expect(
      await db.refreshToken.count({ where: { userId: teacher.id, revokedAt: null } }),
    ).toBeGreaterThan(0);

    const started = await start({ identifier: school.teacherEmail });
    await complete({
      identifier: school.teacherEmail,
      challengeId: started.body.challengeId,
      code: CODE,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
    });

    const live = await db.refreshToken.count({
      where: { userId: teacher.id, revokedAt: null },
    });
    expect(live).toBe(0);
  });

  it('refuses a wrong code and leaves the password alone', async () => {
    const started = await start({ identifier: school.teacherEmail });
    const res = await complete({
      identifier: school.teacherEmail,
      challengeId: started.body.challengeId,
      code: '9999',
      password: 'Wrongly@2027',
      confirmPassword: 'Wrongly@2027',
    });

    expect(res.status).toBe(400);
    await expect(login(school.teacherEmail, TEST_PASSWORD)).resolves.toBeTruthy();
  });

  it('will not spend one account’s code on another account', async () => {
    const started = await start({ identifier: school.teacherEmail });
    const res = await complete({
      identifier: school.adminEmail,
      challengeId: started.body.challengeId,
      code: CODE,
      password: 'Sneaky@2027',
      confirmPassword: 'Sneaky@2027',
    });

    expect(res.status).toBe(400);
    await expect(login(school.adminEmail, TEST_PASSWORD)).resolves.toBeTruthy();
  });

  it('will not let one code be spent twice', async () => {
    const started = await start({ identifier: school.teacherEmail });
    const body = {
      identifier: school.teacherEmail,
      challengeId: started.body.challengeId,
      code: CODE,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
    };
    expect((await complete(body)).status).toBe(200);
    expect((await complete(body)).status).toBe(400);
  });

  it('says plainly when the account has no email to send to', async () => {
    const parent = await db.user.findFirstOrThrow({ where: { phone: school.parentPhone } });
    await db.user.update({ where: { id: parent.id }, data: { email: null } });

    const res = await start({ identifier: school.parentPhone });
    expect(res.status).toBe(400);
    expect(String(res.body.error.message)).toMatch(/office/i);
  });

  it('asks for the School ID when the same number signs in at two schools', async () => {
    const parent = await db.user.findFirstOrThrow({ where: { phone: school.parentPhone } });
    const twin = await db.user.findFirstOrThrow({ where: { phone: other.parentPhone } });
    await db.user.update({ where: { id: twin.id }, data: { phone: parent.phone } });

    const res = await start({ identifier: parent.phone! });
    expect(res.status).toBe(409);
    expect(res.body.error.details.schoolCodes).toEqual(
      expect.arrayContaining([school.code, other.code]),
    );
  });

  it('says so when nothing signs in with that', async () => {
    const res = await start({ identifier: 'nobody@example.test' });
    expect(res.status).toBe(404);
  });
});
