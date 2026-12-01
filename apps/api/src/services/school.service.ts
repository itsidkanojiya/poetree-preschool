import type { Prisma } from '@prisma/client';
import { requireSchoolId } from '../context/requestContext.js';
import type {
  AssignSubscriptionInput,
  CreateSchoolAdminInput,
  CreateSchoolInput,
  ListSchoolsQuery,
  Paginated,
  ReactivateSchoolInput,
  SchoolAdminSummary,
  SchoolDeletedResponse,
  SchoolSummary,
  SuspendSchoolInput,
  UpdateSchoolInput,
  SchoolProfile,
  UpdateSchoolProfileInput,
} from '@poetree/shared';
import { prismaUnscoped } from '../db/prisma.js';
import { ApiError } from '../lib/apiError.js';
import { hashPassword } from '../lib/password.js';
import { paginate, toSkipTake } from '../lib/pagination.js';
import { codeFromName, nextFreeCode, scopeKeyFor, slugify } from '../lib/scope.js';
import { logger } from '../lib/logger.js';
import { sniffMime, storage, typeFor } from '../lib/storage.js';
import { stripImageMetadata } from '../lib/exif.js';
import { writeAuditLog } from './audit.service.js';
import { seedEntitlementsForSchool } from './book.service.js';
import { invalidateSchoolAccess } from './schoolAccess.service.js';
import { revokeAllSessionsForSchool } from './auth.service.js';
import { isCodeTaken, requireOrganisation } from './organisation.service.js';

/**
 * Super Admin operations. Every function here uses `prismaUnscoped` by design —
 * these routes are gated by `requireRole(PUBLICATION_ADMIN)` and must reach
 * across every school.
 */

const summarySelect = {
  id: true,
  name: true,
  code: true,
  city: true,
  status: true,
  validUntil: true,
  logoUrl: true,
  logoFileId: true,
  primaryColor: true,
  createdAt: true,
  subscriptions: {
    where: { isCurrent: true },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { expiresAt: true, plan: { select: { name: true } } },
  },
  // Who is at the school now: not a child the office removed, an account it
  // deleted, or a teacher role it took away.
  _count: {
    select: {
      users: { where: { deletedAt: null } },
      students: { where: { deletedAt: null } },
      teacherProfiles: { where: { removedAt: null, user: { deletedAt: null } } },
    },
  },
} satisfies Prisma.SchoolSelect;

type SchoolRow = Prisma.SchoolGetPayload<{ select: typeof summarySelect }>;

function toSummary(school: SchoolRow): SchoolSummary {
  const subscription = school.subscriptions[0] ?? null;
  return {
    id: school.id,
    name: school.name,
    code: school.code,
    city: school.city,
    status: school.status,
    // The uploaded logo wins when both exist: somebody who uploads one has
    // just told us which they mean.
    logoUrl: school.logoFileId
      ? `/api/v1/public/schools/${school.code}/logo`
      : school.logoUrl,
    primaryColor: school.primaryColor,
    planName: subscription?.plan.name ?? null,
    expiresAt: school.validUntil?.toISOString() ?? subscription?.expiresAt.toISOString() ?? null,
    validUntil: school.validUntil?.toISOString() ?? null,
    counts: {
      users: school._count.users,
      teachers: school._count.teacherProfiles,
      students: school._count.students,
    },
    createdAt: school.createdAt.toISOString(),
  };
}

async function requirePublication(): Promise<string> {
  const publication = await prismaUnscoped.publication.findFirst({ select: { id: true } });
  if (!publication) {
    throw ApiError.internal('No publication has been configured. Run the database seed.');
  }
  return publication.id;
}

export async function listSchools(query: ListSchoolsQuery): Promise<Paginated<SchoolSummary>> {
  const where: Prisma.SchoolWhereInput = {};

  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search } },
      { code: { contains: query.search } },
      { city: { contains: query.search } },
    ];
  }

  const [rows, total] = await Promise.all([
    prismaUnscoped.school.findMany({
      where,
      select: summarySelect,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake(query),
    }),
    prismaUnscoped.school.count({ where }),
  ]);

  return paginate(rows.map(toSummary), total, query);
}

export async function getSchool(schoolId: string): Promise<SchoolSummary> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: summarySelect,
  });
  if (!school) throw ApiError.notFound('School not found');
  return toSummary(school);
}

/**
 * The code a new school gets when the Super Admin does not type one.
 *
 * A branch is numbered within its group — sunrise becomes sunrise01, sunrise02
 * — so that its School ID sorts recognisably under the group's code. An
 * independent school is named after itself.
 *
 * Only a suggestion: two admins creating a school at the same moment can both
 * be told the same code is free, which is why the insert below retries on the
 * unique constraint rather than trusting this.
 */
async function suggestCode(name: string, organisationCode: string | null): Promise<string> {
  return organisationCode
    ? nextFreeCode(organisationCode, isCodeTaken, { firstSuffix: 1, padTo: 2 })
    : nextFreeCode(codeFromName(name), isCodeTaken);
}

/** MySQL's duplicate-key error, as Prisma reports it. */
function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

/**
 * The insert, retried when the code it chose was taken in between choosing and
 * inserting.
 *
 * Retried only when the code was generated: a code the Super Admin typed is
 * theirs, and quietly creating "sunrise2" because "sunrise" had gone would be
 * worse than telling them.
 */
async function createWithCode(
  input: CreateSchoolInput,
  publicationId: string,
  organisationId: string | null,
  nextCode: () => Promise<string>,
): Promise<SchoolRow> {
  const attempts = input.code ? 1 : 5;

  for (let attempt = 1; ; attempt += 1) {
    const code = await nextCode();

    try {
      return await prismaUnscoped.school.create({
        data: {
          publicationId,
          organisationId,
          name: input.name,
          code,
          slug: slugify(input.name, code),
          email: input.email ?? null,
          phone: input.phone ?? null,
          addressLine1: input.addressLine1 ?? null,
          addressLine2: input.addressLine2 ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          postalCode: input.postalCode ?? null,
          principalName: input.principalName ?? null,
          logoUrl: input.logoUrl ?? null,
          primaryColor: input.primaryColor ?? null,
          status: 'TRIAL',
        },
        select: summarySelect,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      if (attempt >= attempts) {
        throw ApiError.conflict(`School code "${code}" is already taken`, { field: 'code' });
      }
    }
  }
}

export async function createSchool(
  input: CreateSchoolInput,
  actorUserId: string,
): Promise<SchoolSummary> {
  const publicationId = await requirePublication();

  const organisation = input.organisationId
    ? await requireOrganisation(input.organisationId)
    : null;

  // A typed code is checked and refused by name, because the person who typed
  // it wants to know. A generated one is simply taken again if it has gone.
  if (input.code && (await isCodeTaken(input.code))) {
    throw ApiError.conflict(`School code "${input.code}" is already taken`, { field: 'code' });
  }

  const school = await createWithCode(
    input,
    publicationId,
    organisation?.id ?? null,
    async () => input.code ?? (await suggestCode(input.name, organisation?.code ?? null)),
  );

  // Every book, switched on. The Super Admin has just sold them something and
  // an empty shelf on day one is the worse first impression; turning a book
  // off afterwards is the deliberate act.
  await seedEntitlementsForSchool(prismaUnscoped, school.id);

  await writeAuditLog({
    action: 'SCHOOL_CREATED',
    entity: 'School',
    entityId: school.id,
    schoolId: school.id,
    actorUserId,
    metadata: { name: school.name, code: school.code, organisationId: organisation?.id ?? null },
  });

  return toSummary(school);
}

export async function updateSchool(
  schoolId: string,
  input: UpdateSchoolInput,
  actorUserId: string,
): Promise<SchoolSummary> {
  const current = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true, code: true },
  });
  if (!current) throw ApiError.notFound('School not found');

  const { organisationId, ...fields } = input;
  const data: Prisma.SchoolUpdateInput = { ...fields };
  if (input.name) data.slug = slugify(input.name, current.code);

  // Moving a school into a group, or out of one. The code does not follow: it
  // is immutable, and an installed app is built against it.
  if (organisationId !== undefined) {
    data.organisation =
      organisationId === null
        ? { disconnect: true }
        : { connect: { id: (await requireOrganisation(organisationId)).id } };
  }

  const school = await prismaUnscoped.school.update({
    where: { id: schoolId },
    data,
    select: summarySelect,
  });

  await writeAuditLog({
    action: 'SCHOOL_UPDATED',
    entity: 'School',
    entityId: schoolId,
    schoolId,
    actorUserId,
    metadata: { fields: Object.keys(input) },
  });

  return toSummary(school);
}

/**
 * The administrators a school already has.
 *
 * Read through prismaUnscoped with an explicit schoolId: this is the publisher
 * asking about somebody else's school, so there is no tenant in context to
 * scope it for us.
 */
export async function listSchoolAdmins(schoolId: string): Promise<SchoolAdminSummary[]> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });
  if (!school) throw ApiError.notFound('School not found');

  const admins = await prismaUnscoped.user.findMany({
    where: { schoolId, role: 'SCHOOL_ADMIN' },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  return admins.map((admin) => ({
    ...admin,
    lastLoginAt: admin.lastLoginAt?.toISOString() ?? null,
    createdAt: admin.createdAt.toISOString(),
  }));
}

export async function createSchoolAdmin(
  schoolId: string,
  input: CreateSchoolAdminInput,
  actorUserId: string,
): Promise<{ id: string; name: string; email: string | null }> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });
  if (!school) throw ApiError.notFound('School not found');

  const scopeKey = scopeKeyFor(schoolId);

  const clash = await prismaUnscoped.user.findFirst({
    where: { scopeKey, OR: [{ email: input.email }, ...(input.phone ? [{ phone: input.phone }] : [])] },
    select: { id: true },
  });
  if (clash) {
    throw ApiError.conflict('A user with that email or phone already exists at this school');
  }

  const user = await prismaUnscoped.user.create({
    data: {
      schoolId,
      scopeKey,
      name: input.name,
      email: input.email,
      phone: input.phone ?? null,
      passwordHash: await hashPassword(input.password),
      role: 'SCHOOL_ADMIN',
      status: 'ACTIVE',
    },
    select: { id: true, name: true, email: true },
  });

  await writeAuditLog({
    action: 'SCHOOL_ADMIN_CREATED',
    entity: 'User',
    entityId: user.id,
    schoolId,
    actorUserId,
    metadata: { email: input.email },
  });

  return user;
}

export async function assignSubscription(
  schoolId: string,
  input: AssignSubscriptionInput,
  actorUserId: string,
): Promise<{ schoolId: string; planId: string; expiresAt: string; status: string }> {
  const [school, plan] = await Promise.all([
    prismaUnscoped.school.findUnique({ where: { id: schoolId }, select: { id: true, status: true } }),
    prismaUnscoped.subscriptionPlan.findUnique({
      where: { id: input.planId },
      select: { id: true, name: true, isActive: true },
    }),
  ]);

  if (!school) throw ApiError.notFound('School not found');
  if (!plan) throw ApiError.notFound('Subscription plan not found');
  if (!plan.isActive) throw ApiError.badRequest('That plan is no longer active');

  const startsAt = input.startsAt ?? new Date();

  const subscription = await prismaUnscoped.$transaction(async (tx) => {
    // Only one row may be current per school.
    await tx.schoolSubscription.updateMany({
      where: { schoolId, isCurrent: true },
      data: { isCurrent: false },
    });

    const created = await tx.schoolSubscription.create({
      data: {
        schoolId,
        planId: plan.id,
        startsAt,
        expiresAt: input.expiresAt,
        status: 'ACTIVE',
        isCurrent: true,
      },
      select: { id: true, planId: true, expiresAt: true, status: true },
    });

    // Assigning a live plan is also how a Super Admin brings a lapsed school
    // back, so the school status follows the plan.
    await tx.school.update({ where: { id: schoolId }, data: { status: 'ACTIVE' } });

    await writeAuditLog(
      {
        action: 'SUBSCRIPTION_ASSIGNED',
        entity: 'SchoolSubscription',
        entityId: created.id,
        schoolId,
        actorUserId,
        metadata: { planId: plan.id, planName: plan.name, expiresAt: input.expiresAt.toISOString() },
      },
      tx,
    );

    return created;
  });

  invalidateSchoolAccess(schoolId);

  return {
    schoolId,
    planId: subscription.planId,
    expiresAt: subscription.expiresAt.toISOString(),
    status: subscription.status,
  };
}

/** What the confirmation dialog needs before the Super Admin pulls the switch. */
export async function getSuspensionImpact(
  schoolId: string,
): Promise<{ schoolId: string; schoolName: string; users: number; activeSessions: number }> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true, _count: { select: { users: true } } },
  });
  if (!school) throw ApiError.notFound('School not found');

  const activeSessions = await prismaUnscoped.refreshToken.count({
    where: { revokedAt: null, expiresAt: { gt: new Date() }, user: { schoolId } },
  });

  return {
    schoolId: school.id,
    schoolName: school.name,
    users: school._count.users,
    activeSessions,
  };
}

/**
 * Switch the school's plan off. This is the cascade: the school status flips,
 * the current subscription is marked suspended, and every live session for
 * every user of that school is revoked in the same transaction.
 */
export async function suspendSchool(
  schoolId: string,
  input: SuspendSchoolInput,
  actorUserId: string,
  ipAddress?: string | null,
): Promise<{ schoolId: string; status: string; revokedSessions: number; affectedUsers: number }> {
  const result = await prismaUnscoped.$transaction(async (tx) => {
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, status: true, _count: { select: { users: true } } },
    });
    if (!school) throw ApiError.notFound('School not found');
    if (school.status === 'SUSPENDED') {
      throw ApiError.conflict('This school is already suspended');
    }

    await tx.school.update({ where: { id: schoolId }, data: { status: 'SUSPENDED' } });

    await tx.schoolSubscription.updateMany({
      where: { schoolId, isCurrent: true },
      data: {
        status: 'SUSPENDED',
        suspendedAt: new Date(),
        suspendedReason: input.reason,
        suspendedById: actorUserId,
      },
    });

    const revokedSessions = await revokeAllSessionsForSchool(schoolId, tx);

    await writeAuditLog(
      {
        action: 'SCHOOL_SUSPENDED',
        entity: 'School',
        entityId: schoolId,
        schoolId,
        actorUserId,
        ipAddress,
        metadata: {
          reason: input.reason,
          previousStatus: school.status,
          revokedSessions,
          affectedUsers: school._count.users,
        },
      },
      tx,
    );

    return { revokedSessions, affectedUsers: school._count.users, name: school.name };
  });

  // Bust the cache *after* the transaction commits, so no request can refill it
  // from the pre-suspension state.
  invalidateSchoolAccess(schoolId);

  logger.warn('School suspended', {
    schoolId,
    school: result.name,
    actorUserId,
    revokedSessions: result.revokedSessions,
  });

  return {
    schoolId,
    status: 'SUSPENDED',
    revokedSessions: result.revokedSessions,
    affectedUsers: result.affectedUsers,
  };
}

export async function reactivateSchool(
  schoolId: string,
  input: ReactivateSchoolInput,
  actorUserId: string,
  ipAddress?: string | null,
): Promise<{ schoolId: string; status: string; expiresAt: string | null }> {
  const result = await prismaUnscoped.$transaction(async (tx) => {
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, status: true },
    });
    if (!school) throw ApiError.notFound('School not found');
    if (school.status === 'ACTIVE' || school.status === 'TRIAL') {
      throw ApiError.conflict('This school is already active');
    }

    const subscription = await tx.schoolSubscription.findFirst({
      where: { schoolId, isCurrent: true },
      orderBy: { createdAt: 'desc' },
      select: { id: true, expiresAt: true },
    });

    let expiresAt = subscription?.expiresAt ?? null;

    if (subscription) {
      // Reactivating a school whose plan already lapsed without extending it
      // would be undone by lazy expiry on the very next request.
      if (!input.expiresAt && subscription.expiresAt.getTime() <= Date.now()) {
        throw ApiError.badRequest(
          'This school’s plan has already expired. Provide a new expiry date to reactivate it.',
        );
      }

      expiresAt = input.expiresAt ?? subscription.expiresAt;

      await tx.schoolSubscription.update({
        where: { id: subscription.id },
        data: {
          status: 'ACTIVE',
          suspendedAt: null,
          suspendedReason: null,
          suspendedById: null,
          reactivatedAt: new Date(),
          reactivatedById: actorUserId,
          expiresAt,
        },
      });
    }

    await tx.school.update({ where: { id: schoolId }, data: { status: 'ACTIVE' } });

    await writeAuditLog(
      {
        action: 'SCHOOL_REACTIVATED',
        entity: 'School',
        entityId: schoolId,
        schoolId,
        actorUserId,
        ipAddress,
        metadata: { note: input.note ?? null, previousStatus: school.status },
      },
      tx,
    );

    return { expiresAt, name: school.name };
  });

  invalidateSchoolAccess(schoolId);

  logger.info('School reactivated', { schoolId, school: result.name, actorUserId });

  return {
    schoolId,
    status: 'ACTIVE',
    expiresAt: result.expiresAt?.toISOString() ?? null,
  };
}


/**
 * Points a school at an already-uploaded file as its logo.
 *
 * The bytes go through POST /files like every other upload — magic-byte
 * sniffing, size caps and EXIF stripping all apply — and this only records
 * which of them is the logo. Publication-owned (schoolId NULL) or the school's
 * own are both fine; anything else is not, or one school could wear another's
 * badge.
 */
export async function setSchoolLogo(
  schoolId: string,
  fileId: string | null,
  actorUserId: string,
): Promise<SchoolSummary> {
  const current = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true, logoFileId: true },
  });
  if (!current) throw ApiError.notFound('School not found');

  if (fileId) {
    const file = await prismaUnscoped.fileObject.findFirst({
      where: { id: fileId, deletedAt: null },
      select: { id: true, schoolId: true, mimeType: true },
    });
    if (!file) throw ApiError.badRequest('That file does not exist');

    if (file.schoolId !== null && file.schoolId !== schoolId) {
      throw ApiError.badRequest('That file belongs to another school');
    }

    // Served to anyone who knows the school code, so it must be a picture and
    // not, say, a PDF of somebody's medical letter uploaded by mistake.
    if (!file.mimeType.startsWith('image/')) {
      throw ApiError.badRequest('A logo has to be a picture');
    }
  }

  const school = await prismaUnscoped.school.update({
    where: { id: schoolId },
    data: { logoFileId: fileId },
    select: summarySelect,
  });

  await writeAuditLog({
    action: 'SCHOOL_UPDATED',
    entity: 'School',
    entityId: schoolId,
    schoolId,
    actorUserId,
    before: { logoFileId: current.logoFileId },
    after: { logoFileId: fileId },
  });

  return toSummary(school);
}

/**
 * Uploads a picture and makes it the school's logo, in one step.
 *
 * POST /files files an upload under the caller's own school, and the Super
 * Admin who sets logos has none — so that route answered every logo from the
 * portal with a 500. This stores the picture under the school it is for, which
 * also means deleting the school takes the file with it.
 */
export async function uploadSchoolLogo(
  schoolId: string,
  file: { buffer: Buffer; originalname: string; size: number } | undefined,
  actorUserId: string,
): Promise<SchoolSummary> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });
  if (!school) throw ApiError.notFound('School not found');
  if (!file) throw ApiError.badRequest('No file was uploaded');

  // By content, never by the name or the Content-Type the browser sent.
  const mime = sniffMime(file.buffer);
  const allowed = mime ? typeFor(mime) : undefined;
  if (!mime || !allowed || !mime.startsWith('image/')) {
    throw ApiError.badRequest('A logo has to be a picture: PNG, JPEG or WebP');
  }
  if (file.size > allowed.maxBytes) {
    throw ApiError.badRequest(
      `${mime} files may be at most ${Math.round(allowed.maxBytes / (1024 * 1024))} MB`,
    );
  }

  // A phone photograph carries where it was taken; none of that is kept.
  const bytes = stripImageMetadata(file.buffer, mime);
  const stored = await storage.put({ schoolId, originalName: file.originalname, bytes });

  const record = await prismaUnscoped.fileObject.create({
    data: {
      schoolId,
      storageKey: stored.key,
      originalName: file.originalname.slice(0, 200),
      mimeType: mime,
      sizeBytes: stored.sizeBytes,
      checksum: stored.checksum,
      uploadedById: actorUserId,
      visibility: 'SCHOOL',
    },
    select: { id: true },
  });

  return setSchoolLogo(schoolId, record.id, actorUserId);
}


/**
 * Sets how long a school's access lasts.
 *
 * The only lever the publisher wanted: a date, and a locked-out school when it
 * passes. Extending it on an expired school brings them back — otherwise the
 * obvious act of renewing would leave every teacher still shut out, and
 * somebody would have to know to press reactivate as well.
 */
export async function setSchoolValidity(
  schoolId: string,
  validUntil: Date | null,
  actorUserId: string,
): Promise<SchoolSummary> {
  const current = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true, status: true, validUntil: true },
  });
  if (!current) throw ApiError.notFound('School not found');

  const stillValid = validUntil === null || validUntil.getTime() > Date.now();

  // A suspension is a deliberate act by a person and is not undone by a date:
  // only an expiry is lifted here.
  const status =
    current.status === 'EXPIRED' && stillValid
      ? 'ACTIVE'
      : stillValid
        ? current.status
        : 'EXPIRED';

  const school = await prismaUnscoped.school.update({
    where: { id: schoolId },
    data: { validUntil, status },
    select: summarySelect,
  });

  // The gate caches per school; without this the change waits out the TTL.
  invalidateSchoolAccess(schoolId);

  await writeAuditLog({
    action: validUntil && !stillValid ? 'SCHOOL_SUSPENDED' : 'SCHOOL_UPDATED',
    entity: 'School',
    entityId: schoolId,
    schoolId,
    actorUserId,
    before: { validUntil: current.validUntil, status: current.status },
    after: { validUntil, status },
  });

  return toSummary(school);
}

/* -------------------------------------------------------------------------- */
/* The school's own settings                                                  */
/* -------------------------------------------------------------------------- */

const profileSelect = {
  id: true,
  name: true,
  code: true,
  email: true,
  phone: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
  principalName: true,
  primaryColor: true,
  logoUrl: true,
  logoFileId: true,
  principalSignatureFileId: true,
  idCardSize: true,
  idCardLayout: true,
  idCardShowBloodGroup: true,
  idCardShowGuardianPhone: true,
  idCardShowAddress: true,
  idCardShowDateOfBirth: true,
  idCardOrientation: true,
  idCardShowAdmissionNo: true,
  idCardShowGrNo: true,
  idCardShowSignature: true,
  admissionNoMode: true,
  birthdayWishesEnabled: true,
} as const;

function toProfile(row: {
  [K in keyof typeof profileSelect]: unknown;
}): SchoolProfile {
  const school = row as unknown as Prisma.SchoolGetPayload<{ select: typeof profileSelect }>;

  return {
    id: school.id,
    name: school.name,
    code: school.code,
    email: school.email,
    phone: school.phone,
    addressLine1: school.addressLine1,
    addressLine2: school.addressLine2,
    city: school.city,
    state: school.state,
    postalCode: school.postalCode,
    principalName: school.principalName,
    primaryColor: school.primaryColor,
    // The uploaded logo wins over a hosted URL, as everywhere else.
    logoUrl: school.logoFileId ? `/api/v1/files/${school.logoFileId}` : school.logoUrl,
    principalSignatureUrl: school.principalSignatureFileId
      ? `/api/v1/files/${school.principalSignatureFileId}`
      : null,
    idCardSize: school.idCardSize,
    idCardLayout: school.idCardLayout,
    idCardShowBloodGroup: school.idCardShowBloodGroup,
    idCardShowGuardianPhone: school.idCardShowGuardianPhone,
    idCardShowAddress: school.idCardShowAddress,
    idCardShowDateOfBirth: school.idCardShowDateOfBirth,
    idCardOrientation: school.idCardOrientation,
    idCardShowAdmissionNo: school.idCardShowAdmissionNo,
    idCardShowGrNo: school.idCardShowGrNo,
    idCardShowSignature: school.idCardShowSignature,
    admissionNoMode: school.admissionNoMode,
    birthdayWishesEnabled: school.birthdayWishesEnabled,
  };
}

/**
 * The school reading its own record.
 *
 * `School` carries no `schoolId` — it *is* the school — so it is not a tenant
 * model and the scoped client does not filter it. The id comes from the token
 * through requireSchoolId(), never from the request, which is what keeps one
 * school out of another's settings.
 */
export async function getOwnSchoolProfile(): Promise<SchoolProfile> {
  const schoolId = requireSchoolId();

  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: profileSelect,
  });
  if (!school) throw ApiError.notFound('School not found');

  return toProfile(school);
}

/**
 * The school changing what it prints on things.
 *
 * Narrower than the publisher's update by design: no code, no status, no
 * validity. See updateSchoolProfileSchema for why each one is missing.
 */
export async function updateOwnSchoolProfile(
  input: UpdateSchoolProfileInput,
  actorUserId: string,
): Promise<SchoolProfile> {
  const schoolId = requireSchoolId();

  const current = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true, code: true, name: true },
  });
  if (!current) throw ApiError.notFound('School not found');

  const data: Prisma.SchoolUpdateInput = { ...input };
  // The slug is derived from the name, so renaming has to carry it along.
  if (input.name) data.slug = slugify(input.name, current.code);

  const updated = await prismaUnscoped.school.update({
    where: { id: schoolId },
    data,
    select: profileSelect,
  });

  await writeAuditLog({
    action: 'SCHOOL_UPDATED',
    entity: 'School',
    entityId: schoolId,
    schoolId,
    actorUserId,
    before: { name: current.name },
    after: { fields: Object.keys(input) },
  });

  // A rename changes what the app shows on its sign-in screen, and branding is
  // cached per school.
  invalidateSchoolAccess(schoolId);

  return toProfile(updated);
}

/* -------------------------------------------------------------------------- */
/* Deleting a school, for good                                                */
/* -------------------------------------------------------------------------- */

/** A table name as information_schema gives it — held to that shape before it is spliced into SQL. */
const TABLE_NAME = /^[A-Za-z0-9_]+$/;

interface ForeignKey {
  table: string;
  referenced: string;
  columns: Array<{ column: string; referencedColumn: string }>;
}

/**
 * Every foreign key in the database, grouped by constraint so a key across
 * two columns is checked as one.
 */
async function foreignKeys(client: Prisma.TransactionClient): Promise<ForeignKey[]> {
  const rows = await client.$queryRaw<
    Array<{ name: string; tbl: string; col: string; ref: string; refCol: string }>
  >`
    SELECT CONSTRAINT_NAME AS name, TABLE_NAME AS tbl, COLUMN_NAME AS col,
           REFERENCED_TABLE_NAME AS ref, REFERENCED_COLUMN_NAME AS refCol
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
    ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`;
  const keys = new Map<string, ForeignKey>();
  for (const row of rows) {
    const id = `${row.tbl}.${row.name}`;
    const key = keys.get(id) ?? { table: row.tbl, referenced: row.ref, columns: [] };
    key.columns.push({ column: row.col, referencedColumn: row.refCol });
    keys.set(id, key);
  }
  return [...keys.values()];
}

/**
 * The publisher deleting a school, and everything in it, for good: its
 * children, their attendance, fees and report cards, every account, every
 * file. Nothing is kept and nothing can be restored.
 *
 * Every table a school owns carries its `schoolId`, so the school is erased
 * table by table on that column — with key checks off, so the order of the
 * tables does not matter — and then, before anything is committed, every
 * foreign key in the database is checked for a row left pointing at something
 * that is gone. If one is, the whole delete is undone. The School ID is typed
 * back as the confirmation.
 */
export async function deleteSchoolPermanently(
  schoolId: string,
  confirmCode: string,
  actorUserId: string,
): Promise<SchoolDeletedResponse> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true, name: true, code: true },
  });
  if (!school) throw ApiError.notFound('School not found');
  if (confirmCode.trim().toLowerCase() !== school.code.toLowerCase()) {
    throw ApiError.badRequest(`Type the School ID, ${school.code}, exactly to confirm.`);
  }

  const [students, accounts, files] = await Promise.all([
    prismaUnscoped.student.count({ where: { schoolId } }),
    prismaUnscoped.user.count({ where: { schoolId } }),
    prismaUnscoped.fileObject.findMany({ where: { schoolId }, select: { storageKey: true } }),
  ]);

  const tables = (
    await prismaUnscoped.$queryRaw<Array<{ name: string }>>`
      SELECT DISTINCT TABLE_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'schoolId' AND TABLE_NAME <> 'schools'`
  ).map((row) => row.name);
  if (tables.some((name) => !TABLE_NAME.test(name))) {
    throw ApiError.internal('Unexpected table name in the schema');
  }
  const emptied = new Set([...tables, 'schools', 'refresh_tokens']);

  await prismaUnscoped.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      try {
        // Sign-ins hang off the school's accounts, not the school.
        await tx.$executeRaw`
          DELETE rt FROM refresh_tokens rt INNER JOIN users u ON u.id = rt.userId
          WHERE u.schoolId = ${schoolId}`;
        for (const table of tables) {
          await tx.$executeRawUnsafe(`DELETE FROM \`${table}\` WHERE \`schoolId\` = ?`, schoolId);
        }
        await tx.$executeRaw`DELETE FROM schools WHERE id = ${schoolId}`;

        // Nothing anywhere may be left pointing at what has gone.
        const broken: string[] = [];
        for (const key of await foreignKeys(tx)) {
          if (!emptied.has(key.referenced)) continue;
          if (![key.table, key.referenced].every((name) => TABLE_NAME.test(name))) continue;
          const columns = key.columns.filter(
            (c) => TABLE_NAME.test(c.column) && TABLE_NAME.test(c.referencedColumn),
          );
          const set = columns.map((c) => `c.\`${c.column}\` IS NOT NULL`).join(' AND ');
          const match = columns
            .map((c) => `p.\`${c.referencedColumn}\` = c.\`${c.column}\``)
            .join(' AND ');
          const [row] = await tx.$queryRawUnsafe<Array<{ n: bigint | number }>>(
            `SELECT COUNT(*) AS n FROM \`${key.table}\` c WHERE ${set} AND NOT EXISTS (SELECT 1 FROM \`${key.referenced}\` p WHERE ${match})`,
          );
          const n = Number(row?.n ?? 0);
          if (n > 0) broken.push(`${key.table} → ${key.referenced} (${n})`);
        }
        if (broken.length > 0) {
          logger.error('School delete would leave rows behind; undone', { schoolId, broken });
          throw ApiError.internal(
            'The school could not be deleted cleanly, so nothing was deleted. Please report this.',
          );
        }
      } finally {
        await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
      }
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  // The bytes go after the rows: a failure here leaves a file nobody can
  // reach, never a record pointing at a missing file.
  for (const file of files) {
    await storage.remove(file.storageKey).catch(() => undefined);
  }
  invalidateSchoolAccess(schoolId);

  await writeAuditLog({
    action: 'SCHOOL_DELETED',
    entity: 'School',
    entityId: schoolId,
    schoolId: null,
    actorUserId,
    metadata: { name: school.name, code: school.code, students, accounts, files: files.length },
  });

  return { name: school.name, code: school.code, students, accounts, files: files.length };
}
