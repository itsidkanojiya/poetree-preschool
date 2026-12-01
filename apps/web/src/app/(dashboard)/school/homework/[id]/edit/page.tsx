import type { Metadata } from 'next';
import { EditHomeworkScreen } from '../../../../teacher/homework/screen';

export const metadata: Metadata = { title: 'Edit homework · Poetree' };

export default async function EditSchoolHomeworkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EditHomeworkScreen base="/school/homework" id={id} />;
}
