'use client';

import { useActionState, useState } from 'react';
import {
  CERTIFICATE_ACTIVITY_MAX,
  CERTIFICATE_CATEGORIES,
  CERTIFICATE_CATEGORY_LABELS,
  CERTIFICATE_DESIGNS,
  CERTIFICATE_DESIGN_LABELS,
  CERTIFICATE_FIELD_LABELS,
  CERTIFICATE_FIELDS,
  CERTIFICATE_RESULT_LABELS,
  CERTIFICATE_RESULTS,
  isPictureCertificate,
  type CertificateDesign,
  type CertificateDetail,
  type CertificateResult,
} from '@poetree/shared';
import { Field, FormError, Input, Select, SubmitButton, Textarea } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { CertificateThumb } from '@/components/certificates/thumb';
import {
  createCertificateAction,
  setRecipientsAction,
  updateCertificateAction,
  type CertificateState,
} from './actions';

/** Ideas for the office, which mostly awards the same handful of things. */
const TITLES = [
  'Star of the Month',
  'Certificate of Appreciation',
  'Sports Day Winner',
  'Best Attendance',
  'Little Artist',
  'Kindness Award',
];

function DesignPicker({
  brand,
  design,
  onChange,
}: {
  brand: string;
  design: CertificateDesign;
  onChange: (design: CertificateDesign) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-navy-950">Design</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CERTIFICATE_DESIGNS.map((option) => (
          <label
            key={option}
            className={`cursor-pointer rounded-xl p-2 ring-2 transition-colors ${
              design === option ? 'bg-navy-50 ring-navy-600' : 'ring-transparent hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name="design"
              value={option}
              checked={design === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <CertificateThumb design={option} brand={brand} />
            <span className="mt-1.5 block text-center text-xs font-medium text-navy-950">
              {CERTIFICATE_DESIGN_LABELS[option]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * What the certificate says and how it looks. New, it creates a draft and goes
 * on to pick the children; on a draft, it saves the changes.
 */
export function CertificateForm({
  brand,
  certificate,
}: {
  brand: string;
  certificate?: CertificateDetail;
}) {
  const [state, formAction, pending] = useActionState<CertificateState, FormData>(
    certificate ? updateCertificateAction.bind(null, certificate.id) : createCertificateAction,
    {},
  );
  const [design, setDesign] = useState<CertificateDesign>(certificate?.design ?? 'RAINBOW');
  const picture = isPictureCertificate(design);

  return (
    <KeptForm action={formAction} className="space-y-4">
      <FormError message={state.error} />
      <Toast message={state.success} />

      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field label="Title">
          <Input
            name="title"
            list="certificate-titles"
            defaultValue={certificate?.title ?? ''}
            placeholder="Star of the Month"
            required
            minLength={2}
            maxLength={120}
          />
          <datalist id="certificate-titles">
            {TITLES.map((title) => (
              <option key={title} value={title} />
            ))}
          </datalist>
        </Field>
        <Field label="Date on it">
          <Input
            name="issuedOn"
            type="date"
            required
            defaultValue={(certificate?.issuedOn ?? new Date().toISOString()).slice(0, 10)}
          />
        </Field>
      </div>

      <Field
        label="What it is for"
        hint="Sorts and colours it in the family’s app: gold, blue or pink."
      >
        <Select name="category" defaultValue={certificate?.category ?? 'ACHIEVEMENT'}>
          {CERTIFICATE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CERTIFICATE_CATEGORY_LABELS[category]}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label={picture ? 'More about the activity' : 'The line under the child’s name'}
        hint={
          picture
            ? `Optional. Printed after the title: “For actively participating in the …”. Up to ${CERTIFICATE_ACTIVITY_MAX} letters with the title.`
            : 'Optional. Up to 400 characters.'
        }
      >
        <Textarea
          name="body"
          rows={2}
          maxLength={400}
          defaultValue={certificate?.body ?? ''}
          placeholder={
            picture
              ? 'and the fancy dress competition'
              : 'for always helping friends and sharing with a smile'
          }
        />
      </Field>

      <DesignPicker brand={brand} design={design} onChange={setDesign} />

      {picture && (
        <fieldset>
          <legend className="text-sm font-medium text-navy-950">
            Leave blank to write by hand
          </legend>
          <p className="mb-2 mt-0.5 text-xs text-slate-500">
            Everything is filled in for you. Tick what you would rather write yourself; it is an
            empty line in the family’s app too.
          </p>
          <div className="grid gap-1 sm:grid-cols-2">
            {CERTIFICATE_FIELDS.map((field) => (
              <label
                key={field}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-navy-950 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  name="blankFields"
                  value={field}
                  defaultChecked={certificate?.blankFields.includes(field)}
                  className="h-4 w-4 rounded border-navy-300 text-navy-900"
                />
                {CERTIFICATE_FIELD_LABELS[field]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <PendingButton pending={pending}>
        {certificate ? 'Save' : 'Create and choose children'}
      </PendingButton>
    </KeptForm>
  );
}

const RESULT_OPTIONS = CERTIFICATE_RESULTS.map((result) => (
  <option key={result} value={result}>
    {CERTIFICATE_RESULT_LABELS[result]}
  </option>
));

/**
 * The children of one class, ticked or not. Everyone already chosen from
 * other classes rides along unseen, so switching class loses no one.
 */
export function RecipientsForm({
  certificateId,
  roster,
  others,
  withResults,
}: {
  certificateId: string;
  roster: Array<{
    id: string;
    fullName: string;
    rollNo: string | null;
    chosen: boolean;
    result: CertificateResult | null;
  }>;
  /** Already on the certificate, from classes not shown. */
  others: string[];
  /** A picture design, which ticks a box for each child. */
  withResults: boolean;
}) {
  const [state, formAction] = useActionState<CertificateState, FormData>(
    setRecipientsAction.bind(null, certificateId),
    {},
  );
  const [ticked, setTicked] = useState<Set<string>>(
    () => new Set(roster.filter((c) => c.chosen).map((c) => c.id)),
  );

  const [results, setResults] = useState<Record<string, string>>(() =>
    Object.fromEntries(roster.map((c) => [c.id, c.result ?? ''])),
  );

  const all = roster.length > 0 && ticked.size === roster.length;
  const toggle = (id: string) =>
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <form action={formAction} className="space-y-3">
      <FormError message={state.error} />
      <Toast message={state.success} />
      {others.map((id) => (
        <input key={id} type="hidden" name="keep" value={id} />
      ))}

      <label className="flex items-center gap-2 text-sm font-medium text-navy-950">
        <input
          type="checkbox"
          checked={all}
          onChange={() => setTicked(all ? new Set() : new Set(roster.map((c) => c.id)))}
          className="h-4 w-4 rounded border-navy-300 text-navy-900"
        />
        The whole class
      </label>

      {withResults && ticked.size > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          Tick the same box for everyone chosen here
          <Select
            className="!w-auto !py-1.5"
            value=""
            onChange={(event) => {
              const { value } = event.target;
              setResults((current) => ({
                ...current,
                ...Object.fromEntries([...ticked].map((id) => [id, value === 'NONE' ? '' : value])),
              }));
            }}
          >
            <option value="" disabled>
              Choose…
            </option>
            {RESULT_OPTIONS}
            <option value="NONE">No tick</option>
          </Select>
        </label>
      )}

      <ul className={`grid gap-1 sm:grid-cols-2 ${withResults ? '' : 'lg:grid-cols-3'}`}>
        {roster.map((child) => (
          <li key={child.id} className="flex items-center gap-2">
            <label className="flex min-w-0 grow items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                name="studentId"
                value={child.id}
                checked={ticked.has(child.id)}
                onChange={() => toggle(child.id)}
                className="h-4 w-4 rounded border-navy-300 text-navy-900"
              />
              <span className="text-navy-950">{child.fullName}</span>
              {child.rollNo && <span className="text-xs text-slate-400">#{child.rollNo}</span>}
            </label>
            {withResults && ticked.has(child.id) && (
              <Select
                name={`result-${child.id}`}
                aria-label={`Box ticked for ${child.fullName}`}
                className="!w-44 shrink-0 !py-1.5"
                value={results[child.id] ?? ''}
                onChange={(event) => {
                  const { value } = event.target;
                  setResults((current) => ({ ...current, [child.id]: value }));
                }}
              >
                <option value="">No tick</option>
                {RESULT_OPTIONS}
              </Select>
            )}
          </li>
        ))}
      </ul>

      <SubmitButton variant="secondary">Save children</SubmitButton>
    </form>
  );
}
