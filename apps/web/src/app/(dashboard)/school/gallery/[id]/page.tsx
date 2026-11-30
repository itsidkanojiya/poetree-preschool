import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ClassroomSummary, GalleryDriveStatus, GalleryEventDetail } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, PageHeader, Pill } from '@/components/ui/layout';
import { IconArrowLeft, IconImage, IconPlay, IconSettings, IconStar } from '@/components/icons';
import {
  CoverPicker,
  DeleteEventButton,
  EditEventForm,
  PhotoGrid,
  PhotoUploader,
  VideoForm,
  VideoGrid,
} from '../forms';

export const metadata: Metadata = { title: 'Event · Gallery · Poetree' };

type Tab = 'cover' | 'photos' | 'videos' | 'details';
const TABS: Tab[] = ['cover', 'photos', 'videos', 'details'];

/** Why photos cannot go up yet, when the school's Drive is the place for them. */
function uploadBlock(drive: GalleryDriveStatus): string | null {
  if (!drive.available) return null;
  if (!drive.connected) return 'Photos are kept in your school’s Google Drive. Connect it first.';
  if (drive.broken) return 'Google Drive access was removed. Connect it again first.';
  return null;
}

function formatDate(value: string | null): string | null {
  if (!value) return null;
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * One event: its three things to add — a thumbnail, photos, videos — each a
 * tab of its own, and its details apart from them. A new event opens here
 * straight after it is saved.
 */
export default async function GalleryEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; new?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [event, classrooms, drive] = await Promise.all([
    apiFetch<GalleryEventDetail>(`/gallery/events/${id}`),
    apiFetch<ClassroomSummary[]>('/classrooms'),
    apiFetch<GalleryDriveStatus>('/gallery/drive'),
  ]);
  const tab: Tab = (TABS as string[]).includes(query.tab ?? '')
    ? (query.tab as Tab)
    : query.new
      ? 'cover'
      : 'photos';
  const blocked = uploadBlock(drive);
  const href = (key: Tab) => `/school/gallery/${event.id}?tab=${key}`;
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
            All events
          </Link>
        }
        icon={<IconImage size={22} />}
        area="office"
        title={event.name}
        description={formatDate(event.eventDate) ?? undefined}
      />

      <div className="-mt-4 mb-5 flex flex-wrap gap-1.5">
        {event.visibleToAll ? (
          <Pill tone="gold">Every family in the school</Pill>
        ) : (
          event.classrooms.map((c) => <Pill key={c.id}>{c.label.replace(' — ', ' ')}</Pill>)
        )}
      </div>

      {query.new && (
        <p className="mb-5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-100">
          ✓ Event saved. Now add its thumbnail, photos and videos — step 2 of 2.
        </p>
      )}

      {/* The three things an event is made of, and its details. */}
      <nav aria-label="This event" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Option
          href={href('cover')}
          active={tab === 'cover'}
          icon={<IconStar size={22} />}
          title="Thumbnail"
          detail={event.coverChosen ? 'Chosen' : event.cover ? 'First photo' : 'Not set'}
          tone="amber"
        />
        <Option
          href={href('photos')}
          active={tab === 'photos'}
          icon={<IconImage size={22} />}
          title="Photos"
          detail={`${event.photoCount} ${event.photoCount === 1 ? 'photo' : 'photos'}`}
          tone="sky"
        />
        <Option
          href={href('videos')}
          active={tab === 'videos'}
          icon={<IconPlay size={22} />}
          title="Videos"
          detail={`${event.videoCount} ${event.videoCount === 1 ? 'video' : 'videos'}`}
          tone="violet"
        />
        <Option
          href={href('details')}
          active={tab === 'details'}
          icon={<IconSettings size={22} />}
          title="Details"
          detail="Name, date, classes"
          tone="slate"
        />
      </nav>

      {tab === 'cover' && (
        <Card title="Thumbnail" description="The picture families see first in the gallery.">
          <CoverPicker event={event} blocked={blocked} />
        </Card>
      )}

      {tab === 'photos' && (
        <div className="space-y-5">
          <Card
            title="Add photos"
            description={
              drive.available && drive.connected && !drive.broken
                ? `Kept in ${drive.email ?? 'the school'}’s Google Drive.`
                : 'Choose many at once. Each is made smaller before it is sent.'
            }
          >
            <PhotoUploader eventId={event.id} blocked={blocked} />
          </Card>
          <Card title={`Photos (${event.photoCount})`}>
            <PhotoGrid event={event} />
          </Card>
        </div>
      )}

      {tab === 'videos' && (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.4fr]">
          <Card
            title="Add a video"
            description="Upload it to the school’s YouTube channel as Unlisted, then paste the link."
          >
            <VideoForm eventId={event.id} />
          </Card>
          <Card title={`Videos (${event.videoCount})`}>
            <VideoGrid event={event} />
          </Card>
        </div>
      )}

      {tab === 'details' && (
        <div className="max-w-2xl space-y-5">
          <Card title="Details" description="The name, the date, and which classes see it.">
            <EditEventForm event={event} classrooms={current} />
          </Card>
          <section className="rounded-3xl bg-rose-50/60 p-5 ring-1 ring-rose-100">
            <h2 className="font-display text-lg font-extrabold text-rose-900">Delete this event</h2>
            <p className="mt-1 text-sm text-rose-900/80">
              It goes from every family’s gallery, with its photos. This cannot be undone.
            </p>
            <div className="mt-3">
              <DeleteEventButton event={event} />
            </div>
          </section>
        </div>
      )}
    </>
  );
}

const TONES = {
  amber: 'bg-amber-100 text-amber-700',
  sky: 'bg-sky-100 text-sky-700',
  violet: 'bg-violet-100 text-violet-700',
  slate: 'bg-slate-100 text-slate-600',
} as const;

function Option({
  href,
  active,
  icon,
  title,
  detail,
  tone,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  title: string;
  detail: string;
  tone: keyof typeof TONES;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-[72px] items-center gap-3 rounded-3xl bg-white p-4 shadow-card transition ${
        active ? 'ring-2 ring-navy-900' : 'ring-1 ring-navy-950/[0.07] hover:-translate-y-0.5'
      }`}
    >
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${TONES[tone]}`}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-display text-base font-extrabold text-navy-950">{title}</span>
        <span className="block truncate text-xs text-slate-500">{detail}</span>
      </span>
    </Link>
  );
}
