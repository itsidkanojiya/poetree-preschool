import type { Metadata } from 'next';
import Link from 'next/link';
import type { ClassroomSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, PageHeader } from '@/components/ui/layout';
import { IconArrowLeft, IconImage } from '@/components/icons';
import { NewEventForm } from '../forms';

export const metadata: Metadata = { title: 'New event · Gallery · Poetree' };

/**
 * Step one of an event: what it was, when, and which classes see it. Saving
 * opens the event, where its thumbnail, photos and videos are added.
 */
export default async function NewGalleryEventPage() {
  const classrooms = await apiFetch<ClassroomSummary[]>('/classrooms');
  // This year's classes; every class when no year is ticked current.
  const current = classrooms.some((c) => c.academicYear.isCurrent)
    ? classrooms.filter((c) => c.academicYear.isCurrent)
    : classrooms;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href="/school/gallery"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-navy-900"
          >
            <IconArrowLeft size={16} />
            Gallery
          </Link>
        }
        icon={<IconImage size={22} />}
        area="office"
        title="New event"
        description="Step 1 of 2 — name the event and choose the classes. Then add its thumbnail, photos and videos."
      />
      <div className="max-w-2xl">
        <Card>
          <NewEventForm classrooms={current} />
        </Card>
      </div>
    </>
  );
}
