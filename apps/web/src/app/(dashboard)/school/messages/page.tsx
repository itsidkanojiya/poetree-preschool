import type { Metadata } from 'next';
import type { ClassroomSummary, Paginated, StudentSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { MessagesScreen } from './screen';

export const metadata: Metadata = { title: 'Messages · Poetree' };

/** Messages to families, from the school office: any class of this year. */
export default async function SchoolMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ classroomId?: string; unread?: string }>;
}) {
  const [params, classrooms] = await Promise.all([
    searchParams,
    apiFetch<ClassroomSummary[]>('/classrooms'),
  ]);
  const anyCurrent = classrooms.some((classroom) => classroom.academicYear.isCurrent);
  const offered = classrooms
    .filter(
      (classroom) =>
        (!anyCurrent || classroom.academicYear.isCurrent) && classroom.studentCount > 0,
    )
    .sort(
      (a, b) =>
        a.classLevel.name.localeCompare(b.classLevel.name) || a.section.localeCompare(b.section),
    )
    .map((classroom) => ({
      id: classroom.id,
      label: `${classroom.classLevel.name} ${classroom.section}`,
    }));

  return (
    <MessagesScreen
      base="/school/messages"
      classrooms={offered}
      childrenOf={async (classroomId) => {
        const page = await apiFetch<Paginated<StudentSummary>>('/students', {
          query: { classroomId, pageSize: 100 },
        });
        return page.items.map((student) => ({ id: student.id, name: student.fullName }));
      }}
      {...params}
    />
  );
}
