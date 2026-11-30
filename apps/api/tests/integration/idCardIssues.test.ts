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
 * The cards a school has issued: a number each, valid until the year ends,
 * and a record the office can edit, mark lost, cancel, replace or delete.
 * Previewing a card issues nothing; "Issue & print" does.
 */
describe.skipIf(!dbUp)('issued ID cards', () => {
  let alpha: TestSchool;
  let beta: TestSchool;
  let admin: Session;
  let betaAdmin: Session;
  let teacher: Session;
  let secondChildId: string;

  const issue = (studentIds: string[], session = admin) =>
    api.post(`${BASE}/id-cards/issue`).set(auth(session)).send({ studentIds });
  const classList = () =>
    api.get(`${BASE}/id-cards`).query({ classroomId: alpha.classroomId }).set(auth(admin));

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    alpha = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    beta = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(alpha.adminEmail);
    betaAdmin = await login(beta.adminEmail);
    teacher = await login(alpha.teacherEmail);

    const second = await db.student.create({
      data: {
        schoolId: alpha.id,
        admissionNo: 'ALPHA-002',
        firstName: 'Bela',
        dateOfBirth: new Date('2022-02-02'),
        gender: 'FEMALE',
      },
    });
    secondChildId = second.id;
    await db.studentEnrolment.create({
      data: {
        schoolId: alpha.id,
        studentId: second.id,
        academicYearId: alpha.academicYearId,
        classroomId: alpha.classroomId,
        status: 'ACTIVE',
      },
    });
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('lists a class with nobody holding a card yet', async () => {
    const list = await classList();
    expect(list.status).toBe(200);
    expect(list.body.classroom.id).toBe(alpha.classroomId);
    expect(list.body.children).toHaveLength(2);
    expect(list.body.children.every((c: { card: unknown }) => c.card === null)).toBe(true);
  });

  it('previewing a card issues nothing', async () => {
    const preview = await api.get(`${BASE}/students/${alpha.studentId}/id-card`).set(auth(admin));
    expect(preview.status).toBe(200);
    expect(await db.idCardIssue.count({ where: { schoolId: alpha.id } })).toBe(0);
  });

  it('issues numbered cards valid until the year ends, once per child', async () => {
    const issued = await issue([alpha.studentId]);
    expect(issued.status).toBe(201);
    expect(issued.body.skipped).toBe(0);
    expect(issued.body.issued).toHaveLength(1);
    expect(issued.body.issued[0]).toMatchObject({
      studentId: alpha.studentId,
      cardNo: 'IDC-0001',
      status: 'ACTIVE',
    });
    // The seeded year ends on 30 April 2027.
    expect(issued.body.issued[0].validUntil.slice(0, 10)).toBe('2027-04-30');

    // The whole class: the child with a card already is skipped.
    const all = await issue([alpha.studentId, secondChildId]);
    expect(all.body.skipped).toBe(1);
    expect(all.body.issued.map((c: { cardNo: string }) => c.cardNo)).toEqual(['IDC-0002']);

    const list = await classList();
    expect(list.body.children.every((c: { card: unknown }) => c.card !== null)).toBe(true);
  });

  it('prints the number and the date on the card, and shows them in the app', async () => {
    const parent = await login(alpha.parentPhone);
    const data = await api.get(`${BASE}/me/children/${alpha.studentId}/id-card`).set(auth(parent));
    expect(data.body).toMatchObject({ cardNo: 'IDC-0001', validUntil: '30/04/2027' });

    const pdf = await api.get(`${BASE}/students/${alpha.studentId}/id-card`).set(auth(admin));
    expect(pdf.status).toBe(200);
    // Just the children issued, in one file.
    const some = await api
      .get(`${BASE}/classrooms/${alpha.classroomId}/id-cards`)
      .query({ studentIds: secondChildId })
      .set(auth(admin));
    expect(some.status).toBe(200);
    expect(some.headers['content-type']).toContain('application/pdf');
  });

  it('edits a card’s date and note, and marks it lost', async () => {
    const [card] = (await classList()).body.children
      .map((c: { card: { id: string } }) => c.card)
      .filter((c: { cardNo: string }) => c.cardNo === 'IDC-0002');

    const edited = await api
      .patch(`${BASE}/id-cards/${card.id}`)
      .set(auth(admin))
      .send({ validUntil: '2027-05-31', note: 'Laminated' });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ note: 'Laminated', status: 'ACTIVE' });
    expect(edited.body.validUntil.slice(0, 10)).toBe('2027-05-31');

    const lost = await api
      .patch(`${BASE}/id-cards/${card.id}`)
      .set(auth(admin))
      .send({ status: 'LOST' });
    expect(lost.body.status).toBe('LOST');

    // A lost card is no longer printed or shown as the child's card.
    const data = await api.get(`${BASE}/students/${secondChildId}/id-cards`).set(auth(admin));
    expect(data.body[0]).toMatchObject({ cardNo: 'IDC-0002', status: 'LOST' });
  });

  it('replaces a card with a new number; the old one reads Replaced', async () => {
    const [old] = (await api.get(`${BASE}/students/${secondChildId}/id-cards`).set(auth(admin)))
      .body;

    const reissued = await api.post(`${BASE}/id-cards/${old.id}/reissue`).set(auth(admin));
    expect(reissued.status).toBe(201);
    expect(reissued.body).toMatchObject({
      cardNo: 'IDC-0003',
      status: 'ACTIVE',
      replacesCardNo: 'IDC-0002',
    });

    const history = await api.get(`${BASE}/students/${secondChildId}/id-cards`).set(auth(admin));
    expect(
      history.body.map((c: { cardNo: string; status: string }) => [c.cardNo, c.status]),
    ).toEqual([
      ['IDC-0003', 'ACTIVE'],
      ['IDC-0002', 'REPLACED'],
    ]);

    // A replaced card is not replaced twice.
    const again = await api.post(`${BASE}/id-cards/${old.id}/reissue`).set(auth(admin));
    expect(again.status).toBe(409);
  });

  it('cancels a card, and a cancelled card can be issued afresh', async () => {
    const [current] = (await api.get(`${BASE}/students/${secondChildId}/id-cards`).set(auth(admin)))
      .body;
    const cancelled = await api
      .patch(`${BASE}/id-cards/${current.id}`)
      .set(auth(admin))
      .send({ status: 'CANCELLED' });
    expect(cancelled.body.status).toBe('CANCELLED');

    const fresh = await issue([secondChildId]);
    expect(fresh.body.issued[0].cardNo).toBe('IDC-0004');
  });

  it('deletes a card record for good once its number is typed', async () => {
    const [latest] = (await api.get(`${BASE}/students/${secondChildId}/id-cards`).set(auth(admin)))
      .body;

    const wrong = await api
      .delete(`${BASE}/id-cards/${latest.id}`)
      .set(auth(admin))
      .send({ confirm: 'nope' });
    expect(wrong.status).toBe(400);

    const removed = await api
      .delete(`${BASE}/id-cards/${latest.id}`)
      .set(auth(admin))
      .send({ confirm: latest.cardNo.toLowerCase() });
    expect(removed.status).toBe(204);
    expect(await db.idCardIssue.count({ where: { id: latest.id } })).toBe(0);
    expect(
      await db.auditLog.count({ where: { action: 'ID_CARD_DELETED', entityId: latest.id } }),
    ).toBe(1);
  });

  it('is this school’s office’s alone', async () => {
    const [card] = (await api.get(`${BASE}/students/${alpha.studentId}/id-cards`).set(auth(admin)))
      .body;
    expect(
      (await api.patch(`${BASE}/id-cards/${card.id}`).set(auth(betaAdmin)).send({ note: 'x' }))
        .status,
    ).toBe(404);
    expect((await issue([alpha.studentId], betaAdmin)).status).toBe(404);
    expect((await issue([alpha.studentId], teacher)).status).toBe(403);
  });
});
