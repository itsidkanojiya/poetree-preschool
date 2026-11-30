'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import type { AcademicYearSummary, ClassroomSummary, TeacherSummary } from '@poetree/shared';
import { Field, FieldSet, FormError, Input, Select } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { updateAcademicYearAction, updateClassroomAction, type EditState } from './actions';

const dateValue = (iso: string) => iso.slice(0, 10);

function Actions({ pending, label }: { pending: boolean; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <PendingButton pending={pending} pendingLabel="Saving…">
        {label}
      </PendingButton>
      <Link
        href="/school/classrooms"
        className="inline-flex min-h-[44px] items-center rounded-xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
      >
        Cancel
      </Link>
    </div>
  );
}

/**
 * A classroom's standard, section, class teacher and places. The year it
 * belongs to is fixed: children, registers and fees are filed under it.
 */
export function EditClassroomForm({
  classroom,
  teachers,
  classLevels,
}: {
  classroom: ClassroomSummary;
  teachers: TeacherSummary[];
  classLevels: Array<{ id: string; name: string }>;
}) {
  const [state, formAction, pending] = useActionState<EditState, FormData>(
    updateClassroomAction.bind(null, classroom.id),
    {},
  );

  return (
    <KeptForm action={formAction} className="space-y-6">
      <FormError message={state.error} />
      <FieldSet>
        <Field label="Academic year" hint="A class stays in its year.">
          <Input value={classroom.academicYear.name} disabled readOnly />
        </Field>
        <Field label="Class" required>
          <Select name="classLevelId" required defaultValue={classroom.classLevel.id}>
            {classLevels.map((level) => (
              <option key={level.id} value={level.id}>
                {level.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Section" required>
          <Input name="section" required maxLength={40} defaultValue={classroom.section} />
        </Field>
        <Field
          label="Places"
          hint={
            classroom.studentCount > 0
              ? `${classroom.studentCount} ${classroom.studentCount === 1 ? 'child is' : 'children are'} in it now, so at least ${classroom.studentCount}.`
              : 'Leave empty for no limit.'
          }
        >
          <Input
            name="capacity"
            type="number"
            min={Math.max(1, classroom.studentCount)}
            max={200}
            defaultValue={classroom.capacity ?? ''}
          />
        </Field>
        <Field label="Class teacher">
          <Select name="classTeacherId" defaultValue={classroom.classTeacher?.id ?? ''}>
            <option value="">Unassigned</option>
            {teachers.map((teacher) => (
              <option key={teacher.userId} value={teacher.userId}>
                {teacher.name}
              </option>
            ))}
          </Select>
        </Field>
      </FieldSet>
      <Actions pending={pending} label="Save classroom" />
    </KeptForm>
  );
}

/** A year's name and dates. Making it current is its own button on the list. */
export function EditAcademicYearForm({ year }: { year: AcademicYearSummary }) {
  const [state, formAction, pending] = useActionState<EditState, FormData>(
    updateAcademicYearAction.bind(null, year.id),
    {},
  );

  return (
    <KeptForm action={formAction} className="space-y-6">
      <FormError message={state.error} />
      <FieldSet>
        <Field label="Name" required hint="For example 2026-27.">
          <Input name="name" required minLength={4} maxLength={40} defaultValue={year.name} />
        </Field>
        <Field label="Starts" required>
          <Input name="startDate" type="date" required defaultValue={dateValue(year.startDate)} />
        </Field>
        <Field label="Ends" required hint="Cards issued for this year are valid until this day.">
          <Input name="endDate" type="date" required defaultValue={dateValue(year.endDate)} />
        </Field>
      </FieldSet>
      <Actions pending={pending} label="Save year" />
    </KeptForm>
  );
}
