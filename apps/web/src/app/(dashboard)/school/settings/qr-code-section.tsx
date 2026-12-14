'use client';

import { useSession } from 'next-auth/react';

export function QRCodeSection({ schoolId }: { schoolId: string }) {
  const qrUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/leads?schoolId=${schoolId}`;

  const handlePrint = () => {
    const printWindow = window.open('', '', 'width=400,height=500');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head><title>Admission QR Code</title></head>
        <body style="text-align:center; padding:20px; font-family:Arial;">
          <h1>New Admission?</h1>
          <p>Scan QR code to register your child</p>
          <div id="qr" style="margin:20px 0;"></div>
          <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode.js/1.5.3/qrcode.min.js"><\/script>
          <script>new QRCode(document.getElementById('qr'), '${qrUrl}');<\/script>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  return (
    <div className="p-6 bg-blue-50 rounded-lg border border-blue-200">
      <h2 className="text-xl font-bold mb-4">Lead Intake QR Code</h2>
      <p className="text-gray-700 mb-6">
        Share this QR code on your gate, pamphlets, or website for new admissions inquiries.
      </p>

      <div className="bg-white p-4 rounded-lg inline-block mb-6">
        <p className="text-xs text-gray-500">QR Code would display here</p>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">Link:</label>
        <input
          type="text"
          value={qrUrl}
          readOnly
          className="w-full px-4 py-2 border rounded-lg bg-gray-100"
        />
      </div>

      <button
        onClick={handlePrint}
        className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold"
      >
        Print QR Code
      </button>
    </div>
  );
}
