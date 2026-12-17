import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import type { LeadSummary, Paginated, SchoolProfile } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { qrFor } from '@/lib/qr';
import { Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { Pagination } from '@/components/ui/table';
import { FollowUp } from './follow-up';
import { DeleteButton } from '@/components/ui/delete-button';
import { deleteLeadAction } from './actions';
import { QrDownloads } from './qr-downloads';

export const metadata: Metadata = { title: 'Enquiries · Poetree' };

const TABS: Array<{ key: string; label: string }> = [
  { key: '', label: 'All' },
  { key: 'INQUIRED', label: 'To ring' },
  { key: 'CONTACTED', label: 'Rung' },
  { key: 'INTERESTED', label: 'Interested' },
  { key: 'READY_TO_ADMIT', label: 'Ready to admit' },
  { key: 'CONVERTED', label: 'Joined' },
  { key: 'REJECTED', label: 'Not coming' },
];

const TONES: Record<string, 'neutral' | 'brand' | 'gold' | 'good' | 'bad'> = {
  INQUIRED: 'gold',
  CONTACTED: 'brand',
  INTERESTED: 'brand',
  READY_TO_ADMIT: 'brand',
  CONVERTED: 'good',
  REJECTED: 'neutral',
};

const shown = (value: string | null) => value?.trim() || null;

const childName = (lead: LeadSummary) =>
  [lead.student.firstName, lead.student.middleName, lead.student.lastName]
    .filter(Boolean)
    .join(' ') || 'A child';

const asDate = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('en-IN') : null;

/** The enquiry form's address, as a family's phone would reach it. */
async function enquiryAddress(code: string): Promise<string> {
  const incoming = await headers();
  const host = incoming.get('x-forwarded-host') ?? incoming.get('host') ?? 'localhost:3200';
  const protocol =
    incoming.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${protocol}://${host}/enquire/${code}`;
}

/**
 * Families who scanned the QR code on the gate and left a number.
 *
 * Earlier than a registration: nobody has an account, nobody has filled in a
 * form, and the only thing the school can do is ring them back. The list is
 * the call sheet.
 */
export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; status?: string; due?: string }>;
}) {
  const { page = '1', search, status = '', due } = await searchParams;
  const onlyDue = due === '1';

  const [leads, school] = await Promise.all([
    apiFetch<Paginated<LeadSummary>>('/leads', {
      query: { page, pageSize: 20, search, ...(status ? { status } : {}) },
    }),
    apiFetch<SchoolProfile>('/school/profile'),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const items = onlyDue
    ? leads.items.filter(
        (lead) =>
          lead.remindOn !== null &&
          lead.remindOn <= today &&
          lead.status !== 'CONVERTED' &&
          lead.status !== 'REJECTED',
      )
    : leads.items;

  const enquiryUrl = await enquiryAddress(school.code);
  const qr = qrFor(enquiryUrl);

  return (
    <>
      <PageHeader
        title="Enquiries"
        description="Families who scanned the code at the gate and left a number. Ring them back, note what was said, and admit the ones who join."
      />

      <div className="mb-5">
        <Card>
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            {/* A data URL: next/image has nothing to fetch or resize. */}
            <img
              src={qr.svgDataUrl}
              alt={`QR code for ${enquiryUrl}`}
              width={148}
              height={148}
              className="h-36 w-36 shrink-0 rounded-xl bg-white p-2 ring-1 ring-navy-950/10"
            />

            <div className="min-w-0">
              <h2 className="text-base font-semibold text-navy-950">The code for your gate</h2>
              <p className="mt-1 text-sm text-slate-600">
                Print it on a poster at the gate. A family points their phone at it, leaves a name
                and a number, and they appear in this list. It opens for anyone — no sign-in.
              </p>
              <p className="mt-2 break-all text-sm">
                <Link
                  href={`/enquire/${school.code}`}
                  className="font-medium text-navy-800 underline underline-offset-4"
                >
                  {enquiryUrl}
                </Link>
              </p>
              <QrDownloads
                rows={qr.rows}
                enquiryUrl={enquiryUrl}
                schoolName={school.name}
                primaryColor={school.primaryColor}
                logoUrl={school.logoUrl}
                phone={school.phone}
                code={school.code}
              />
            </div>
          </div>
        </Card>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        <Link
          href="/school/leads?due=1"
          className={`rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
            onlyDue
              ? 'bg-rose-600 text-white'
              : 'bg-white text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-50'
          }`}
        >
          To ring
        </Link>
        {TABS.map((tab) => (
          <Link
            key={tab.key || 'all'}
            href={tab.key ? `/school/leads?status=${tab.key}` : '/school/leads'}
            className={`rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
              !onlyDue && status === tab.key
                ? 'bg-navy-900 text-white'
                : 'bg-white text-navy-900 ring-1 ring-inset ring-navy-950/10 hover:bg-navy-50'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      <form className="mb-5 flex max-w-md gap-2" action="/school/leads">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <input
          type="search"
          name="search"
          defaultValue={search ?? ''}
          placeholder="A name, a child or a number"
          aria-label="Search enquiries"
          className="w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-base shadow-sm ring-1 ring-inset ring-navy-950/15 sm:text-sm"
        />
        <button
          type="submit"
          className="shrink-0 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-medium text-white"
        >
          Search
        </button>
      </form>

      {items.length === 0 ? (
        <EmptyState
          title={search || status ? 'Nothing matches' : 'No enquiries yet'}
          description={
            search || status
              ? 'Try another name or number, or clear the filter.'
              : 'When a family scans the code at the gate, they appear here.'
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((lead) => (
            <Card key={lead.id}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-navy-950">{childName(lead)}</h2>
                    <Pill tone={TONES[lead.status] ?? 'neutral'}>
                      {TABS.find((t) => t.key === lead.status)?.label ?? lead.status}
                    </Pill>
                  </div>

                  <p className="mt-1 text-sm text-slate-500">
                    {[
                      asDate(lead.student.dateOfBirth) &&
                        `Born ${asDate(lead.student.dateOfBirth)}`,
                      lead.student.classLevel?.name,
                      shown(lead.student.bloodGroup),
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Nothing said about the child'}
                  </p>

                  <p className="mt-3 text-sm text-slate-600">
                    <span className="font-medium text-navy-950">{lead.guardianName}</span>{' '}
                    <span className="text-slate-400">({lead.relation.toLowerCase()})</span>
                    {' · '}
                    <a href={`tel:${lead.phone}`} className="font-medium text-navy-800">
                      {lead.phone}
                    </a>
                    {lead.email ? ` · ${lead.email}` : null}
                  </p>

                  {lead.secondContact.phone ? (
                    <p className="mt-1 text-sm text-slate-600">
                      {shown(lead.secondContact.name) ?? 'Second contact'}{' '}
                      <span className="text-slate-400">
                        ({lead.secondContact.relation.toLowerCase()})
                      </span>
                      {' · '}
                      <a
                        href={`tel:${lead.secondContact.phone}`}
                        className="font-medium text-navy-800"
                      >
                        {lead.secondContact.phone}
                      </a>
                      {lead.secondContact.email ? ` · ${lead.secondContact.email}` : null}
                    </p>
                  ) : null}

                  {shown(lead.address) ? (
                    <p className="mt-1 text-sm text-slate-500">{lead.address}</p>
                  ) : null}

                  <p className="mt-2 text-xs text-slate-400">
                    Left {asDate(lead.createdAt)}
                    {lead.lastContactedAt ? ` · last rung ${asDate(lead.lastContactedAt)}` : null}
                  </p>

                  {lead.remindOn ? (
                    <p
                      className={`mt-1 text-xs font-semibold ${
                        lead.remindOn <= today ? 'text-rose-700' : 'text-slate-500'
                      }`}
                    >
                      {lead.remindOn <= today ? 'Ring them' : 'Ring them on'}{' '}
                      {asDate(lead.remindOn)}
                    </p>
                  ) : null}

                  <div className="mt-2">
                    <DeleteButton
                      action={deleteLeadAction.bind(null, lead.id)}
                      label="Delete this enquiry"
                      title={`Delete ${lead.guardianName}’s enquiry?`}
                      body={
                        <p>
                          The enquiry and everything the family typed is erased. This cannot be
                          undone, and they would have to fill the form in again.
                        </p>
                      }
                      confirmLabel="Delete for good"
                      className="text-xs font-medium text-slate-500 underline underline-offset-4 transition-colors hover:text-rose-700"
                    />
                  </div>
                </div>

                <div className="w-full sm:max-w-xs">
                  <FollowUp lead={lead} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Pagination
        page={leads.page}
        totalPages={leads.totalPages}
        total={leads.total}
        basePath="/school/leads"
        noun={['enquiry', 'enquiries']}
      />
    </>
  );
}
