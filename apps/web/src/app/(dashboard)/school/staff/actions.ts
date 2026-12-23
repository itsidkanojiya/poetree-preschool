'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch, errorMessage } from '@/lib/api';
import { ID } from '@/lib/document-proxy';

export interface StaffState {
  error?: string;
  success?: string;
}

const text = (formData: FormData, key: string): string => String(formData.get(key) ?? '').trim();

/** "09:30" as minutes after midnight. */
function minutes(value: string): number | undefined {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

/** Sends one change, and says so in words either way. */
async function send(
  path: string,
  method: 'PUT' | 'POST',
  body: unknown,
  success: string,
): Promise<StaffState> {
  try {
    await apiFetch(path, { method, redirectOnAuthFailure: false, body });
  } catch (error) {
    return { error: errorMessage(error) };
  }
  revalidatePath('/school/staff', 'layout');
  revalidatePath('/school/staff-leave');
  revalidatePath('/school');
  return { success };
}

const RECORD_FIELDS = [
  'employeeCode',
  'designation',
  'department',
  'employmentType',
  'employmentStatus',
  'joinedAt',
  'reportsToId',
  'qualification',
  'experience',
  'address',
  'emergencyContactName',
  'emergencyContactPhone',
] as const;

export async function saveRecordAction(
  userId: string,
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  if (!ID.test(userId)) return { error: 'Not a staff member.' };
  // An emptied box clears the detail, so "" is sent rather than left out.
  const body = Object.fromEntries(RECORD_FIELDS.map((key) => [key, text(formData, key)]));
  return send(`/staff/records/${userId}`, 'PUT', body, 'Saved.');
}

export async function markDayAction(
  userId: string,
  date: string,
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  if (!ID.test(userId)) return { error: 'Not a staff member.' };
  const mark = text(formData, 'mark');
  return send(
    `/staff/attendance/${userId}/mark`,
    'PUT',
    { date, mark: mark === '' ? null : mark, note: text(formData, 'note') },
    mark === '' ? 'Back to what the phone recorded.' : 'Marked.',
  );
}

export async function saveSettingsAction(
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  // As Google Maps copies it: "18.520430, 73.856744".
  const place = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(text(formData, 'place'));
  if (!place) {
    return { error: 'Enter the location as two numbers with a comma, like 18.520430, 73.856744.' };
  }
  return send(
    '/staff/settings',
    'PUT',
    {
      latitude: Number(place[1]),
      longitude: Number(place[2]),
      radiusMetres: Number(text(formData, 'radiusMetres')),
      dayStartMinute: minutes(text(formData, 'dayStart')),
      dayEndMinute: minutes(text(formData, 'dayEnd')),
      graceMinutes: Number(text(formData, 'graceMinutes')),
      halfDayMinutes: Math.round(Number(text(formData, 'halfDayHours')) * 60),
      weeklyOff: formData.getAll('weeklyOff').map(Number),
    },
    'Saved.',
  );
}

export async function saveLeaveTypeAction(
  id: string | null,
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  if (id !== null && !ID.test(id)) return { error: 'Not a leave type.' };
  const name = text(formData, 'name');
  return send(
    id ? `/staff/leave-types/${id}` : '/staff/leave-types',
    id ? 'PUT' : 'POST',
    {
      name,
      daysPerYear: text(formData, 'daysPerYear'),
      paid: formData.get('paid') === 'on',
      isActive: id === null || formData.get('isActive') === 'on',
    },
    `${name} saved.`,
  );
}

/** The button pressed says yes or no: `decision` is its name. */
export async function decideAction(
  kind: 'leave' | 'corrections',
  id: string,
  _prev: StaffState,
  formData: FormData,
): Promise<StaffState> {
  if (!ID.test(id)) return { error: 'Not a request.' };
  const approve = formData.get('decision') === 'approve';
  return send(
    `/staff/${kind}/${id}/decide`,
    'POST',
    { approve, note: text(formData, 'note') },
    approve ? 'Approved.' : 'Refused.',
  );
}
