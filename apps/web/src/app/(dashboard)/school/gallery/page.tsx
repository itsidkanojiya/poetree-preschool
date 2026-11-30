import type { Metadata } from 'next';
import Link from 'next/link';
import type { GalleryDriveStatus, GalleryEventSummary } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { IconImage, IconPlus } from '@/components/icons';
import { DriveCard } from './forms';

export const metadata: Metadata = { title: 'Gallery · Poetree' };

function formatDate(value: string | null): string | null {
  if (!value) return null;
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What to say on the way back from Google's page. */
function driveFlash(params: {
  drive?: string;
  message?: string;
}): { tone: 'good' | 'bad'; message: string } | null {
  switch (params.drive) {
    case 'connected':
      return { tone: 'good', message: 'Google Drive connected. New photos go there.' };
    case 'cancelled':
      return { tone: 'bad', message: 'Google Drive was not connected — permission was not given.' };
    case 'error':
      return { tone: 'bad', message: params.message ?? 'Google Drive could not be connected.' };
    default:
      return null;
  }
}

/**
 * The school's photographs, one event at a time — Annual Function, Sports
 * Day — each an album of photos and videos with a cover, shown only to the
 * classes the office chose.
 */
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ drive?: string; message?: string }>;
}) {
  const [events, drive, params] = await Promise.all([
    apiFetch<GalleryEventSummary[]>('/gallery/events'),
    apiFetch<GalleryDriveStatus>('/gallery/drive'),
    searchParams,
  ]);

  return (
    <>
      <PageHeader
        title="Gallery"
        icon={<IconImage size={22} />}
        area="office"
        description="One event for each occasion, with its cover, photos and videos. Families see an event only if it is for their child's class."
        action={
          <Link
            href="/school/gallery/new"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-raised transition-colors hover:bg-amber-600"
          >
            <IconPlus size={17} />
            New event
          </Link>
        }
      />

      <div className="space-y-6">
        {events.length === 0 ? (
          <Card>
            <EmptyState
              title="No events yet"
              description="Create one for your next occasion — Annual Function, a trip, Sports Day — and add its photos and videos."
            />
            <div className="mt-4 text-center">
              <Link
                href="/school/gallery/new"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-semibold text-white hover:bg-amber-600"
              >
                <IconPlus size={17} />
                Create the first event
              </Link>
            </div>
          </Card>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {events.map((event) => {
              const fileId = event.cover?.url.split('/').pop();
              const cover = fileId
                ? `/attachments?id=${fileId}&variant=thumb`
                : event.coverVideo?.thumbnailUrl;
              const empty = event.photoCount === 0 && event.videoCount === 0;
              return (
                <li key={event.id}>
                  <Link
                    href={`/school/gallery/${event.id}`}
                    className="group block overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-navy-950/[0.07] transition hover:-translate-y-0.5 hover:shadow-raised"
                  >
                    <div className="relative aspect-[4/3] bg-amber-50">
                      {cover ? (
                        <img
                          src={cover}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span className="grid h-full place-items-center text-amber-400">
                          <IconImage size={40} />
                        </span>
                      )}
                      {empty && (
                        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-amber-800 shadow">
                          Add photos — families can’t see it yet
                        </span>
                      )}
                    </div>
                    <div className="space-y-2 p-4">
                      <p className="truncate font-display text-lg font-extrabold text-navy-950">
                        {event.name}
                      </p>
                      <p className="text-sm text-slate-600">
                        {[
                          formatDate(event.eventDate),
                          counted(event.photoCount, 'photo', 'photos'),
                          counted(event.videoCount, 'video', 'videos'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {event.visibleToAll ? (
                          <Pill tone="gold">Whole school</Pill>
                        ) : (
                          event.classrooms.map((classroom) => (
                            <Pill key={classroom.id}>{classroom.label.replace(' — ', ' ')}</Pill>
                          ))
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {drive.available && (
          <div className="max-w-2xl">
            <Card title="Google Drive" description="Where the gallery’s photos are kept.">
              <DriveCard status={drive} flash={driveFlash(params)} />
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
