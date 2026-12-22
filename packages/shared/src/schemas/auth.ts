import { z } from 'zod';
import { ROLES } from '../enums.js';
import type { OfficeModule } from '../officeModules.js';
import { idSchema, passwordSchema, schoolCodeSchema } from './common.js';

/**
 * Login accepts either an email address or a phone number in a single field —
 * school admins are typically created with an email, while teachers and parents
 * (Phase 2) are far more likely to be reached by phone.
 */
export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your email or phone number').max(160),
  password: z.string().min(1, 'Enter your password').max(72),
  /**
   * Narrows the search to one school — or to one group's branches.
   *
   * The Poetree Kids app sends the School ID its user typed — a school's code.
   * An organisation's code is accepted in the same field, so a group's own
   * administrator, who belongs to no single school, can sign in with it.
   *
   * Without it, login still works: the user is found by email or phone and the
   * school comes from the row that matches. The code is what makes the answer
   * unambiguous when the same phone number exists at two schools.
   */
  schoolCode: z.string().trim().toLowerCase().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * A group administrator choosing which branch to work in.
 *
 * Returns a fresh token pair bound to that branch, so from the next request on
 * the session is indistinguishable from a School Admin's. One token, one
 * school — which is what every tenant-scoped query in the API relies on.
 */
export const switchBranchSchema = z.object({ schoolId: idSchema });
export type SwitchBranchInput = z.infer<typeof switchBranchSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * A parent closing their own account from the app.
 *
 * The password again, although they are signed in: a phone left unlocked on a
 * table should not be enough to erase a family's account.
 */
export const deleteOwnAccountSchema = z.object({
  password: z.string().min(1, 'Enter your password').max(72),
});
export type DeleteOwnAccountInput = z.infer<typeof deleteOwnAccountSchema>;

/**
 * The same from the website, for a family who no longer has the app.
 *
 * The same three things as signing in, because that is what proves it is
 * theirs. The school code is only needed when one phone number has an account
 * at two schools.
 */
export const deleteAccountSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your phone number or email').max(160),
  password: z.string().min(1, 'Enter your password').max(72),
  schoolCode: z.string().trim().toLowerCase().max(30).optional(),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

export interface AccountDeletedResponse {
  deleted: true;
  /** The school the account belonged to, so the website can name it. */
  schoolName: string | null;
  /**
   * True when there was no account yet, only a registration the school had not
   * approved — what was erased was the request.
   */
  registrationOnly: boolean;
}

/**
 * What an admin is handed after resetting somebody's password.
 *
 * Returned once and never stored in the clear — there is nowhere to look it up
 * afterwards, which is the point. If the office loses it they reset again.
 */
export interface PasswordResetResponse {
  userId: string;
  name: string;
  temporaryPassword: string;
}

export const roleSchema = z.enum(ROLES);

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Access-token lifetime in seconds. */
  expiresIn: number;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** The role this session is acting as. */
  role: (typeof ROLES)[number];
  /**
   * Every role the person holds at their school — two for someone who is both
   * a parent and a teacher there. A client offers a switch when there is more
   * than one; switching is `POST /auth/switch-role`, which signs them in again
   * as the other.
   */
  roles: Array<(typeof ROLES)[number]>;
  schoolId: string | null;
  /**
   * True while the user is holding a password somebody else chose for them.
   *
   * The API refuses everything but changing it, so clients should send them
   * straight there rather than to a screen they cannot use.
   */
  mustChangePassword: boolean;
  school: {
    id: string;
    name: string;
    code: string;
    logoUrl: string | null;
    primaryColor: string | null;
    status: string;
  } | null;
  /**
   * The group this session belongs to, for a group administrator — set whether
   * or not they have picked a branch yet, which is how a client knows to show
   * the branch switcher at all.
   */
  organisation: {
    id: string;
    name: string;
    code: string;
  } | null;
  /**
   * For a teacher: the office's modules the School Admin switched on for them,
   * which the portal opens to them. Absent for everyone else.
   */
  officeModules?: OfficeModule[];
}

/**
 * A parent who also teaches — or a teacher who is also a parent — choosing which
 * of the two to be. Returns a fresh pair acting as that role: one token, one
 * role, so every permission check reads one thing and never mixes the two.
 */
export const switchRoleSchema = z.object({ role: z.enum(['TEACHER', 'PARENT']) });
export type SwitchRoleInput = z.infer<typeof switchRoleSchema>;

export interface LoginResponse extends AuthTokens {
  user: AuthenticatedUser;
}

/** JWT access-token payload. `schoolId` here is the only source of tenancy. */
export interface AccessTokenPayload {
  sub: string;
  role: (typeof ROLES)[number];
  schoolId: string | null;
  tokenType: 'access';
  /**
   * Carried in the token so the check costs nothing per request.
   *
   * Safe to trust: a reset revokes every session, so the holder has to sign in
   * again to get a token at all, and changing the password hands back a fresh
   * pair without the claim.
   */
  mustChangePassword?: boolean;
  /**
   * Which sign-in this token belongs to. Stays the same across refreshes; a
   * new sign-in starts a new one. For roles held to one device, a token whose
   * session is no longer the account's current one is refused.
   */
  sid?: string;
}

export interface RefreshTokenPayload {
  sub: string;
  /** Identifies the stored RefreshToken row so it can be rotated and revoked. */
  jti: string;
  tokenType: 'refresh';
}

/**
 * The office setting somebody else's password to one it has chosen.
 *
 * Only the new password: there is no current one to prove, because the person
 * whose password it is cannot remember it — that is why the office is doing it.
 */
export const setPasswordSchema = z.object({ newPassword: passwordSchema });
export type SetPasswordInput = z.infer<typeof setPasswordSchema>;

/* -------------------------------------------------------------------------- */
/* Forgetting a password                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Asking for a code, with the phone number or email address they sign in with.
 *
 * The School ID is only needed when the same identifier exists at more than
 * one school, which the first reply says when it happens.
 */
export const startPasswordResetSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  schoolCode: schoolCodeSchema.optional(),
});

export const completePasswordResetSchema = z
  .object({
    identifier: z.string().trim().min(3).max(160),
    schoolCode: schoolCodeSchema.optional(),
    challengeId: idSchema,
    code: z.string().trim().min(4).max(8),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'The two passwords do not match',
    path: ['confirmPassword'],
  });

export type StartPasswordResetInput = z.infer<typeof startPasswordResetSchema>;
export type CompletePasswordResetInput = z.infer<typeof completePasswordResetSchema>;

export interface PasswordResetStarted {
  challengeId: string;
  /** "a***v@gmail.com" — enough to recognise, not enough to learn. */
  sentTo: string;
  /** How many digits the code has, so the screen draws one box per digit. */
  codeLength: number;
  /** False while no message is really sent and a fixed code stands in. */
  delivered: boolean;
}
