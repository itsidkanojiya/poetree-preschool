import Link from 'next/link';
import type { Metadata } from 'next';
import type { ClassroomSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, PageHeader } from '@/components/ui/layout';
import { IconArrowLeft } from '@/components/icons';
import { AddStudentForm, type StudentPrefill } from './add-student-form';
import { ID } from '@/lib/document-proxy';
import type { LeadSummary } from '@poetree/shared';

export const metadata: Metadata = { title: 'Add a student · Poetree' };

/**
 * Add a child, and the parent who will hold their account.
 *
 * `?from=<enquiry id>` fills in what the family already typed at the gate, so
 * the office does not key the same details a second time. Anything that
 * cannot be read — a deleted enquiry, another school's — simply opens the
 * empty form rather than failing.
 */
export default async function NewStudentPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;

  const enquiry =
    from && ID.test(from)
      ? await apiFetch<LeadSummary>(`/leads/${from}`, { redirectOnAuthFailure: false }).catch(
          () => null,
        )
      : null;

  const prefill: StudentPrefill | undefined = enquiry
    ? {
        firstName: enquiry.student.firstName ?? undefined,
        middleName: enquiry.student.middleName ?? undefined,
        lastName: enquiry.student.lastName ?? undefined,
        dateOfBirth: enquiry.student.dateOfBirth?.slice(0, 10),
        bloodGroup: enquiry.student.bloodGroup ?? undefined,
        family: {
          relation: enquiry.relation,
          name: enquiry.guardianName,
          phone: enquiry.phone,
          email: enquiry.email ?? undefined,
          address: enquiry.address ?? undefined,
        },
      }
    : undefined;

  const [classrooms, numbering] = await Promise.all([
    apiFetch<ClassroomSummary[]>('/classrooms'),
    apiFetch<{ mode: 'AUTO' | 'MANUAL'; next: string }>('/students/next-admission-no'),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href="/school/students"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-navy-900"
          >
            <IconArrowLeft size={16} />
            All students
          </Link>
        }
        title="Add a student"
        description="The child and their parent together. Everything about the child then reaches the family through that parent’s app."
      />
      <div className="max-w-3xl">
        <Card>
          <AddStudentForm classrooms={classrooms} numbering={numbering} prefill={prefill} />
        </Card>
      </div>
    </>
  );
}
