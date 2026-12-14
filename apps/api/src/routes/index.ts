import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { authenticate } from '../middleware/authenticate.js';
import { enforceSchoolAccess } from '../middleware/enforceSchoolAccess.js';
import { requirePasswordChange } from '../middleware/requirePasswordChange.js';
import { tenantContext } from '../middleware/tenantContext.js';
import { officeAccess } from '../middleware/officeAccess.js';
import { prismaUnscoped } from '../db/prisma.js';
import { authRouter } from './auth.routes.js';
import { attendanceRouter } from './attendance.routes.js';
import { meRouter } from './me.routes.js';
import { enrolmentRouter } from './enrolment.routes.js';
import { classroomPostRouter, homeworkRouter, noticeRouter } from './teaching.routes.js';
import { familyMessageRouter } from './familyMessage.routes.js';
import { chatRouter } from './chat.routes.js';
import { feeRouter } from './fee.routes.js';
import { timetableRouter } from './timetable.routes.js';
import { notificationRouter } from './notification.routes.js';
import { fileRouter } from './file.routes.js';
import { reportRouter } from './report.routes.js';
import { progressRouter } from './progress.routes.js';
import { catalogueRouter } from './catalogue.routes.js';
import { certificateRouter } from './certificate.routes.js';
import { resultRouter } from './result.routes.js';
import { tracingRouter } from './tracing.routes.js';
import { gamesRouter } from './games.routes.js';
import { publicationRouter } from './publication.routes.js';
import { publicRouter } from './public.routes.js';
import { schoolAdminRouter } from './schoolAdmin.routes.js';
import { leadRouter } from './lead.routes.js';

export const apiRouter = Router();

/** Deploy gate — CI fails the release if this does not return 200. */
apiRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    await prismaUnscoped.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
  }),
);

apiRouter.use('/auth', authRouter);

/**
 * Unauthenticated, and mounted before the secured tree on purpose.
 *
 * A sign-in screen has to carry the school's name and logo before anyone has
 * signed in. Nothing but branding lives here — see the route file.
 */
apiRouter.use('/public', publicRouter);

/**
 * Lead intake: public POST, office-only GET/PUT/POST.
 * Mounted before secured so POST /leads is unauthenticated;
 * route handlers apply auth where needed.
 */
apiRouter.use('/leads', leadRouter);

/**
 * Everything past this point is authenticated, plan-gated and tenant-bound.
 * The order matters and is the whole security model:
 *
 *   authenticate        — establishes who you are, from the signed token only
 *   enforceSchoolAccess — blocks every user of a school whose plan is off
 *   tenantContext       — binds schoolId so Prisma scopes every query
 */
const secured = Router();
//   requirePasswordChange — a temporary password may only be changed, not used
secured.use(authenticate, enforceSchoolAccess, requirePasswordChange, tenantContext, officeAccess);

secured.use('/publication', publicationRouter);

// Permission-gated and shared across roles — mounted before the School Admin
// tree, which is gated by role and would otherwise reject teachers.
secured.use('/me', meRouter);
secured.use('/attendance', attendanceRouter);
secured.use('/enrolments', enrolmentRouter);
secured.use('/homework', homeworkRouter);
secured.use('/classroom-posts', classroomPostRouter);
secured.use('/family-messages', familyMessageRouter);
secured.use('/chats', chatRouter);
secured.use('/notices', noticeRouter);
secured.use('/fees', feeRouter);
secured.use('/timetable', timetableRouter);
secured.use('/notifications', notificationRouter);
secured.use('/files', fileRouter);
secured.use('/reports', reportRouter);
secured.use('/progress', progressRouter);
secured.use('/catalogue', catalogueRouter);
secured.use('/certificates', certificateRouter);
secured.use('/results', resultRouter);
secured.use('/tracing', tracingRouter);
secured.use('/games', gamesRouter);

secured.use('/', schoolAdminRouter);

apiRouter.use(secured);
