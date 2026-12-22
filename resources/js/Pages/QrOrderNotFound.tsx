import React from 'react';
import { Head } from '@inertiajs/react';
import { QrCode, AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  kodeTable?: string | null;
  reason?: string;
}

export default function QrOrderNotFound({ kodeTable, reason }: Props) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
      <Head title="QR Meja Tidak Ditemukan" />

      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <AlertCircle size={34} />
        </div>

        <h1 className="text-xl font-extrabold text-slate-900">
          QR Meja Tidak Ditemukan
        </h1>

        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          {reason ||
            'Kode QR meja tidak valid, sudah tidak aktif, atau tautan yang Anda buka salah.'}
        </p>

        {kodeTable && (
          <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-mono font-bold">
            <QrCode size={14} />
            Kode: {kodeTable}
          </div>
        )}

        <div className="mt-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-left text-xs text-amber-900 space-y-1">
          <p className="font-bold">Apa yang harus dilakukan?</p>
          <p>• Silakan pindai ulang stiker QR yang tertera di meja Anda.</p>
          <p>• Jika masih bermasalah, silakan hubungi staf atau kasir kami.</p>
        </div>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw size={16} />
          Muat Ulang Halaman
        </button>
      </div>
    </div>
  );
}