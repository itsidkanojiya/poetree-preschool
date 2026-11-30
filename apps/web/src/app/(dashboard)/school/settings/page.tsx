import type { Metadata } from 'next';
import type { SchoolProfile } from '@poetree/shared';
import { apiFetch } from '@/lib/api';
import { Card, PageHeader } from '@/components/ui/layout';
import { SignatureForm } from '@/components/signature-form';
import { uploadPrincipalSignatureAction } from './actions';
import {
  AdmissionNoForm,
  BirthdayWishesForm,
  IdCardForm,
  LogoForm,
  SchoolDetailsForm,
} from './forms';

export const metadata: Metadata = { title: 'Settings · Poetree' };

/**
 * The school's own record.
 *
 * Until now only the publisher could change any of this, so a school that moved
 * premises had to email somebody. What it still cannot change is its code, its
 * status, or how long its access lasts.
 */
export default async function SchoolSettingsPage() {
  const [school, numbering] = await Promise.all([
    apiFetch<SchoolProfile>('/school/profile'),
    apiFetch<{ next: string }>('/students/next-admission-no'),
  ]);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your school’s own details, how children are numbered, and what goes on a child’s ID card."
      />

      <div className="grid items-start gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card
          title="School details"
          description="Printed on receipts, fee cards and ID cards."
        >
          <SchoolDetailsForm school={school} />
        </Card>

        <div className="space-y-5">
          <Card title="Logo" description="Shown on the app’s sign-in screen and on ID cards.">
            <LogoForm school={school} />
          </Card>

          <Card
            title="Principal’s signature"
            description="Printed on report cards, certificates and ID cards, above the principal’s name."
          >
            <SignatureForm
              action={uploadPrincipalSignatureAction}
              signatureUrl={school.principalSignatureUrl}
              name={school.principalName ?? 'The principal'}
            />
          </Card>

          <Card
            title="Birthday wishes"
            description="A message from the school to parents on their child’s birthday."
          >
            <BirthdayWishesForm school={school} />
          </Card>

          <Card
            title="Admission numbers"
            description="Given by the school’s series, or typed by the office."
          >
            <AdmissionNoForm school={school} next={numbering.next} />
          </Card>

          <Card
            title="ID cards"
            description="Generated from what the school already holds about each child."
          >
            <IdCardForm school={school} />
          </Card>
        </div>
      </div>
    </>
  );
}
