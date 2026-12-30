// resources/js/Pages/Shifts/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, useForm } from '@inertiajs/react';
import {
  Plus,
  Clock,
  X,
  Lock,
  Eye,
  AlertCircle,
  CheckCircle2,
  Wallet,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface Shift {
  id: number;
  opened_at: string;
  closed_at: string | null;
  starting_cash: number | string;
  ending_cash_actual: number | string | null;
  ending_cash_expected: number | string | null;
  variance: number | string | null;
  status: 'OPEN' | 'CLOSED';
  notes: string | null;
  orders_count?: number;
  live_cash_sales?: number;
  live_petty_cash?: number;
  live_expected_cash?: number;
  branch?: Branch;
  user?: { id: number; name: string };
}

interface Props {
  shifts?: PaginationMeta & { data: Shift[] };
  branches?: Branch[];
  filters?: Record<string, any>;
}

const formatDateTime = (val?: string | null) => {
  if (!val) return '-';
  return new Date(val).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatRupiah = (val?: number | string | null) => {
  if (val === null || val === undefined || val === '') return '-';
  return `Rp ${Number(val).toLocaleString('id-ID')}`;
};

export default function ShiftsIndex({
  shifts,
  branches = [],
  filters = {},
}: Props) {
  const [isOpenModalOpen, setIsOpenModalOpen] = useState(false);
  const [closingShift, setClosingShift] = useState<Shift | null>(null);
  const [viewingShift, setViewingShift] = useState<Shift | null>(null);

  const openShiftForm = useForm({
    branch_id: '',
    starting_cash: 500000 as number | string,
    notes: '',
  });

  const closeShiftForm = useForm({
    ending_cash_actual: '' as number | string,
    notes: '',
  });

  const openNewShiftModal = () => {
    openShiftForm.clearErrors();
    openShiftForm.setData({
      branch_id: branches.length === 1 ? String(branches[0].id) : '',
      starting_cash: 500000,
      notes: '',
    });
    setIsOpenModalOpen(true);
  };

  const openCloseShiftModal = (shift: Shift) => {
    closeShiftForm.clearErrors();
    const defaultExpected = shift.live_expected_cash ?? Number(shift.starting_cash || 0);
    closeShiftForm.setData({
      ending_cash_actual: defaultExpected,
      notes: '',
    });
    setClosingShift(shift);
  };

  const handleOpenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    openShiftForm.post('/shifts', {
      preserveScroll: true,
      onSuccess: () => {
        setIsOpenModalOpen(false);
        openShiftForm.reset();
      },
    });
  };

  const handleCloseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingShift) return;
    closeShiftForm.post(`/shifts/${closingShift.id}/close`, {
      preserveScroll: true,
      onSuccess: () => {
        setClosingShift(null);
        closeShiftForm.reset();
      },
    });
  };

  const expectedForClosing = closingShift
    ? Number(closingShift.live_expected_cash ?? closingShift.starting_cash ?? 0)
    : 0;
  const actualForClosing = Number(closeShiftForm.data.ending_cash_actual || 0);
  const liveVariance = actualForClosing - expectedForClosing;

  const columns: ColumnDef<Shift>[] = [
    {
      header: 'Petugas & Cabang',
      cell: (s) => (
        <div>
          <div className="font-bold text-slate-900">{s.user?.name || 'Kasir POS'}</div>
          <div className="text-[11px] text-slate-500">{s.branch?.name || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Waktu Buka / Tutup',
      accessorKey: 'opened_at',
      sortable: true,
      cell: (s) => (
        <div className="text-slate-600 whitespace-nowrap">
          <div className="inline-flex items-center gap-1">
            <Clock size={11} className="text-emerald-600" />
            <span>{formatDateTime(s.opened_at)}</span>
          </div>
          {s.closed_at && (
            <div className="text-[11px] text-slate-400 mt-0.5">
              Tutup: {formatDateTime(s.closed_at)}
            </div>
          )}
        </div>
      ),
    },
    {
      header: 'Modal Awal',
      accessorKey: 'starting_cash',
      sortable: true,
      align: 'right',
      cell: (s) => <span className="font-mono">{formatRupiah(s.starting_cash)}</span>,
    },
    {
      header: 'Kas Sistem',
      align: 'right',
      cell: (s) => {
        const expectedDisplay =
          s.status === 'CLOSED' ? s.ending_cash_expected : s.live_expected_cash;
        return <span className="font-mono text-slate-600">{formatRupiah(expectedDisplay)}</span>;
      },
    },
    {
      header: 'Setoran Aktual',
      accessorKey: 'ending_cash_actual',
      sortable: true,
      align: 'right',
      cell: (s) => (
        <span className="font-mono font-bold text-slate-900">
          {formatRupiah(s.ending_cash_actual)}
        </span>
      ),
    },
    {
      header: 'Selisih',
      accessorKey: 'variance',
      sortable: true,
      align: 'right',
      cell: (s) => {
        const varianceNum = s.variance !== null ? Number(s.variance) : null;
        if (varianceNum === null) {
          return <span className="font-mono text-slate-400 font-normal">-</span>;
        }
        if (varianceNum === 0) {
          return <span className="font-mono font-bold text-emerald-600">Rp 0 (Pas)</span>;
        }
        if (varianceNum > 0) {
          return (
            <span className="font-mono font-bold text-sky-600">
              +{formatRupiah(varianceNum)}
            </span>
          );
        }
        return (
          <span className="font-mono font-bold text-rose-600">
            -{formatRupiah(Math.abs(varianceNum))}
          </span>
        );
      },
    },
    {
      header: 'Status',
      accessorKey: 'status',
      sortable: true,
      cell: (s) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            s.status === 'OPEN'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          {s.status}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (s, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1.5">
          <button
            data-tour={idx === 0 ? 'btn-view' : undefined}
            onClick={() => setViewingShift(s)}
            title="Detail Register"
            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Eye size={14} />
          </button>

          {s.status === 'OPEN' && (
            <button
              data-tour={idx === 0 ? 'btn-approve' : undefined}
              onClick={() => openCloseShiftModal(s)}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-bold transition-colors"
            >
              <Lock size={11} /> Tutup Shift
            </button>
          )}
        </div>
      ),
    },
  ];

  const filterConfigs: FilterConfig[] = [
    {
      key: 'branch_id',
      label: 'Cabang',
      options: branches.map((b) => ({
        label: `[${b.code}] ${b.name}`,
        value: String(b.id),
      })),
    },
    {
      key: 'status',
      label: 'Status Shift',
      options: [
        { label: 'OPEN (Aktif)', value: 'OPEN' },
        { label: 'CLOSED (Selesai)', value: 'CLOSED' },
      ],
    },
  ];

  const listShifts = Array.isArray(shifts?.data) ? shifts.data : [];

  return (
    <DashboardLayout>
      <Head title="Shift Register Kasir" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Shift Register Kasir POS
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pembukaan kas awal (modal laci) dan penutupan rekonsiliasi setoran kasir harian.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={openNewShiftModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Buka Shift Kasir Baru
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<Shift>
        columns={columns}
        data={listShifts}
        meta={shifts}
        routeUrl="/shifts"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama kasir, cabang, atau catatan shift..."
        emptyIcon={<Wallet size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data register shift kasir"
        emptyDescription="Buka sesi shift baru sebelum kasir mulai menerima transaksi tunai maupun non-tunai di POS."
        emptyActionLabel="Buka Shift Kasir Baru"
        onEmptyAction={openNewShiftModal}
      />

      {/* Modal Buka Shift */}
      <FormModal
        isOpen={isOpenModalOpen}
        onClose={() => setIsOpenModalOpen(false)}
        title="Buka Shift Kasir Baru"
        onSubmit={handleOpenSubmit}
        processing={openShiftForm.processing}
        submitLabel="Buka Shift"
        maxWidth="md"
      >
        {(openShiftForm.errors as Record<string, string>).message && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" />
            <span>{(openShiftForm.errors as Record<string, string>).message}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={openShiftForm.data.branch_id}
            onChange={(e) => openShiftForm.setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih outlet cabang kasir bertugas</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {openShiftForm.errors.branch_id && (
            <p className="text-[11px] text-rose-600 mt-1">{openShiftForm.errors.branch_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Modal Kas Awal Laci (Rp) *
          </label>
          <input
            type="number"
            min="0"
            step="1000"
            placeholder="Nominal uang tunai awal di laci kasir"
            value={openShiftForm.data.starting_cash}
            onChange={(e) => openShiftForm.setData('starting_cash', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-indigo-600 text-right focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {openShiftForm.errors.starting_cash && (
            <p className="text-[11px] text-rose-600 mt-1">{openShiftForm.errors.starting_cash}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Catatan Pembukaan (Opsional)
          </label>
          <input
            type="text"
            placeholder="Keterangan sesi shift atau nomor meja kasir"
            value={openShiftForm.data.notes}
            onChange={(e) => openShiftForm.setData('notes', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
        </div>
      </FormModal>

      {/* Modal Tutup Shift */}
      <FormModal
        isOpen={Boolean(closingShift)}
        onClose={() => setClosingShift(null)}
        title="Tutup Shift & Audit Setoran"
        onSubmit={handleCloseSubmit}
        processing={closeShiftForm.processing}
        submitLabel="Tutup Shift & Kunci Register"
        maxWidth="md"
      >
        {closingShift && (
          <>
            <div className="text-xs text-slate-600 bg-indigo-50/60 border border-indigo-100 rounded-lg px-3.5 py-2">
              Kasir: <strong className="text-slate-900">{closingShift.user?.name}</strong> —{' '}
              <span>{closingShift.branch?.name}</span>
            </div>

            {(closeShiftForm.errors as Record<string, string>).message && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {(closeShiftForm.errors as Record<string, string>).message}
              </div>
            )}

            {/* Ringkasan Perhitungan Kas Sistem */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Modal Kas Awal:</span>
                <span className="font-mono font-semibold">
                  {formatRupiah(closingShift.starting_cash)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Penjualan Tunai (CASH):</span>
                <span className="font-mono font-semibold text-emerald-600">
                  +{formatRupiah(closingShift.live_cash_sales ?? 0)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Mutasi Petty Cash:</span>
                <span className="font-mono font-semibold">
                  {Number(closingShift.live_petty_cash ?? 0) >= 0 ? '+' : ''}
                  {formatRupiah(closingShift.live_petty_cash ?? 0)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                <span>Ekspektasi Kas di Laci:</span>
                <span className="font-mono text-indigo-600">
                  {formatRupiah(expectedForClosing)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Total Setoran Kas Fisik Aktual (Rp) *
              </label>
              <input
                type="number"
                min="0"
                step="100"
                placeholder="Total uang tunai fisik hasil hitung laci"
                value={closeShiftForm.data.ending_cash_actual}
                onChange={(e) => closeShiftForm.setData('ending_cash_actual', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-slate-900 text-right focus:bg-white focus:outline-none focus:border-indigo-500"
              />
              {closeShiftForm.errors.ending_cash_actual && (
                <p className="text-[11px] text-rose-600 mt-1">
                  {closeShiftForm.errors.ending_cash_actual}
                </p>
              )}

              <div className="mt-2 flex items-center justify-between text-xs px-1">
                <span className="text-slate-500">Selisih Kas (Variance):</span>
                <span
                  className={`font-mono font-bold ${
                    liveVariance === 0
                      ? 'text-emerald-600'
                      : liveVariance > 0
                      ? 'text-sky-600'
                      : 'text-rose-600'
                  }`}
                >
                  {liveVariance === 0
                    ? 'Rp 0 (Sesuai)'
                    : liveVariance > 0
                    ? `+${formatRupiah(liveVariance)} (Lebih)`
                    : `-${formatRupiah(Math.abs(liveVariance))} (Kurang)`}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Audit Penutupan (Opsional)
              </label>
              <textarea
                rows={2}
                placeholder="Keterangan jika terdapat selisih kas atau uang pecah"
                value={closeShiftForm.data.notes}
                onChange={(e) => closeShiftForm.setData('notes', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </>
        )}
      </FormModal>

      {/* Modal Detail Shift */}
      {viewingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Detail Register Shift #{viewingShift.id}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                    viewingShift.status === 'OPEN'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {viewingShift.status}
                </span>
              </div>
              <button
                onClick={() => setViewingShift(null)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Kasir</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {viewingShift.user?.name}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Cabang</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {viewingShift.branch?.name}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Waktu Buka</div>
                  <div className="font-medium text-slate-700 mt-0.5">
                    {formatDateTime(viewingShift.opened_at)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Waktu Tutup</div>
                  <div className="font-medium text-slate-700 mt-0.5">
                    {formatDateTime(viewingShift.closed_at)}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Modal Kas Awal:</span>
                  <span className="font-mono font-semibold">
                    {formatRupiah(viewingShift.starting_cash)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ekspektasi Kas Sistem:</span>
                  <span className="font-mono font-semibold">
                    {formatRupiah(
                      viewingShift.status === 'CLOSED'
                        ? viewingShift.ending_cash_expected
                        : viewingShift.live_expected_cash
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Setoran Fisik Aktual:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatRupiah(viewingShift.ending_cash_actual)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-100 flex justify-between font-bold">
                  <span className="text-slate-700">Selisih (Variance):</span>
                  <span className="font-mono">
                    {viewingShift.variance === null
                      ? '-'
                      : Number(viewingShift.variance) >= 0
                      ? `+${formatRupiah(viewingShift.variance)}`
                      : `-${formatRupiah(Math.abs(Number(viewingShift.variance)))}`}
                  </span>
                </div>
              </div>

              {viewingShift.notes && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-slate-700">
                  <div className="text-[10px] font-bold text-amber-800 uppercase mb-0.5">
                    Catatan
                  </div>
                  <div>{viewingShift.notes}</div>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/50 flex justify-end gap-2">
              {viewingShift.status === 'OPEN' && (
                <button
                  onClick={() => {
                    const target = viewingShift;
                    setViewingShift(null);
                    openCloseShiftModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium transition-colors"
                >
                  <CheckCircle2 size={13} /> Tutup Shift
                </button>
              )}
              <button
                onClick={() => setViewingShift(null)}
                className="px-4 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}