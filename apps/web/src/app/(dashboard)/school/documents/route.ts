import type { NextRequest } from 'next/server';
import { classReportCards, ID, streamDocument, type DocumentPath } from '@/lib/document-proxy';

/** What the office can print. The API checks each one again. */
const DOCUMENTS: Record<string, DocumentPath> = {
  receipt: (id) => `/fees/payments/${id}/receipt`,
  // One installment's own invoice; the fee card is all of them together.
  invoice: (id) => `/fees/invoices/${id}/pdf`,
  'fee-card': (id) => `/fees/students/${id}/fee-card`,
  'id-card': (id) => `/students/${id}/id-card`,
  // A whole class at once, which is how a school issues them in September —
  // or only the children whose cards were just issued.
  'id-cards': (id, params) => {
    const only = (params.get('studentIds') ?? '').split(',').filter(Boolean);
    if (only.length === 0) return `/classrooms/${id}/id-cards`;
    if (!only.every((studentId) => ID.test(studentId))) return null;
    return `/classrooms/${id}/id-cards?studentIds=${only.join(',')}`;
  },
  'report-card': (id) => `/results/report-cards/${id}/pdf`,
  'report-cards': classReportCards,
  // Every child's copy, one page each; or one child's.
  certificate: (id) => `/certificates/${id}/pdf`,
  'certificate-award': (id) => `/certificates/awards/${id}/pdf`,
  // The design with a sample name, before anything is issued.
  'certificate-preview': (id) => `/certificates/${id}/preview`,
  // The picture with every line empty, to fill in by hand.
  'certificate-blank': (id) => `/certificates/${id}/blank`,
};

export function GET(request: NextRequest): Promise<Response> {
  return streamDocument(request, DOCUMENTS);
}
