import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ClassroomSummary, Paginated, TeacherSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { Card, PageHeader } from '@/components/ui/layout';
import { IconArrowLeft, IconClassroom } from '@/components/icons';
import { EditClassroomForm } from '../../forms';

export const metadata: Metadata = { title: 'Edit a classroom · Poetree' };

export default async function EditClassroomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID.test(id)) notFound();

  const [classroom, teachers, classLevels] = await Promise.all([
    apiFetch<ClassroomSummary>(`/classrooms/${id}`),
    apiFetch<Paginated<TeacherSummary>>('/teachers', { query: { pageSize: 100 } }),
    apiFetch<Array<{ id: string; name: string }>>('/class-levels'),
  ]);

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
        icon={<IconClassroom size={22} />}
        area="classes"
        title={`Edit ${classroom.classLevel.name} ${classroom.section}`}
        description={`${classroom.academicYear.name} · ${classroom.studentCount} ${classroom.studentCount === 1 ? 'child' : 'children'}`}
      />
      <div className="max-w-3xl">
        <Card>
          <EditClassroomForm
            classroom={classroom}
            teachers={teachers.items}
            classLevels={classLevels}
          />
        </Card>
      </div>
    </>
  );
}
