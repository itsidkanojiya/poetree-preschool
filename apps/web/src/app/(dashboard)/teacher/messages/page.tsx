import type { Metadata } from 'next';
import type { AttendanceSheet } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { MessagesScreen } from '../../school/messages/screen';

export const metadata: Metadata = { title: 'Messages · Poetree' };

/** Messages to families, from a teacher: the families of their own classes. */
export default async function TeacherMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ classroomId?: string; unread?: string }>;
}) {
  const [params, classrooms] = await Promise.all([
    searchParams,
    apiFetch<Array<{ id: string; label: string }>>('/me/classrooms'),
  ]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  return (
    <MessagesScreen
      base="/teacher/messages"
      classrooms={classrooms}
      childrenOf={async (classroomId) => {
        // The class register lists exactly the children a teacher may reach.
        const sheet = await apiFetch<AttendanceSheet>('/attendance/sheet', {
          query: { classroomId, date: today },
        });
        return sheet.rows.map((row) => ({ id: row.studentId, name: row.fullName }));
      }}
      {...params}
    />
  );
}
