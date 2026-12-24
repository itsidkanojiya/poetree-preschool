/**
 * Canonical enum values for the whole platform.
 *
 * These are mirrored by the Prisma enums in `apps/api/prisma/schema.prisma`.
 * If you change a value here, change it there in the same commit — the API
 * casts between the two without a translation layer.
 */

export const ROLES = [
  'PUBLICATION_ADMIN',
  'ORG_ADMIN',
  'SCHOOL_ADMIN',
  'TEACHER',
  'PARENT',
] as const;
export type Role = (typeof ROLES)[number];

/**
 * The roles signed in on one device at a time: the app's families and
 * teachers. Signing in on a second phone signs the first one out.
 *
 * Not the office roles, who work in the web portal from more than one computer
 * as a matter of course.
 */
export const SINGLE_DEVICE_ROLES: readonly Role[] = ['PARENT', 'TEACHER'];

/**
 * A group's own administrator, above its branches and below the publisher.
 *
 * They hold no school of their own — they pick a branch, and from that moment
 * their session is an ordinary School Admin session for that branch. That is
 * what keeps one token bound to one school, which is the assumption the whole
 * tenant-isolation layer rests on.
 */
export const ORG_ADMIN_ROLE = 'ORG_ADMIN';

/**
 * Roles allowed to sign in to the Next.js portal.
 *
 * Teachers joined at the ERP phase — they need attendance and homework on a
 * desktop as well as in the app. Parents remain app-only; students never sign in
 * at all.
 */
export const PORTAL_ROLES = ['PUBLICATION_ADMIN', 'ORG_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] as const;
export type PortalRole = (typeof PORTAL_ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const SCHOOL_STATUSES = ['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED'] as const;
export type SchoolStatus = (typeof SCHOOL_STATUSES)[number];

/** School statuses whose users are allowed to authenticate and use the API. */
export const ACTIVE_SCHOOL_STATUSES: readonly SchoolStatus[] = ['TRIAL', 'ACTIVE'];

export const SUBSCRIPTION_STATUSES = ['ACTIVE', 'SUSPENDED', 'EXPIRED', 'CANCELLED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const GENDERS = ['MALE', 'FEMALE', 'OTHER'] as const;
export type Gender = (typeof GENDERS)[number];

export const STUDENT_STATUSES = ['ACTIVE', 'INACTIVE', 'GRADUATED', 'WITHDRAWN'] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const GUARDIAN_RELATIONS = ['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER'] as const;
export type GuardianRelation = (typeof GUARDIAN_RELATIONS)[number];

export const REGISTRATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const LEAD_STATUSES = [
  'INQUIRED',
  'CONTACTED',
  'INTERESTED',
  'READY_TO_ADMIT',
  'CONVERTED',
  'REJECTED',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/**
 * How a sign-up code reaches a parent. Both are proved before a registration
 * is sent: the number signs in, and the address is the school's second way to
 * reach a family when it does not answer.
 */
export const OTP_CHANNELS = ['PHONE', 'EMAIL'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export const ID_CARD_SIZE_CODES = ['CR80', 'LARGE', 'HALF_A5', 'A6'] as const;
export type IdCardSize = (typeof ID_CARD_SIZE_CODES)[number];

/**
 * The sizes a school can print its ID cards at, in millimetres.
 *
 * A fixed list rather than free dimensions: a layout that reads well on a
 * credit-card blank looks wrong at twice the width, and each of these has been
 * drawn and looked at. Millimetres because that is what a card printer, a
 * lanyard pouch and a print shop all speak.
 */
export const ID_CARD_SIZES: Readonly<
  Record<IdCardSize, { label: string; widthMm: number; heightMm: number }>
> = {
  /** The standard plastic blank every card printer takes. */
  CR80: { label: 'Standard card', widthMm: 85.6, heightMm: 54 },
  LARGE: { label: 'Large card', widthMm: 105, heightMm: 74 },
  HALF_A5: { label: 'Half A5', widthMm: 148, heightMm: 105 },
  A6: { label: 'A6 (portrait)', widthMm: 105, heightMm: 148 },
};

/** Which way up a card prints, at whichever size: upright for a lanyard, or landscape. */
export const ID_CARD_ORIENTATIONS = ['HORIZONTAL', 'VERTICAL'] as const;
export type IdCardOrientation = (typeof ID_CARD_ORIENTATIONS)[number];

/** Whether the school's series issues admission numbers, or the office types them. */
export const ADMISSION_NO_MODES = ['AUTO', 'MANUAL'] as const;
export type AdmissionNoMode = (typeof ADMISSION_NO_MODES)[number];

export const ID_CARD_LAYOUT_CODES = ['CLASSIC', 'BANNER', 'FRONT_BACK'] as const;
export type IdCardLayout = (typeof ID_CARD_LAYOUT_CODES)[number];

/**
 * How a card is drawn, independent of its size.
 *
 * Named after what a school recognises from the cards it already orders from a
 * print shop, not after how they are built.
 */
export const ID_CARD_LAYOUTS: Readonly<
  Record<IdCardLayout, { label: string; description: string; sides: 1 | 2 }>
> = {
  CLASSIC: {
    label: 'Classic',
    description:
      'The school’s badge in a coloured header, a large photograph, and the details in a tidy grid.',
    sides: 1,
  },
  BANNER: {
    label: 'Banner',
    description:
      'A bold school header, a round photograph, and the school’s address along the foot.',
    sides: 1,
  },
  FRONT_BACK: {
    label: 'Front & back',
    description:
      'The child on the front with a signature line; contact details and “if found, return to” on the back.',
    sides: 2,
  },
};

/**
 * The standards a new installation starts with.
 *
 * No longer a closed set: standards are rows the Super Admin adds, renames and
 * reorders, because a school that calls its first year "Toddler" should not
 * need a release. These four are what the seed writes, and nothing at runtime
 * may assume the list stops here — read the name off the row instead.
 */
export const SEED_CLASS_LEVELS = [
  { code: 'PLAY_GROUP', name: 'Play Group', sortOrder: 1 },
  { code: 'NURSERY', name: 'Nursery', sortOrder: 2 },
  { code: 'JUNIOR_KG', name: 'Junior KG', sortOrder: 3 },
  { code: 'SENIOR_KG', name: 'Senior KG', sortOrder: 4 },
] as const;

/* -------------------------------------------------------------------------- */
/* ERP — academic structure                                                   */
/* -------------------------------------------------------------------------- */

/**
 * A student's state within one academic year. Enrolment is per-year, so
 * promoting a child never overwrites last year's record.
 */
export const ENROLMENT_STATUSES = [
  'ACTIVE',
  'PROMOTED',
  'TRANSFERRED',
  'WITHDRAWN',
  'GRADUATED',
] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export const CLASSROOM_TEACHER_ROLES = ['CLASS_TEACHER', 'ASSISTANT', 'SUBJECT_TEACHER'] as const;
export type ClassroomTeacherRole = (typeof CLASSROOM_TEACHER_ROLES)[number];

/**
 * Deliberately short. Preschools do not need period-wise attendance or a reason
 * taxonomy, and every extra option slows the teacher down on the one screen they
 * use every single morning.
 */
export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'LEAVE', 'HALF_DAY'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  LEAVE: 'Leave',
  HALF_DAY: 'Half day',
};

/** Non-teaching days. Excluded from attendance prompts and from percentage denominators. */
export const HOLIDAY_TYPES = ['HOLIDAY', 'VACATION', 'EVENT', 'WEEKLY_OFF'] as const;
export type HolidayType = (typeof HOLIDAY_TYPES)[number];

/* -------------------------------------------------------------------------- */
/* Staff                                                                      */
/* -------------------------------------------------------------------------- */

export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  FULL_TIME: 'Full time',
  PART_TIME: 'Part time',
  CONTRACT: 'Contract',
  INTERN: 'Intern',
};

export const EMPLOYMENT_STATUSES = [
  'ACTIVE',
  'PROBATION',
  'NOTICE',
  'RESIGNED',
  'TERMINATED',
] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export const EMPLOYMENT_STATUS_LABELS: Record<EmploymentStatus, string> = {
  ACTIVE: 'Active',
  PROBATION: 'On probation',
  NOTICE: 'Serving notice',
  RESIGNED: 'Resigned',
  TERMINATED: 'Terminated',
};

export const STAFF_PUNCH_KINDS = ['IN', 'OUT'] as const;
export type StaffPunchKind = (typeof STAFF_PUNCH_KINDS)[number];

/** Why a check-in was turned away. */
export const STAFF_PUNCH_REFUSALS = ['TOO_FAR', 'UNSURE_LOCATION'] as const;
export type StaffPunchRefusal = (typeof STAFF_PUNCH_REFUSALS)[number];

/** What the office can mark a day as, by hand. */
export const STAFF_MARKS = ['PRESENT', 'HALF_DAY', 'ABSENT'] as const;
export type StaffMark = (typeof STAFF_MARKS)[number];

export const STAFF_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type StaffRequestStatus = (typeof STAFF_REQUEST_STATUSES)[number];

/** A staff member's day. NONE: not counted (the future, or before they joined). */
export const STAFF_DAY_STATUSES = [
  'PRESENT',
  'HALF_DAY',
  'ABSENT',
  'ON_LEAVE',
  'MISSING_CHECK_OUT',
  'NOT_YET',
  'HOLIDAY',
  'WEEKLY_OFF',
  'NONE',
] as const;
export type StaffDayStatus = (typeof STAFF_DAY_STATUSES)[number];

export const STAFF_DAY_STATUS_LABELS: Record<StaffDayStatus, string> = {
  PRESENT: 'Present',
  HALF_DAY: 'Half day',
  ABSENT: 'Absent',
  ON_LEAVE: 'On leave',
  MISSING_CHECK_OUT: 'No check-out',
  NOT_YET: 'Not checked in yet',
  HOLIDAY: 'Holiday',
  WEEKLY_OFF: 'Weekly off',
  NONE: '',
};

/* -------------------------------------------------------------------------- */
/* ERP — cross-cutting                                                        */
/* -------------------------------------------------------------------------- */

/** Gapless per-school counters. Receipt numbers must never collide or skip. */
export const SEQUENCE_KINDS = [
  'ADMISSION',
  'RECEIPT',
  'INVOICE',
  'CERTIFICATE',
  'ID_CARD',
] as const;
export type SequenceKind = (typeof SEQUENCE_KINDS)[number];

export const FILE_VISIBILITIES = ['PRIVATE', 'SCHOOL', 'PUBLIC'] as const;
export type FileVisibility = (typeof FILE_VISIBILITIES)[number];

export const STUDENT_DOCUMENT_TYPES = [
  'PHOTO',
  'BIRTH_CERTIFICATE',
  'ADDRESS_PROOF',
  'MEDICAL',
  'TRANSFER_CERTIFICATE',
  'OTHER',
] as const;
export type StudentDocumentType = (typeof STUDENT_DOCUMENT_TYPES)[number];

export const DEVICE_PLATFORMS = ['ANDROID', 'IOS', 'WEB'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

/**
 * Drives notification copy, deep links, and the per-school on/off preferences.
 * Adding a type here is what makes it routable — never send an ad-hoc string.
 */
export const NOTIFICATION_TYPES = [
  'ATTENDANCE_ABSENT',
  'HOMEWORK_ASSIGNED',
  'HOMEWORK_REVIEWED',
  'FEE_DUE',
  'FEE_RECEIPT',
  'NOTICE_PUBLISHED',
  'NOTICE_EMERGENCY',
  'CLASSROOM_POST',
  'PROGRESS_UPDATED',
  'ACCOUNT_SECURITY',
  'RESULT_PUBLISHED',
  'CERTIFICATE_ISSUED',
  'BIRTHDAY_WISH',
  'FAMILY_MESSAGE',
  'CHAT_MESSAGE',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Where a report card is: being filled in, with the office, or with the family. */
export const REPORT_CARD_STATUSES = ['DRAFT', 'SUBMITTED', 'PUBLISHED'] as const;
export type ReportCardStatus = (typeof REPORT_CARD_STATUSES)[number];

/**
 * The certificates drawn as a picture. They keep their own colours, and carry
 * a school's usual printed wording with lines filled in — or left to a pen.
 */
export const PICTURE_CERTIFICATE_DESIGNS = [
  'RAINBOW',
  'JUNGLE',
  'SPACE',
  'OCEAN',
  'PARTY',
] as const;
export type PictureCertificateDesign = (typeof PICTURE_CERTIFICATE_DESIGNS)[number];

/** The built-in certificate designs; the last four are in the school's own colour. */
export const CERTIFICATE_DESIGNS = [
  ...PICTURE_CERTIFICATE_DESIGNS,
  'CLASSIC',
  'STARS',
  'PLAYFUL',
  'ELEGANT',
] as const;
export type CertificateDesign = (typeof CERTIFICATE_DESIGNS)[number];

/**
 * What a certificate is for, which is how a family's app sorts and colours
 * them: gold for an achievement, blue for a test, pink for behaviour.
 */
export const CERTIFICATE_CATEGORIES = ['ACHIEVEMENT', 'TEST', 'BEHAVIOUR'] as const;
export type CertificateCategory = (typeof CERTIFICATE_CATEGORIES)[number];

export const CERTIFICATE_CATEGORY_LABELS: Record<CertificateCategory, string> = {
  ACHIEVEMENT: 'Achievement',
  TEST: 'Test',
  BEHAVIOUR: 'Behaviour',
};

/** How a child did, ticked on a picture certificate. */
export const CERTIFICATE_RESULTS = [
  'FIRST',
  'SECOND',
  'THIRD',
  'PARTICIPATION',
  'APPRECIATION',
] as const;
export type CertificateResult = (typeof CERTIFICATE_RESULTS)[number];

export const CERTIFICATE_RESULT_LABELS: Record<CertificateResult, string> = {
  FIRST: '1st Winner',
  SECOND: '2nd Winner',
  THIRD: '3rd Winner',
  PARTICIPATION: 'Participation',
  APPRECIATION: 'Appreciation',
};

/** What the office may leave empty on a picture certificate, to write by hand. */
export const CERTIFICATE_FIELDS = [
  'NAME',
  'CLASS',
  'ACTIVITY',
  'RESULT',
  'DATE',
  'TEACHER_SIGNATURE',
  'PRINCIPAL_SIGNATURE',
] as const;
export type CertificateField = (typeof CERTIFICATE_FIELDS)[number];

export const CERTIFICATE_FIELD_LABELS: Record<CertificateField, string> = {
  NAME: 'Child’s name',
  CLASS: 'Class',
  ACTIVITY: 'Activity',
  RESULT: 'Winner tick',
  DATE: 'Date',
  TEACHER_SIGNATURE: 'Class teacher’s signature',
  PRINCIPAL_SIGNATURE: 'Principal’s signature',
};

export const CERTIFICATE_DESIGN_LABELS: Record<CertificateDesign, string> = {
  RAINBOW: 'Rainbow',
  JUNGLE: 'Jungle',
  SPACE: 'Space',
  OCEAN: 'Ocean',
  PARTY: 'Party',
  CLASSIC: 'Classic border',
  STARS: 'Stars',
  PLAYFUL: 'Playful',
  ELEGANT: 'Elegant',
};

export const AUDIT_ACTIONS = [
  'SCHOOL_CREATED',
  'SCHOOL_UPDATED',
  'SCHOOL_SUSPENDED',
  'SCHOOL_REACTIVATED',
  // Permanent deletes: each erases the record and what hangs off it, for good.
  'STUDENT_ERASED',
  'ACADEMIC_YEAR_UPDATED',
  'ACADEMIC_YEAR_DELETED',
  'CLASSROOM_UPDATED',
  'ID_CARD_ISSUED',
  'ID_CARD_UPDATED',
  'ID_CARD_DELETED',
  'PAYMENT_DELETED',
  'INVOICE_DELETED',
  'NOTICE_DELETED',
  'CERTIFICATE_DELETED',
  'REGISTRATION_DELETED',
  'TERM_DELETED',
  'PROGRESS_RESET',
  'CLASSROOM_DELETED',
  'BOOK_DELETED',
  'ACTIVITY_DELETED',
  'ORGANISATION_DELETED',
  // A school erased by the publisher: every record of it, for good.
  'SCHOOL_DELETED',
  'SUBSCRIPTION_ASSIGNED',
  'SCHOOL_ADMIN_CREATED',
  'ORGANISATION_CREATED',
  'ORGANISATION_UPDATED',
  'ORG_ADMIN_CREATED',
  'BRANCH_SWITCHED',
  'GALLERY_EVENT_CREATED',
  'GALLERY_EVENT_DELETED',
  'GALLERY_DRIVE_CONNECTED',
  'GALLERY_DRIVE_DISCONNECTED',
  'GOOGLE_DRIVE_SETTINGS_CHANGED',
  'FEE_PLAN_SAVED',
  'FEE_PLAN_CHOSEN',
  'FEE_PLAN_CHANGED',
  'FEE_REMINDERS_UPDATED',
  'FEE_FOLLOW_UP_LOGGED',
  'USER_CREATED',
  'USER_UPDATED',
  // The school taking a teacher or parent off, and putting them back. Removal
  // keeps the account for the records it left behind, so both are events.
  'USER_REMOVED',
  'USER_RESTORED',
  // The office modules a School Admin switched on for a teacher.
  'TEACHER_ACCESS_CHANGED',
  // A teacher becoming a parent at the same school, or a parent a teacher, on
  // the one account they already had — and switching between the two.
  'ROLE_ADDED',
  'ROLE_SWITCHED',
  'STUDENT_CREATED',
  'STUDENT_UPDATED',
  'STUDENT_DELETED',
  'STUDENT_RESTORED',
  'STUDENTS_IMPORTED',
  'ENROLMENT_CREATED',
  'ENROLMENT_UPDATED',
  'STUDENTS_PROMOTED',
  'STUDENT_WITHDRAWN',
  'ATTENDANCE_MARKED',
  'ATTENDANCE_CORRECTED',
  'FEE_STRUCTURE_UPDATED',
  'FEE_HEAD_DELETED',
  'FEE_PAYMENT_DETAILS_UPDATED',
  'FEE_PROOF_SENT',
  'FEE_PROOF_APPROVED',
  'FEE_PROOF_REJECTED',
  'FEES_MARKED_FULLY_PAID',
  'FEE_CONCESSION_GRANTED',
  'INVOICES_GENERATED',
  'INVOICE_CANCELLED',
  'PAYMENT_RECORDED',
  'PAYMENT_REFUNDED',
  'HOMEWORK_PUBLISHED',
  'HOMEWORK_UPDATED',
  'CLASSROOM_POST_DELETED',
  'FAMILY_MESSAGE_SENT',
  'CHAT_STARTED',
  'CHAT_MESSAGE_SENT',
  'CHAT_MESSAGE_DELETED',
  'LEAD_CREATED',
  'LEAD_STATUS_UPDATED',
  'LEAD_UPDATED',
  'LEAD_DELETED',
  'STAFF_RECORD_UPDATED',
  'STAFF_SETTINGS_UPDATED',
  'LEAVE_TYPE_SAVED',
  'STAFF_CHECKED_IN',
  'STAFF_CHECKED_OUT',
  'STAFF_DAY_MARKED',
  'STAFF_CORRECTION_ASKED',
  'STAFF_CORRECTION_DECIDED',
  'STAFF_LEAVE_ASKED',
  'STAFF_LEAVE_CANCELLED',
  'STAFF_LEAVE_DECIDED',
  'HOMEWORK_DELETED',
  'HOMEWORK_SUBMITTED',
  'NOTICE_PUBLISHED',
  'NOTICE_UPDATED',
  'TIMETABLE_UPDATED',
  'FILE_UPLOADED',
  'FILE_DELETED',
  // A child's birth certificate or medical letter arriving on — or leaving —
  // their record is exactly the kind of thing someone asks about a year later.
  'STUDENT_DOCUMENT_ATTACHED',
  'STUDENT_DOCUMENT_REMOVED',
  'DATA_EXPORTED',
  // The publisher's own catalogue. Not a school's data, but the thing every
  // school's children are scored against, so changes to it are worth keeping.
  'ACTIVITY_CREATED',
  'ACTIVITY_UPDATED',
  // Standards are no longer compiled in, so changing one is an event.
  'STANDARD_CREATED',
  'STANDARD_UPDATED',
  'BOOK_CREATED',
  'BOOK_UPDATED',
  'CHAPTER_CREATED',
  'CHAPTER_UPDATED',
  'SUBJECT_CREATED',
  'SUBJECT_UPDATED',
  'CHAPTERS_REORDERED',
  // Which books a school has is a record of what was sold, so changing it is
  // the kind of thing somebody asks about a year later.
  'SCHOOL_BOOKS_CHANGED',
  // The tracing module being switched on or off reaches every school's app at
  // once; its letters and videos are content like a chapter's film.
  'TRACING_SETTINGS_CHANGED',
  'TRACING_CONTENT_UPDATED',
  // The games module and each game switched on or off.
  'GAMES_SETTINGS_CHANGED',
  'PASSWORD_CHANGED',
  // Somebody else setting a password on your behalf is a different event from
  // you changing your own, and the one worth being able to look up later.
  'PASSWORD_RESET',
  'PASSWORD_RESET_REQUESTED',
  'LOGIN_SUCCEEDED',
  'LOGIN_FAILED',
  // A parent closing their own account. The row keeps no personal details —
  // it records that an account was erased and how, which is what the school
  // can be asked to show afterwards.
  'ACCOUNT_DELETED',
  // A family asking the school for access, and what the school decided. Three
  // events rather than one: "who let this person in, and when" is exactly the
  // question asked months later, and a rejection is worth keeping too — a
  // family told no will ring the office about it.
  'REGISTRATION_SUBMITTED',
  // The office correcting a family's request while it waits for verification.
  'REGISTRATION_UPDATED',
  'REGISTRATION_APPROVED',
  'REGISTRATION_REJECTED',
  // Report cards reaching families, and being taken back to correct.
  'RESULTS_PUBLISHED',
  'RESULTS_UNPUBLISHED',
  'CERTIFICATE_ISSUED',
  'CERTIFICATE_REVOKED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
