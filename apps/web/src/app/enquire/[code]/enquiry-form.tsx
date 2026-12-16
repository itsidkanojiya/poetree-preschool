'use client';

import { useActionState, useState } from 'react';
import {
  Field,
  FieldSet,
  FormError,
  Input,
  Select,
  SubmitButton,
  Textarea,
} from '@/components/ui/form';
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
  const kept = state.values ?? {};
  const [secondIsGuardian, setSecondIsGuardian] = useState(
    kept.secondContactRelation === 'GUARDIAN',
  );

  if (state.received) {
    return (
      <Notice tone="success" title="Thank you — we have your details">
        <p>Someone from {schoolName} will ring you back. You do not need to do anything else.</p>
      </Notice>
    );
  }

  return (
    <form action={formAction} className="space-y-8">
      <FormError message={state.error} />

      <FieldSet legend="Your child">
        <Field label="First name" required>
          <Input
            name="studentFirstName"
            required
            maxLength={60}
            defaultValue={kept.studentFirstName}
          />
        </Field>
        <Field label="Father’s name" hint="Your child’s middle name.">
          <Input name="studentMiddleName" maxLength={60} defaultValue={kept.studentMiddleName} />
        </Field>
        <Field label="Surname">
          <Input name="studentLastName" maxLength={60} defaultValue={kept.studentLastName} />
        </Field>
        <Field label="Date of birth" required>
          <Input
            name="studentDateOfBirth"
            type="date"
            required
            defaultValue={kept.studentDateOfBirth}
          />
        </Field>
        {standards.length > 0 ? (
          <Field label="Which class?" hint="Leave it if you are not sure.">
            <Select name="classLevelId" defaultValue={kept.classLevelId ?? ''}>
              <option value="">Not sure yet</option>
              {standards.map((standard) => (
                <option key={standard.id} value={standard.id}>
                  {standard.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Blood group" hint="Optional.">
          <Input name="bloodGroup" maxLength={8} defaultValue={kept.bloodGroup} />
        </Field>
      </FieldSet>

      <FieldSet legend="You">
        <Field label="Your name" required>
          <Input
            name="guardianName"
            required
            autoComplete="name"
            defaultValue={kept.guardianName}
          />
        </Field>
        <Field label="You are the child’s" required>
          <Select name="relation" defaultValue={kept.relation ?? 'FATHER'}>
            <option value="FATHER">Father</option>
            <option value="MOTHER">Mother</option>
            <option value="GUARDIAN">Guardian</option>
            <option value="OTHER">Other</option>
          </Select>
        </Field>
        <Field label="Your mobile number" required hint="The school will ring this one.">
          <Input
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            defaultValue={kept.phone}
          />
        </Field>
        <Field label="Your email" required>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={kept.email}
          />
        </Field>
        <Field label="Where you live" required>
          <Textarea name="address" rows={2} required maxLength={300} defaultValue={kept.address} />
        </Field>
      </FieldSet>

      <FieldSet legend="A second number">
        <Field label="Whose it is" required>
          <Select
            name="secondContactRelation"
            defaultValue={kept.secondContactRelation ?? 'MOTHER'}
            onChange={(event) => setSecondIsGuardian(event.target.value === 'GUARDIAN')}
          >
            <option value="MOTHER">The mother’s</option>
            <option value="GUARDIAN">A guardian’s</option>
          </Select>
        </Field>
        <Field
          label={secondIsGuardian ? 'Guardian’s name' : 'Mother’s name'}
          required={secondIsGuardian}
        >
          <Input name="motherName" maxLength={120} defaultValue={kept.motherName} />
        </Field>
        <Field
          label="The second mobile number"
          required
          hint="Rung when the first does not answer."
        >
          <Input
            name="motherPhone"
            type="tel"
            inputMode="tel"
            required
            defaultValue={kept.motherPhone}
          />
        </Field>
        <Field label="Their email" hint="Optional.">
          <Input name="motherEmail" type="email" defaultValue={kept.motherEmail} />
        </Field>
      </FieldSet>

      <SubmitButton>Send my details</SubmitButton>
    </form>
  );
}
