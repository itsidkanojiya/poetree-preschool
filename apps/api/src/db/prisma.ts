import { Prisma, PrismaClient } from '@prisma/client';
import { getRequestContext } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { env } from '../config/env.js';

/**
 * Models that carry `schoolId` and are automatically filtered by the extension
 * below.
 *
 *     Adding a tenant-owned model to the schema means adding it here IN THE SAME
 * COMMIT. Anything absent from this set is queried completely unfiltered, which
 * is a cross-tenant data leak, not a missing feature. `Subject` appears here
 * even though publication defaults have a NULL schoolId     those defaults are
 * read through `prismaUnscoped`, never through the scoped client.
 *
 * `tests/unit/tenancy.test.ts` asserts this set against the schema so a new
 * tenant table cannot be merged without being listed.
 */
export const TENANT_MODELS = new Set<string>([
  // People
  'User',
  'TeacherProfile',
  'ParentProfile',
  'Student',
  'StudentGuardian',
  'StudentEnrolment',
  'StudentDocument',
  // The ID cards the school issued, each with its number.
  'IdCardIssue',
  // A school's messages to one child's family, and who has read them.
  'FamilyMessage',
  'FamilyMessageRecipient',
  // A chat between a child's parent and their teacher or the office, its
  // messages, and each person's read position.
  'ChatConversation',
  'ChatMessage',
  'ChatReadState',
  // A parent's own request to join, before the school has agreed to it.
  //
  // Listed here so the school's queue is filtered to its own requests like
  // everything else. The public endpoint that WRITES one has no request context
  // at all — an unauthenticated caller never reaches tenantContext — so it uses
  // prismaUnscoped with a schoolId resolved from the school code in the path.
  // That is the deliberate exception, not an oversight.
  'ParentRegistration',
  // A prospective parent's inquiry from a QR scan, before formal registration.
  // Same exception: public endpoint, unauthenticated, uses prismaUnscoped.
  'Lead',
  // A sign-up code, before there is a registration or an account.
  //
  // Only ever read and written by the public code routes, which have no request
  // context and use prismaUnscoped with a schoolId resolved from the path —
  // the same exception as ParentRegistration above. Listed anyway: nothing
  // should ever read one through the scoped client, and if something does, it
  // gets its own school's codes and nobody else's.
  'OtpChallenge',
  // The gallery. Every one of these carries schoolId, and a gallery is photos
  // of children: one school's reaching another's is the exact thing this list
  // exists to prevent.
  'GalleryEvent',
  'GalleryEventClassroom',
  'GalleryPhoto',
  'GalleryVideo',
  'FeePlan',
  'FeePlanInstallment',
  'StudentFeePlan',
  'FeeReminderPolicy',
  'FeeReminderLog',
  'FeeFollowUp',
  'FeeStructureInstallment',
  // A school's bank account, and a family's screenshot of paying into it.
  'SchoolPaymentDetails',
  'PaymentProof',
  'SchoolDriveConnection',
  // Report cards and certificates: a child's grades and awards, the most
  // personal records a family receives from the school.
  'GradeLevel',
  'Term',
  'ReportArea',
  'ReportCard',
  'ReportCardGrade',
  'Certificate',
  'CertificateAward',
  'TracingProgress',
  'GameSession',
  // Academic structure
  'AcademicYear',
  'Classroom',
  'ClassroomTeacher',
  'Subject',
  'Room',
  // Which books this school bought. The book itself is publication-owned and
  // shared; the row saying who has it is the school's.
  'SchoolBook',
  // Which child has watched which book's animation.
  'ChapterAnimationView',
  // Which child has finished which activity, scored or not.
  'ActivityCompletion',
  'SchoolHoliday',
  // The staff's own attendance and leave, and the rules they follow.
  'StaffSettings',
  'StaffPunch',
  'StaffDayMark',
  'StaffCorrection',
  'LeaveType',
  'StaffLeave',
  // Attendance
  'AttendanceSession',
  'AttendanceRecord',
  // Homework and the class stream
  'Homework',
  'HomeworkAttachment',
  'HomeworkSubmission',
  'HomeworkSubmissionFile',
  'ClassroomPost',
  'ClassroomPostAttachment',
  // Fees
  'FeeHead',
  'FeeStructure',
  'FeeStructureItem',
  'FeeConcession',
  'FeeInvoice',
  'FeeInvoiceLine',
  'Payment',
  'PaymentAllocation',
  // Timetable
  'TimetablePeriod',
  'TimetableEntry',
  // Learning progress. Skill and LearningActivity are publication-owned and
  // carry no schoolId, so they are absent here by design and read unscoped.
  'ActivityAttempt',
  'StudentSkillProgress',
  // Notices
  'Notice',
  'NoticeTarget',
  'NoticeAttachment',
  'NoticeRead',
  // Cross-cutting
  // FileObject has a nullable schoolId so publication-owned content can exist,
  // but it belongs here all the same: without it, every school's uploads were
  // readable by every other school. Publication files are read through
  // prismaUnscoped, exactly as Subject defaults are.
  'FileObject',
  'DocumentSequence',
  'Notification',
  'DeviceToken',
]);

/**
 * Models carrying `deletedAt`. Reads against these are filtered to living rows
 * automatically, by the same extension that enforces tenancy     one mechanism,
 * two guarantees, nothing extra for a developer to remember per query.
 *
 * To reach deleted rows deliberately, mention `deletedAt` in the where clause
 * yourself and the injection steps aside.
 */
export const SOFT_DELETE_MODELS = new Set<string>([
  'Student',
  'User',
  'FileObject',
  'Homework',
  'ClassroomPost',
  'Notice',
]);

/** Reads that should see only living rows. */
const SOFT_DELETE_READ_OPERATIONS = new Set<string>([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

/** Operations whose `where` clause must be narrowed to the caller's school. */
const WHERE_OPERATIONS = new Set<string>([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
]);

/** Operations whose payload must be stamped with the caller's school. */
const CREATE_OPERATIONS = new Set<string>(['create', 'createMany', 'createManyAndReturn']);

const basePrisma = new PrismaClient({
  log: env.isProduction ? ['warn', 'error'] : ['warn', 'error'],
});

/**
 * Raw, unfiltered client. Legitimate uses are narrow and deliberate:
 *
 *  - authentication, which must find a user *before* any context exists;
 *  - Super Admin routes already gated by `requireRole(PUBLICATION_ADMIN)`;
 *  - system reads such as the school plan-status lookup;
 *  - audit writes, which must never be suppressed by a tenant filter.
 *
 * Anywhere else, use `prisma`.
 */
export const prismaUnscoped = basePrisma;

function schoolIdForQuery(model: string, operation: string): string {
  const context = getRequestContext();

  if (!context) {
    // Fail closed. Returning unscoped rows here would silently leak every
    // school's data, so a missing context is always an error.
    throw ApiError.tenantContextMissing(
      `Tenant-scoped ${operation} on ${model} ran without request context. ` +
        'Wrap the call in runWithRequestContext, or use prismaUnscoped deliberately.',
    );
  }

  if (context.schoolId === null) {
    throw ApiError.tenantContextMissing(
      `${context.role} has no school bound, so a tenant-scoped ${operation} on ${model} is ambiguous. ` +
        'Super Admin routes must use prismaUnscoped explicitly.',
    );
  }

  return context.schoolId;
}

/**
 * Narrows a where clause to living rows.
 *
 * If the caller mentioned `deletedAt` themselves they are asking for deleted
 * rows deliberately     an admin restore screen, a purge job     so the injection
 * steps aside rather than fighting them.
 */
function withoutDeleted(where: unknown): Record<string, unknown> {
  const clause = (where ?? {}) as Record<string, unknown>;
  if ('deletedAt' in clause) return clause;
  return { ...clause, deletedAt: null };
}

function stampCreateData(data: unknown, schoolId: string): unknown {
  if (Array.isArray(data)) {
    return data.map((row) => ({ ...(row as Record<string, unknown>), schoolId }));
  }
  if (data && typeof data === 'object') {
    return { ...(data as Record<string, unknown>), schoolId };
  }
  return data;
}

/**
 * Tenant-scoped client. Every query against a model in TENANT_MODELS is
 * rewritten to the caller's school:
 *
 *  - reads, updates and deletes get `schoolId` merged into `where`;
 *  - creates get `schoolId` forced into `data`, overriding whatever the client
 *    sent, so a spoofed `schoolId` in a request body is inert;
 *  - a missing context throws instead of falling back to unscoped.
 *
 * Caveat: this rewrites the *top level* of a query only. Nested writes must set
 * `schoolId` themselves     see `createStudent` for the pattern. The failure mode
 * of forgetting is a NOT NULL violation from MySQL, never a cross-tenant leak.
 */
export const prisma = basePrisma.$extends({
  name: 'tenant-isolation',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        // Soft delete is independent of tenancy     FileObject is soft-deletable
        // but publication-owned, and both filters must still apply to User.
        const softDeleted =
          SOFT_DELETE_MODELS.has(model) && SOFT_DELETE_READ_OPERATIONS.has(operation);

        if (!TENANT_MODELS.has(model)) {
          if (!softDeleted) return query(args);

          const readArgs = (args ?? {}) as Record<string, unknown>;
          return query({
            ...readArgs,
            where: withoutDeleted(readArgs.where),
          } as typeof args);
        }

        const schoolId = schoolIdForQuery(model, operation);
        // `count()` and `findMany()` may be called with no arguments at all.
        const nextArgs = (args ?? {}) as Record<string, unknown>;

        if (CREATE_OPERATIONS.has(operation)) {
          return query({
            ...nextArgs,
            data: stampCreateData(nextArgs.data, schoolId),
          } as typeof args);
        }

        if (operation === 'upsert') {
          return query({
            ...nextArgs,
            where: { ...((nextArgs.where as object) ?? {}), schoolId },
            create: stampCreateData(nextArgs.create, schoolId),
            update: nextArgs.update,
          } as typeof args);
        }

        if (WHERE_OPERATIONS.has(operation)) {
          const scoped = { ...((nextArgs.where as object) ?? {}), schoolId };
          return query({
            ...nextArgs,
            where: softDeleted ? withoutDeleted(scoped) : scoped,
          } as typeof args);
        }

        // Unrecognised operation on a tenant model     refuse rather than guess.
        throw ApiError.tenantContextMissing(
          `Operation "${operation}" on tenant model ${model} is not handled by the isolation extension.`,
        );
      },
    },
  },
});

export type TenantPrismaClient = typeof prisma;

/**
 * The client handed to an interactive `prisma.$transaction` callback. Not the
 * same type as `Prisma.TransactionClient` once the client is extended, so
 * helpers that take a transaction must use this.
 */
export type TenantTransactionClient = Omit<
  TenantPrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;

/** Prisma's "record not found" code, raised by update/delete when the extended
 *  where clause excludes a row belonging to another school. */
export const PRISMA_NOT_FOUND = 'P2025';
export const PRISMA_UNIQUE_VIOLATION = 'P2002';
export const PRISMA_FK_VIOLATION = 'P2003';

export function isPrismaKnownError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export async function disconnectPrisma(): Promise<void> {
  await basePrisma.$disconnect();
}
