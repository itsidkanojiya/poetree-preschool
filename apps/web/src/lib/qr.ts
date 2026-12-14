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

export interface QrCode {
  /**
   * For showing on the page: an SVG data URL, so there is no file to store or
   * serve and it stays crisp at any size.
   */
  svgDataUrl: string;
  /**
   * The code as one string per row, '1' where a module is dark.
   *
   * Sent to the browser so it can paint the code onto a canvas for the PNG
   * downloads without the encoder itself going with it.
   */
  rows: string[];
}

/**
 * A QR code for `text`.
 *
 * 0: the smallest symbol the text fits in. 'M': about 15% of the code can be
 * lost to a drawing pin, a smudge or sun-bleaching and still scan.
 */
export function qrFor(text: string): QrCode {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const count = qr.getModuleCount();
  const rows: string[] = [];
  for (let row = 0; row < count; row += 1) {
    let line = '';
    for (let column = 0; column < count; column += 1) {
      line += qr.isDark(row, column) ? '1' : '0';
    }
    rows.push(line);
  }

  const svg = qr.createSvgTag({ cellSize: CELL_SIZE, margin: QUIET_ZONE, scalable: true });
  return {
    svgDataUrl: `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`,
    rows,
  };
}
