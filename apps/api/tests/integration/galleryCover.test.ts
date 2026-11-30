import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  type Baseline,
  type TestSchool,
} from '../helpers/db.js';
import { api, auth, BASE, login, type Session } from '../helpers/api.js';
import { disconnectPrisma, prismaUnscoped } from '../../src/db/prisma.js';

const dbUp = await isDatabaseReachable();

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * An event's cover — the picture families see first. The office picks one of
 * the event's photos, or uploads a picture just for the cover, which is not
 * one of the photos; with neither, the first photo stands in, as before.
 */
describe.skipIf(!dbUp)('gallery event cover', () => {
  let baseline: Baseline;
  let school: TestSchool;
  let neighbour: TestSchool;
  let admin: Session;
  let neighbourAdmin: Session;
  let parent: Session;

  const newEvent = async (name: string) =>
    (
      await api
        .post(`${BASE}/gallery/events`)
        .set(auth(admin))
        .send({ name, visibleToAll: true })
        .expect(201)
    ).body.id as string;

  const addPhoto = async (eventId: string, name: string) =>
    (
      await api
        .post(`${BASE}/gallery/events/${eventId}/photos/upload`)
        .set(auth(admin))
        .attach('photo', TINY_PNG, { filename: name, contentType: 'image/png' })
        .expect(201)
    ).body as { id: string; url: string };

  const uploadCover = (eventId: string, session = admin) =>
    api
      .post(`${BASE}/gallery/events/${eventId}/cover/upload`)
      .set(auth(session))
      .attach('photo', TINY_PNG, { filename: 'cover.png', contentType: 'image/png' });

  const get = async (eventId: string) =>
    (await api.get(`${BASE}/gallery/events/${eventId}`).set(auth(admin)).expect(200)).body;

  beforeAll(async () => {
    await resetDatabase();
    baseline = await seedBaseline();
    school = await seedSchool(baseline, 'alpha', 'Alpha Preschool');
    neighbour = await seedSchool(baseline, 'beta', 'Beta Preschool');
    admin = await login(school.adminEmail);
    neighbourAdmin = await login(neighbour.adminEmail);
    parent = await login(school.parentPhone);
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('uses the first photo until one is chosen', async () => {
    const id = await newEvent('Annual Function');
    const first = await addPhoto(id, 'one.png');
    await addPhoto(id, 'two.png');
    const event = await get(id);
    expect(event.cover.id).toBe(first.id);
    expect(event.coverChosen).toBe(false);
  });

  it('makes one of the event’s photos the cover', async () => {
    const id = await newEvent('Sports Day');
    await addPhoto(id, 'one.png');
    const second = await addPhoto(id, 'two.png');

    await api
      .put(`${BASE}/gallery/events/${id}/cover`)
      .set(auth(admin))
      .send({ photoId: second.id })
      .expect(200);

    const event = await get(id);
    expect(event.cover.id).toBe(second.id);
    expect(event.coverChosen).toBe(true);
    expect(event.photoCount).toBe(2);
  });

  it('takes a cover uploaded just for it, kept out of the photos', async () => {
    const id = await newEvent('Diwali');
    await addPhoto(id, 'one.png');

    const res = await uploadCover(id).expect(201);
    expect(res.body.cover.id).toBeTruthy();
    expect(res.body.coverChosen).toBe(true);
    expect(res.body.photoCount).toBe(1);
    expect(res.body.photos.map((p: { id: string }) => p.id)).not.toContain(res.body.cover.id);

    // Replaced by a photo, the uploaded cover is gone, not left behind.
    const photo = res.body.photos[0].id as string;
    await api
      .put(`${BASE}/gallery/events/${id}/cover`)
      .set(auth(admin))
      .send({ photoId: photo })
      .expect(200);
    expect(
      await prismaUnscoped.galleryPhoto.count({ where: { eventId: id, coverOnly: true } }),
    ).toBe(0);
  });

  it('goes back to the first photo when the cover is cleared', async () => {
    const id = await newEvent('Picnic');
    const first = await addPhoto(id, 'one.png');
    await uploadCover(id).expect(201);
    await api
      .put(`${BASE}/gallery/events/${id}/cover`)
      .set(auth(admin))
      .send({ photoId: null })
      .expect(200);
    const event = await get(id);
    expect(event.cover.id).toBe(first.id);
    expect(event.coverChosen).toBe(false);
  });

  it('shows families the chosen cover, and no event with only a cover', async () => {
    const coverOnly = await newEvent('Not ready');
    await uploadCover(coverOnly).expect(201);

    const id = await newEvent('Shown');
    await addPhoto(id, 'one.png');
    const res = await uploadCover(id).expect(201);

    const list = await api
      .get(`${BASE}/me/children/${school.studentId}/gallery`)
      .set(auth(parent))
      .expect(200);
    const names = list.body.map((e: { name: string }) => e.name);
    expect(names).toContain('Shown');
    expect(names).not.toContain('Not ready');
    const shown = list.body.find((e: { name: string }) => e.name === 'Shown');
    expect(shown.cover.id).toBe(res.body.cover.id);

    // And the family can open the cover picture itself.
    await api.get(shown.cover.url.replace('/api/v1', BASE)).set(auth(parent)).expect(200);
  });

  it('will not take another event’s photo as the cover', async () => {
    const mine = await newEvent('Mine');
    const other = await newEvent('Other');
    const photo = await addPhoto(other, 'x.png');
    await api
      .put(`${BASE}/gallery/events/${mine}/cover`)
      .set(auth(admin))
      .send({ photoId: photo.id })
      .expect(404);
  });

  it('keeps one school’s event covers from another', async () => {
    const id = await newEvent('Ours');
    await uploadCover(id, neighbourAdmin).expect(404);
  });
});
