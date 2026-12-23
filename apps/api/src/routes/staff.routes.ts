import { Router } from 'express';
import {
  applyLeaveSchema,
  decideStaffRequestSchema,
  idParamSchema,
  leaveTypeSchema,
  listStaffRequestsQuerySchema,
  staffCorrectionSchema,
  staffDateQuerySchema,
  staffDayMarkSchema,
  staffMonthQuerySchema,
  staffPunchSchema,
  staffSettingsSchema,
  updateStaffRecordSchema,
  type ApplyLeaveInput,
  type DecideStaffRequestInput,
  type LeaveTypeInput,
  type ListStaffRequestsQuery,
  type StaffCorrectionInput,
  type StaffDateQuery,
  type StaffDayMarkInput,
  type StaffMonthQuery,
  type StaffPunchInput,
  type StaffSettingsInput,
  type UpdateStaffRecordInput,
} from '@poetree/shared';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { body, params, query, validate } from '../middleware/validate.js';
import * as staff from '../services/staff.service.js';
import * as attendance from '../services/staffAttendance.service.js';
import * as leave from '../services/staffLeave.service.js';

const idOf = (req: Parameters<typeof params>[0]): string => params<{ id: string }>(req).id;

/* -------------------------------------------------------------------------- */
/* The office: records, attendance, rules, and saying yes or no               */
/* -------------------------------------------------------------------------- */

export const staffRouter = Router();
const manage = requirePermission('staff:manage');
const approve = requirePermission('staff:approve');

staffRouter.get(
  '/records',
  manage,
  asyncHandler(async (_req, res) => {
    res.json(await staff.listRecords());
  }),
);

staffRouter.get(
  '/records/:id',
  manage,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await staff.getRecord(idOf(req)));
  }),
);

staffRouter.put(
  '/records/:id',
  manage,
  validate({ params: idParamSchema, body: updateStaffRecordSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await staff.updateRecord(idOf(req), body<UpdateStaffRecordInput>(req), req.auth!.userId),
    );
  }),
);

staffRouter.get(
  '/settings',
  manage,
  asyncHandler(async (_req, res) => {
    res.json(await staff.getSettings());
  }),
);

staffRouter.put(
  '/settings',
  manage,
  validate({ body: staffSettingsSchema }),
  asyncHandler(async (req, res) => {
    res.json(await staff.saveSettings(body<StaffSettingsInput>(req), req.auth!.userId));
  }),
);

staffRouter.post(
  '/leave-types',
  manage,
  validate({ body: leaveTypeSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(await staff.saveLeaveType(null, body<LeaveTypeInput>(req), req.auth!.userId));
  }),
);

staffRouter.put(
  '/leave-types/:id',
  manage,
  validate({ params: idParamSchema, body: leaveTypeSchema }),
  asyncHandler(async (req, res) => {
    res.json(await staff.saveLeaveType(idOf(req), body<LeaveTypeInput>(req), req.auth!.userId));
  }),
);

staffRouter.get(
  '/attendance',
  manage,
  validate({ query: staffDateQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await attendance.onDate(query<StaffDateQuery>(req).date));
  }),
);

staffRouter.get(
  '/attendance/:id',
  manage,
  validate({ params: idParamSchema, query: staffMonthQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await attendance.month(idOf(req), query<StaffMonthQuery>(req).month));
  }),
);

staffRouter.put(
  '/attendance/:id/mark',
  manage,
  validate({ params: idParamSchema, body: staffDayMarkSchema }),
  asyncHandler(async (req, res) => {
    await attendance.markDay(idOf(req), body<StaffDayMarkInput>(req), req.auth!.userId);
    res.json({ saved: true });
  }),
);

staffRouter.get(
  '/corrections',
  approve,
  validate({ query: listStaffRequestsQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await attendance.listCorrections(query<ListStaffRequestsQuery>(req)));
  }),
);

staffRouter.post(
  '/corrections/:id/decide',
  approve,
  validate({ params: idParamSchema, body: decideStaffRequestSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await attendance.decideCorrection(
        idOf(req),
        body<DecideStaffRequestInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

staffRouter.get(
  '/leave',
  approve,
  validate({ query: listStaffRequestsQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await leave.list(query<ListStaffRequestsQuery>(req)));
  }),
);

staffRouter.post(
  '/leave/:id/decide',
  approve,
  validate({ params: idParamSchema, body: decideStaffRequestSchema }),
  asyncHandler(async (req, res) => {
    res.json(await leave.decide(idOf(req), body<DecideStaffRequestInput>(req), req.auth!.userId));
  }),
);

/* -------------------------------------------------------------------------- */
/* A teacher's own: checking in, their month, their leave                     */
/* -------------------------------------------------------------------------- */

export const myWorkRouter = Router();
myWorkRouter.use(requirePermission('staff:self'));

myWorkRouter.get(
  '/today',
  asyncHandler(async (req, res) => {
    res.json(await attendance.myToday(req.auth!.userId));
  }),
);

/** Refused for the place is still an answer, and is kept: 200, accepted false. */
myWorkRouter.post(
  '/punch',
  validate({ body: staffPunchSchema }),
  asyncHandler(async (req, res) => {
    res.json(await attendance.punch(req.auth!.userId, body<StaffPunchInput>(req)));
  }),
);

myWorkRouter.get(
  '/attendance',
  validate({ query: staffMonthQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await attendance.month(req.auth!.userId, query<StaffMonthQuery>(req).month));
  }),
);

myWorkRouter.get(
  '/corrections',
  asyncHandler(async (req, res) => {
    res.json({ items: await attendance.myCorrections(req.auth!.userId) });
  }),
);

myWorkRouter.post(
  '/corrections',
  validate({ body: staffCorrectionSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(await attendance.askCorrection(req.auth!.userId, body<StaffCorrectionInput>(req)));
  }),
);

myWorkRouter.get(
  '/leave',
  asyncHandler(async (req, res) => {
    res.json(await leave.mine(req.auth!.userId));
  }),
);

myWorkRouter.post(
  '/leave',
  validate({ body: applyLeaveSchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await leave.apply(req.auth!.userId, body<ApplyLeaveInput>(req)));
  }),
);

myWorkRouter.post(
  '/leave/:id/cancel',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await leave.cancel(req.auth!.userId, idOf(req)));
  }),
);
