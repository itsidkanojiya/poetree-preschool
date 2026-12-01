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

const PASSWORD = 'Family2026x';

/**
 * A parent is at the school for their children. When the office removes or
 * deletes a parent's last child here, the parent goes too — deleted for good,
 * as removing them from Parents does — so nobody is left signing in to an app
 * that says "No children linked yet". A parent with another child stays.
 */
describe.skipIf(!dbUp)('removing a parent’s last child', () => {
  let school: TestSchool;
  let admin: Session;
  let publisher: Session;
  let serial = 0;

  /** A new child with a new parent, as the office adds a family. */
  const family = async () => {
    serial += 1;
    const phone = `+9198200077${String(serial).padStart(2, '0')}`;
    const added = await api
      .post(`${BASE}/students`)
      .set(auth(admin))
      .send({
        firstName: `Child${serial}`,
        lastName: 'Rao',
        dateOfBirth: '2021-01-01',
        gender: 'FEMALE',
        admissionNo: `LC-${serial}`,
        newParent: { name: `Parent ${serial}`, phone, password: PASSWORD, relation: 'MOTHER' },
      });
    expect(added.status).toBe(201);
    return {
      childId: added.body.id as string,
      admissionNo: added.body.admissionNo as string,
      parentUserId: added.body.guardians[0].userId as string,
      parentProfileId: added.body.guardians[0].parentProfileId as string,
      phone,
    };
  };

  /** Another child for a parent the school already has. */
  const sibling = async (parentProfileId: string) => {
    serial += 1;
    const added = await api
      .post(`${BASE}/students`)
      .set(auth(admin))
      .send({
        firstName: `Child${serial}`,
        lastName: 'Rao',
        dateOfBirth: '2022-01-01',
        gender: 'MALE',
        admissionNo: `LC-${serial}`,
        guardians: [{ parentProfileId, relation: 'MOTHER', isPrimary: true }],
      });
    expect(added.status).toBe(201);
    return added.body.id as string;
  };

  const signIn = (phone: string) =>
    api.post(`${BASE}/auth/login`).send({ identifier: phone, password: PASSWORD });

  const expectDeleted = async (parentUserId: string, phone: string) => {
    expect((await signIn(phone)).status).toBeGreaterThanOrEqual(400);
    const row = await db.user.findUniqueOrThrow({ where: { id: parentUserId } });
    expect(row).toMatchObject({ name: 'Deleted account', phone: null, email: null });
  };

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    admin = await login(school.adminEmail);
    publisher = await login(baseline.superAdminEmail);
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('the child’s page says which parents have no other child here', async () => {
    const { childId, parentProfileId } = await family();
    const before = await api.get(`${BASE}/students/${childId}`).set(auth(admin));
    expect(before.body.guardians[0].otherChildren).toBe(0);

    await sibling(parentProfileId);
    const after = await api.get(`${BASE}/students/${childId}`).set(auth(admin));
    expect(after.body.guardians[0].otherChildren).toBe(1);
  });

  it('removing the only child deletes the parent: signed out, cannot sign in', async () => {
    const { childId, parentUserId, phone } = await family();
    const session = await signIn(phone);
    expect(session.status).toBe(200);
    const token = session.body.accessToken as string;

    const removed = await api.delete(`${BASE}/students/${childId}`).set(auth(admin));
    expect(removed.status).toBe(200);

    expect(
      (await api.get(`${BASE}/me/children`).set({ Authorization: `Bearer ${token}` })).status,
    ).toBe(401);
    await expectDeleted(parentUserId, phone);

    // Nobody left to reach: the child cannot come back on the roll.
    const restore = await api.post(`${BASE}/students/${childId}/restore`).set(auth(admin));
    expect(restore.status).toBe(409);

    const logged = await db.auditLog.count({
      where: { action: 'USER_REMOVED', entityId: parentUserId },
    });
    expect(logged).toBe(1);
  });

  it('deleting the only child permanently deletes the parent too', async () => {
    const { childId, admissionNo, parentUserId, phone } = await family();

    const erased = await api
      .delete(`${BASE}/students/${childId}/permanently`)
      .set(auth(admin))
      .send({ confirm: admissionNo });
    expect(erased.status).toBe(200);

    await expectDeleted(parentUserId, phone);
  });

  it('a parent with another child stays, and the child can be restored', async () => {
    const { childId, parentProfileId, phone } = await family();
    await sibling(parentProfileId);

    expect((await api.delete(`${BASE}/students/${childId}`).set(auth(admin))).status).toBe(200);

    const session = await signIn(phone);
    expect(session.status).toBe(200);
    const children = await api
      .get(`${BASE}/me/children`)
      .set({ Authorization: `Bearer ${session.body.accessToken}` });
    expect(children.body).toHaveLength(1);

    const restore = await api.post(`${BASE}/students/${childId}/restore`).set(auth(admin));
    expect(restore.status).toBe(200);
  });

  it('a removed child, and a deleted parent, leave the school’s totals', async () => {
    const counts = async () =>
      (await api.get(`${BASE}/publication/schools/${school.id}`).set(auth(publisher))).body
        .counts as { students: number; users: number };

    const { childId } = await family();
    const before = await counts();

    expect((await api.delete(`${BASE}/students/${childId}`).set(auth(admin))).status).toBe(200);
    const after = await counts();
    // The child is removed, and their only parent's account deleted with them.
    expect(after.students).toBe(before.students - 1);
    expect(after.users).toBe(before.users - 1);
  });

  it('of two parents, only the one with no other child here goes', async () => {
    const first = await family();
    const second = await family();
    // The second family's parent is also the first child's guardian.
    const linked = await api
      .post(`${BASE}/students/${first.childId}/guardians`)
      .set(auth(admin))
      .send({ parentProfileId: second.parentProfileId, relation: 'FATHER' });
    expect(linked.status).toBeLessThan(300);

    expect((await api.delete(`${BASE}/students/${first.childId}`).set(auth(admin))).status).toBe(
      200,
    );

    await expectDeleted(first.parentUserId, first.phone);
    expect((await signIn(second.phone)).status).toBe(200);
  });
});
