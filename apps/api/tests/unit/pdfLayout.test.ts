import { describe, expect, it } from 'vitest';
import { createDocument, field, table } from '../../src/lib/pdf.js';

/**
 * PDFKit keeps writing from wherever the last text sat. After a table that was
 * its last column, so a heading or a total that followed was pushed across the
 * page and wrapped.
 */
describe('what follows on a printed page', () => {
  it('starts at the left margin after a table', () => {
    const doc = createDocument('Test');
    table(
      doc,
      [
        { header: 'Bill', width: 300 },
        { header: 'Paid', width: 200, align: 'right' },
      ],
      [['INV-00001', '₹12,000.00']],
    );
    expect(doc.x).toBe(doc.page.margins.left);
  });

  it('starts at the left margin after a field in the right-hand half', () => {
    const doc = createDocument('Test');
    field(doc, 'Academic year', '2026-27', { x: 300, width: 200 });
    expect(doc.x).toBe(doc.page.margins.left);
  });
});
