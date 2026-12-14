'use client';

import { useActionState } from 'react';
import { Field, FormError, Input, Select, SubmitButton } from '@/components/ui/form';
import { Notice } from '@/components/ui/layout';
import { submitEnquiryAction, type EnquiryState } from './actions';

interface Standard {
  id: string;
  name: string;
}

export function EnquiryForm({
  code,
  schoolName,
  standards,
}: {
  code: string;
  schoolName: string;
  standards: Standard[];
}) {
  const [state, formAction] = useActionState<EnquiryState, FormData>(
    submitEnquiryAction.bind(null, code),
    {},
  );

  if (state.received) {
    return (
      <Notice tone="success" title="Thank you — we have your number">
        <p>Someone from {schoolName} will ring you back. You do not need to do anything else.</p>
      </Notice>
    );
  }

  const kept = state.values ?? {};

  return (
    <form action={formAction} className="space-y-5">
      <FormError message={state.error} />

      <Field label="Your name">
        <Input
          id="parentName"
          name="parentName"
          autoComplete="name"
          required
          defaultValue={kept.parentName}
        />
      </Field>

      <Field label="Your mobile number" hint="So the school can ring you.">
        <Input
          id="parentPhone"
          name="parentPhone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          defaultValue={kept.parentPhone}
        />
      </Field>

      <Field label="Your email" hint="Optional.">
        <Input
          id="parentEmail"
          name="parentEmail"
          type="email"
          autoComplete="email"
          defaultValue={kept.parentEmail}
        />
      </Field>

      <Field label="Your child’s name" hint="Optional.">
        <Input id="childName" name="childName" defaultValue={kept.childName} />
      </Field>

      {standards.length > 0 ? (
        <Field label="Which class?" hint="Optional.">
          <Select id="classLevelId" name="classLevelId" defaultValue={kept.classLevelId ?? ''}>
            <option value="">Not sure yet</option>
            {standards.map((standard) => (
              <option key={standard.id} value={standard.id}>
                {standard.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      <Field label="Your child’s age in months" hint="Optional.">
        <Input
          id="childAgeMonths"
          name="childAgeMonths"
          type="number"
          min={0}
          max={240}
          defaultValue={kept.childAgeMonths}
        />
      </Field>

      <SubmitButton>Send my details</SubmitButton>
    </form>
  );
}
