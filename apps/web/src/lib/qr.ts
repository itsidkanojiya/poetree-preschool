import qrcode from 'qrcode-generator';

/** One module of the code, in SVG units. */
const CELL_SIZE = 8;

/**
 * The blank border a scanner needs to find the code at all. The spec asks for
 * four modules, and this library counts the margin in SVG units rather than
 * modules — passing it 4 would leave half a module and a code that often will
 * not scan against a patterned poster.
 */
const QUIET_ZONE = CELL_SIZE * 4;

/**
 * A QR code for `text`, as an SVG data URL.
 *
 * SVG so a poster prints crisply at any size — a gate sign is read from a
 * metre away and a blurred code does not scan. A data URL so the same string
 * is both the picture on the page and what the Download button saves, with no
 * file to store or serve.
 */
export function qrSvgDataUrl(text: string): string {
  // 0: the smallest symbol the text fits in. 'M': about 15% of the code can be
  // lost to a drawing pin, a smudge or sun-bleaching and still scan.
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const svg = qr.createSvgTag({ cellSize: CELL_SIZE, margin: QUIET_ZONE, scalable: true });
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}
