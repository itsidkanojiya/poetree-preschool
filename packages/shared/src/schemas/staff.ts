import { z } from 'zod';
import {
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_TYPES,
  STAFF_MARKS,
  STAFF_PUNCH_KINDS,
  STAFF_REQUEST_STATUSES,
  type EmploymentStatus,
  type EmploymentType,
  type StaffDayStatus,
  type StaffMark,
  type StaffPunchKind,
  type StaffPunchRefusal,
  type StaffRequestStatus,
} from '../enums.js';
import { idSchema, paginationQuerySchema, phoneSchema } from './common.js';

/**
 * The teaching staff as employees: their record, their attendance from their
 * own phone, and their leave.
 *
 * Dates travel as YYYY-MM-DD, never as an instant: a day at school is a day on
 * the school's calendar, whatever zone the phone or the server is in.
 */

/** A form posts "" for a box left empty: that clears it. */
const clearable = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === '' ? null : value), schema.nullable().optional());

export const dayStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'That date does not exist');

export const monthStringSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Choose a month');

/* -------------------------------------------------------------------------- */
/* The record                                                                 */
/* -------------------------------------------------------------------------- */

export const updateStaffRecordSchema = z.object({
  employeeCode: clearable(z.string().trim().max(40)),
  qualification: clearable(z.string().trim().max(160)),
  joinedAt: clearable(dayStringSchema),
  department: clearable(z.string().trim().max(80)),
  designation: clearable(z.string().trim().max(80)),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  employmentStatus: z.enum(EMPLOYMENT_STATUSES).optional(),
  experience: clearable(z.string().trim().max(300)),
  address: clearable(z.string().trim().max(300)),
  emergencyContactName: clearable(z.string().trim().max(120)),
  emergencyContactPhone: clearable(phoneSchema),
  reportsToId: clearable(idSchema),
});
export type UpdateStaffRecordInput = z.infer<typeof updateStaffRecordSchema>;

export interface StaffRecord {
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
  employeeCode: string | null;
  qualification: string | null;
  joinedAt: string | null;
  department: string | null;
  designation: string | null;
  employmentType: EmploymentType;
  employmentStatus: EmploymentStatus;
  experience: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  reportsTo: { id: string; name: string } | null;
}

export interface StaffRecordList {
  items: StaffRecord[];
  /** Who a person can report to: the staff and the school's admins. */
  managers: Array<{ id: string; name: string }>;
}

/* -------------------------------------------------------------------------- */
/* Settings and leave types                                                   */
/* -------------------------------------------------------------------------- */

const minuteOfDay = z.coerce.number().int().min(0).max(1439);

export const staffSettingsSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    // Below 50 m a phone indoors is often further out than that by itself.
    radiusMetres: z.coerce
      .number()
      .int()
      .min(50, 'At least 50 metres: a phone indoors is rarely surer than that')
      .max(2000, 'At most 2,000 metres')
      .default(200),
    dayStartMinute: minuteOfDay.default(540),
    dayEndMinute: minuteOfDay.default(900),
    graceMinutes: z.coerce.number().int().min(0).max(120).default(10),
    halfDayMinutes: z.coerce.number().int().min(30).max(720).default(240),
    weeklyOff: z.array(z.coerce.number().int().min(0).max(6)).max(6).default([0]),
  })
  .refine((v) => v.dayEndMinute > v.dayStartMinute, {
    message: 'The day must end after it starts',
    path: ['dayEndMinute'],
  })
  .refine((v) => v.latitude !== 0 || v.longitude !== 0, {
    message: 'Enter the school’s own coordinates',
    path: ['latitude'],
  });
export type StaffSettingsInput = z.infer<typeof staffSettingsSchema>;

export interface StaffSettingsView {
  latitude: number;
  longitude: number;
  radiusMetres: number;
  dayStartMinute: number;
  dayEndMinute: number;
  graceMinutes: number;
  halfDayMinutes: number;
  weeklyOff: number[];
}

export const leaveTypeSchema = z.object({
  name: z.string().trim().min(2, 'Name the leave').max(60),
  /** Null: no yearly allowance. */
  daysPerYear: z.preprocess(
    (value) => (value === '' || value === undefined ? null : value),
    z.coerce.number().int().min(0).max(366).nullable(),
  ),
  paid: z.boolean().default(true),
  isActive: z.boolean().default(true),
});
export type LeaveTypeInput = z.infer<typeof leaveTypeSchema>;

export interface LeaveTypeView {
  id: string;
  name: string;
  daysPerYear: number | null;
  paid: boolean;
  isActive: boolean;
}

/** What a school starts with, and edits to its own policy. */
export const DEFAULT_LEAVE_TYPES: ReadonlyArray<{
  name: string;
  daysPerYear: number | null;
  paid: boolean;
}> = [
  { name: 'Casual leave', daysPerYear: 12, paid: true },
  { name: 'Sick leave', daysPerYear: 7, paid: true },
  { name: 'Earned leave', daysPerYear: 12, paid: true },
  { name: 'Emergency leave', daysPerYear: 3, paid: true },
  { name: 'Maternity leave', daysPerYear: null, paid: true },
  { name: 'Paternity leave', daysPerYear: null, paid: true },
  { name: 'Unpaid leave', daysPerYear: null, paid: false },
];

export interface StaffSettingsResponse {
  /** Null until the school has saved its place and hours. */
  settings: StaffSettingsView | null;
  leaveTypes: LeaveTypeView[];
}

/* -------------------------------------------------------------------------- */
/* Attendance                                                                 */
/* -------------------------------------------------------------------------- */

export const staffPunchSchema = z.object({
  kind: z.enum(STAFF_PUNCH_KINDS),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMetres: z.number().min(0).max(1_000_000),
  mockLocation: z.boolean().default(false),
});
export type StaffPunchInput = z.infer<typeof staffPunchSchema>;

export interface StaffPunchResult {
  accepted: boolean;
  reason: StaffPunchRefusal | null;
  /** Said to the teacher as it stands. */
  message: string;
  distanceMetres: number;
}

/** One person's one day, worked out from everything known about it. */
export interface StaffDay {
  date: string;
  status: StaffDayStatus;
  late: boolean;
  leftEarly: boolean;
  /** Half of this day is approved leave. */
  halfDayLeave: boolean;
  leaveType: string | null;
  holiday: string | null;
  firstInAt: string | null;
  lastOutAt: string | null;
  workedMinutes: number;
  /** The office marked this day by hand, and why. */
  officeNote: string | null;
}

export interface MyWorkToday {
  /** False: the school has not set its place and hours, so nobody can check in. */
  ready: boolean;
  settings: Pick<
    StaffSettingsView,
    'radiusMetres' | 'dayStartMinute' | 'dayEndMinute' | 'graceMinutes'
  > | null;
  day: StaffDay | null;
  /** What the button does next. */
  next: StaffPunchKind;
}

export interface StaffMonth {
  month: string;
  days: StaffDay[];
  totals: {
    /** Half a day counts half. */
    present: number;
    absent: number;
    leave: number;
    late: number;
    missingCheckOut: number;
  };
}

export const staffMonthQuerySchema = z.object({ month: monthStringSchema });
export type StaffMonthQuery = z.infer<typeof staffMonthQuerySchema>;

export const staffDateQuerySchema = z.object({ date: dayStringSchema.optional() });
export type StaffDateQuery = z.infer<typeof staffDateQuerySchema>;

export interface StaffRefusedPunch {
  id: string;
  userId: string;
  name: string;
  kind: StaffPunchKind;
  at: string;
  reason: StaffPunchRefusal;
  distanceMetres: number;
  accuracyMetres: number;
}

export interface StaffAttendanceDay {
  date: string;
  ready: boolean;
  staff: Array<{
    userId: string;
    name: string;
    designation: string | null;
    day: StaffDay;
    /** A phone that said its location was faked, on a check that was accepted. */
    mockLocation: boolean;
  }>;
  refused: StaffRefusedPunch[];
}

export const staffDayMarkSchema = z.object({
  date: dayStringSchema,
  /** Null takes the office's mark off, back to what the phone recorded. */
  mark: z.enum(STAFF_MARKS).nullable(),
  note: z.string().trim().max(300).default(''),
});
export type StaffDayMarkInput = z.infer<typeof staffDayMarkSchema>;

/* -------------------------------------------------------------------------- */
/* Corrections and leave                                                      */
/* -------------------------------------------------------------------------- */

export const staffCorrectionSchema = z.object({
  date: dayStringSchema,
  mark: z.enum(['PRESENT', 'HALF_DAY']),
  reason: z.string().trim().min(5, 'Say what happened').max(300),
});
export type StaffCorrectionInput = z.infer<typeof staffCorrectionSchema>;

export const decideStaffRequestSchema = z
  .object({
    approve: z.boolean(),
    note: z.string().trim().max(300).default(''),
  })
  .refine((v) => v.approve || v.note.length >= 3, {
    message: 'Say why, so they know',
    path: ['note'],
  });
export type DecideStaffRequestInput = z.infer<typeof decideStaffRequestSchema>;

export const listStaffRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(STAFF_REQUEST_STATUSES).optional(),
});
export type ListStaffRequestsQuery = z.infer<typeof listStaffRequestsQuerySchema>;

export interface StaffCorrectionView {
  id: string;
  staff: { id: string; name: string };
  date: string;
  mark: StaffMark;
  reason: string;
  status: StaffRequestStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export const applyLeaveSchema = z
  .object({
    leaveTypeId: idSchema,
    startDate: dayStringSchema,
    endDate: dayStringSchema,
    isHalfDay: z.boolean().default(false),
    reason: z.string().trim().min(3, 'Give a reason').max(500),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'The last day cannot be before the first',
    path: ['endDate'],
  })
  .refine((v) => !v.isHalfDay || v.startDate === v.endDate, {
    message: 'Half a day is on one date',
    path: ['endDate'],
  })
  .refine((v) => Date.parse(v.endDate) - Date.parse(v.startDate) <= 366 * 86_400_000, {
    message: 'At most a year at a time',
    path: ['endDate'],
  });
export type ApplyLeaveInput = z.infer<typeof applyLeaveSchema>;

export interface StaffLeaveView {
  id: string;
  staff: { id: string; name: string };
  leaveType: { id: string; name: string; paid: boolean };
  startDate: string;
  endDate: string;
  /** Working days it takes: 0.5 for half a day. */
  days: number;
  isHalfDay: boolean;
  reason: string;
  status: StaffRequestStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface LeaveBalance {
  leaveTypeId: string;
  name: string;
  paid: boolean;
  /** Null: no yearly allowance. */
  allowance: number | null;
  used: number;
  pending: number;
  remaining: number | null;
}

export interface MyLeave {
  ready: boolean;
  balances: LeaveBalance[];
  requests: StaffLeaveView[];
}
