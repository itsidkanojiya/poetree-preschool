import { TabStrip } from '@/components/ui/tab-strip';

export function StaffTabs({ current }: { current: 'attendance' | 'records' | 'settings' }) {
  return (
    <TabStrip
      current={current}
      tabs={[
        { key: 'attendance', label: 'Attendance', href: '/school/staff' },
        { key: 'records', label: 'Records', href: '/school/staff/records' },
        { key: 'settings', label: 'Check-in rules & leave', href: '/school/staff/settings' },
      ]}
    />
  );
}
