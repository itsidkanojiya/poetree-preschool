'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

function LeadsForm() {
  const searchParams = useSearchParams();
  const schoolId = searchParams.get('schoolId') || '';
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const data = {
      parentName: formData.get('parentName'),
      parentPhone: formData.get('parentPhone'),
      parentEmail: formData.get('parentEmail') || null,
      childName: formData.get('childName') || null,
      classLevelInterest: formData.get('classLevelInterest') || null,
      childAgeMonths: formData.get('childAgeMonths') ? parseInt(formData.get('childAgeMonths') as string) : null,
    };

    try {
      const res = await fetch(`/api/v1/leads?schoolId=${schoolId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const result = await res.json();
        setError(result.error || 'Failed to submit');
        setLoading(false);
        return;
      }

      setSubmitted(true);
    } catch (err) {
      setError('Server error');
      setLoading(false);
    }
  };

  if (!schoolId) {
    return <div className="p-4 text-red-600">Missing school ID</div>;
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md text-center">
          <h1 className="text-2xl font-bold text-green-600 mb-4">Thank You!</h1>
          <p className="text-gray-700 mb-6">We will contact you soon to discuss your child's admission.</p>
          <p className="text-sm text-gray-500">Please keep your phone nearby so we can reach you.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full">
        <h1 className="text-3xl font-bold text-gray-800 mb-2">New Admission?</h1>
        <p className="text-gray-600 mb-6">Fill in your details and we'll be in touch!</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Your Name *</label>
            <input
              type="text"
              name="parentName"
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="e.g., John Doe"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone Number *</label>
            <input
              type="tel"
              name="parentPhone"
              required
              pattern="\d{10,20}"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="e.g., 9876543210"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email (optional)</label>
            <input
              type="email"
              name="parentEmail"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="e.g., john@example.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Child's Name (optional)</label>
            <input
              type="text"
              name="childName"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="e.g., Jane Doe"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Interested Class (optional)</label>
            <select
              name="classLevelInterest"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="">Not sure yet</option>
              <option value="">Nursery</option>
              <option value="">Junior KG</option>
              <option value="">Senior KG</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Child's Age (months, optional)</label>
            <input
              type="number"
              name="childAgeMonths"
              min="0"
              max="240"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="e.g., 36"
            />
          </div>

          {error && <div className="text-red-600 text-sm bg-red-50 p-3 rounded">{error}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-bold py-3 rounded-lg transition"
          >
            {loading ? 'Submitting...' : 'Submit'}
          </button>
        </form>

        <p className="text-xs text-gray-500 mt-6 text-center">
          Your information will only be used to contact you about admission.
        </p>
      </div>
    </div>
  );
}

export default function LeadsPage() {
  return (
    <Suspense fallback={<div className="p-4">Loading...</div>}>
      <LeadsForm />
    </Suspense>
  );
}
