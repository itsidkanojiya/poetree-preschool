import type { Metadata } from 'next';
import { EditHomeworkScreen } from '../../screen';

export const metadata: Metadata = { title: 'Edit homework · Poetree' };

export default async function EditTeacherHomeworkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EditHomeworkScreen base="/teacher/homework" id={id} />;
}
