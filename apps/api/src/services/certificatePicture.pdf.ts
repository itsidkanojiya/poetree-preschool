import {
  CERTIFICATE_RESULT_LABELS,
  CERTIFICATE_RESULTS,
  certificateActivity,
  type CertificateField,
  type PictureCertificateDesign,
} from '@poetree/shared';
import { FONT, longDate } from '../lib/pdf.js';
import { drawLogo, fitSize, tint, tryImage } from '../lib/pdfArt.js';
import type { CertificateArt } from './certificate.pdf.js';
import { SCENE_WIDTH, SCENES, type Scene, type Shape } from './certificateScenes.js';

/**
 * A picture certificate: the scene, and over it the wording schools have
 * printed on theirs — "This certificate is awarded to … Studying in … Class".
 *
 * Everything the office types sits on a ruled line and shrinks to stay on it.
 * A line it leaves blank is drawn all the same, for a pen.
 *
 * Works in the artwork's units throughout; the page is scaled once. Text is
 * placed a line at a time, never wrapped by PDFKit, which would measure
 * against the unscaled page and start a second one.
 */

type Doc = PDFKit.PDFDocument;
type Words = Scene['words'];

export function drawPictureCertificate(
  doc: Doc,
  design: PictureCertificateDesign,
  art: CertificateArt,
): void {
  const scene = SCENES[design];
  doc.save().scale(doc.page.width / SCENE_WIDTH);
  for (const shape of scene.shapes) draw(doc, shape);
  doc.path(scene.heading.d).fill(scene.heading.colour, 'even-odd');
  school(doc, scene, art);
  wording(doc, scene, art);
  doc.restore();
}

function draw(doc: Doc, shape: Shape): void {
  doc.save();
  if (shape.turn) doc.rotate(shape.turn[0], { origin: [shape.turn[1], shape.turn[2]] });
  doc
    .path(shape.d)
    .lineWidth(shape.w ?? 0)
    .lineCap('round')
    .lineJoin('round');
  if (shape.fill && shape.stroke) doc.fillAndStroke(shape.fill, shape.stroke);
  else if (shape.fill) doc.fill(shape.fill);
  else if (shape.stroke) doc.stroke(shape.stroke);
  doc.restore();
}

/** One line of text standing on `base`, shrunk to `width` if it must be. */
function put(
  doc: Doc,
  value: string,
  x: number,
  base: number,
  width: number,
  style: { size: number; colour: string; bold?: boolean; align?: 'left' | 'center' },
): void {
  const font = style.bold ? FONT.bold : FONT.regular;
  const size = fitSize(doc, value, font, style.size, 6, width);
  doc.font(font).fontSize(size).fillColor(style.colour);
  const slack = style.align === 'left' ? 0 : (width - doc.widthOfString(value)) / 2;
  doc.text(value, x + slack, base, { lineBreak: false, baseline: 'alphabetic' });
}

function widthOf(doc: Doc, value: string, size: number, bold = false): number {
  return doc
    .font(bold ? FONT.bold : FONT.regular)
    .fontSize(size)
    .widthOfString(value);
}

/** The logo and the school's name, together above the heading. */
function school(doc: Doc, scene: Scene, art: CertificateArt): void {
  const { y, stacked, width } = scene.school;
  const { left, right, align } = scene.words;
  const { name, logo } = art.school;
  const mark = stacked ? 58 : 76;
  const gap = 18;

  if (stacked) {
    const x = (left + right) / 2;
    const drawn = drawLogo(doc, logo, x - mark / 2, y - mark + 8, mark, 'center');
    put(doc, name, x - width / 2, drawn ? y + 40 : y + 24, width, {
      size: drawn ? 30 : 36,
      colour: scene.ink,
      bold: true,
    });
    return;
  }

  const beside = logo ? mark + gap : 0;
  const size = fitSize(doc, name, FONT.bold, 36, 6, width - beside);
  doc.font(FONT.bold).fontSize(size);
  const total = beside + doc.widthOfString(name);
  const x = align === 'left' ? left : (left + right - total) / 2;
  if (logo) drawLogo(doc, logo, x, y - mark / 2, mark, 'center');
  put(doc, name, x + beside, y + size * 0.35, width - beside, {
    size,
    colour: scene.ink,
    bold: true,
    align: 'left',
  });
}

// ---------------------------------------------------------------------------
// The wording, a row at a time
// ---------------------------------------------------------------------------

/** How tall each row is before the scene stretches or squeezes them to fit. */
const ROW = { lead: 34, name: 58, line: 46, ticks: 50, cheer: 42, sign: 104 };

function wording(doc: Doc, scene: Scene, art: CertificateArt): void {
  const { words, ink } = scene;
  const span = words.right - words.left;
  const filled = (field: CertificateField, value: string | null) =>
    art.blank.has(field) ? null : value;

  const activity = filled('ACTIVITY', certificateActivity(art));
  const prefix = 'For actively participating in the';

  // Sized for every row; the activity's second line is only drawn for a pen,
  // or when the words run on to it, and its room is then shared out.
  const room = words.bottom - words.top;
  const tallest = ROW.lead + ROW.name + 4 * ROW.line + ROW.ticks + ROW.cheer + ROW.sign;
  const k = Math.min(1.08, room / tallest);
  const size = 24 * k;
  const rows = activityLines(doc, activity, span - widthOf(doc, prefix, size) - 14, span, size);

  const used = tallest - (rows.second === undefined ? ROW.line : 0);
  const spare = (room - used * k) / 8;

  let y = words.top;
  /** Moves down one row and gives back the line its words stand on. */
  const next = (height: number): number => {
    y += height * k + spare;
    return y - height * k * 0.26;
  };
  const text = { size, colour: ink };

  put(doc, 'This certificate is awarded to', words.left, next(ROW.lead), span, {
    ...text,
    align: words.align,
  });

  const name = next(ROW.name);
  ruled(doc, words.left, span, name, filled('NAME', art.childName), {
    size: 42 * k,
    colour: scene.heading.colour === '#FFFFFF' ? '#C9332F' : scene.heading.colour,
    rule: ink,
  });

  inline(doc, words, next(ROW.line), 0.78, text, [
    'Studying in',
    { value: filled('CLASS', art.classroomLabel) },
    'Class',
  ]);

  inline(doc, words, next(ROW.line), 1, text, [prefix, { value: rows.first, size: rows.size }]);
  if (rows.second !== undefined) {
    ruled(doc, words.left, span, next(ROW.line), rows.second, {
      size: rows.size,
      colour: ink,
      rule: ink,
    });
  }

  ticks(doc, scene, next(ROW.ticks), size, art);

  inline(doc, words, next(ROW.line), 1, text, [
    'Organised by our Pre-school held on the date',
    { value: filled('DATE', longDate(art.issuedOn)) },
  ]);

  put(doc, 'Congratulations. We are so proud of you!', words.left, next(ROW.cheer), span, {
    size: size * 1.08,
    colour: ink,
    bold: true,
    align: words.align,
  });

  const foot = next(ROW.sign) + ROW.sign * k * 0.26;
  const column = 270;
  signature(doc, words.left, foot, column, k, ink, 'Class Teacher', {
    name: art.classTeacher?.name ?? null,
    image: art.blank.has('TEACHER_SIGNATURE') ? null : (art.classTeacher?.signature ?? null),
  });
  signature(doc, words.right - column, foot, column, k, ink, 'Principal', {
    name: art.school.principalName,
    image: art.blank.has('PRINCIPAL_SIGNATURE') ? null : art.school.principalSignature,
  });
  if (art.number) {
    put(doc, `No. ${art.number}`, words.left + column, foot - 4, span - column * 2, {
      size: 15,
      colour: tint(ink, 0.3),
    });
  }
}

/**
 * The activity over the rest of its own line and, only if it runs on, a second
 * one. Null leaves both empty.
 */
function activityLines(
  doc: Doc,
  value: string | null,
  first: number,
  second: number,
  max: number,
): { first: string | null; second?: string | null; size: number } {
  if (value === null) return { first: null, second: null, size: max };
  const measure = (text: string) => doc.widthOfString(text);
  const pad = 16;

  let split = { first: value, second: '', size: max };
  for (let size = max; size >= 12; size -= 0.5) {
    doc.font(FONT.bold).fontSize(size);
    const words = value.split(' ');
    let line = '';
    while (words.length > 0 && measure(`${line} ${words[0]}`.trim()) <= first - pad) {
      line = `${line} ${words.shift()}`.trim();
    }
    split = { first: line, second: words.join(' '), size };
    // A line of two words over a full one would be shrunk for nothing.
    if (measure(split.second) <= second - pad) break;
  }
  return split.second
    ? { first: split.first || null, second: split.second, size: split.size }
    : { first: split.first, size: split.size };
}

/** Words on a rule, or the rule alone. */
function ruled(
  doc: Doc,
  x: number,
  width: number,
  base: number,
  value: string | null,
  style: { size: number; colour: string; rule: string },
): void {
  doc
    .moveTo(x, base + 7)
    .lineTo(x + width, base + 7)
    .lineWidth(1.6)
    .lineCap('butt')
    .stroke(tint(style.rule, 0.45));
  if (value) put(doc, value, x + 8, base, width - 16, { ...style, bold: true });
}

/** Printed words with a line among them that takes whatever room is left. */
function inline(
  doc: Doc,
  words: Words,
  base: number,
  share: number,
  style: { size: number; colour: string },
  parts: Array<string | { value: string | null; size?: number }>,
): void {
  const gap = 14;
  const span = (words.right - words.left) * share;
  const printed = parts.reduce(
    (sum, part) => sum + (typeof part === 'string' ? widthOf(doc, part, style.size) : 0),
    gap * (parts.length - 1),
  );
  let x = words.align === 'left' ? words.left : (words.left + words.right - span) / 2;
  for (const part of parts) {
    const width = typeof part === 'string' ? widthOf(doc, part, style.size) : span - printed;
    if (typeof part === 'string') {
      put(doc, part, x, base, width + 1, { ...style, align: 'left' });
    } else {
      ruled(doc, x, width, base, part.value, {
        size: part.size ?? style.size,
        colour: style.colour,
        rule: style.colour,
      });
    }
    x += width + gap;
  }
}

/** The five boxes, the child's own ticked. */
function ticks(doc: Doc, scene: Scene, base: number, size: number, art: CertificateArt): void {
  const { words, boxes, ink } = scene;
  const span = words.right - words.left;
  const side = size;
  const label = size * 0.86;
  const ticked = art.blank.has('RESULT') ? null : art.result;
  const widths = CERTIFICATE_RESULTS.map(
    (result) =>
      side + 9 + widthOf(doc, CERTIFICATE_RESULT_LABELS[result], label, result === ticked),
  );
  const gap = (span - widths.reduce((a, b) => a + b, 0)) / (widths.length - 1);

  let x = words.left;
  CERTIFICATE_RESULTS.forEach((result, i) => {
    const colour = boxes[i]!;
    const top = base - side * 0.84;
    doc
      .roundedRect(x, top, side, side, 5)
      .lineWidth(2.6)
      .fillAndStroke(result === ticked ? tint(colour, 0.82) : '#FFFFFF', colour);
    if (result === ticked) {
      doc
        .path(
          `M${x + side * 0.2} ${top + side * 0.5}L${x + side * 0.44} ${top + side * 0.76}L${x + side * 0.98} ${top - side * 0.06}`,
        )
        .lineWidth(4.4)
        .lineCap('round')
        .lineJoin('round')
        .stroke(colour);
    }
    put(doc, CERTIFICATE_RESULT_LABELS[result], x + side + 9, base, widths[i]!, {
      size: label,
      colour: ink,
      bold: result === ticked,
      align: 'left',
    });
    x += widths[i]! + gap;
  });
}

/** A signature over a line, who it is, and what they are. */
function signature(
  doc: Doc,
  x: number,
  foot: number,
  width: number,
  k: number,
  ink: string,
  role: string,
  signer: { name: string | null; image: Buffer | null },
): void {
  const line = foot - 40 * k;
  const { image } = signer;
  if (image) {
    tryImage(() =>
      doc.image(image, x + 20, line - 56 * k, {
        fit: [width - 40, 54 * k],
        align: 'center',
        valign: 'bottom',
      }),
    );
  }
  doc
    .moveTo(x, line)
    .lineTo(x + width, line)
    .lineWidth(1.6)
    .lineCap('butt')
    .stroke(tint(ink, 0.45));
  if (signer.name) {
    put(doc, signer.name, x, line + 19 * k, width, { size: 18 * k, colour: ink, bold: true });
  }
  put(doc, role, x, line + (signer.name ? 37 : 21) * k, width, { size: 16 * k, colour: ink });
}
