import type { Metadata } from 'next';
import type { ClassroomSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { HomeworkScreen } from '../../teacher/homework/screen';

export const metadata: Metadata = { title: 'Homework · Poetree' };

/**
 * Homework from the school office: for any class, and every teacher's
 * homework to correct. The current year's classes are the ones offered.
 */
export default async function SchoolHomeworkPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string; saved?: string; deleted?: string }>;
}) {
  const [params, classrooms] = await Promise.all([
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
    <HomeworkScreen
      base="/school/homework"
      classrooms={offered}
      description="Set homework for any class, correct what teachers set, and see who has done it."
      {...params}
    />
  );
}
