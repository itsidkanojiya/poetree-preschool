import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { AcademicYearSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { Card, PageHeader } from '@/components/ui/layout';
import { IconArrowLeft, IconCalendar } from '@/components/icons';
import { EditAcademicYearForm } from '../../../forms';

export const metadata: Metadata = { title: 'Edit an academic year · Poetree' };

export default async function EditAcademicYearPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!ID.test(id)) notFound();

  const years = await apiFetch<AcademicYearSummary[]>('/academic-years');
  const year = years.find((candidate) => candidate.id === id);
  if (!year) notFound();

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href="/school/classrooms"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-navy-900"
          >
            <IconArrowLeft size={16} />
            All classrooms
          </Link>
        }
        icon={<IconCalendar size={22} />}
        area="classes"
        title={`Edit ${year.name}`}
        description="Two years never overlap: every day belongs to one year's registers and fees."
      />
      <div className="max-w-3xl">
        <Card>
          <EditAcademicYearForm year={year} />
        </Card>
      </div>
    </>
  );
}
