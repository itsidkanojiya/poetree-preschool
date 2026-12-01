import type { Metadata } from 'next';
import { apiFetch } from '@/lib/api';
import { HomeworkScreen } from './screen';

export const metadata: Metadata = { title: 'Homework · Poetree' };

export default async function TeacherHomeworkPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string; saved?: string; deleted?: string }>;
}) {
  const [params, classrooms] = await Promise.all([
    searchParams,
    apiFetch<Array<{ id: string; label: string }>>('/me/classrooms'),
  ]);

  return (
    <HomeworkScreen
      base="/teacher/homework"
      classrooms={classrooms}
      description="Set work, correct it, and mark who has done it."
      {...params}
    />
  );
}
