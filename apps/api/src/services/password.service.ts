import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type {
  ChangePasswordInput,
  CompletePasswordResetInput,
  PasswordResetResponse,
  PasswordResetStarted,
  Role,
  StartPasswordResetInput,
} from '@poetree/shared';
import { prismaUnscoped } from '../db/prisma.js';
import { ApiError } from '../lib/apiError.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { getRequestContext } from '../context/requestContext.js';
import { writeAuditLog, writeAuditLogSafe } from './audit.service.js';
import { sendChallenge, verifyChallenge } from './otp.service.js';
import * as authService from './auth.service.js';
import type { AuthTokens, RequestMeta } from './auth.service.js';

/**
 * Words a receptionist can read down a phone line without spelling them.
 *
 * No 'l'/'1'/'0'/'O' anywhere, nothing that sounds like something else, and
 * nothing embarrassing to say to a parent. Two words and four digits is about
 * 2^28 of guessing space against a limiter that allows ten tries a quarter of
 * an hour — and the password only lives until its first use anyway.
 */
const WORDS = [
  'apple',
  'basket',
  'candle',
  'daisy',
  'eagle',
  'feather',
  'garden',
  'hazel',
  'igloo',
  'jasmine',
  'kettle',
  'ladder',
  'mango',
  'nutmeg',
  'orange',
  'pebble',
  'quilt',
  'ribbon',
  'saffron',
  'tulip',
  'umbrella',
  'violet',
  'walnut',
  'yellow',
];

/**
 * A temporary password.
 *
 * crypto.randomInt, not Math.random: this is a credential, and the predictable
 * one is the whole account.
 */
export function generateTemporaryPassword(): string {
  const first = WORDS[crypto.randomInt(WORDS.length)]!;
  let second = WORDS[crypto.randomInt(WORDS.length)]!;
  while (second === first) second = WORDS[crypto.randomInt(WORDS.length)]!;

  const digits = crypto.randomInt(1000, 10_000);
  const capitalised = first[0]!.toUpperCase() + first.slice(1);

  // Satisfies passwordSchema on its own — letter, digit, over eight characters
  // — so the user could keep it. mustChangePassword is what stops them.
  return `${capitalised}-${second}-${digits}`;
}

/** Who may reset whom. */
const MAY_RESET: Record<string, readonly Role[]> = {
  SCHOOL_ADMIN: ['TEACHER', 'PARENT'],
  // The same as a school admin: inside a branch they are one. Not SCHOOL_ADMIN
  // itself — a group administrator who could reset their branch offices'
  // passwords could take a branch over, and that is the publisher's call.
  ORG_ADMIN: ['TEACHER', 'PARENT'],
  // The publication's own staff look after the school offices, and nobody else
  // can — a school admin who forgets their password has no colleague above them.
  PUBLICATION_ADMIN: ['ORG_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'PARENT'],
};

/**
 * Issues a new password on somebody's behalf and ends every session they have.
 *
 * There is no email or SMS here on purpose. A sixty-family preschool has no
 * mail server, half the parents were enrolled with a phone number and no email
 * address at all, and an SMS gateway in India means DLT registration and a
 * per-message bill for something the office can do in the thirty seconds a
 * parent is already standing at the desk. So: the admin resets it, reads the
 * temporary password out, and the API refuses to do anything else with that
 * account until it has been changed.
 */
export async function resetPassword(
  targetUserId: string,
  actorUserId: string,
): Promise<PasswordResetResponse> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();

  const target = await prismaUnscoped.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, name: true, role: true, schoolId: true, status: true, deletedAt: true },
  });

  // 404 rather than 403 for someone else's user: a different answer here would
  // confirm that an account exists at another school.
  const foreign = context.role !== 'PUBLICATION_ADMIN' && target?.schoolId !== context.schoolId;
  if (!target || target.deletedAt || foreign) {
    throw ApiError.notFound('User not found');
  }

  const allowed = MAY_RESET[context.role] ?? [];
  if (!allowed.includes(target.role as Role)) {
    throw ApiError.forbidden(`You cannot reset the password of a ${target.role.toLowerCase()}`);
  }

  if (target.id === actorUserId) {
    // Not a safety rule so much as a kindness: this would hand you a password
    // you then have to type back in, when the account page changes it directly.
    throw ApiError.badRequest('Change your own password from your account page');
  }

  const temporaryPassword = generateTemporaryPassword();

  await prismaUnscoped.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: {
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: true,
      },
    });

    // Whoever was signed in as them is signed out. A reset is what an office
    // does when a phone has been lost or a password shared, and leaving the old
    // sessions alive would make it decorative.
    await tx.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedBy: 'PASSWORD_RESET' },
    });
  });

  await writeAuditLog({
    action: 'PASSWORD_RESET',
    entity: 'User',
    entityId: target.id,
    schoolId: target.schoolId,
    actorUserId,
    after: { role: target.role },
  });

  return { userId: target.id, name: target.name, temporaryPassword };
}

/**
 * The office setting somebody's password to a chosen one.
 *
 * The sibling of [resetPassword], and the difference is only where the password
 * comes from: the admin types it and tells the person, instead of the API
 * inventing one. Same rules about who may do it to whom, same 404 for an
 * account at another school, same refusal to do it to yourself.
 *
 * `mustChangePassword` is deliberately NOT set. That was the school's decision:
 * the password the office sets is the password, so it can be looked up by
 * asking the office, and staff are not made to invent one at the gate. The cost
 * is real and worth writing down — the office knows a teacher's live password,
 * so an action recorded as that teacher is no longer proof it was them. Use
 * [resetPassword] where that matters.
 *
 * Sessions still end. A password changed while an old phone is still signed in
 * is decorative, and that is true whoever chose the password.
 */
export async function setPassword(
  targetUserId: string,
  newPassword: string,
  actorUserId: string,
): Promise<{ userId: string; name: string }> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();

  const target = await prismaUnscoped.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, name: true, role: true, schoolId: true, deletedAt: true },
  });

  const foreign = context.role !== 'PUBLICATION_ADMIN' && target?.schoolId !== context.schoolId;
  if (!target || target.deletedAt || foreign) {
    throw ApiError.notFound('User not found');
  }

  const allowed = MAY_RESET[context.role] ?? [];
  if (!allowed.includes(target.role as Role)) {
    throw ApiError.forbidden(`You cannot change the password of a ${target.role.toLowerCase()}`);
  }

  if (target.id === actorUserId) {
    throw ApiError.badRequest('Change your own password from your account page');
  }

  await prismaUnscoped.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false },
    });

    await tx.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedBy: 'PASSWORD_RESET' },
    });
  });

  await writeAuditLog({
    action: 'PASSWORD_RESET',
    entity: 'User',
    entityId: target.id,
    schoolId: target.schoolId,
    actorUserId,
    // Never the password itself, and not even its length.
    after: { role: target.role, setByOffice: true },
  });

  return { userId: target.id, name: target.name };
}

/**
 * Changing your own password, which is also how a temporary one is cleared.
 *
 * Returns a fresh token pair. Without that, ending the other sessions would
 * end this one too, and the user would be thrown back to the sign-in screen
 * the moment they did the right thing.
 */
export async function changeOwnPassword(
  userId: string,
  input: ChangePasswordInput,
  meta: RequestMeta,
): Promise<AuthTokens> {
  const user = await prismaUnscoped.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true, schoolId: true },
  });
  if (!user) throw ApiError.unauthenticated();

  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw ApiError.invalidCredentials('Your current password is incorrect');
  }

  await prismaUnscoped.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(input.newPassword),
      mustChangePassword: false,
    },
  });

  // Every other session ends: if the password was changed because it had been
  // seen by somebody else, that somebody is now out.
  await prismaUnscoped.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedBy: 'PASSWORD_CHANGED' },
  });

  await writeAuditLog({
    action: 'PASSWORD_CHANGED',
    entity: 'User',
    entityId: userId,
    schoolId: user.schoolId,
    actorUserId: userId,
  });

  return authService.issueTokensFor(userId, meta, getRequestContext()?.role);
}

/* -------------------------------------------------------------------------- */
/* Forgetting a password                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Finds the one account a phone number or email address signs in as.
 *
 * The same identifier may legitimately exist at two schools — a parent with
 * children at a branch and its sibling — so an ambiguous one asks for the
 * School ID rather than guessing, the way the deletion form does.
 */
async function accountForReset(identifier: string, schoolCode?: string) {
  const looksLikeEmail = identifier.includes('@');
  const where: Prisma.UserWhereInput = looksLikeEmail
    ? { email: identifier.toLowerCase() }
    : { phone: identifier };
  where.deletedAt = null;
  where.status = 'ACTIVE';
  if (schoolCode) {
    where.school = { code: schoolCode };
  }

  const matches = await prismaUnscoped.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      schoolId: true,
      school: { select: { code: true } },
    },
    take: 5,
  });

  if (matches.length === 0) {
    throw ApiError.notFound(
      'No account signs in with that number or address. Check it, or ask the school office.',
    );
  }
  if (matches.length > 1) {
    throw ApiError.conflict('That signs in at more than one school. Enter your School ID too.', {
      schoolCodes: matches.map((m) => m.school?.code).filter(Boolean),
    });
  }
  return matches[0]!;
}

/** "aarav@gmail.com" → "a***v@gmail.com": recognisable, not learnable. */
function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!name || !domain) return '***';
  const head = name.slice(0, 1);
  const tail = name.length > 1 ? name.slice(-1) : '';
  return `${head}***${tail}@${domain}`;
}

/**
 * A code to the address on the account, so somebody who has forgotten their
 * password can set a new one without ringing the school.
 *
 * Email only. A code to a phone needs an SMS account the school may not have
 * bought, and a reset that silently sends nothing is worse than one that says
 * plainly to ask the office — which is what an account with no address on it
 * is told.
 */
export async function startPasswordReset(
  input: StartPasswordResetInput,
): Promise<PasswordResetStarted> {
  const account = await accountForReset(input.identifier, input.schoolCode);

  if (!account.email) {
    throw ApiError.badRequest(
      'There is no email address on this account, so a code cannot be sent. ' +
        'Ask the school office to set a new password for you.',
    );
  }
  if (!account.schoolId) {
    throw ApiError.badRequest('Ask the school office to set a new password for you.');
  }

  const sent = await sendChallenge(account.schoolId, 'EMAIL', account.email);

  writeAuditLogSafe({
    action: 'PASSWORD_RESET_REQUESTED',
    entity: 'User',
    entityId: account.id,
    schoolId: account.schoolId,
    metadata: { role: account.role },
  });

  return {
    challengeId: sent.challengeId,
    sentTo: maskEmail(account.email),
    codeLength: sent.codeLength,
    delivered: sent.delivered,
  };
}

/**
 * The code typed back, and the new password with it.
 *
 * Every other session goes: a password is reset precisely because somebody
 * else may know the old one, and leaving their phone signed in would make the
 * reset pointless.
 */
export async function completePasswordReset(
  input: CompletePasswordResetInput,
): Promise<{ done: true }> {
  const account = await accountForReset(input.identifier, input.schoolCode);
  if (!account.email || !account.schoolId) {
    throw ApiError.badRequest('Ask the school office to set a new password for you.');
  }

  // Throws on a wrong or expired code, and counts the attempt.
  await verifyChallenge(account.schoolId, input.challengeId, input.code);

  // The code proves whoever holds that inbox. Tying it to this account's own
  // address stops a code proved for one person being spent on another.
  const challenge = await prismaUnscoped.otpChallenge.findFirst({
    where: { id: input.challengeId, schoolId: account.schoolId },
    select: { destination: true, usedAt: true },
  });
  if (!challenge || challenge.usedAt) {
    throw ApiError.badRequest('That code is not right, or it has expired. Ask for a new one.');
  }
  if (challenge.destination.toLowerCase() !== account.email.toLowerCase()) {
    throw ApiError.badRequest('That code was not sent for this account.');
  }

  await prismaUnscoped.$transaction(async (tx) => {
    await tx.otpChallenge.update({
      where: { id: input.challengeId },
      data: { usedAt: new Date() },
    });
    await tx.user.update({
      where: { id: account.id },
      data: { passwordHash: await hashPassword(input.password), mustChangePassword: false },
    });
    await tx.refreshToken.updateMany({
      where: { userId: account.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedBy: 'PASSWORD_RESET' },
    });
  });

  await writeAuditLog({
    action: 'PASSWORD_RESET',
    entity: 'User',
    entityId: account.id,
    schoolId: account.schoolId,
    // Nobody signed in did this, so there is no actor: the code is the proof.
    after: { role: account.role, byCode: true },
  });

  return { done: true };
}
