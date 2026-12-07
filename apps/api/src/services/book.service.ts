import { Prisma } from '@prisma/client';
import type {
  BookForChild,
  BookSubjectIcon,
  BookSummary,
  ChapterBookForChild,
  ChapterForChild,
  FilmBookForChild,
  SubjectForChild,
  CreateBookInput,
  SchoolBookRow,
  SetSchoolBooksInput,
  UpdateBookInput,
} from '@poetree/shared';
import { youTubeVideoId } from '@poetree/shared';
import { prisma, prismaUnscoped } from '../db/prisma.js';
import { getRequestContext, requireSchoolId } from '../context/requestContext.js';
import { assertCanReadStudent } from './scope.service.js';
import { assertCatalogueAssets } from './question.service.js';
import { ApiError } from '../lib/apiError.js';
import { slugCode, uniqueCode } from '../lib/code.js';
import { writeAuditLog } from './audit.service.js';
import { compressPdf, inBackground } from '../lib/compress.js';
import { logger } from '../lib/logger.js';
import { storage } from '../lib/storage.js';

/**
 * Books, and which school has which.
 *
 * Publication-owned like the rest of the catalogue, so everything here reads
 * through `prismaUnscoped` on purpose and the routes above it are gated to
 * PUBLICATION_ADMIN — except `booksForSchool`, which is what a school's own app
 * asks and is therefore scoped by the caller's school.
 */

const bookInclude = {
  classLevel: { select: { id: true, name: true } },
  subject: { select: { id: true, name: true } },
  pdf: { select: { originalName: true, sizeBytes: true, createdAt: true } },
  _count: { select: { activities: true, schools: true } },
} satisfies Prisma.BookInclude;

type BookRow = Prisma.BookGetPayload<{ include: typeof bookInclude }>;

/** The link as pasted, plus the id a player actually needs. */
function toAnimation(url: string | null) {
  if (!url) return null;
  const videoId = youTubeVideoId(url);
  return videoId ? { videoId, url } : null;
}

function toSummary(row: BookRow, enabledSchools: number): BookSummary {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    subject: row.subject,
    classLevel: row.classLevel,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    coverUrl: row.coverFileId ? `/api/v1/catalogue/assets/${row.coverFileId}` : null,
    pdf: row.pdf
      ? {
          fileName: row.pdf.originalName,
          sizeBytes: row.pdf.sizeBytes,
          originalSizeBytes: row.pdfOriginalSizeBytes,
          uploadedAt: row.pdf.createdAt.toISOString(),
        }
      : null,
    activityCount: row._count.activities,
    schoolCount: enabledSchools,
  };
}

export async function listBooks(classLevelId?: string): Promise<BookSummary[]> {
  const rows = await prismaUnscoped.book.findMany({
    where: classLevelId ? { classLevelId } : {},
    include: bookInclude,
    orderBy: [{ classLevel: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
  });

  // Schools with it switched *on*, which is the number that means something —
  // `_count.schools` counts the rows including the disabled ones.
  const enabled = await prismaUnscoped.schoolBook.groupBy({
    by: ['bookId'],
    where: { enabled: true, bookId: { in: rows.map((r) => r.id) } },
    _count: { _all: true },
  });
  const enabledFor = new Map(enabled.map((row) => [row.bookId, row._count._all]));

  return rows.map((row) => toSummary(row, enabledFor.get(row.id) ?? 0));
}

export async function createBook(
  input: CreateBookInput,
  actorUserId: string,
): Promise<BookSummary> {
  // The same rule as question artwork: a cover is served to every school that
  // bought the book, so a school's own file — a child's photograph, a parent's
  // homework — must never become one.
  await assertCatalogueAssets([input.coverFileId]);

  const level = await prismaUnscoped.classLevel.findUnique({
    where: { id: input.classLevelId },
    select: { id: true, code: true },
  });
  if (!level) throw ApiError.badRequest('Choose a standard that exists');

  /**
   * NUR_GRAMMAR, without anybody having to think of it.
   *
   * Two books called "English" is not a mistake — one is Nursery's and one is
   * Junior KG's — and the standard in the stem keeps those apart on its own.
   */
  const code =
    input.code ??
    (await uniqueCode(
      slugCode(level.code, input.name),
      async (candidate) => (await prismaUnscoped.book.count({ where: { code: candidate } })) > 0,
    ));

  const clash = await prismaUnscoped.book.findUnique({
    where: { code },
    select: { id: true },
  });
  if (clash) throw ApiError.conflict(`A book with the code ${code} already exists`);

  const last = await prismaUnscoped.book.findFirst({
    where: { classLevelId: input.classLevelId },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  });

  const row = await prismaUnscoped.book.create({
    data: {
      code,
      name: input.name,
      subjectId: input.subjectId ?? null,
      classLevelId: input.classLevelId,
      sortOrder: input.sortOrder ?? (last?.sortOrder ?? 0) + 1,
      coverFileId: input.coverFileId ?? null,
      isActive: input.isActive ?? true,
    },
    include: bookInclude,
  });

  /**
   * Every existing school gets a row, switched **off**.
   *
   * A book appearing by itself at a school that did not buy it is the failure
   * that matters here — the Super Admin turning one on is a deliberate act, and
   * a silent one is a support call about content a school is not paying for.
   */
  const schools = await prismaUnscoped.school.findMany({ select: { id: true } });
  if (schools.length > 0) {
    await prismaUnscoped.schoolBook.createMany({
      data: schools.map((school) => ({ schoolId: school.id, bookId: row.id, enabled: false })),
      skipDuplicates: true,
    });
  }

  await writeAuditLog({
    action: 'BOOK_CREATED',
    entity: 'Book',
    entityId: row.id,
    schoolId: null,
    actorUserId,
    after: { code: row.code, name: row.name },
  });

  return toSummary(row, 0);
}

export async function updateBook(
  id: string,
  input: UpdateBookInput,
  actorUserId: string,
): Promise<BookSummary> {
  const existing = await prismaUnscoped.book.findUnique({ where: { id }, select: { name: true } });
  if (!existing) throw ApiError.notFound('Book not found');

  await assertCatalogueAssets([input.coverFileId]);

  await prismaUnscoped.book.update({
    where: { id },
    data: {
      name: input.name,
      subjectId: input.subjectId,
      classLevelId: input.classLevelId,
      sortOrder: input.sortOrder,
      coverFileId: input.coverFileId,
      isActive: input.isActive,
    },
  });

  await writeAuditLog({
    action: 'BOOK_UPDATED',
    entity: 'Book',
    entityId: id,
    schoolId: null,
    actorUserId,
    before: { name: existing.name },
    after: { fields: Object.keys(input) },
  });

  const rows = await listBooks();
  return rows.find((row) => row.id === id)!;
}

/* -------------------------------------------------------------------------- */
/* Entitlement                                                                */
/* -------------------------------------------------------------------------- */

/** Every book, with whether this school has it — the Super Admin's toggle list. */
export async function booksForSchoolAdmin(schoolId: string): Promise<SchoolBookRow[]> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });
  if (!school) throw ApiError.notFound('School not found');

  const [books, entitlements] = await Promise.all([
    prismaUnscoped.book.findMany({
      where: { isActive: true },
      include: {
        classLevel: { select: { id: true, name: true } },
        _count: { select: { activities: true } },
      },
      orderBy: [{ classLevel: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    }),
    prismaUnscoped.schoolBook.findMany({
      where: { schoolId },
      select: { bookId: true, enabled: true },
    }),
  ]);

  const enabledFor = new Map(entitlements.map((row) => [row.bookId, row.enabled]));

  return books.map((book) => ({
    bookId: book.id,
    name: book.name,
    code: book.code,
    classLevel: book.classLevel,
    enabled: enabledFor.get(book.id) ?? false,
    // Turning on a book with nothing in it gives a family an empty shelf, so
    // the screen can say so before it happens.
    hasContent: book._count.activities > 0,
  }));
}

export async function setSchoolBooks(
  schoolId: string,
  input: SetSchoolBooksInput,
  actorUserId: string,
): Promise<SchoolBookRow[]> {
  const school = await prismaUnscoped.school.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });
  if (!school) throw ApiError.notFound('School not found');

  const bookIds = input.books.map((row) => row.bookId);
  const known = await prismaUnscoped.book.findMany({
    where: { id: { in: bookIds } },
    select: { id: true },
  });
  if (known.length !== new Set(bookIds).size) {
    throw ApiError.badRequest('One of those books does not exist');
  }

  for (const row of input.books) {
    await prismaUnscoped.schoolBook.upsert({
      where: { schoolId_bookId: { schoolId, bookId: row.bookId } },
      create: { schoolId, bookId: row.bookId, enabled: row.enabled },
      update: { enabled: row.enabled },
    });
  }

  await writeAuditLog({
    action: 'SCHOOL_BOOKS_CHANGED',
    entity: 'School',
    entityId: schoolId,
    schoolId,
    actorUserId,
    after: { enabled: input.books.filter((b) => b.enabled).length, of: input.books.length },
  });

  return booksForSchoolAdmin(schoolId);
}

/**
 * The books this school actually has, for its own users.
 *
 * Scoped by the caller's school rather than taking one as an argument: a
 * teacher asking "what can my class play" must not be able to ask on behalf of
 * a school they do not belong to.
 */
export async function booksForMySchool(): Promise<BookSummary[]> {
  const context = getRequestContext();
  if (!context) throw ApiError.unauthenticated();
  const schoolId = requireSchoolId();

  const entitlements = await prismaUnscoped.schoolBook.findMany({
    where: { schoolId, enabled: true },
    select: { bookId: true },
  });
  if (entitlements.length === 0) return [];

  const rows = await prismaUnscoped.book.findMany({
    where: { id: { in: entitlements.map((row) => row.bookId) }, isActive: true },
    include: bookInclude,
    orderBy: [{ classLevel: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
  });

  return rows.map((row) => toSummary(row, 0));
}

/** True when this school may open that book. Used before serving its content. */
export async function schoolHasBook(bookId: string): Promise<boolean> {
  const schoolId = requireSchoolId();
  const row = await prismaUnscoped.schoolBook.findUnique({
    where: { schoolId_bookId: { schoolId, bookId } },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

/** Called when a school is created, so the toggle list is not empty. */
export async function seedEntitlementsForSchool(
  tx: Prisma.TransactionClient,
  schoolId: string,
): Promise<void> {
  const books = await tx.book.findMany({ select: { id: true } });
  if (books.length === 0) return;

  await tx.schoolBook.createMany({
    // Enabled for a brand new school: the Super Admin has just sold them
    // something, and an empty shelf on day one is the worse first impression.
    // Turning a book off afterwards is the deliberate act.
    data: books.map((book) => ({ schoolId, bookId: book.id, enabled: true })),
    skipDuplicates: true,
  });
}

/* -------------------------------------------------------------------------- */
/* A child's books and films                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The standard a child is in, by way of the class they sit in this year.
 *
 * Null when they have no active enrolment — a child mid-admission, or one whose
 * year has ended. Their shelf then falls back to everything the school has
 * rather than nothing, because an empty shelf reads as a broken app while a
 * slightly long one only reads as a long one.
 */
async function classLevelOf(studentId: string): Promise<string | null> {
  const enrolment = await prisma.studentEnrolment.findFirst({
    where: { studentId, status: 'ACTIVE' },
    orderBy: { enrolledOn: 'desc' },
    select: { classroom: { select: { classLevelId: true } } },
  });

  return enrolment?.classroom.classLevelId ?? null;
}

/**
 * The subjects on a child's shelf: only those with a book this child can open,
 * in the publisher's order, with "More books" last for anything unfiled.
 *
 * Built from the child's own books rather than the subject list, so a subject
 * the school has not bought — or that has nothing for this child's year — never
 * appears as an empty tile.
 */
export async function subjectsForChild(studentId: string): Promise<SubjectForChild[]> {
  const books = await booksForChild(studentId);
  if (books.length === 0) return [];

  const films = await prismaUnscoped.chapter.groupBy({
    by: ['bookId'],
    where: {
      bookId: { in: books.map((book) => book.id) },
      isActive: true,
      OR: [{ animationUrl: { not: null } }, { animation3dUrl: { not: null } }],
    },
    _count: { _all: true },
  });
  const filmsIn = new Map(films.map((row) => [row.bookId, row._count._all]));

  const contents = await prismaUnscoped.chapter.groupBy({
    by: ['bookId'],
    where: { bookId: { in: books.map((book) => book.id) }, isActive: true },
    _count: { _all: true },
  });
  const chaptersIn = new Map(contents.map((row) => [row.bookId, row._count._all]));

  const subjects = await prismaUnscoped.bookSubject.findMany({
    where: { id: { in: books.flatMap((book) => (book.subject ? [book.subject.id] : [])) } },
    select: { id: true, sortOrder: true, pictureFileId: true },
  });
  const order = new Map(subjects.map((subject) => [subject.id, subject.sortOrder]));
  const pictures = new Map(subjects.map((subject) => [subject.id, subject.pictureFileId]));
  const pictureOf = (subjectId: string | undefined): string | null => {
    const fileId = subjectId ? pictures.get(subjectId) : null;
    return fileId ? `/api/v1/catalogue/assets/${fileId}` : null;
  };

  const groups = new Map<string, SubjectForChild>();
  for (const book of books) {
    const key = book.subject?.id ?? 'none';
    const group = groups.get(key) ?? {
      id: book.subject?.id ?? null,
      name: book.subject?.name ?? 'More books',
      icon: book.subject?.icon ?? 'book',
      pictureUrl: pictureOf(book.subject?.id),
      bookCount: 0,
      chapterCount: 0,
      filmCount: 0,
      filmsToWatch: 0,
    };
    // A subject with no picture of its own wears its first book's cover —
    // publishers upload a cover on the book, and the tile showed only an icon.
    group.pictureUrl ??= book.coverUrl;
    group.bookCount += 1;
    group.chapterCount += chaptersIn.get(book.id) ?? 0;
    group.filmCount += filmsIn.get(book.id) ?? 0;
    group.filmsToWatch += book.filmsToWatch;
    groups.set(key, group);
  }

  // One book filed under no subject is shown as itself — "Rhymes Book" — not
  // as "More books", which only makes sense for several.
  const unfiled = groups.get('none');
  if (unfiled && unfiled.bookCount === 1) {
    unfiled.name = books.find((book) => !book.subject)?.name ?? unfiled.name;
  }

  return [...groups.values()].sort((a, b) => {
    // Unfiled books last; everything else in the publisher's order.
    if (a.id === null) return 1;
    if (b.id === null) return -1;
    return (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999);
  });
}

/**
 * The books a child can open, optionally only those under one subject.
 *
 * `subjectId` of `'none'` is the "More books" group: books nobody has filed
 * under a subject yet. Kept reachable on purpose — a book must not vanish from
 * a child's shelf because a dropdown in the admin panel was left empty.
 */
export async function booksForChild(
  studentId: string,
  subjectId?: string,
): Promise<BookForChild[]> {
  await assertCanReadStudent(studentId);
  const schoolId = requireSchoolId();

  const [entitlements, classLevelId] = await Promise.all([
    prismaUnscoped.schoolBook.findMany({
      where: { schoolId, enabled: true },
      select: { bookId: true },
    }),
    classLevelOf(studentId),
  ]);
  if (entitlements.length === 0) return [];

  const [books, watched] = await Promise.all([
    prismaUnscoped.book.findMany({
      where: {
        id: { in: entitlements.map((row) => row.bookId) },
        isActive: true,
        // A school buys a book for the whole school, but a child is only in one
        // year of it. Without this a Nursery child's shelf carries the Junior KG
        // workbook — work they have not been taught — next to their own.
        ...(classLevelId ? { classLevelId } : {}),
        ...(subjectId === 'none' ? { subjectId: null } : subjectId ? { subjectId } : {}),
      },
      include: {
        classLevel: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true, icon: true } },
        pdf: { select: { id: true, sizeBytes: true } },
      },
      orderBy: [{ classLevel: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    }),
    prismaUnscoped.chapterAnimationView.findMany({
      where: { studentId },
      select: { chapterId: true },
    }),
  ]);

  const seen = new Set(watched.map((row) => row.chapterId));

  /**
   * The films inside each book, so the shelf can say a book has one waiting.
   *
   * The badge is about the book — "there is something to watch in here" — while
   * the watching itself happens per chapter, once the child is inside.
   */
  const chapters = await prismaUnscoped.chapter.findMany({
    where: {
      bookId: { in: books.map((book) => book.id) },
      isActive: true,
      // Either film counts: a chapter published only in 3D still has one.
      OR: [{ animationUrl: { not: null } }, { animation3dUrl: { not: null } }],
    },
    select: { id: true, bookId: true },
  });

  const filmsByBook = new Map<string, string[]>();
  for (const chapter of chapters) {
    filmsByBook.set(chapter.bookId, [...(filmsByBook.get(chapter.bookId) ?? []), chapter.id]);
  }

  /**
   * How many activities each book holds, so a book with no PDF yet still opens
   * onto them rather than reading "Soon". Its own pages only — the ones filed
   * in every book would make every book look full — and only pages with
   * something written on them. Tracing is a module of its own.
   */
  const pages = await prismaUnscoped.activityBook.groupBy({
    by: ['bookId'],
    where: {
      bookId: { in: books.map((book) => book.id) },
      activity: {
        isActive: true,
        type: { not: 'TRACING' },
        OR: [{ questions: { some: { isActive: true } } }, { contentJson: { not: Prisma.DbNull } }],
      },
    },
    _count: { _all: true },
  });
  const pagesByBook = new Map(pages.map((row) => [row.bookId, row._count._all]));

  return books.map((book) => {
    const films = filmsByBook.get(book.id) ?? [];
    return {
      id: book.id,
      name: book.name,
      subject: book.subject
        ? { ...book.subject, icon: book.subject.icon as BookSubjectIcon }
        : null,
      classLevel: book.classLevel,
      coverUrl: book.coverFileId ? `/api/v1/catalogue/assets/${book.coverFileId}` : null,
      pdf: book.pdf
        ? {
            url: `/api/v1/catalogue/children/${studentId}/books/${book.id}/pdf`,
            sizeBytes: book.pdf.sizeBytes,
            version: book.pdf.id,
          }
        : null,
      /** How many films inside are still to watch. Zero means nothing waiting. */
      filmsToWatch: films.filter((id) => !seen.has(id)).length,
      activityCount: pagesByBook.get(book.id) ?? 0,
      isUnlocked: true,
    };
  });
}

/**
 * A subject's films for one child, book by book.
 *
 * The books are the child's own shelf under that subject, in its order, and
 * each book's films in the book's running order — which makes the list the
 * order the player steps through, across books, without being told.
 */
export async function filmsForChild(
  studentId: string,
  subjectId?: string,
): Promise<FilmBookForChild[]> {
  const books = await booksForChild(studentId, subjectId);
  if (books.length === 0) return [];

  const [chapters, watched] = await Promise.all([
    prismaUnscoped.chapter.findMany({
      where: {
        bookId: { in: books.map((book) => book.id) },
        isActive: true,
        OR: [{ animationUrl: { not: null } }, { animation3dUrl: { not: null } }],
      },
      select: chapterForChildSelect,
      orderBy: { sortOrder: 'asc' },
    }),
    prismaUnscoped.chapterAnimationView.findMany({
      where: { studentId },
      select: { chapterId: true },
    }),
  ]);
  const seen = new Set(watched.map((row) => row.chapterId));

  return books.flatMap((book) => {
    const films = chapters
      .filter((chapter) => chapter.bookId === book.id)
      .map((chapter) => toChapterForChild(chapter, seen, studentId))
      // A link that is not a YouTube video is not a film the app can play.
      .filter((chapter) => chapter.animation !== null);
    return films.length > 0
      ? [{ id: book.id, name: book.name, coverUrl: book.coverUrl, films }]
      : [];
  });
}

/**
 * A subject's chapters for one child — what Learning opens a subject onto.
 *
 * Every chapter of the child's book under that subject, filmed or not, in
 * running order: each is a video, activities and pages to read, and a chapter
 * with only some of those is still a chapter. Books with no chapters yet are
 * left out rather than shown empty.
 */
export async function subjectChaptersForChild(
  studentId: string,
  subjectId?: string,
): Promise<ChapterBookForChild[]> {
  const books = await booksForChild(studentId, subjectId);
  if (books.length === 0) return [];

  const [chapters, watched] = await Promise.all([
    prismaUnscoped.chapter.findMany({
      where: { bookId: { in: books.map((book) => book.id) }, isActive: true },
      select: chapterForChildSelect,
      orderBy: { sortOrder: 'asc' },
    }),
    prismaUnscoped.chapterAnimationView.findMany({
      where: { studentId },
      select: { chapterId: true },
    }),
  ]);
  const seen = new Set(watched.map((row) => row.chapterId));

  return books.flatMap((book) => {
    const rows = chapters
      .filter((chapter) => chapter.bookId === book.id)
      .map((chapter) => toChapterForChild(chapter, seen, studentId));
    return rows.length > 0
      ? [{ id: book.id, name: book.name, coverUrl: book.coverUrl, chapters: rows }]
      : [];
  });
}

/**
 * A chapter's pages, for a child whose school has its book.
 *
 * The same shelf rules as the chapters list — the school bought the book, it
 * is active and for this child's year, and the chapter is switched on — so a
 * chapter's PDF can never be reached by id alone.
 */
export async function chapterPdfForChild(
  studentId: string,
  chapterId: string,
): Promise<{ storageKey: string; originalName: string; id: string }> {
  const chapter = await prismaUnscoped.chapter.findUnique({
    where: { id: chapterId },
    select: {
      bookId: true,
      isActive: true,
      pdf: { select: { id: true, storageKey: true, originalName: true, deletedAt: true } },
    },
  });
  if (!chapter?.isActive || !chapter.pdf || chapter.pdf.deletedAt) {
    throw ApiError.notFound('Chapter not found');
  }

  const books = await booksForChild(studentId);
  if (!books.some((book) => book.id === chapter.bookId)) {
    throw ApiError.notFound('Chapter not found');
  }

  return chapter.pdf;
}

/**
 * A book's PDF, for a child whose school has the book.
 *
 * The same shelf rules as the books list — the school bought it, it is active,
 * and it is for this child's year — so a PDF can never be reached by id alone
 * for a book the child would not see.
 */
export async function bookPdfForChild(
  studentId: string,
  bookId: string,
): Promise<{ storageKey: string; originalName: string; id: string }> {
  const books = await booksForChild(studentId);
  if (!books.some((book) => book.id === bookId && book.pdf !== null)) {
    throw ApiError.notFound('Book not found');
  }

  return bookPdfFile(bookId);
}

/** A book's PDF file, for the publisher's own screens. */
export async function bookPdfFile(
  bookId: string,
): Promise<{ storageKey: string; originalName: string; id: string }> {
  const book = await prismaUnscoped.book.findUnique({
    where: { id: bookId },
    select: {
      pdf: { select: { id: true, storageKey: true, originalName: true, deletedAt: true } },
    },
  });
  if (!book?.pdf || book.pdf.deletedAt) throw ApiError.notFound('This book has no PDF');

  return book.pdf;
}

/**
 * Puts a PDF on a book, or takes it off with `null`.
 *
 * The file it replaces is marked deleted rather than left lying about: it was
 * only ever reachable as this book's PDF, and an orphan nobody can see is just
 * disk.
 */
export async function setBookPdf(
  bookId: string,
  fileId: string | null,
  actorUserId: string,
): Promise<BookSummary> {
  const existing = await prismaUnscoped.book.findUnique({
    where: { id: bookId },
    select: { name: true, pdfFileId: true },
  });
  if (!existing) throw ApiError.notFound('Book not found');

  await prismaUnscoped.$transaction(async (tx) => {
    await tx.book.update({
      where: { id: bookId },
      data: { pdfFileId: fileId, pdfOriginalSizeBytes: null },
    });
    if (existing.pdfFileId && existing.pdfFileId !== fileId) {
      await tx.fileObject.update({
        where: { id: existing.pdfFileId },
        data: { deletedAt: new Date() },
      });
    }
  });

  await writeAuditLog({
    action: 'BOOK_UPDATED',
    entity: 'Book',
    entityId: bookId,
    schoolId: null,
    actorUserId,
    before: { name: existing.name, pdf: existing.pdfFileId !== null },
    after: { pdf: fileId !== null },
  });

  const rows = await listBooks();
  return rows.find((row) => row.id === bookId)!;
}

/**
 * Records that this child has watched a chapter's film.
 *
 * Idempotent: watched is watched, and a child who replays it has not watched it
 * twice. The upsert also means a flaky connection retrying the call cannot
 * produce two rows.
 */
export async function recordAnimationWatched(
  chapterId: string,
  studentId: string,
): Promise<{ isUnlocked: true }> {
  await assertCanReadStudent(studentId);
  const schoolId = requireSchoolId();

  const chapter = await prismaUnscoped.chapter.findUnique({
    where: { id: chapterId },
    select: { bookId: true },
  });
  if (!chapter) throw ApiError.notFound('Chapter not found');

  const entitled = await prismaUnscoped.schoolBook.findUnique({
    where: { schoolId_bookId: { schoolId, bookId: chapter.bookId } },
    select: { enabled: true },
  });
  // A school that does not have the book cannot record its children against it.
  if (entitled?.enabled !== true) throw ApiError.notFound('Chapter not found');

  await prismaUnscoped.chapterAnimationView.upsert({
    where: { studentId_chapterId: { studentId, chapterId } },
    create: { schoolId, studentId, chapterId },
    update: {},
  });

  return { isUnlocked: true };
}

/**
 * The chapters of one book, as the child sees them.
 *
 * Each carries its film and whether this child has watched it, which is what
 * the app needs to put the film above the pages it opens.
 */
export async function chaptersForChild(
  studentId: string,
  bookId: string,
): Promise<ChapterForChild[]> {
  await assertCanReadStudent(studentId);
  const schoolId = requireSchoolId();

  const entitled = await prismaUnscoped.schoolBook.findUnique({
    where: { schoolId_bookId: { schoolId, bookId } },
    select: { enabled: true },
  });
  // Not an error worth explaining: a book they were not given simply has
  // nothing in it for them.
  if (entitled?.enabled !== true) return [];

  const [chapters, watched] = await Promise.all([
    prismaUnscoped.chapter.findMany({
      where: { bookId, isActive: true },
      select: chapterForChildSelect,
      orderBy: { sortOrder: 'asc' },
    }),
    prismaUnscoped.chapterAnimationView.findMany({
      where: { studentId },
      select: { chapterId: true },
    }),
  ]);

  const seen = new Set(watched.map((row) => row.chapterId));

  return chapters.map((chapter) => toChapterForChild(chapter, seen, studentId));
}

/**
 * What makes a book's PDF smaller. An object so tests can put something in its
 * place that needs neither Ghostscript nor a minute.
 */
export const pdfCompressor = { compress: compressPdf };

/**
 * Makes a book's PDF smaller for phones, after the upload has been answered.
 *
 * A large book takes Ghostscript a minute or more, which is far too long to
 * hold the publisher's upload open for.
 */
export function compressBookPdfLater(bookId: string, fileId: string): void {
  inBackground(() => compressBookPdf(bookId, fileId));
}

/**
 * Swaps a book's PDF for a smaller copy of itself.
 *
 * Only when it is really smaller — a few percent is not worth a new version
 * that every phone downloads again — and only while that file is still the
 * book's PDF: one replaced while this ran keeps its replacement. The original
 * goes, like any PDF a book stops using; the publisher has it on their own
 * computer.
 */
export async function compressBookPdf(
  bookId: string,
  fileId: string,
  compress: (path: string) => Promise<Buffer | null> = pdfCompressor.compress,
): Promise<'replaced' | 'kept' | 'superseded'> {
  return compressStoredPdf(
    fileId,
    compress,
    async (smallerId, originalSize) =>
      (
        await prismaUnscoped.book.updateMany({
          where: { id: bookId, pdfFileId: fileId },
          data: { pdfFileId: smallerId, pdfOriginalSizeBytes: originalSize },
        })
      ).count > 0,
    { bookId },
  );
}

/** Makes a chapter's PDF smaller for phones, after the upload has been answered. */
export function compressChapterPdfLater(chapterId: string, fileId: string): void {
  inBackground(() => compressChapterPdf(chapterId, fileId));
}

/** A chapter's PDF swapped for a smaller copy, by the same rules as a book's. */
export async function compressChapterPdf(
  chapterId: string,
  fileId: string,
  compress: (path: string) => Promise<Buffer | null> = pdfCompressor.compress,
): Promise<'replaced' | 'kept' | 'superseded'> {
  return compressStoredPdf(
    fileId,
    compress,
    async (smallerId, originalSize) =>
      (
        await prismaUnscoped.chapter.updateMany({
          where: { id: chapterId, pdfFileId: fileId },
          data: { pdfFileId: smallerId, pdfOriginalSizeBytes: originalSize },
        })
      ).count > 0,
    { chapterId },
  );
}

/**
 * A stored PDF made smaller, and handed to [swap] to put in its place.
 *
 * [swap] answers false when the file is no longer the one in use — replaced
 * while this ran — and then the smaller copy is thrown away instead.
 */
async function compressStoredPdf(
  fileId: string,
  compress: (path: string) => Promise<Buffer | null>,
  swap: (smallerId: string, originalSize: number) => Promise<boolean>,
  context: Record<string, string>,
): Promise<'replaced' | 'kept' | 'superseded'> {
  const file = await prismaUnscoped.fileObject.findUnique({
    where: { id: fileId },
    select: { storageKey: true, originalName: true, sizeBytes: true, uploadedById: true },
  });
  if (!file) return 'superseded';

  const smaller = await compress(storage.locate(file.storageKey));
  if (!smaller || smaller.length > file.sizeBytes * 0.95) return 'kept';

  const stored = await storage.put({
    schoolId: null,
    originalName: file.originalName,
    bytes: smaller,
  });
  const record = await prismaUnscoped.fileObject.create({
    data: {
      schoolId: null,
      storageKey: stored.key,
      originalName: file.originalName,
      mimeType: 'application/pdf',
      sizeBytes: stored.sizeBytes,
      checksum: stored.checksum,
      uploadedById: file.uploadedById,
      visibility: 'PRIVATE',
    },
    select: { id: true },
  });

  const swapped = await swap(record.id, file.sizeBytes);
  const now = new Date();
  if (!swapped) {
    await prismaUnscoped.fileObject.update({ where: { id: record.id }, data: { deletedAt: now } });
    return 'superseded';
  }

  await prismaUnscoped.fileObject.update({ where: { id: fileId }, data: { deletedAt: now } });
  logger.info('Made a PDF smaller', {
    ...context,
    from: file.sizeBytes,
    to: stored.sizeBytes,
  });
  return 'replaced';
}

/** What the app is told about each chapter. */
const chapterForChildSelect = {
  id: true,
  bookId: true,
  name: true,
  number: true,
  animationUrl: true,
  animation3dUrl: true,
  coverFileId: true,
  pdf: { select: { id: true, sizeBytes: true, deletedAt: true } },
} satisfies Prisma.ChapterSelect;

/** A chapter row as the app reads it, given the chapters this child watched. */
function toChapterForChild(
  chapter: Prisma.ChapterGetPayload<{ select: typeof chapterForChildSelect }>,
  watched: Set<string>,
  studentId: string,
): ChapterForChild {
  const animation = toAnimation(chapter.animationUrl);
  const animation3d = toAnimation(chapter.animation3dUrl);
  return {
    id: chapter.id,
    name: chapter.name,
    number: chapter.number,
    // A chapter whose only film is the 3D one still has a film. The 2D slot
    // is filled from it rather than left empty, so the app never shows "no
    // film" for a chapter that has one.
    animation: animation ?? animation3d,
    animation3d: animation ? animation3d : null,
    coverUrl: chapter.coverFileId ? `/api/v1/catalogue/assets/${chapter.coverFileId}` : null,
    // Fetched through this child, so the school's entitlement is checked on
    // every read; the file's id is the version a phone keeps its copy under.
    pdf:
      chapter.pdf && !chapter.pdf.deletedAt
        ? {
            url: `/api/v1/catalogue/children/${studentId}/chapters/${chapter.id}/pdf`,
            sizeBytes: chapter.pdf.sizeBytes,
            version: chapter.pdf.id,
          }
        : null,
    isWatched: watched.has(chapter.id),
    isUnlocked: true,
  };
}
