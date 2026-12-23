import type { Metadata } from 'next';
import type { StaffSettingsResponse } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, PageHeader } from '@/components/ui/layout';
import { IconSettings } from '@/components/icons';
import { StaffTabs } from '../tabs';
import { LeaveTypeRow, SettingsForm } from './forms';

export const metadata: Metadata = { title: 'Staff check-in rules · Poetree' };

export default async function StaffSettingsPage() {
  const { settings, leaveTypes } = await apiFetch<StaffSettingsResponse>('/staff/settings');

  return (
    <>
      <PageHeader
        title="Staff"
        icon={<IconSettings size={22} />}
        description="Where and when teachers check in, and the leave they can ask for."
      />
      <StaffTabs current="settings" />
      <div className="space-y-5">
        <Card
          title="Checking in"
          description="The app reads a teacher’s location only when they press Check in or Check out."
        >
          <SettingsForm settings={settings} />
        </Card>
        {settings && (
          <Card
            title="Leave"
            description="Days a year for each kind. Leave the number empty for no yearly limit."
          >
            <ul className="divide-y divide-navy-950/[0.06]">
              {leaveTypes.map((type) => (
                <LeaveTypeRow key={type.id} type={type} />
              ))}
              {/* A new key once one is added, so the empty line comes back empty. */}
              <LeaveTypeRow key={`new-${leaveTypes.length}`} type={null} />
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
