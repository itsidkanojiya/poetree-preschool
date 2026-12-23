'use client';

import { useActionState } from 'react';
import {
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_STATUS_LABELS,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABELS,
  type StaffRecord,
} from '@poetree/shared';
import { Field, FieldSet, FormError, Input, Select, Textarea } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { saveRecordAction, type StaffState } from '../../actions';

export function RecordForm({
  record,
  managers,
  departments,
  designations,
}: {
  record: StaffRecord;
  managers: Array<{ id: string; name: string }>;
  /** Words already used for others, offered so one job is not spelt three ways. */
  departments: string[];
  designations: string[];
}) {
  const [state, formAction, pending] = useActionState<StaffState, FormData>(
    saveRecordAction.bind(null, record.userId),
    {},
  );

  return (
    <KeptForm action={formAction} className="space-y-6">
      <FormError message={state.error} />
      <Toast message={state.success} />
      <FieldSet legend="Job">
        <Field label="Employee number">
          <Input name="employeeCode" maxLength={40} defaultValue={record.employeeCode ?? ''} />
        </Field>
        <Field label="Joined on">
          <Input type="date" name="joinedAt" defaultValue={record.joinedAt ?? ''} />
        </Field>
        <Field label="Job title" hint="Such as: Nursery teacher">
          <Input
            name="designation"
            maxLength={80}
            list="designations"
            defaultValue={record.designation ?? ''}
          />
        </Field>
        <Field label="Department">
          <Input
            name="department"
            maxLength={80}
            list="departments"
            defaultValue={record.department ?? ''}
          />
        </Field>
        <Field label="Employment">
          <Select name="employmentType" defaultValue={record.employmentType}>
            {EMPLOYMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {EMPLOYMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status" hint="Someone resigned or terminated can no longer check in.">
          <Select name="employmentStatus" defaultValue={record.employmentStatus}>
            {EMPLOYMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {EMPLOYMENT_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reports to">
          <Select name="reportsToId" defaultValue={record.reportsTo?.id ?? ''}>
            <option value="">Nobody chosen</option>
            {managers
              .filter((person) => person.id !== record.userId)
              .map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Qualification">
          <Input name="qualification" maxLength={160} defaultValue={record.qualification ?? ''} />
        </Field>
      </FieldSet>
      <Field label="Experience before joining">
        <Textarea
          name="experience"
          rows={2}
          maxLength={300}
          defaultValue={record.experience ?? ''}
        />
      </Field>
      <FieldSet legend="In an emergency">
        <Field label="Contact’s name">
          <Input
            name="emergencyContactName"
            maxLength={120}
            defaultValue={record.emergencyContactName ?? ''}
          />
        </Field>
        <Field label="Contact’s phone">
          <Input
            type="tel"
            name="emergencyContactPhone"
            defaultValue={record.emergencyContactPhone ?? ''}
          />
        </Field>
      </FieldSet>
      <Field label="Home address">
        <Textarea name="address" rows={2} maxLength={300} defaultValue={record.address ?? ''} />
      </Field>
      <datalist id="designations">
        {designations.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="departments">
        {departments.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <PendingButton pending={pending} pendingLabel="Saving…">
        Save
      </PendingButton>
    </KeptForm>
  );
}
