import type { Prisma } from '@prisma/client';
import type {
  AuthenticatedUser,
  BranchSummary,
  LoginInput,
  LoginResponse,
  OfficeModule,
  Role,
} from '@poetree/shared';
import { readOfficeModules, SINGLE_DEVICE_ROLES } from '@poetree/shared';
import { prismaUnscoped } from '../db/prisma.js';
import { ApiError } from '../lib/apiError.js';
import { burnPasswordComparison, verifyPassword } from '../lib/password.js';
import {
  hashRefreshToken,
  newTokenId,
  refreshTokenExpiry,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../lib/tokens.js';
import { env } from '../config/env.js';
import { assertSchoolUsable } from './schoolAccess.service.js';
import { writeAuditLogSafe } from './audit.service.js';
import { registrationAwaiting } from './registration.service.js';
import { listBranches } from './organisation.service.js';
import { defaultRole, profileRoles, rolesHeld } from './roles.service.js';

const userWithSchool = {
  include: {
    school: {
      select: { id: true, name: true, code: true, logoUrl: true, primaryColor: true, status: true },
    },
    // Only a group administrator has one. It is what tells a client to offer a
    // branch switcher at all.
    organisation: { select: { id: true, name: true, code: true } },
    // Which of teacher and parent the person holds — both, for some.
    ...profileRoles,
  },
} satisfies Prisma.UserDefaultArgs;

type UserWithSchool = Prisma.UserGetPayload<typeof userWithSchool>;

/** What a caller gets back: the pair, and how long the access half lasts. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  /** Signing in to the portal rather than the app. */
  portal?: boolean;
}

function toAuthenticatedUser(
  user: UserWithSchool,
  branch?: BranchSchool | null,
  /** The role the session is acting as. Absent: the account's default. */
  activeRole?: Role | null,
): AuthenticatedUser {
  // A group administrator's session belongs to the branch they picked, not to
  // their own row — which holds no school at all.
  const school = branch ?? user.school;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: activeRole ?? defaultRole(user),
    roles: rolesHeld(user),
    schoolId: school?.id ?? user.schoolId,
    mustChangePassword: user.mustChangePassword,
    organisation: user.organisation,
    school: school
      ? {
          id: school.id,
          name: school.name,
          code: school.code,
          logoUrl: school.logoUrl,
          primaryColor: school.primaryColor,
          status: school.status,
        }
      : null,
  };
}

/** The shape of a school wherever a session can be pointed at one. */
type BranchSchool = NonNullable<UserWithSchool['school']>;

const branchSelect = {
  id: true,
  name: true,
  code: true,
  logoUrl: true,
  primaryColor: true,
  status: true,
} satisfies Prisma.SchoolSelect;

/** Why a refresh token was ended when its account signed in on another phone. */
const SIGNED_IN_ELSEWHERE = 'SIGNED_IN_ELSEWHERE';

export function isSingleDevice(role: string): boolean {
  return (SINGLE_DEVICE_ROLES as readonly string[]).includes(role);
}

/**
 * A teacher's portal session is kept apart from their phone: the portal is a
 * second tool, not a second phone. Its session id says so, which is all the
 * checks below read — signing in on a new phone leaves it alone, and it never
 * signs the phone out. Parents have no portal and no such session.
 */
const WEB_SESSION = 'web_';

export function isWebSession(role: string, sessionId: string | null | undefined): boolean {
  return role === 'TEACHER' && typeof sessionId === 'string' && sessionId.startsWith(WEB_SESSION);
}

/**
 * The current session of each account held to one device, kept briefly.
 *
 * Every request from a parent or teacher asks this, and the home screen alone
 * fires half a dozen at once; a few seconds' memory turns those into one read.
 * A sign-in in this process updates it at once. The cost of the memory is that
 * another process may take up to [SESSION_MEMORY_MS] to notice a sign-in.
 */
const SESSION_MEMORY_MS = 10_000;
const sessionMemory = new Map<string, { sessionId: string | null; at: number }>();

export function rememberSession(userId: string, sessionId: string | null): void {
  sessionMemory.set(userId, { sessionId, at: Date.now() });
  // Bounded without a timer: past a few thousand entries, start again.
  if (sessionMemory.size > 5000) sessionMemory.clear();
}

/** The account's current session, or null when it has none on record. */
export async function currentSessionOf(userId: string): Promise<string | null> {
  const known = sessionMemory.get(userId);
  if (known && Date.now() - known.at < SESSION_MEMORY_MS) return known.sessionId;

  const row = await prismaUnscoped.user.findUnique({
    where: { id: userId },
    select: { currentSessionId: true },
  });
  const sessionId = row?.currentSessionId ?? null;
  rememberSession(userId, sessionId);
  return sessionId;
}

/**
 * A pair, and the session row behind the refresh half.
 *
 * `activeSchoolId` is the branch a group administrator is working in. It is
 * stored on the session rather than worked out again at refresh time: a refresh
 * that quietly dropped them back to "no branch chosen" would break the next
 * request they made, halfway through whatever they were doing.
 */
async function issueTokens(
  user: UserWithSchool,
  meta: RequestMeta,
  activeSchoolId: string | null = null,
  /** Carrying on an existing sign-in (a refresh). Absent: a new sign-in. */
  continuing?: string,
  /**
   * Which of the person's roles the session acts as. Every permission check
   * reads this one role off the token, so a parent-and-teacher sees only one
   * side at a time. Absent: the account's default.
   */
  activeRole?: Role,
) {
  const tokenId = newTokenId();
  const refreshToken = signRefreshToken({ userId: user.id, tokenId });
  const role = activeRole ?? defaultRole(user);
  const web = continuing ? isWebSession(role, continuing) : meta.portal === true && role === 'TEACHER';
  const sessionId = continuing ?? (web ? `${WEB_SESSION}${newTokenId()}` : newTokenId());

  // A new sign-in by a parent or teacher is now their only one: every other
  // session they hold ends, and this one becomes the one requests are checked
  // against. Done before this session's own token exists, so it is not caught
  // in the sweep.
  if (!continuing && isSingleDevice(role) && !web) {
    await prismaUnscoped.$transaction([
      prismaUnscoped.refreshToken.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
          // A teacher's portal stays signed in when their phone changes.
          OR: [{ sessionId: null }, { NOT: { sessionId: { startsWith: WEB_SESSION } } }],
        },
        data: { revokedAt: new Date(), revokedBy: SIGNED_IN_ELSEWHERE },
      }),
      prismaUnscoped.user.update({
        where: { id: user.id },
        data: { currentSessionId: sessionId },
      }),
    ]);
    rememberSession(user.id, sessionId);
  }

  await prismaUnscoped.refreshToken.create({
    data: {
      id: tokenId,
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: refreshTokenExpiry(),
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
      activeSchoolId,
      activeRole: role,
      sessionId,
    },
  });

  return {
    accessToken: signAccessToken({
      mustChangePassword: user.mustChangePassword,
      userId: user.id,
      role,
      schoolId: activeSchoolId ?? user.schoolId,
      sessionId,
    }),
    refreshToken,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
  };
}

/**
 * Login is deliberately role-agnostic — the same endpoint serves the Phase 2
 * mobile app. `allowedRoles` is how the Phase 1 web portal narrows it to
 * administrators without a second implementation.
 */
export async function login(
  input: LoginInput,
  meta: RequestMeta,
  allowedRoles?: readonly Role[],
): Promise<LoginResponse> {
  const identifier = input.identifier.trim();
  const looksLikeEmail = identifier.includes('@');

  const where: Prisma.UserWhereInput = looksLikeEmail
    ? { email: identifier.toLowerCase() }
    : { phone: identifier };

  if (input.schoolCode) {
    // One field, two kinds of code: the School ID a parent or teacher typed
    // into the app, or a group's code from its administrator.
    //
    // The second arm is the group's own administrator, who belongs to no school
    // and would otherwise be excluded by their own group's code.
    where.OR = [
      { school: { OR: [{ code: input.schoolCode }, { organisation: { code: input.schoolCode } }] } },
      { organisation: { code: input.schoolCode } },
    ];
  }

  // The same email or phone may legitimately exist at more than one school, so
  // this is a list, not a lookup.
  const candidates = await prismaUnscoped.user.findMany({
    where,
    ...userWithSchool,
    take: 5,
  });

  if (candidates.length === 0) {
    // Spend the same time as a real comparison so a missing account is not
    // distinguishable by response timing.
    await burnPasswordComparison();

    // Before calling it a bad login: this may be a family who registered
    // themselves and is waiting on the school. "Invalid password" reads as
    // their own mistake and sends them round the same loop for a week.
    //
    // This does tell whoever typed the number that a registration exists for
    // it. It is the family's own submission and the requirement is that they
    // be told — but it is a disclosure, and the rate limiter above is what
    // keeps it from being a way to test numbers in bulk.
    const waiting = await registrationAwaiting(identifier, input.schoolCode);
    if (waiting?.status === 'PENDING') {
      throw ApiError.registrationPending(
        'Your account is currently under verification by the school. ' +
          'You will be able to access the application once your registration is approved.',
        { schoolName: waiting.schoolName },
      );
    }
    if (waiting?.status === 'REJECTED') {
      throw ApiError.registrationRejected(
        waiting.reason
          ? `Your registration was not approved: ${waiting.reason}`
          : 'Your registration was not approved. Please contact the school office.',
        { schoolName: waiting.schoolName },
      );
    }

    writeAuditLogSafe({
      action: 'LOGIN_FAILED',
      entity: 'User',
      metadata: { identifier, reason: 'NO_SUCH_USER' },
      ipAddress: meta.ipAddress ?? null,
    });
    throw ApiError.invalidCredentials();
  }

  const matches: UserWithSchool[] = [];
  for (const candidate of candidates) {
    if (await verifyPassword(input.password, candidate.passwordHash)) {
      matches.push(candidate);
    }
  }

  if (matches.length === 0) {
    writeAuditLogSafe({
      action: 'LOGIN_FAILED',
      entity: 'User',
      entityId: candidates[0]?.id ?? null,
      schoolId: candidates[0]?.schoolId ?? null,
      metadata: { identifier, reason: 'BAD_PASSWORD' },
      ipAddress: meta.ipAddress ?? null,
    });
    throw ApiError.invalidCredentials();
  }

  if (matches.length > 1) {
    throw ApiError.conflict(
      'This login exists at more than one school. Please include your school code.',
      {
        schoolCodes: matches
          .map((m) => m.school?.code ?? m.organisation?.code)
          .filter(Boolean),
      },
    );
  }

  const user = matches[0]!;

  if (allowedRoles && !allowedRoles.includes(user.role as Role)) {
    throw ApiError.portalAccessDenied();
  }

  // Not active — or a teacher or parent whose every role the school has
  // taken away, which is the same thing to them.
  if (user.status !== 'ACTIVE' || rolesHeld(user).length === 0) {
    throw ApiError.forbidden('Your account is not active. Please contact your administrator.');
  }

  // The plan gate. A suspended school stops here — no tokens are ever issued.
  if (user.schoolId) {
    await assertSchoolUsable(user.schoolId);
  }

  const tokens = await issueTokens(user, meta);

  await prismaUnscoped.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  writeAuditLogSafe({
    action: 'LOGIN_SUCCEEDED',
    entity: 'User',
    entityId: user.id,
    schoolId: user.schoolId,
    actorUserId: user.id,
    ipAddress: meta.ipAddress ?? null,
  });

  return { ...tokens, user: toAuthenticatedUser(user) };
}

/**
 * Rotating refresh. The presented token is revoked and replaced on every use;
 * presenting an already-revoked token is treated as theft and ends every
 * session the user has.
 */
/**
 * How long a just-rotated refresh token keeps working.
 *
 * Long enough to cover a page load's worth of parallel requests and a flaky
 * mobile retry; far too short to be worth anything to someone replaying a
 * stolen token.
 */
const ROTATION_GRACE_MS = 60_000;

export async function refresh(rawToken: string, meta: RequestMeta): Promise<LoginResponse> {
  const payload = verifyRefreshToken(rawToken);

  const stored = await prismaUnscoped.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
    include: { user: userWithSchool },
  });

  if (!stored || stored.userId !== payload.sub) {
    throw ApiError.invalidRefreshToken();
  }

  // Ended because the account signed in on another phone. Not a theft: the
  // old phone refreshing is exactly what is expected to happen next, and
  // treating it as reuse would end the new phone's session too.
  if (stored.revokedBy === SIGNED_IN_ELSEWHERE) {
    throw ApiError.sessionReplaced();
  }

  if (stored.revokedAt) {
    // A token presented moments after it was rotated is a race, not a theft.
    //
    // The web middleware refreshes per request, so a page load that fans out
    // into several requests sends the same cookie several times: the first
    // rotates it and the rest arrive holding a token that is now revoked. The
    // punishment for reuse is revoking every session the user has, so one such
    // race signed people out of the browser AND the phone at once. Production
    // had twenty-three of these against eleven honest rotations — the check
    // was firing more often on real use than it ever would on an attacker.
    //
    // Inside the window we issue a fresh pair and leave other sessions alone.
    // A stolen token replayed later still trips the alarm, which is the case
    // rotation detection exists for.
    const rotatedRecently =
      stored.revokedBy === 'ROTATED' &&
      Date.now() - stored.revokedAt.getTime() <= ROTATION_GRACE_MS;

    if (!rotatedRecently) {
      await prismaUnscoped.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedBy: 'REUSE_DETECTED' },
      });
      throw ApiError.invalidRefreshToken(
        'This session token was already used. All sessions have been ended for your safety.',
      );
    }
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    throw ApiError.invalidRefreshToken('Your session has expired. Please sign in again.');
  }

  const user = stored.user;
  const held = rolesHeld(user);

  // Switched off or removed by the school since the session began.
  if (user.status !== 'ACTIVE' || held.length === 0) {
    throw ApiError.accountInactive();
  }

  // The role this session was acting as, while the person still holds it.
  const role =
    stored.activeRole && held.includes(stored.activeRole) ? stored.activeRole : defaultRole(user);

  // Tokens from before sessions were tracked carry none; the row's own id
  // stands in, so parallel refreshes of one such token stay one session.
  const sessionId = stored.sessionId ?? stored.id;

  if (
    isSingleDevice(role) &&
    !isWebSession(role, sessionId) &&
    user.currentSessionId !== null &&
    user.currentSessionId !== sessionId
  ) {
    throw ApiError.sessionReplaced();
  }

  // The branch this session was working in, if it is a group administrator's.
  const branch = stored.activeSchoolId
    ? await prismaUnscoped.school.findUnique({
        where: { id: stored.activeSchoolId },
        select: branchSelect,
      })
    : null;

  // Re-checked here so a suspended school cannot extend a live session — and
  // for the branch, not the user's own row, when the two differ.
  const schoolToCheck = branch?.id ?? user.schoolId;
  if (schoolToCheck) {
    await assertSchoolUsable(schoolToCheck);
  }

  const tokens = await issueTokens(user, meta, branch?.id ?? null, sessionId, role);

  await prismaUnscoped.refreshToken.update({
    where: { id: stored.id },
    data: {
      revokedAt: new Date(),
      revokedBy: 'ROTATED',
      replacedById: hashRefreshToken(tokens.refreshToken).slice(0, 40),
    },
  });

  return { ...tokens, user: toAuthenticatedUser(user, branch, role) };
}

/**
 * Someone who is both a parent and a teacher here choosing which to be.
 *
 * Like changing branch, it is signing in again as the other: a new session
 * acting as that role, and — because parents and teachers hold one session at
 * a time — the one they were in ends. One token never carries two roles, so a
 * teacher's session cannot read a parent's pages or the other way round.
 */
export async function switchRole(
  userId: string,
  role: 'TEACHER' | 'PARENT',
  meta: RequestMeta,
): Promise<LoginResponse> {
  const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, ...userWithSchool });
  if (!user || user.deletedAt) throw ApiError.unauthenticated('Your account no longer exists');

  if (user.status !== 'ACTIVE') {
    throw ApiError.forbidden('Your account is not active. Please contact your administrator.');
  }
  if (!rolesHeld(user).includes(role)) {
    throw ApiError.forbidden(
      role === 'TEACHER'
        ? 'You are not a teacher at this school.'
        : 'You are not a parent at this school.',
    );
  }
  if (user.schoolId) await assertSchoolUsable(user.schoolId);

  const tokens = await issueTokens(user, meta, null, undefined, role);

  writeAuditLogSafe({
    action: 'ROLE_SWITCHED',
    entity: 'User',
    entityId: user.id,
    schoolId: user.schoolId,
    actorUserId: user.id,
    metadata: { role },
    ipAddress: meta.ipAddress ?? null,
  });

  return { ...tokens, user: toAuthenticatedUser(user, null, role) };
}

/**
 * Signs someone out everywhere, at once: every refresh token ended, the
 * current session closed so a token already on their phone stops working on
 * its next request, and their phones forgotten so nothing more is pushed.
 *
 * For an account the school removes or deactivates. Their next request is
 * refused and they cannot sign in again.
 */
export async function endAllSessions(userId: string, reason: string): Promise<void> {
  const closed = newTokenId();
  await prismaUnscoped.$transaction([
    prismaUnscoped.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedBy: reason.slice(0, 40) },
    }),
    prismaUnscoped.user.update({ where: { id: userId }, data: { currentSessionId: closed } }),
    prismaUnscoped.deviceToken.deleteMany({ where: { userId } }),
  ]);
  rememberSession(userId, closed);
}

/**
 * A group administrator choosing which branch to work in.
 *
 * What comes back is an ordinary session bound to one school — the same shape a
 * School Admin's is — because every tenant-scoped query in the API reads one
 * `schoolId` off the token and nothing else. Switching is signing in again at
 * the chosen branch, not holding two schools at once.
 *
 * The session that was open stays valid until it expires or is rotated, exactly
 * as it would if the same person signed in on a second device.
 */
export async function switchBranch(
  userId: string,
  schoolId: string,
  meta: RequestMeta,
): Promise<LoginResponse> {
  const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, ...userWithSchool });
  if (!user) throw ApiError.unauthenticated('Your account no longer exists');

  if (user.role !== 'ORG_ADMIN' || !user.organisationId) {
    throw ApiError.forbidden('Only a group administrator can change branch');
  }

  // Scoped to their own group in the query itself: a branch belonging to
  // somebody else is not found rather than refused, like every other
  // cross-tenant read here.
  const branch = await prismaUnscoped.school.findFirst({
    where: { id: schoolId, organisationId: user.organisationId },
    select: branchSelect,
  });
  if (!branch) throw ApiError.notFound('Branch not found');

  await assertSchoolUsable(branch.id);

  const tokens = await issueTokens(user, meta, branch.id);

  writeAuditLogSafe({
    action: 'BRANCH_SWITCHED',
    entity: 'School',
    entityId: branch.id,
    schoolId: branch.id,
    actorUserId: user.id,
    metadata: { organisationId: user.organisationId, branchCode: branch.code },
    ipAddress: meta.ipAddress ?? null,
  });

  return { ...tokens, user: toAuthenticatedUser(user, branch) };
}

/**
 * A fresh pair for a user who is already known to be who they say they are.
 *
 * Used after a password change, which revokes every session including the one
 * doing the changing — this is what hands that session its life back.
 */
export async function issueTokensFor(
  userId: string,
  meta: RequestMeta,
  /** The role the session was acting as, so changing a password keeps it. */
  activeRole?: Role,
): Promise<AuthTokens> {
  const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, ...userWithSchool });
  if (!user) throw ApiError.unauthenticated('Your account no longer exists');
  const role = activeRole && rolesHeld(user).includes(activeRole) ? activeRole : undefined;
  return issueTokens(user, meta, null, undefined, role);
}

export async function logout(rawToken: string | undefined, userId: string): Promise<void> {
  if (rawToken) {
    await prismaUnscoped.refreshToken.updateMany({
      where: { tokenHash: hashRefreshToken(rawToken), userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedBy: 'LOGOUT' },
    });
    return;
  }

  await prismaUnscoped.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedBy: 'LOGOUT_ALL' },
  });
}

export async function getAuthenticatedUser(
  userId: string,
  activeSchoolId?: string | null,
  /** The role the asking session acts as, which is what it should be told. */
  activeRole?: Role,
): Promise<AuthenticatedUser> {
  const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, ...userWithSchool });
  if (!user) throw ApiError.unauthenticated('Your account no longer exists');

  // A group administrator's own row holds no school, so the branch has to come
  // from the token that asked.
  const branch =
    activeSchoolId && activeSchoolId !== user.schoolId
      ? await prismaUnscoped.school.findUnique({
          where: { id: activeSchoolId },
          select: branchSelect,
        })
      : null;

  return toAuthenticatedUser(user, branch, activeRole);
}

/**
 * A teacher's office modules, for `/auth/me` — which runs before the tenant
 * context, so the school is the token's, given here.
 */
export async function teacherOfficeModules(
  userId: string,
  schoolId: string | null,
): Promise<OfficeModule[]> {
  if (!schoolId) return [];
  const profile = await prismaUnscoped.teacherProfile.findFirst({
    where: { userId, schoolId, removedAt: null },
    select: { officeModules: true },
  });
  return readOfficeModules(profile?.officeModules);
}

/** The branches a group administrator may work in. */
export async function branchesFor(
  userId: string,
  currentSchoolId: string | null,
): Promise<BranchSummary[]> {
  const user = await prismaUnscoped.user.findUnique({
    where: { id: userId },
    select: { organisationId: true },
  });

  if (!user?.organisationId) return [];
  return listBranches(user.organisationId, currentSchoolId);
}

/**
 * Bulk session kill used when a school is suspended — this is what makes the
 * block bite immediately instead of at the end of each refresh window.
 */
export async function revokeAllSessionsForSchool(
  schoolId: string,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.refreshToken.updateMany({
    where: { revokedAt: null, user: { schoolId } },
    data: { revokedAt: new Date(), revokedBy: 'SCHOOL_SUSPENDED' },
  });
  return result.count;
}
