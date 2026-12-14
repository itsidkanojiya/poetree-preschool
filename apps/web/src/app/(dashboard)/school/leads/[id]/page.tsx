'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

export default function LeadDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [lead, setLead] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const fetchLead = async () => {
      const res = await fetch(`/api/v1/leads/${id}`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` },
      });
      if (res && res.ok) {
        const result = (await res.json()) as any;
        setLead(result);
        setNotes(result.followUpNotes || '');
      }
      setLoading(false);
    };
    fetchLead();
  }, [id]);

  const handleStatusChange = async (newStatus: string) => {
    setUpdating(true);
    const res = await fetch(`/api/v1/leads/${id}/status`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${localStorage.getItem('token')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: newStatus, followUpNotes: notes }),
    });

    if (res && res.ok) {
      const result = (await res.json()) as any;
      setLead(result);
    }
    setUpdating(false);
  };

  const handleConvert = async () => {
    if (!confirm('Convert to registration?')) return;
    const res = await fetch(`/api/v1/leads/${id}/convert`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` },
    });

    if (res && res.ok) {
      const result = (await res.json()) as any;
      alert('Converted to registration: ' + result.registrationId);
    }
  };

  if (loading) return <div className="p-6">Loading...</div>;
  if (!lead) return <div className="p-6">Lead not found</div>;

  return (
    <div className="p-6 bg-white rounded-lg shadow max-w-2xl">
      <h1 className="text-2xl font-bold mb-6">Lead Details</h1>

      <div className="grid grid-cols-2 gap-6 mb-6">
        <div>
          <label className="block text-sm font-medium text-gray-600">Parent Name</label>
          <p className="text-lg font-semibold">{lead.parentName}</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-600">Phone</label>
          <p className="text-lg font-semibold">{lead.parentPhone}</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-600">Email</label>
          <p className="text-lg">{lead.parentEmail || '—'}</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-600">Child Name</label>
          <p className="text-lg">{lead.childName || '—'}</p>
        </div>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-600 mb-2">Status</label>
        <select
          value={lead.status}
          onChange={(e) => handleStatusChange(e.target.value)}
          disabled={updating || lead.status === 'CONVERTED'}
          className="px-4 py-2 border rounded-lg w-full"
        >
          <option value="INQUIRED">Inquired</option>
          <option value="CONTACTED">Contacted</option>
          <option value="INTERESTED">Interested</option>
          <option value="READY_TO_ADMIT">Ready to Admit</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-600 mb-2">Follow-up Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Add notes about this lead..."
          className="w-full px-4 py-2 border rounded-lg h-24"
        />
        <button
          onClick={() => handleStatusChange(lead.status)}
          disabled={updating}
          className="mt-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
        >
          {updating ? 'Saving...' : 'Save Notes'}
        </button>
      </div>

      {lead.status !== 'CONVERTED' && (
        <button
          onClick={handleConvert}
          className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 font-semibold"
        >
          Convert to Registration
        </button>
      )}

      {lead.status === 'CONVERTED' && (
        <p className="text-green-600 font-semibold">✓ Converted to registration {lead.convertedToRegistration?.id}</p>
      )}
    </div>
  );
}
