'use client';

import { useActionState, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ClassroomSummary, GalleryDriveStatus, GalleryEventDetail } from '@poetree/shared';
import {
  Button,
  Field,
  FieldSet,
  FormError,
  Input,
  SubmitButton,
  Textarea,
} from '@/components/ui/form';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { Toast } from '@/components/ui/toast';
import {
  addVideoAction,
  connectDriveAction,
  createEventAction,
  deleteEventAction,
  disconnectDriveAction,
  moveToDriveAction,
  refreshEventAction,
  removePhotoAction,
  removeVideoAction,
  setCoverAction,
  updateEventAction,
  uploadCoverAction,
  uploadPhotoAction,
  type GalleryState,
} from './actions';
import { shrinkForGallery, thumbnailForGallery } from './shrink';

const classLabel = (classroom: ClassroomSummary) =>
  `${classroom.classLevel.name} ${classroom.section}`;

/**
 * Who may see an event: the whole school, or the classes ticked.
 *
 * The classes are hidden while "whole school" is ticked, so nobody ticks both
 * and wonders which one wins.
 */
function AudienceFields({
  classrooms,
  visibleToAll: initialAll = false,
  selected = [],
}: {
  classrooms: ClassroomSummary[];
  visibleToAll?: boolean;
  selected?: string[];
}) {
  const [visibleToAll, setVisibleToAll] = useState(initialAll);

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-semibold text-navy-950">Classes — who can see it</legend>

      <label className="flex items-start gap-2.5 text-sm text-navy-950">
        <input
          type="checkbox"
          name="visibleToAll"
          checked={visibleToAll}
          onChange={(event) => setVisibleToAll(event.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-navy-300"
        />
        <span>
          <span className="block font-medium">Every family in the school</span>
          <span className="block text-xs text-slate-500">
            For school-wide occasions. Otherwise, only the classes ticked below.
          </span>
        </span>
      </label>

      {!visibleToAll && (
        <div className="grid gap-2 sm:grid-cols-2">
          {classrooms.length === 0 && (
            <p className="text-xs text-slate-500">
              No classes this year yet — add one under Classrooms first.
            </p>
          )}
          {classrooms.map((classroom) => (
            <label
              key={classroom.id}
              className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-navy-950 ring-1 ring-navy-950/10 has-[:checked]:bg-amber-50 has-[:checked]:ring-2 has-[:checked]:ring-amber-400"
            >
              <input
                type="checkbox"
                name="classroomIds"
                value={classroom.id}
                defaultChecked={selected.includes(classroom.id)}
                className="h-4 w-4 rounded border-navy-300 text-amber-500"
              />
              {classLabel(classroom)}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function NewEventForm({ classrooms }: { classrooms: ClassroomSummary[] }) {
  const [state, formAction] = useActionState<GalleryState, FormData>(createEventAction, {});

  return (
    <form action={formAction} className="space-y-5">
      <FormError message={state.error} />

      <FieldSet>
        <Field label="Event name" required>
          <Input name="name" required placeholder="Sports Day" />
        </Field>
        <Field label="Date">
          <Input name="eventDate" type="date" />
        </Field>
      </FieldSet>

      <Field label="About it" hint="Optional — a line shown above the photos.">
        <Textarea name="description" rows={2} maxLength={500} />
      </Field>

      <AudienceFields classrooms={classrooms} />

      <SubmitButton pendingLabel="Saving…">Save and continue →</SubmitButton>
    </form>
  );
}

export function EditEventForm({
  event,
  classrooms,
}: {
  event: GalleryEventDetail;
  classrooms: ClassroomSummary[];
}) {
  const [state, formAction] = useActionState<GalleryState, FormData>(
    updateEventAction.bind(null, event.id),
    {},
  );

  return (
    <form action={formAction} className="space-y-5">
      <FormError message={state.error} />
      <Toast message={state.success} />

      <FieldSet>
        <Field label="Event name" required>
          <Input name="name" required defaultValue={event.name} />
        </Field>
        <Field label="Date">
          <Input name="eventDate" type="date" defaultValue={event.eventDate?.slice(0, 10) ?? ''} />
        </Field>
      </FieldSet>

      <Field label="About it">
        <Textarea
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={event.description ?? ''}
        />
      </Field>

      <AudienceFields
        classrooms={classrooms}
        visibleToAll={event.visibleToAll}
        selected={event.classrooms.map((classroom) => classroom.id)}
      />

      <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
    </form>
  );
}

/**
 * Choosing photos, shrinking each one here in the browser, and sending them one
 * at a time with a running count — a school uploads forty photos from a sports
 * day, and a single spinner for all forty tells them nothing.
 *
 * Each goes with a small copy for grids, made here too, so a parent scrolling
 * an event downloads a few kilobytes a photo rather than a megabyte.
 */
export function PhotoUploader({
  eventId,
  blocked,
  target = 'photos',
}: {
  eventId: string;
  /** Why photos cannot be added yet — the school's Drive is not connected. */
  blocked?: string | null;
  /** Many photos into the event, or one picture as its cover. */
  target?: 'photos' | 'cover';
}) {
  const cover = target === 'cover';
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [, startTransition] = useTransition();

  async function send(files: FileList) {
    const chosen = Array.from(files);
    setProblems([]);
    setProgress({ done: 0, total: chosen.length });

    const failed: string[] = [];

    for (const [index, file] of chosen.entries()) {
      try {
        const small = await shrinkForGallery(file);
        const thumb = await thumbnailForGallery(small);
        const body = new FormData();
        // Named .jpg because that is what it now is, whatever it started as.
        body.append('photo', new File([small], toJpegName(file.name), { type: small.type }));
        body.append('thumb', new File([thumb], 'small.jpg', { type: 'image/jpeg' }));

        const result = await (cover ? uploadCoverAction : uploadPhotoAction)(eventId, body);
        if (result.error) failed.push(`${file.name}: ${result.error}`);
      } catch (error) {
        failed.push(error instanceof Error ? error.message : `${file.name}: could not be read`);
      }
      setProgress({ done: index + 1, total: chosen.length });
    }

    setProblems(failed);
    setProgress(null);
    if (input.current) input.current.value = '';
    startTransition(() => refreshEventAction(eventId));
  }

  if (blocked) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-navy-200 px-6 py-8 text-center">
        <p className="text-sm font-semibold text-navy-950">{blocked}</p>
        <Link
          href="/school/gallery"
          className="mt-1 inline-block text-xs font-medium text-navy-700 underline"
        >
          Connect it on the Gallery page
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
          progress ? 'border-navy-200 bg-navy-50/50' : 'border-navy-200 hover:border-navy-400 hover:bg-navy-50'
        }`}
      >
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple={!cover}
          disabled={progress !== null}
          className="sr-only"
          onChange={(event) => event.target.files && send(event.target.files)}
        />
        {progress ? (
          <>
            <span className="text-sm font-semibold text-navy-950">
              Uploading {progress.done} of {progress.total}…
            </span>
            <span className="h-1.5 w-48 overflow-hidden rounded-full bg-navy-100">
              <span
                className="block h-full rounded-full bg-navy-900 transition-all"
                style={{ width: `${(progress.done / progress.total) * 100}%` }}
              />
            </span>
          </>
        ) : (
          <>
            <span className="text-sm font-semibold text-navy-950">
              {cover ? 'Upload a cover picture' : 'Choose photos — as many as you like'}
            </span>
            <span className="text-xs text-slate-500">
              Any size — each is shrunk to under 1 MB before it is sent.
            </span>
          </>
        )}
      </label>

      {problems.length > 0 && (
        <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          <p className="mb-1 font-semibold">
            {problems.length} {problems.length === 1 ? 'photo was' : 'photos were'} not added:
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function toJpegName(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '') || 'photo';
  return `${stem}.jpg`;
}

/**
 * The photos already in the event: each can be made the cover, or removed.
 * The buttons are always shown — a touchscreen has no hover.
 */
export function PhotoGrid({ event }: { event: GalleryEventDetail }) {
  if (event.photos.length === 0) {
    return (
      <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
        No photos yet. Families will not see this event until it has at least one photo or video.
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {event.photos.map((photo) => {
        const fileId = photo.url.split('/').pop();
        const isCover = event.coverChosen && event.cover?.id === photo.id;
        return (
          <li
            key={photo.id}
            className={`overflow-hidden rounded-2xl bg-white ring-1 ${
              isCover ? 'ring-2 ring-amber-400' : 'ring-navy-950/10'
            }`}
          >
            <div className="relative">
              {/* A plain img: a picture from our own API through the portal's
                  authenticated attachment route. */}
              <img
                src={`/attachments?id=${fileId}&variant=thumb`}
                alt={photo.caption ?? ''}
                className="aspect-square w-full object-cover"
                loading="lazy"
              />
              {isCover && (
                <span className="absolute left-2 top-2 rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                  Cover
                </span>
              )}
            </div>
            <div className="flex gap-1 p-1.5">
              {!isCover && (
                <form action={setCoverAction.bind(null, event.id, photo.id)} className="flex-1">
                  <button
                    type="submit"
                    className="min-h-[36px] w-full rounded-lg px-2 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                  >
                    Make cover
                  </button>
                </form>
              )}
              <form action={removePhotoAction.bind(null, event.id, photo.id)} className="flex-1">
                <button
                  type="submit"
                  className="min-h-[36px] w-full rounded-lg px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Remove
                </button>
              </form>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The cover families see first: upload a picture just for it, or pick one of
 * the event's photos. With neither, the first photo stands in.
 */
export function CoverPicker({
  event,
  blocked,
}: {
  event: GalleryEventDetail;
  blocked?: string | null;
}) {
  const fileId = event.cover?.url.split('/').pop();
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
      <div>
        <p className="mb-2 text-sm font-semibold text-navy-950">Families see this first</p>
        <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-navy-950/10">
          {fileId ? (
            <img src={`/attachments?id=${fileId}`} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full place-items-center px-6 text-center text-sm text-slate-500">
              No cover yet. Upload one, or add photos and pick one.
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {event.coverChosen
            ? 'Chosen by you.'
            : fileId
              ? 'The first photo, until you choose one.'
              : ''}
        </p>
        {event.coverChosen && (
          <form action={setCoverAction.bind(null, event.id, null)} className="mt-2">
            <button
              type="submit"
              className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-slate-600 ring-1 ring-navy-950/10 hover:bg-slate-50"
            >
              Use the first photo instead
            </button>
          </form>
        )}
      </div>

      <div className="space-y-5">
        <div>
          <p className="mb-2 text-sm font-semibold text-navy-950">1 · Upload a cover</p>
          <PhotoUploader eventId={event.id} blocked={blocked} target="cover" />
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-navy-950">2 · Or use one of the photos</p>
          {event.photos.length === 0 ? (
            <p className="text-sm text-slate-500">Add photos first, then pick one here.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {event.photos.map((photo) => {
                const id = photo.url.split('/').pop();
                const chosen = event.coverChosen && event.cover?.id === photo.id;
                return (
                  <li key={photo.id}>
                    <form action={setCoverAction.bind(null, event.id, photo.id)}>
                      <button
                        type="submit"
                        aria-label={chosen ? 'The cover' : 'Use this photo as the cover'}
                        aria-pressed={chosen}
                        className={`block w-full overflow-hidden rounded-xl ring-2 transition ${
                          chosen ? 'ring-amber-400' : 'ring-transparent hover:ring-amber-200'
                        }`}
                      >
                        <img
                          src={`/attachments?id=${id}&variant=thumb`}
                          alt=""
                          className="aspect-square w-full object-cover"
                          loading="lazy"
                        />
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A video by its YouTube link. The video stays on the school's own channel
 * and plays from there; nothing of it is stored on Poetree.
 */
export function VideoForm({ eventId }: { eventId: string }) {
  const [state, formAction] = useActionState<GalleryState, FormData>(
    addVideoAction.bind(null, eventId),
    {},
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state.error} />
      <Toast message={state.success} />

      <Field
        label="YouTube link"
        required
        hint="Upload the video to the school’s YouTube channel as Unlisted, then paste its link here."
      >
        <Input name="url" required placeholder="https://youtu.be/…" />
      </Field>
      <Field label="Caption" hint="Optional.">
        <Input name="caption" maxLength={200} placeholder="Our Annual Day dance" />
      </Field>

      <SubmitButton pendingLabel="Adding…">Add video</SubmitButton>
    </form>
  );
}

/** The videos already in the event, each removable. */
export function VideoGrid({ event }: { event: GalleryEventDetail }) {
  if (event.videos.length === 0) {
    return (
      <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
        No videos yet. Paste a YouTube link above.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {event.videos.map((video) => (
        <div key={video.id} className="relative overflow-hidden rounded-2xl bg-white ring-1 ring-navy-950/10">
          <a href={video.url} target="_blank" rel="noreferrer" className="block">
            {/* YouTube's own still for the video. */}
            <img
              src={video.thumbnailUrl}
              alt={video.caption ?? 'Video'}
              className="aspect-video w-full object-cover"
              loading="lazy"
            />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white">
                ▶
              </span>
            </span>
          </a>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <p className="min-w-0 flex-1 truncate text-xs text-slate-600">
              {video.caption ?? 'Video'}
            </p>
            <form action={removeVideoAction.bind(null, event.id, video.id)}>
              <button
                type="submit"
                className="min-h-[36px] rounded-lg px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                Remove
              </button>
            </form>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The school's own Google Drive, where the gallery's photos are kept: connect
 * it, see which account it is, move what is still on Poetree's server, or let
 * it go.
 */
export function DriveCard({
  status,
  flash,
}: {
  status: GalleryDriveStatus;
  /** What happened on the way back from Google, if anything. */
  flash?: { tone: 'good' | 'bad'; message: string } | null;
}) {
  const [state, connect] = useActionState<GalleryState, FormData>(connectDriveAction, {});

  const connectButton = (label: string) => (
    <form action={connect}>
      <SubmitButton pendingLabel="Opening Google…">{label}</SubmitButton>
    </form>
  );

  return (
    <div className="space-y-4">
      {flash?.tone === 'bad' ? (
        <FormError message={flash.message} />
      ) : (
        <Toast message={flash?.message} />
      )}
      <FormError message={state.error} />

      {!status.connected && (
        <>
          <p className="text-sm text-slate-600">
            Keep the gallery’s photos in your school’s own Google Drive. They use that Google
            account’s storage — 15 GB comes free with every account — and families see them in the
            app exactly as before. Use the school’s Google account, and the same one every time.
          </p>
          {connectButton('Connect Google Drive')}
        </>
      )}

      {status.connected && status.broken && (
        <>
          <FormError
            message={`Google stopped letting Poetree use ${status.email ?? 'the school’s'} Drive — access was removed in that Google account. Photos kept there will not load until you connect it again.`}
          />
          {connectButton('Connect again')}
        </>
      )}

      {status.connected && !status.broken && (
        <>
          <p className="text-sm text-slate-600">
            New photos go into <span className="font-semibold text-navy-950">{status.email}</span>
            ’s Google Drive.{' '}
            {status.folderUrl && (
              <a
                href={status.folderUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-navy-700 underline"
              >
                Open the folder
              </a>
            )}
          </p>
          <p className="text-xs text-slate-500">
            If that Drive fills up, new photos cannot be added until space is freed or storage is
            added to the Google account. Photos removed here go to the Drive’s bin.
          </p>
          {status.onServer > 0 && <MoveToDrive count={status.onServer} />}
          <ConfirmButton
            action={disconnectDriveAction}
            label="Disconnect"
            title="Disconnect Google Drive?"
            body="The photos stay in your Drive, but families will not see them in the app until you connect the same Google account again. New photos cannot be added meanwhile."
            confirmLabel="Disconnect"
          />
        </>
      )}
    </div>
  );
}

/**
 * Moves the photos still on Poetree's server into the Drive, a few at a time,
 * with a running count. Every photo keeps its place and its link.
 */
function MoveToDrive({ count }: { count: number }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ moved: number; failed: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setError(null);
    let after: string | null = null;
    let moved = 0;
    let failed = 0;

    do {
      const { result, error: problem } = await moveToDriveAction(after);
      if (!result) {
        setError(problem ?? 'Could not move the photos.');
        break;
      }
      moved += result.moved;
      failed += result.failed;
      setProgress({ moved, failed });
      after = result.next;
    } while (after);

    setRunning(false);
    router.refresh();
  }

  return (
    <div className="space-y-2 rounded-xl bg-navy-50/60 p-3">
      <p className="text-sm text-navy-950">
        {count} {count === 1 ? 'photo is' : 'photos are'} still kept on Poetree’s server.
      </p>
      <FormError message={error} />
      {progress && (
        <p className="text-xs text-slate-600">
          Moved {progress.moved}
          {progress.failed > 0 ? ` · ${progress.failed} could not be moved` : ''}
        </p>
      )}
      <Button type="button" variant="secondary" disabled={running} onClick={() => void run()}>
        {running ? 'Moving…' : 'Move them to Google Drive'}
      </Button>
    </div>
  );
}

export function DeleteEventButton({ event }: { event: GalleryEventDetail }) {
  return (
    <ConfirmButton
      action={deleteEventAction.bind(null, event.id)}
      label="Delete event"
      title={`Delete “${event.name}”?`}
      body={`The event and its ${event.photoCount} ${
        event.photoCount === 1 ? 'photo go' : 'photos go'
      } from every family’s gallery. This cannot be undone.`}
      confirmLabel="Delete it"
    />
  );
}
