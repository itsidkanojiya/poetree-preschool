import type { Metadata } from 'next';
import Link from 'next/link';
import {
  EMPLOYMENT_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  type StaffRecordList,
} from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Avatar, Card, EmptyState, PageHeader, Pill } from '@/components/ui/layout';
import { TCell, THead, TPrimary, TRow, Table } from '@/components/ui/table';
import { IconIdCard } from '@/components/icons';
import { StaffTabs } from '../tabs';

export const metadata: Metadata = { title: 'Staff records · Poetree' };

export default async function StaffRecordsPage() {
  const { items } = await apiFetch<StaffRecordList>('/staff/records');

  return (
    <>
      <PageHeader
        title="Staff"
        icon={<IconIdCard size={22} />}
        description="Each teacher’s job, joining date and emergency contact. Add or remove teachers under Teachers."
      />
      <StaffTabs current="records" />
      <Card>
        {items.length === 0 ? (
          <EmptyState title="No staff yet" description="Add teachers under Teachers." />
        ) : (
          <Table>
            <THead
              columns={[
                'Name',
                'Employee no.',
                'Job',
                'Type',
                'Status',
                'Joined',
                { label: 'Open', hidden: true },
              ]}
            />
            <tbody>
              {items.map((person) => (
                <TRow key={person.userId}>
                  <TCell>
                    <div className="flex items-center gap-3">
                      <Avatar name={person.name} />
                      <TPrimary sub={person.phone ?? person.email ?? undefined}>
                        {person.name}
                      </TPrimary>
                    </div>
                  </TCell>
                  <TCell>{person.employeeCode ?? '—'}</TCell>
                  <TCell>
                    {[person.designation, person.department].filter(Boolean).join(', ') || '—'}
                  </TCell>
                  <TCell>{EMPLOYMENT_TYPE_LABELS[person.employmentType]}</TCell>
                  <TCell>
                    <Pill tone={person.employmentStatus === 'ACTIVE' ? 'good' : 'gold'}>
                      {EMPLOYMENT_STATUS_LABELS[person.employmentStatus]}
                    </Pill>
                  </TCell>
                  <TCell>{formatDate(person.joinedAt)}</TCell>
                  <TCell numeric>
                    <Link
                      href={`/school/staff/records/${person.userId}`}
                      className="font-medium text-navy-700 underline underline-offset-4"
                    >
                      Open
                    </Link>
                  </TCell>
                </TRow>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
