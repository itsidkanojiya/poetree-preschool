'use client';

import { useState } from 'react';

/**
 * The gate's QR code, as two files the office can actually use.
 *
 * A poster to print or send to a parent on WhatsApp, and the bare code for
 * somebody putting it into a design of their own. Both PNG, because that is
 * what prints, pastes into Word and sends on a phone without anyone having to
 * think about it.
 *
 * Painted in the browser on a canvas: the alternative is rasterising on the
 * server, which means a native image library on the box for two pictures a
 * school downloads once a year.
 */

const POSTER_WIDTH = 1080;
const POSTER_HEIGHT = 1480;
const PLAIN_SIZE = 1024;

/** Four modules of blank border, as the spec asks, so the code scans. */
const QUIET_MODULES = 4;

interface Props {
  rows: string[];
  enquiryUrl: string;
  schoolName: string;
  primaryColor: string | null;
  logoUrl: string | null;
  phone: string | null;
  code: string;
}

/** Paint the code, module by module, filling exactly `size` square. */
function paintQr(
  context: CanvasRenderingContext2D,
  rows: string[],
  left: number,
  top: number,
  size: number,
): void {
  const modules = rows.length + QUIET_MODULES * 2;
  const cell = size / modules;

  context.fillStyle = '#ffffff';
  context.fillRect(left, top, size, size);

  context.fillStyle = '#000000';
  rows.forEach((line, row) => {
    for (let column = 0; column < line.length; column += 1) {
      if (line[column] !== '1') continue;
      // Ceil, so neighbouring modules meet rather than leaving hairlines that
      // confuse a scanner at small print sizes.
      context.fillRect(
        left + (column + QUIET_MODULES) * cell,
        top + (row + QUIET_MODULES) * cell,
        Math.ceil(cell),
        Math.ceil(cell),
      );
    }
  });
}

/** Break `text` into lines that fit `maxWidth` at the current font. */
function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function loadLogo(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    // Same origin, so the canvas is not tainted and toBlob still works.
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function save(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(href);
  }, 'image/png');
}

export function QrDownloads({
  rows,
  enquiryUrl,
  schoolName,
  primaryColor,
  logoUrl,
  phone,
  code,
}: Props) {
  const [busy, setBusy] = useState<'poster' | 'plain' | null>(null);
  const brand = primaryColor ?? '#16307c';

  async function downloadPoster() {
    setBusy('poster');
    try {
      // The portal's own fonts, so the poster matches the rest of the school's
      // paperwork rather than falling back to Arial.
      await document.fonts.ready;

      const canvas = document.createElement('canvas');
      canvas.width = POSTER_WIDTH;
      canvas.height = POSTER_HEIGHT;
      const context = canvas.getContext('2d');
      if (!context) return;

      context.fillStyle = brand;
      context.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

      // The white card the whole poster sits on.
      const margin = 60;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.roundRect(margin, margin, POSTER_WIDTH - margin * 2, POSTER_HEIGHT - margin * 2, 48);
      context.fill();

      const centre = POSTER_WIDTH / 2;
      let y = margin + 90;

      const logo = logoUrl ? await loadLogo(logoUrl) : null;
      if (logo) {
        const box = 150;
        const scale = Math.min(box / logo.width, box / logo.height);
        const width = logo.width * scale;
        const height = logo.height * scale;
        context.drawImage(logo, centre - width / 2, y, width, height);
        y += box + 40;
      }

      context.textAlign = 'center';

      context.fillStyle = '#0d1c4a';
      context.font = 'bold 64px Nunito, Inter, system-ui, sans-serif';
      for (const line of wrap(context, schoolName, POSTER_WIDTH - margin * 2 - 100)) {
        context.fillText(line, centre, y);
        y += 76;
      }

      y += 10;
      context.fillStyle = brand;
      context.font = 'bold 46px Nunito, Inter, system-ui, sans-serif';
      context.fillText('Admissions open', centre, y);
      y += 70;

      const qrSize = 560;
      paintQr(context, rows, centre - qrSize / 2, y, qrSize);
      y += qrSize + 80;

      context.fillStyle = '#0d1c4a';
      context.font = 'bold 54px Nunito, Inter, system-ui, sans-serif';
      context.fillText('Scan to enquire', centre, y);
      y += 60;

      context.fillStyle = '#475569';
      context.font = '34px Inter, system-ui, sans-serif';
      for (const line of wrap(
        context,
        'Point your phone at the code. Leave your name and number and we will ring you back.',
        POSTER_WIDTH - margin * 2 - 140,
      )) {
        context.fillText(line, centre, y);
        y += 46;
      }

      if (phone) {
        y += 18;
        context.fillStyle = '#0d1c4a';
        context.font = 'bold 38px Inter, system-ui, sans-serif';
        context.fillText(`Or call ${phone}`, centre, y);
      }

      context.fillStyle = '#94a3b8';
      context.font = '26px Inter, system-ui, sans-serif';
      context.fillText(enquiryUrl, centre, POSTER_HEIGHT - margin - 48);

      save(canvas, `admissions-poster-${code}.png`);
    } finally {
      setBusy(null);
    }
  }

  function downloadPlain() {
    setBusy('plain');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = PLAIN_SIZE;
      canvas.height = PLAIN_SIZE;
      const context = canvas.getContext('2d');
      if (!context) return;
      paintQr(context, rows, 0, 0, PLAIN_SIZE);
      save(canvas, `qr-code-${code}.png`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={downloadPoster}
        disabled={busy !== null}
        className="inline-flex items-center rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
      >
        {busy === 'poster' ? 'Making it…' : 'Download the poster'}
      </button>
      <button
        type="button"
        onClick={downloadPlain}
        disabled={busy !== null}
        className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-navy-900 ring-1 ring-inset ring-navy-950/15 transition-colors hover:bg-navy-50 disabled:opacity-60"
      >
        Just the code (PNG)
      </button>
    </div>
  );
}
