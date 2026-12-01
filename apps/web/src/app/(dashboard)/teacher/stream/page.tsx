import type { Metadata } from 'next';
import { apiFetch } from '@/lib/api';
import { StreamScreen } from './screen';

export const metadata: Metadata = { title: 'Class stream · Poetree' };

export default async function ClassStreamPage({
  searchParams,
}: {
  searchParams: Promise<{ classroomId?: string }>;
}) {
  const [{ classroomId }, classrooms] = await Promise.all([
    searchParams,
    apiFetch<Array<{ id: string; label: string }>>('/me/classrooms'),
  ]);

  return (
    <StreamScreen
      base="/teacher/stream"
      classrooms={classrooms}
      description="Announcements and materials for parents of your class."
      classroomId={classroomId}
    />
  );
}
