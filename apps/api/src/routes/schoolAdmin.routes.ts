import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  schoolExportQuerySchema,
  addParentRoleSchema,
  addTeacherRoleSchema,
  addGalleryPhotosSchema,
  addGalleryVideoSchema,
  setGalleryCoverSchema,
  type SetGalleryCoverInput,
  connectGalleryDriveSchema,
  createGalleryEventSchema,
  moveGalleryToDriveSchema,
  updateGalleryEventSchema,
  setStudentPhotoSchema,
  attachDocumentSchema,
  createAcademicYearSchema,
  createClassroomSchema,
  createParentSchema,
  createStudentSchema,
  createSubjectSchema,
  createTeacherSchema,
  idParamSchema,
  idSchema,
  listStudentsQuerySchema,
  listUsersQuerySchema,
  updateClassroomSchema,
  updateAcademicYearSchema,
  issueIdCardsSchema,
  updateIdCardSchema,
  updateParentSchema,
  updateStudentSchema,
  updateSubjectSchema,
  listRegistrationsQuerySchema,
  setSchoolLogoSchema,
  setSignatureSchema,
  updateSchoolProfileSchema,
  approveRegistrationSchema,
  updateRegistrationSchema,
  rejectRegistrationSchema,
  addGuardianSchema,
  updateGuardianSchema,
  confirmDeleteSchema,
  setPasswordSchema,
  updateTeacherSchema,
  setOfficeModulesSchema,
} from '@poetree/shared';
import type {
  SchoolExportQuery,
  AddParentRoleInput,
  AddTeacherRoleInput,
  AddGalleryPhotosInput,
  AddGalleryVideoInput,
  ConnectGalleryDriveInput,
  MoveGalleryToDriveInput,
  CreateGalleryEventInput,
  UpdateGalleryEventInput,
  AttachDocumentInput,
  CreateAcademicYearInput,
  CreateClassroomInput,
  CreateParentInput,
  CreateStudentInput,
  CreateSubjectInput,
  CreateTeacherInput,
  ListStudentsQuery,
  ListUsersQuery,
  UpdateClassroomInput,
  UpdateAcademicYearInput,
  IssueIdCardsInput,
  UpdateIdCardInput,
  UpdateParentInput,
  UpdateStudentInput,
  UpdateRegistrationInput,
  AddGuardianInput,
  UpdateGuardianInput,
  ConfirmDeleteInput,
  UpdateSubjectInput,
  UpdateTeacherInput,
  SetOfficeModulesInput,
  ListRegistrationsQuery,
  SetSchoolLogoInput,
  SetSignatureInput,
  UpdateSchoolProfileInput,
  ApproveRegistrationInput,
  RejectRegistrationInput,
  SetPasswordInput,
} from '@poetree/shared';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { tenantContext } from '../middleware/tenantContext.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { requireRole } from '../middleware/requireRole.js';
import { body, params, query, validate } from '../middleware/validate.js';
import * as printAssets from '../services/printAssets.service.js';
import * as teacherService from '../services/teacher.service.js';
import * as parentService from '../services/parent.service.js';
import * as passwordService from '../services/password.service.js';
import * as registrationService from '../services/registration.service.js';
import * as galleryService from '../services/gallery.service.js';
import * as driveService from '../services/drive.service.js';
import * as schoolService from '../services/school.service.js';
import * as idCards from '../services/idCard.service.js';
import * as dashboard from '../services/dashboard.service.js';
import * as studentService from '../services/student.service.js';
import * as erase from '../services/erase.service.js';
import * as idCardIssues from '../services/idCardIssue.service.js';
import * as exportService from '../services/export.service.js';
import { exportLimiter } from '../middleware/exportLimiter.js';
import { writeAuditLogSafe } from '../services/audit.service.js';
import * as classroomService from '../services/classroom.service.js';
import * as subjectService from '../services/subject.service.js';
import * as documentService from '../services/studentDocument.service.js';

/**
 * School Admin surface. Every handler below runs inside the tenant context, so
 * no route accepts a schoolId — it comes from the token and nowhere else.
 */
export const schoolAdminRouter = Router();

// A group administrator working inside a branch is doing a school admin's job
// in it, with a token that names that one school like anybody else's.
schoolAdminRouter.use(requireRole('SCHOOL_ADMIN', 'ORG_ADMIN'));

const idOf = (req: Request) => params<{ id: string }>(req).id;

/* -------------------------------------------------------------------------- */
/* Dashboard                                                                  */
/* -------------------------------------------------------------------------- */

/** Everything on the school's front page, in one request. */
schoolAdminRouter.get(
  '/dashboard/overview',
  asyncHandler(async (_req, res) => {
    res.json(await dashboard.overview());
  }),
);

/** What is waiting on the office, for the counts beside the menu. */
schoolAdminRouter.get(
  '/dashboard/attention',
  asyncHandler(async (_req, res) => {
    res.json(await dashboard.attention());
  }),
);

/* -------------------------------------------------------------------------- */
/* Teachers                                                                   */
/* -------------------------------------------------------------------------- */

schoolAdminRouter.get(
  '/teachers',
  validate({ query: listUsersQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await teacherService.listTeachers(query<ListUsersQuery>(req)));
  }),
);

schoolAdminRouter.post(
  '/teachers',
  validate({ body: createTeacherSchema }),
  asyncHandler(async (req, res) => {
    const teacher = await teacherService.createTeacher(
      body<CreateTeacherInput>(req),
      req.auth!.userId,
    );
    res.status(201).json(teacher);
  }),
);

schoolAdminRouter.get(
  '/teachers/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await teacherService.getTeacher(idOf(req)));
  }),
);

/**
 * The office's modules a teacher may open, one switch each. Never open to a
 * teacher, whatever they hold: `/teachers` is on no switch.
 */
schoolAdminRouter.put(
  '/teachers/:id/office-modules',
  validate({ params: idParamSchema, body: setOfficeModulesSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await teacherService.setOfficeModules(
        idOf(req),
        body<SetOfficeModulesInput>(req).modules,
        req.auth!.userId,
      ),
    );
  }),
);

schoolAdminRouter.patch(
  '/teachers/:id',
  validate({ params: idParamSchema, body: updateTeacherSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await teacherService.updateTeacher(idOf(req), body<UpdateTeacherInput>(req), req.auth!.userId),
    );
  }),
);

/**
 * This school's records as an Excel file — students, teachers, parents or
 * classes, narrowed by the filters given, everything when there are none.
 *
 * The school is the one on the session, never a parameter: a filter naming a
 * class or year of another school simply matches nothing. Taking a copy of
 * children's and families' details away is `report:export`, and it is audited.
 */
schoolAdminRouter.get(
  '/exports',
  requirePermission('report:export'),
  exportLimiter,
  validate({ query: schoolExportQuerySchema }),
  asyncHandler(async (req, res) => {
    const filters = query<SchoolExportQuery>(req);
    const schoolId = requireSchoolId();
    let rows: number;
    try {
      rows = await exportService.exportForSchool(res, schoolId, filters);
    } catch (error) {
      // Part-way through, the download has already been ended and logged.
      if (res.headersSent) return;
      throw error;
    }
    writeAuditLogSafe({
      action: 'DATA_EXPORTED',
      entity: 'Export',
      entityId: filters.type,
      schoolId,
      actorUserId: req.auth!.userId,
      ipAddress: req.ip ?? null,
      metadata: { export: filters.type, filters, rows },
    });
  }),
);

/**
 * Takes a teacher off the school. Nothing is erased — see removeTeacher — and
 * someone who is also a parent here stays one. Answers with the teacher as
 * they now are, removed.
 */
schoolAdminRouter.delete(
  '/teachers/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await teacherService.removeTeacher(idOf(req), req.auth!.userId));
  }),
);


/** A parent here who comes to teach, on the account they already have. */
schoolAdminRouter.post(
  '/teachers/:id/from-account',
  validate({ params: idParamSchema, body: addTeacherRoleSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(
        await teacherService.addTeacherRole(
          idOf(req),
          body<AddTeacherRoleInput>(req),
          req.auth!.userId,
        ),
      );
  }),
);

/**
 * Issues a temporary password for a teacher who cannot get in.
 *
 * The office does this while the person is standing there; the reply carries
 * the password once and it is stored nowhere in the clear.
 */
schoolAdminRouter.post(
  '/teachers/:id/reset-password',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await passwordService.resetPassword(idOf(req), req.auth!.userId));
  }),
);

/**
 * Sets a teacher's password to one the office chose.
 *
 * The password is what the office typed and it stays that way — nothing forces
 * a change at the next sign-in. See `setPassword` for what that costs.
 */
schoolAdminRouter.post(
  '/teachers/:id/change-password',
  validate({ params: idParamSchema, body: setPasswordSchema }),
  asyncHandler(async (req, res) => {
    const { newPassword } = body<SetPasswordInput>(req);
    res.json(await passwordService.setPassword(idOf(req), newPassword, req.auth!.userId));
  }),
);

/* -------------------------------------------------------------------------- */
/* Parents                                                                    */
/* -------------------------------------------------------------------------- */

schoolAdminRouter.get(
  '/parents',
  validate({ query: listUsersQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await parentService.listParents(query<ListUsersQuery>(req)));
  }),
);

schoolAdminRouter.post(
  '/parents',
  validate({ body: createParentSchema }),
  asyncHandler(async (req, res) => {
    const parent = await parentService.createParent(body<CreateParentInput>(req), req.auth!.userId);
    res.status(201).json(parent);
  }),
);

schoolAdminRouter.get(
  '/parents/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await parentService.getParent(idOf(req)));
  }),
);

schoolAdminRouter.patch(
  '/parents/:id',
  validate({ params: idParamSchema, body: updateParentSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await parentService.updateParent(idOf(req), body<UpdateParentInput>(req), req.auth!.userId),
    );
  }),
);

/**
 * Takes a parent off the school. Their children are not touched; someone who
 * also teaches here stays a teacher.
 */
schoolAdminRouter.delete(
  '/parents/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await parentService.removeParent(idOf(req), req.auth!.userId));
  }),
);


/** A teacher here whose own child joins, on the account they already have. */
schoolAdminRouter.post(
  '/parents/:id/from-account',
  validate({ params: idParamSchema, body: addParentRoleSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(
        await parentService.addParentRole(
          idOf(req),
          body<AddParentRoleInput>(req),
          req.auth!.userId,
        ),
      );
  }),
);

/** The same for a family, which is where nearly all of these will come from. */
/** The same for a parent, and deliberately the same rules. */
schoolAdminRouter.post(
  '/parents/:id/change-password',
  validate({ params: idParamSchema, body: setPasswordSchema }),
  asyncHandler(async (req, res) => {
    const { newPassword } = body<SetPasswordInput>(req);
    res.json(await passwordService.setPassword(idOf(req), newPassword, req.auth!.userId));
  }),
);

schoolAdminRouter.post(
  '/parents/:id/reset-password',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await passwordService.resetPassword(idOf(req), req.auth!.userId));
  }),
);

/* -------------------------------------------------------------------------- */
/* Students                                                                   */
/* -------------------------------------------------------------------------- */

schoolAdminRouter.get(
  '/students',
  validate({ query: listStudentsQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await studentService.listStudents(query<ListStudentsQuery>(req)));
  }),
);

schoolAdminRouter.post(
  '/students',
  validate({ body: createStudentSchema }),
  asyncHandler(async (req, res) => {
    const student = await studentService.createStudent(
      body<CreateStudentInput>(req),
      req.auth!.userId,
    );
    res.status(201).json(student);
  }),
);

/** How the school numbers children, and what leaving the number blank issues. */
schoolAdminRouter.get(
  '/students/next-admission-no',
  asyncHandler(async (_req, res) => {
    res.json(await studentService.nextAdmissionNo());
  }),
);

schoolAdminRouter.get(
  '/students/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await studentService.getStudent(idOf(req)));
  }),
);

schoolAdminRouter.patch(
  '/students/:id',
  validate({ params: idParamSchema, body: updateStudentSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await studentService.updateStudent(idOf(req), body<UpdateStudentInput>(req), req.auth!.userId),
    );
  }),
);

/**
 * A child's parents, managed from the child: link one the school has or a new
 * one, change how they stand to the child, or unlink them — never the last.
 */
const guardianParamSchema = z.object({ id: idSchema, parentProfileId: idSchema });

schoolAdminRouter.post(
  '/students/:id/guardians',
  validate({ params: idParamSchema, body: addGuardianSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(
        await studentService.addGuardian(idOf(req), body<AddGuardianInput>(req), req.auth!.userId),
      );
  }),
);

schoolAdminRouter.patch(
  '/students/:id/guardians/:parentProfileId',
  validate({ params: guardianParamSchema, body: updateGuardianSchema }),
  asyncHandler(async (req, res) => {
    const { id, parentProfileId } = params<{ id: string; parentProfileId: string }>(req);
    res.json(
      await studentService.updateGuardian(
        id,
        parentProfileId,
        body<UpdateGuardianInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

schoolAdminRouter.delete(
  '/students/:id/guardians/:parentProfileId',
  validate({ params: guardianParamSchema }),
  asyncHandler(async (req, res) => {
    const { id, parentProfileId } = params<{ id: string; parentProfileId: string }>(req);
    res.json(await studentService.removeGuardian(id, parentProfileId, req.auth!.userId));
  }),
);

/** Everything recorded about a child's record: who changed what, and when. */
schoolAdminRouter.get(
  '/students/:id/history',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await studentService.studentHistory(idOf(req)));
  }),
);

/**
 * Removes a child from the school's records: withdrawn and hidden, with every
 * attendance mark, fee and report card kept. Restorable.
 */
schoolAdminRouter.delete(
  '/students/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await studentService.removeStudent(idOf(req), req.auth!.userId));
  }),
);

schoolAdminRouter.post(
  '/students/:id/restore',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await studentService.restoreStudent(idOf(req), req.auth!.userId));
  }),
);

/* -------------------------------------------------------------------------- */
/* Student documents                                                          */
/* -------------------------------------------------------------------------- */

const documentIdParamSchema = z.object({ id: idSchema, documentId: idSchema });

schoolAdminRouter.get(
  '/students/:id/documents',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json({ documents: await documentService.listDocuments(idOf(req)) });
  }),
);

schoolAdminRouter.post(
  '/students/:id/documents',
  validate({ params: idParamSchema, body: attachDocumentSchema }),
  asyncHandler(async (req, res) => {
    const document = await documentService.attachDocument(
      idOf(req),
      body<AttachDocumentInput>(req),
      req.auth!.userId,
    );
    res.status(201).json(document);
  }),
);

schoolAdminRouter.delete(
  '/students/:id/documents/:documentId',
  validate({ params: documentIdParamSchema }),
  asyncHandler(async (req, res) => {
    const { id, documentId } = params<{ id: string; documentId: string }>(req);
    await documentService.removeDocument(id, documentId, req.auth!.userId);
    res.status(204).send();
  }),
);

/** The child's photograph. Null takes it away again. */
schoolAdminRouter.put(
  '/students/:id/photo',
  validate({ params: idParamSchema, body: setStudentPhotoSchema }),
  asyncHandler(async (req, res) => {
    const { fileId } = body<{ fileId: string | null }>(req);
    res.json(await studentService.setStudentPhoto(idOf(req), fileId, req.auth!.userId));
  }),
);

/* -------------------------------------------------------------------------- */
/* Academic years, class levels and classrooms                                */
/* -------------------------------------------------------------------------- */

schoolAdminRouter.get(
  '/class-levels',
  asyncHandler(async (_req, res) => {
    res.json(await classroomService.listClassLevels());
  }),
);

/**
 * Activity areas for the timetable and homework.
 *
 * The school's own, plus publication defaults which carry a NULL schoolId and
 * so are invisible to the scoped client. Every school inherits the defaults
 * without owning a copy.
 */
schoolAdminRouter.get(
  '/subjects',
  asyncHandler(async (_req, res) => {
    res.json(await subjectService.listSubjects());
  }),
);

schoolAdminRouter.post(
  '/subjects',
  validate({ body: createSubjectSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(await subjectService.createSubject(body<CreateSubjectInput>(req), req.auth!.userId));
  }),
);

schoolAdminRouter.patch(
  '/subjects/:id',
  validate({ params: idParamSchema, body: updateSubjectSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await subjectService.updateSubject(
        params<{ id: string }>(req).id,
        body<UpdateSubjectInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

/** Retired, never deleted: a delete would empty every period it was on. */
schoolAdminRouter.post(
  '/subjects/:id/retire',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await subjectService.retireSubject(params<{ id: string }>(req).id, req.auth!.userId);
    res.status(204).end();
  }),
);

schoolAdminRouter.get(
  '/academic-years',
  asyncHandler(async (_req, res) => {
    res.json(await classroomService.listAcademicYears());
  }),
);

schoolAdminRouter.post(
  '/academic-years',
  validate({ body: createAcademicYearSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(await classroomService.createAcademicYear(body<CreateAcademicYearInput>(req)));
  }),
);

schoolAdminRouter.get(
  '/classrooms',
  asyncHandler(async (req, res) => {
    const academicYearId =
      typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined;
    res.json(await classroomService.listClassrooms(academicYearId));
  }),
);

schoolAdminRouter.post(
  '/classrooms',
  validate({ body: createClassroomSchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await classroomService.createClassroom(body<CreateClassroomInput>(req)));
  }),
);

schoolAdminRouter.get(
  '/classrooms/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await classroomService.getClassroom(idOf(req)));
  }),
);

schoolAdminRouter.patch(
  '/classrooms/:id',
  validate({ params: idParamSchema, body: updateClassroomSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await classroomService.updateClassroom(
        idOf(req),
        body<UpdateClassroomInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

schoolAdminRouter.patch(
  '/academic-years/:id',
  validate({ params: idParamSchema, body: updateAcademicYearSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await classroomService.updateAcademicYear(
        idOf(req),
        body<UpdateAcademicYearInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

/** Only one year is current; this one becomes it. */
schoolAdminRouter.post(
  '/academic-years/:id/current',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await classroomService.setCurrentAcademicYear(idOf(req), req.auth!.userId));
  }),
);

/** An unused year, with its holidays. A year in use is refused. */
schoolAdminRouter.delete(
  '/academic-years/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await classroomService.deleteAcademicYear(idOf(req), req.auth!.userId);
    res.status(204).end();
  }),
);

/* -------------------------------------------------------------------------- */
/* Parent registrations — families asking to be let in                        */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* Gallery                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The school's photographs, by event.
 *
 * `notice:manage` rather than a new permission: putting photos in front of
 * families is the same act as putting a notice in front of them — the office
 * deciding what the school says to parents, and to which classes.
 */
schoolAdminRouter.get(
  '/gallery/events',
  requirePermission('notice:manage'),
  asyncHandler(async (_req, res) => {
    res.json(await galleryService.listEvents());
  }),
);

schoolAdminRouter.post(
  '/gallery/events',
  requirePermission('notice:manage'),
  validate({ body: createGalleryEventSchema }),
  asyncHandler(async (req, res) => {
    const event = await galleryService.createEvent(
      body<CreateGalleryEventInput>(req),
      req.auth!.userId,
    );
    res.status(201).json(event);
  }),
);

schoolAdminRouter.get(
  '/gallery/events/:id',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await galleryService.getEvent(idOf(req)));
  }),
);

schoolAdminRouter.patch(
  '/gallery/events/:id',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema, body: updateGalleryEventSchema }),
  asyncHandler(async (req, res) => {
    res.json(await galleryService.updateEvent(idOf(req), body<UpdateGalleryEventInput>(req)));
  }),
);

schoolAdminRouter.delete(
  '/gallery/events/:id',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await galleryService.deleteEvent(idOf(req), req.auth!.userId);
    res.status(204).send();
  }),
);

/** Files already uploaded through POST /files, added to the event. */
schoolAdminRouter.post(
  '/gallery/events/:id/photos',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema, body: addGalleryPhotosSchema }),
  asyncHandler(async (req, res) => {
    res.json(await galleryService.addPhotos(idOf(req), body<AddGalleryPhotosInput>(req)));
  }),
);

schoolAdminRouter.delete(
  '/gallery/photos/:id',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await galleryService.removePhoto(idOf(req));
    res.status(204).send();
  }),
);

/**
 * One photo, already shrunk by the portal, and the small copy it made for
 * grids — straight into the event, and into the school's Google Drive when it
 * has connected one.
 *
 * Capped a little above the 1 MB a photo may be, so an oversized one gets the
 * service's plain answer rather than the upload library's.
 */
const galleryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 2 },
}).fields([
  { name: 'photo', maxCount: 1 },
  { name: 'thumb', maxCount: 1 },
]);

function receiveGalleryPhoto(req: Request, res: Response, next: NextFunction): void {
  galleryUpload(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      next(
        ApiError.badRequest(
          error.code === 'LIMIT_FILE_SIZE'
            ? 'That photo is larger than 1 MB. Upload it through the portal, which shrinks it first.'
            : 'Send one photo, and its small copy, at a time',
        ),
      );
      return;
    }
    next(error);
  });
}

schoolAdminRouter.post(
  '/gallery/events/:id/photos/upload',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema }),
  receiveGalleryPhoto,
  // Multer finishes outside the request's async context; see file.routes.ts.
  tenantContext,
  asyncHandler(async (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[] | undefined> | undefined;
    const photo = files?.photo?.[0];
    if (!photo) throw ApiError.badRequest('No photo was sent');

    const created = await galleryService.uploadPhoto(
      idOf(req),
      { name: photo.originalname, bytes: photo.buffer, thumb: files?.thumb?.[0]?.buffer ?? null },
      req.auth!.userId,
    );
    res.status(201).json(created);
  }),
);

/** The cover: one of the event's photos, or null for the first photo. */
schoolAdminRouter.put(
  '/gallery/events/:id/cover',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema, body: setGalleryCoverSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await galleryService.setCover(idOf(req), body<SetGalleryCoverInput>(req).photoId),
    );
  }),
);

/** A picture uploaded only as the cover, the same way a photo is. */
schoolAdminRouter.post(
  '/gallery/events/:id/cover/upload',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema }),
  receiveGalleryPhoto,
  // Multer finishes outside the request's async context; see file.routes.ts.
  tenantContext,
  asyncHandler(async (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[] | undefined> | undefined;
    const photo = files?.photo?.[0];
    if (!photo) throw ApiError.badRequest('No picture was sent');

    const event = await galleryService.uploadCover(
      idOf(req),
      { name: photo.originalname, bytes: photo.buffer, thumb: files?.thumb?.[0]?.buffer ?? null },
      req.auth!.userId,
    );
    res.status(201).json(event);
  }),
);

/** A video on the school's own YouTube channel, by its link. */
schoolAdminRouter.post(
  '/gallery/events/:id/videos',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema, body: addGalleryVideoSchema }),
  asyncHandler(async (req, res) => {
    const video = await galleryService.addVideo(idOf(req), body<AddGalleryVideoInput>(req));
    res.status(201).json(video);
  }),
);

schoolAdminRouter.delete(
  '/gallery/videos/:id',
  requirePermission('notice:manage'),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await galleryService.removeVideo(idOf(req));
    res.status(204).send();
  }),
);

/**
 * The school's own Google Drive, where its gallery photos are kept: whether it
 * is connected, connecting it through Google's page, letting it go, and
 * moving the photos already on this server into it.
 */
schoolAdminRouter.get(
  '/gallery/drive',
  requirePermission('notice:manage'),
  asyncHandler(async (_req, res) => {
    res.json(await driveService.driveStatus());
  }),
);

schoolAdminRouter.post(
  '/gallery/drive/connect',
  requirePermission('notice:manage'),
  asyncHandler(async (req, res) => {
    res.json(await driveService.driveConnectUrl(req.auth!.userId));
  }),
);

schoolAdminRouter.post(
  '/gallery/drive/callback',
  requirePermission('notice:manage'),
  validate({ body: connectGalleryDriveSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await driveService.completeDriveConnect(
        body<ConnectGalleryDriveInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

schoolAdminRouter.delete(
  '/gallery/drive',
  requirePermission('notice:manage'),
  asyncHandler(async (req, res) => {
    await driveService.disconnectDrive(req.auth!.userId);
    res.status(204).send();
  }),
);

schoolAdminRouter.post(
  '/gallery/drive/move',
  requirePermission('notice:manage'),
  validate({ body: moveGalleryToDriveSchema }),
  asyncHandler(async (req, res) => {
    res.json(await driveService.moveGalleryToDrive(body<MoveGalleryToDriveInput>(req)));
  }),
);

/**
 * The queue, and the two decisions.
 *
 * No new permission: `parent:manage` already means "this person decides who the
 * parents at this school are", and approving a registration is exactly that.
 * The whole router is behind requireRole('SCHOOL_ADMIN') either way.
 */
schoolAdminRouter.get(
  '/registrations',
  validate({ query: listRegistrationsQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await registrationService.listRegistrations(query<ListRegistrationsQuery>(req)));
  }),
);

/**
 * Correcting a family's request while it waits for verification. Refused once
 * it is verified or turned down — the record of what was decided is locked.
 */
schoolAdminRouter.patch(
  '/registrations/:id',
  validate({ params: idParamSchema, body: updateRegistrationSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await registrationService.updateRegistration(
        idOf(req),
        body<UpdateRegistrationInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

schoolAdminRouter.post(
  '/registrations/:id/approve',
  validate({ params: idParamSchema, body: approveRegistrationSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await registrationService.approveRegistration(
        idOf(req),
        body<ApproveRegistrationInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

schoolAdminRouter.post(
  '/registrations/:id/reject',
  validate({ params: idParamSchema, body: rejectRegistrationSchema }),
  asyncHandler(async (req, res) => {
    const { reason } = body<RejectRegistrationInput>(req);
    res.json(await registrationService.rejectRegistration(idOf(req), reason, req.auth!.userId));
  }),
);

/* -------------------------------------------------------------------------- */
/* The school's own settings                                                  */
/* -------------------------------------------------------------------------- */

/**
 * A school reading and changing its own record.
 *
 * Until now only the publisher could touch any of this, which meant a school
 * that moved premises had to email somebody to change its address. What it
 * still cannot change is its code, its status or how long its access lasts —
 * see updateSchoolProfileSchema.
 */
schoolAdminRouter.get(
  '/school/profile',
  asyncHandler(async (_req, res) => {
    res.json(await schoolService.getOwnSchoolProfile());
  }),
);

schoolAdminRouter.patch(
  '/school/profile',
  validate({ body: updateSchoolProfileSchema }),
  asyncHandler(async (req, res) => {
    const input = body<UpdateSchoolProfileInput>(req);
    res.json(await schoolService.updateOwnSchoolProfile(input, req.auth!.userId));
  }),
);

/** The principal's signature, printed on report cards and certificates. */
schoolAdminRouter.put(
  '/school/principal-signature',
  validate({ body: setSignatureSchema }),
  asyncHandler(async (req, res) => {
    await printAssets.setPrincipalSignature(body<SetSignatureInput>(req).fileId, req.auth!.userId);
    res.json(await schoolService.getOwnSchoolProfile());
  }),
);

/** A teacher's signature, printed on the report cards of their classes. */
schoolAdminRouter.put(
  '/teachers/:id/signature',
  validate({ params: idParamSchema, body: setSignatureSchema }),
  asyncHandler(async (req, res) => {
    await printAssets.setTeacherSignature(
      params<{ id: string }>(req).id,
      body<SetSignatureInput>(req).fileId,
      req.auth!.userId,
    );
    res.status(204).end();
  }),
);

schoolAdminRouter.put(
  '/school/logo',
  validate({ body: setSchoolLogoSchema }),
  asyncHandler(async (req, res) => {
    const { fileId } = body<SetSchoolLogoInput>(req);
    // The service takes the id as an argument because the publisher calls it
    // too; here it can only ever be this school's own.
    await schoolService.setSchoolLogo(requireSchoolId(), fileId, req.auth!.userId);
    res.json(await schoolService.getOwnSchoolProfile());
  }),
);

/* -------------------------------------------------------------------------- */
/* ID cards                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The card a child wears, at the size the school chose in its settings.
 *
 * On this router rather than beside the fee documents because issuing them is
 * an office job, and the office is the only role that can reach it.
 */
schoolAdminRouter.get(
  '/students/:id/id-card',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await idCards.studentIdCard(idOf(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }),
);

/**
 * A whole class in one file, which is how a year actually starts — or just the
 * children named in `studentIds` (comma-separated), the ones just issued.
 */
schoolAdminRouter.get(
  '/classrooms/:id/id-cards',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const only =
      typeof req.query.studentIds === 'string'
        ? req.query.studentIds.split(',').filter(Boolean)
        : undefined;
    const { buffer, filename } = await idCards.classroomIdCards(idOf(req), only);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }),
);

/* -------------------------------------------------------------------------- */
/* Issued ID cards — the record of each card handed out                       */
/* -------------------------------------------------------------------------- */

/** A class: each child and their latest card. */
schoolAdminRouter.get(
  '/id-cards',
  validate({ query: z.object({ classroomId: idSchema }) }),
  asyncHandler(async (req, res) => {
    res.json(await idCardIssues.classCards(String(req.query.classroomId)));
  }),
);

/** One child's cards, newest first. */
schoolAdminRouter.get(
  '/students/:id/id-cards',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await idCardIssues.studentCards(idOf(req)));
  }),
);

/** Cards for these children; any already holding an active card are skipped. */
schoolAdminRouter.post(
  '/id-cards/issue',
  validate({ body: issueIdCardsSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(await idCardIssues.issueCards(body<IssueIdCardsInput>(req), req.auth!.userId));
  }),
);

schoolAdminRouter.patch(
  '/id-cards/:id',
  validate({ params: idParamSchema, body: updateIdCardSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await idCardIssues.updateCard(idOf(req), body<UpdateIdCardInput>(req), req.auth!.userId),
    );
  }),
);

/** A new card in place of this one; this one reads Replaced. */
schoolAdminRouter.post(
  '/id-cards/:id/reissue',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await idCardIssues.reissueCard(idOf(req), req.auth!.userId));
  }),
);

/** A card record, for good. The card number is typed back. */
schoolAdminRouter.delete(
  '/id-cards/:id',
  validate({ params: idParamSchema, body: confirmDeleteSchema }),
  asyncHandler(async (req, res) => {
    await idCardIssues.deleteCard(
      idOf(req),
      body<ConfirmDeleteInput>(req).confirm,
      req.auth!.userId,
    );
    res.status(204).end();
  }),
);

/* -------------------------------------------------------------------------- */
/* Permanent deletes — none can be undone                                     */
/* -------------------------------------------------------------------------- */

/** A child and every record of them. The admission number is typed back. */
schoolAdminRouter.delete(
  '/students/:id/permanently',
  validate({ params: idParamSchema, body: confirmDeleteSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await erase.eraseStudent(idOf(req), body<ConfirmDeleteInput>(req).confirm, req.auth!.userId),
    );
  }),
);

/** A family's request, in any state. */
schoolAdminRouter.delete(
  '/registrations/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await erase.deleteRegistration(idOf(req), req.auth!.userId);
    res.status(204).end();
  }),
);

/** A class with nobody in it, and its registers, homework, timetable and report cards. */
schoolAdminRouter.delete(
  '/classrooms/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await erase.deleteClassroom(idOf(req), req.auth!.userId);
    res.status(204).end();
  }),
);
