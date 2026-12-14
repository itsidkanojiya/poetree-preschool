import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { API_BASE_URL } from '@/lib/api';
import { EnquiryForm } from './enquiry-form';

interface Branding {
  name: string;
}

interface Standard {
  id: string;
  name: string;
}

/**
 * The form behind the QR code on a school's gate.
 *
 * Public: a family standing in the corridor has no account and will not have
 * one until the office admits them. It asks for a name and a number and treats
 * everything else as a bonus, because a parent with a pushchair in one hand
 * will not fill in a form.
 */
async function getPublic<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, { next: { revalidate: 300 } });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const school = await getPublic<Branding>(`/public/schools/${encodeURIComponent(code)}/branding`);
  const name = school?.name ?? 'the school';
  return {
    title: `Admission enquiry · ${name}`,
    description: `Leave your number and ${name} will ring you back about admission.`,
    robots: { index: false, follow: false },
  };
}

export default async function EnquiryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  const school = await getPublic<Branding>(`/public/schools/${encodeURIComponent(code)}/branding`);
  if (!school) notFound();

  const standards =
    (await getPublic<Standard[]>(`/public/schools/${encodeURIComponent(code)}/standards`)) ?? [];

  return (
    <main className="mx-auto w-full max-w-xl px-5 py-10 sm:py-16">
      <header className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-navy-950 sm:text-3xl">
          {school.name}
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
          Interested in a place for your child? Leave your details and we will ring you back.
        </p>
      </header>

      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-navy-950/10 sm:p-8">
        <EnquiryForm code={code} schoolName={school.name} standards={standards} />
      </div>
    </main>
  );
}
