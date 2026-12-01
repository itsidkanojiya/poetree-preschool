'use client';

import { useRef, useState } from 'react';
import { HOMEWORK_MAX_FILES } from '@poetree/shared';
import { uploadHomeworkFileAction } from './actions';

export interface HomeworkFile {
  id: string;
  name: string;
  isImage: boolean;
}

/**
 * The pictures and pages that go with a piece of homework — up to fifteen.
 *
 * Each file is sent as soon as it is chosen, one at a time, and the form
 * carries only the ids (`fileIds`): what was there and is kept, and what was
 * added. Removing one here takes it off the homework when the form is saved.
 */
export function HomeworkFiles({ initial = [] }: { initial?: HomeworkFile[] }) {
  const [files, setFiles] = useState<HomeworkFile[]>(initial);
  const [sending, setSending] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const room = HOMEWORK_MAX_FILES - files.length;

  async function add(chosen: FileList | null) {
    if (!chosen || chosen.length === 0) return;
    setProblem(null);
    const picked = Array.from(chosen);
    const taking = picked.slice(0, Math.max(0, room));
    if (picked.length > taking.length) {
      setProblem(
        `Homework can carry up to ${HOMEWORK_MAX_FILES}. ${picked.length - taking.length} not added.`,
      );
    }

    setSending(taking.length);
    for (const file of taking) {
      const body = new FormData();
      body.append('file', file);
      const result = await uploadHomeworkFileAction(body);
      if (result.id) {
        const id = result.id;
        setFiles((current) => [
          ...current,
          { id, name: file.name, isImage: file.type.startsWith('image/') },
        ]);
      } else {
        setProblem(`${file.name}: ${result.error ?? 'could not be uploaded.'}`);
      }
      setSending((left) => left - 1);
    }
    if (input.current) input.current.value = '';
  }

  return (
    <div className="space-y-3">
      {files.map((file) => (
        <input key={file.id} type="hidden" name="fileIds" value={file.id} />
      ))}

      {files.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex items-center gap-3 rounded-xl bg-slate-50 p-2 ring-1 ring-inset ring-navy-950/10"
            >
              {file.isImage ? (
                <img
                  src={`/attachments?id=${file.id}`}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded-lg object-cover"
                  loading="lazy"
                />
              ) : (
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-white text-xs font-bold text-slate-600 ring-1 ring-inset ring-navy-950/10">
                  PDF
                </span>
              )}
              <a
                href={`/attachments?id=${file.id}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-sm text-navy-900 hover:underline"
              >
                {file.name}
              </a>
              <button
                type="button"
                onClick={() => setFiles((current) => current.filter((f) => f.id !== file.id))}
                className="min-h-[40px] rounded-lg px-2.5 text-sm font-medium text-rose-700 hover:bg-rose-50"
                aria-label={`Remove ${file.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label
          className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-xl px-4 text-sm font-medium ring-1 ring-inset ring-navy-950/15 ${
            room <= 0 || sending > 0
              ? 'pointer-events-none bg-slate-100 text-slate-400'
              : 'bg-white text-navy-900 hover:bg-navy-50'
          }`}
        >
          {sending > 0 ? `Uploading… ${sending} to go` : 'Add pictures or pages'}
          <input
            ref={input}
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={room <= 0 || sending > 0}
            onChange={(event) => void add(event.target.files)}
          />
        </label>
        <span className="text-xs text-slate-500" aria-live="polite">
          {files.length} of {HOMEWORK_MAX_FILES} added · photographs or PDF
        </span>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-rose-700">
          {problem}
        </p>
      )}
    </div>
  );
}
