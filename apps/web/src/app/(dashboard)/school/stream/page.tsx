import type { Metadata } from 'next';
import type { ClassroomSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { StreamScreen } from '../../teacher/stream/screen';

export const metadata: Metadata = { title: 'Class stream · Poetree' };

/**
 * The class stream from the school office: any class of the current year, to
 * post to and to tidy. Teachers write to their own classes from their login.
 */
export default async function SchoolStreamPage({
  searchParams,
}: {
  searchParams: Promise<{ classroomId?: string }>;
}) {
  const [{ classroomId }, classrooms] = await Promise.all([
    searchParams,
    apiFetch<ClassroomSummary[]>('/classrooms'),
  ]);
  const anyCurrent = classrooms.some((classroom) => classroom.academicYear.isCurrent);
  const offered = classrooms
    .filter((classroom) => !anyCurrent || classroom.academicYear.isCurrent)
    .sort(
      (a, b) =>
        a.classLevel.name.localeCompare(b.classLevel.name) || a.section.localeCompare(b.section),
    )
    .map((classroom) => ({
      id: classroom.id,
      label: `${classroom.classLevel.name} ${classroom.section}`,
    }));

  return (
    <StreamScreen
      base="/school/stream"
      classrooms={offered}
      description="Announcements and materials for a class's parents. They read it in the app under Class Stream."
      classroomId={classroomId}
    />
  );
}
