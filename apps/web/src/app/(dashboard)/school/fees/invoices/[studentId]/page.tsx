import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import type { InstallmentState, StudentSummary } from '@poetree/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { ID } from '@/lib/document-proxy';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { TCell, THead, TPrimary, TRow, Table } from '@/components/ui/table';
import { IconArrowLeft } from '@/components/icons';
import { formatPrice } from '@/lib/format';
import { formatDay } from '../../calendar';
import { DocumentLink } from '../../document-link';
import type { Ledger } from '../../../students/[id]/ledger';

export const metadata: Metadata = { title: 'Separate invoices · Poetree' };

const STATE: Record<InstallmentState, { label: string; tone: 'brand' | 'gold' | 'neutral' }> = {
  PAID: { label: 'Paid', tone: 'brand' },
  PARTIAL: { label: 'Part paid', tone: 'gold' },
  OVERDUE: { label: 'Overdue', tone: 'gold' },
  DUE_TODAY: { label: 'Due today', tone: 'gold' },
  DUE_SOON: { label: 'Due soon', tone: 'neutral' },
  UPCOMING: { label: 'Upcoming', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

const METHOD: Record<string, string> = {
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  BANK_TRANSFER: 'Bank transfer',
  UPI: 'UPI',
  CARD: 'Card',
  ONLINE: 'Online',
};

/** One child's installments and payments, each with its own paper to print. */
export default async function ChildInvoicesPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  if (!ID.test(studentId)) notFound();

  let student: StudentSummary;
  let ledger: Ledger;
  try {
    [student, ledger] = await Promise.all([
      apiFetch<StudentSummary>(`/students/${studentId}`),
      apiFetch<Ledger>(`/fees/students/${studentId}/ledger`),
    ]);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href="/school/fees"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-navy-900"
          >
            <IconArrowLeft size={16} />
            Fees
          </Link>
        }
        title={student.fullName}
        description={`${student.admissionNo} · billed ${formatPrice(
          ledger.totals.billed,
        )}, paid ${formatPrice(ledger.totals.paid)}, owes ${formatPrice(ledger.totals.outstanding)}`}
        action={
          <DocumentLink kind="fee-card" id={studentId}>
            Full invoice
          </DocumentLink>
        }
      />

      <div className="space-y-6">
        <Card title="Invoices" description="One for each installment. Open it to print or save it.">
          {ledger.invoices.length === 0 ? (
            <EmptyState
              title="Nothing billed yet"
              description="Invoices appear here once raised."
            />
          ) : (
            <Table>
              <THead
                columns={[
                  'Invoice',
                  'Due',
                  { label: 'Billed', numeric: true },
                  { label: 'Paid', numeric: true },
                  'Status',
                  { label: 'Open invoice', hidden: true },
                ]}
              />
              <tbody>
                {ledger.invoices.map((invoice) => (
                  <TRow key={invoice.id}>
                    <TCell>
                      <TPrimary sub={`${invoice.periodLabel} · ${invoice.academicYearName}`}>
                        {invoice.invoiceNo}
                      </TPrimary>
                    </TCell>
                    <TCell>{formatDay(invoice.dueDate)}</TCell>
                    <TCell numeric className="font-medium text-navy-950">
                      {formatPrice(invoice.netInPaise)}
                    </TCell>
                    <TCell numeric>{formatPrice(invoice.paidInPaise)}</TCell>
                    <TCell>
                      <Pill tone={STATE[invoice.state].tone}>{STATE[invoice.state].label}</Pill>
                    </TCell>
                    <TCell>
                      <DocumentLink kind="invoice" id={invoice.id} about={invoice.invoiceNo}>
                        Open invoice
                      </DocumentLink>
                    </TCell>
                  </TRow>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        {ledger.payments.length > 0 && (
          <Card title="Payments" description="The receipt for each payment.">
            <Table>
              <THead
                columns={[
                  'Receipt',
                  'Date',
                  'Method',
                  { label: 'Amount', numeric: true },
                  { label: 'Open receipt', hidden: true },
                ]}
              />
              <tbody>
                {ledger.payments.map((payment) => (
                  <TRow key={payment.id}>
                    <TCell>
                      <TPrimary>{payment.receiptNo}</TPrimary>
                    </TCell>
                    <TCell>{formatDay(payment.paidOn)}</TCell>
                    <TCell>
                      {payment.amountInPaise < 0
                        ? 'Refund'
                        : (METHOD[payment.method] ?? payment.method)}
                    </TCell>
                    <TCell numeric className="font-medium text-navy-950">
                      {payment.amountInPaise < 0 ? '−' : ''}
                      {formatPrice(Math.abs(payment.amountInPaise))}
                    </TCell>
                    <TCell>
                      <DocumentLink kind="receipt" id={payment.id} about={payment.receiptNo}>
                        Open receipt
                      </DocumentLink>
                    </TCell>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
