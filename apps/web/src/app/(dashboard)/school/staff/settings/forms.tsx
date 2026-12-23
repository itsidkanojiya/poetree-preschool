'use client';

import { useActionState, useState } from 'react';
import type { LeaveTypeView, StaffSettingsView } from '@poetree/shared';
import { Button, Field, FormError, Input } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { saveLeaveTypeAction, saveSettingsAction, type StaffState } from '../actions';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const asTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function SettingsForm({ settings }: { settings: StaffSettingsView | null }) {
  const [state, formAction, pending] = useActionState<StaffState, FormData>(saveSettingsAction, {});
  const [place, setPlace] = useState(settings ? `${settings.latitude}, ${settings.longitude}` : '');
  const [finding, setFinding] = useState<string | null>(null);

  const useHere = () => {
    if (!navigator.geolocation) {
      setFinding('This browser cannot tell where it is.');
      return;
    }
    setFinding('Finding this device…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPlace(`${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`);
        setFinding(
          `Sure to within ${Math.round(coords.accuracy)} m. ${
            coords.accuracy > 50
              ? 'That is too rough: use a phone at school, or copy the place from Google Maps.'
              : 'Check it on the map, then save.'
          }`,
        );
      },
      () => setFinding('This device would not share its location.'),
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  };
  const onMap = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(place.trim());

  return (
    <KeptForm action={formAction} className="space-y-5">
      <FormError message={state.error} />
      <Toast message={state.success} />
      <div>
        <Field
          label="Where the school is"
          required
          hint="In Google Maps, press and hold on the school and copy the two numbers."
        >
          <Input
            name="place"
            required
            value={place}
            onChange={(event) => setPlace(event.target.value)}
            placeholder="18.520430, 73.856744"
          />
        </Field>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <Button type="button" variant="secondary" onClick={useHere}>
            I’m at school: use this device
          </Button>
          {onMap && (
            <a
              href={`https://www.google.com/maps?q=${encodeURIComponent(place.trim())}`}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-navy-700 underline underline-offset-4"
            >
              Check it on the map
            </a>
          )}
        </div>
        {finding && (
          <p role="status" className="mt-2 text-xs text-slate-600">
            {finding}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="How close to be (metres)"
          hint="200 suits most schools. Raise it if teachers inside are turned away."
        >
          <Input
            type="number"
            name="radiusMetres"
            min={50}
            max={2000}
            required
            defaultValue={settings?.radiusMetres ?? 200}
          />
        </Field>
        <Field label="Minutes late allowed">
          <Input
            type="number"
            name="graceMinutes"
            min={0}
            max={120}
            required
            defaultValue={settings?.graceMinutes ?? 10}
          />
        </Field>
        <Field label="Staff day starts">
          <Input
            type="time"
            name="dayStart"
            required
            defaultValue={asTime(settings?.dayStartMinute ?? 540)}
          />
        </Field>
        <Field label="Staff day ends">
          <Input
            type="time"
            name="dayEnd"
            required
            defaultValue={asTime(settings?.dayEndMinute ?? 900)}
          />
        </Field>
        <Field label="Half a day if under (hours)">
          <Input
            type="number"
            name="halfDayHours"
            min={0.5}
            max={12}
            step={0.5}
            required
            defaultValue={(settings?.halfDayMinutes ?? 240) / 60}
          />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-navy-950">Weekly days off</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((day, index) => (
            <label
              key={day}
              className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-white px-3 text-sm ring-1 ring-inset ring-navy-950/15"
            >
              <input
                type="checkbox"
                name="weeklyOff"
                value={index}
                defaultChecked={(settings?.weeklyOff ?? [0]).includes(index)}
                className="h-4 w-4"
              />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-slate-500">
        New hours and days off also change how earlier days are shown: late and half days are worked
        out from these rules each time.
      </p>
      <PendingButton pending={pending} pendingLabel="Saving…">
        Save
      </PendingButton>
    </KeptForm>
  );
}

/** One leave type on one line; the last line adds a new one. */
export function LeaveTypeRow({ type }: { type: LeaveTypeView | null }) {
  const [state, formAction, pending] = useActionState<StaffState, FormData>(
    saveLeaveTypeAction.bind(null, type?.id ?? null),
    {},
  );
  const what = type?.name ?? 'New leave';

  return (
    <li className="py-3">
      <KeptForm action={formAction} className="flex flex-wrap items-center gap-3">
        <div className="min-w-[12rem] flex-1">
          <Input
            name="name"
            required
            maxLength={60}
            defaultValue={type?.name ?? ''}
            placeholder="Another kind of leave"
            aria-label={`${what}: name`}
          />
        </div>
        <div className="w-32">
          <Input
            type="number"
            name="daysPerYear"
            min={0}
            max={366}
            defaultValue={type?.daysPerYear ?? ''}
            placeholder="No limit"
            aria-label={`${what}: days a year`}
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="paid"
            defaultChecked={type?.paid ?? true}
            className="h-4 w-4"
          />
          Paid
        </label>
        {type && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={type.isActive}
              className="h-4 w-4"
            />
            Offered
          </label>
        )}
        <PendingButton pending={pending} pendingLabel="Saving…" variant="secondary">
          {type ? 'Save' : 'Add'}
        </PendingButton>
      </KeptForm>
      {state.error && <p className="mt-2 text-xs text-rose-600">{state.error}</p>}
      <Toast message={state.success} />
    </li>
  );
}
