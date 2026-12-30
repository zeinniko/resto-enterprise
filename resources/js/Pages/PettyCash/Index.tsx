// resources/js/Pages/PettyCash/Index.tsx
import React, { useState, useMemo } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  Trash2,
  Clock,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface OpenShift {
  id: number;
  branch_id: number;
  opened_at: string;
  status: string;
  user?: { id: number; name: string };
}

interface PettyCashRecord {
  id: number;
  branch_id: number;
  shift_id?: number | null;
  type: 'IN' | 'OUT';
  amount: number | string;
  category?: string | null;
  description: string;
  created_at: string;
  branch?: Branch;
  creator?: { id: number; name: string } | null;
  shift?: { id: number; opened_at: string; status: string } | null;
}

interface Props {
  records?: PaginationMeta & { data: PettyCashRecord[] };
  branches?: Branch[];
  openShifts?: OpenShift[];
  summary?: {
    total_in: number;
    total_out: number;
    balance: number;
  };
  filters?: Record<string, any>;
}

const CATEGORIES_OUT = [
  'Bahan Baku Mendadak',
  'Perlengkapan & Operasional',
  'Transportasi & Kurir',
  'Gas / Air / Utilitas',
  'Kebersihan & Perawatan',
  'Lain-lain',
];

const CATEGORIES_IN = [
  'Isi Ulang Kas (Top Up)',
  'Pengembalian Sisa Belanja',
  'Lain-lain',
];

const formatRupiah = (val?: number | string | null) =>
  `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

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

export default function PettyCashIndex({
  records,
  branches = [],
  openShifts = [],
  summary = { total_in: 0, total_out: 0, balance: 0 },
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const { data, setData, post, processing, errors, reset, clearErrors } = useForm({
    branch_id: '',
    type: 'OUT' as 'IN' | 'OUT',
    category: CATEGORIES_OUT[0],
    amount: '' as number | string,
    description: '',
    link_active_shift: true,
  });

  const activeShiftForSelectedBranch = useMemo(() => {
    if (!data.branch_id) return null;
    return openShifts.find((s) => s.branch_id === Number(data.branch_id)) || null;
  }, [data.branch_id, openShifts]);

  const openCreateModal = () => {
    clearErrors();
    setData({
      branch_id: branches.length === 1 ? String(branches[0].id) : '',
      type: 'OUT',
      category: CATEGORIES_OUT[0],
      amount: '',
      description: '',
      link_active_shift: true,
    });
    setIsModalOpen(true);
  };

  const handleTypeChange = (newType: 'IN' | 'OUT') => {
    setData((prev) => ({
      ...prev,
      type: newType,
      category: newType === 'IN' ? CATEGORIES_IN[0] : CATEGORIES_OUT[0],
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    post('/petty-cash', {
      preserveScroll: true,
      onSuccess: () => {
        setIsModalOpen(false);
        reset();
      },
    });
  };

  const handleDelete = (item: PettyCashRecord) => {
    if (confirm(`Hapus catatan kas kecil "${item.description}"?`)) {
      router.delete(`/petty-cash/${item.id}`, { preserveScroll: true });
    }
  };

  const availableCategories = data.type === 'IN' ? CATEGORIES_IN : CATEGORIES_OUT;

  const columns: ColumnDef<PettyCashRecord>[] = [
    {
      header: 'Waktu & Petugas',
      accessorKey: 'created_at',
      sortable: true,
      cell: (r) => (
        <div className="whitespace-nowrap">
          <div className="font-mono text-slate-800">{formatDateTime(r.created_at)}</div>
          <div className="text-[10px] text-slate-400">
            Oleh: {r.creator?.name || 'Admin'}
            {r.shift_id ? ` • Shift #${r.shift_id}` : ''}
          </div>
        </div>
      ),
    },
    {
      header: 'Cabang',
      cell: (r) => <span className="font-bold text-slate-900">{r.branch?.name || '-'}</span>,
    },
    {
      header: 'Tipe & Kategori',
      accessorKey: 'type',
      sortable: true,
      cell: (r) => (
        <div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 border ${
              r.type === 'IN'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {r.type === 'IN' ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
            {r.type === 'IN' ? 'Kas Masuk' : 'Kas Keluar'}
          </span>
          {r.category && (
            <div className="text-[11px] text-slate-500 mt-0.5 font-medium">{r.category}</div>
          )}
        </div>
      ),
    },
    {
      header: 'Keterangan',
      accessorKey: 'description',
      sortable: true,
      cell: (r) => <span className="text-slate-700">{r.description}</span>,
    },
    {
      header: 'Nominal (Rp)',
      accessorKey: 'amount',
      sortable: true,
      align: 'right',
      cell: (r) => (
        <span
          className={`font-mono font-bold ${
            r.type === 'IN' ? 'text-emerald-600' : 'text-slate-900'
          }`}
        >
          {r.type === 'IN' ? '+' : '-'}
          {formatRupiah(r.amount)}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (r, idx) =>
        !r.shift || r.shift.status !== 'CLOSED' ? (
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(r)}
            title="Hapus Transaksi"
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
          >
            <Trash2 size={14} />
          </button>
        ) : null,
    },
  ];

  const filterConfigs: FilterConfig[] = [
    ...(branches.length > 0
      ? [
          {
            key: 'branch_id',
            label: 'Cabang',
            options: branches.map((b) => ({
              label: `[${b.code}] ${b.name}`,
              value: String(b.id),
            })),
          },
        ]
      : []),
    {
      key: 'type',
      label: 'Tipe Transaksi',
      options: [
        { label: 'Kas Keluar (OUT)', value: 'OUT' },
        { label: 'Kas Masuk (IN)', value: 'IN' },
      ],
    },
  ];

  const listRecords = Array.isArray(records?.data) ? records.data : [];

  return (
    <DashboardLayout>
      <Head title="Kas Kecil (Petty Cash)" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Kas Kecil (Petty Cash)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pencatatan pengeluaran operasional mendesak, pembelian bahan dadakan, dan isi ulang
            kas kecil cabang.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Catat Transaksi Kas
        </button>
      </div>

      {/* Ringkasan Saldo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase">
              Saldo Bersih Kas Kecil
            </div>
            <div
              className={`text-lg font-mono font-bold mt-1 ${
                summary.balance >= 0 ? 'text-slate-900' : 'text-rose-600'
              }`}
            >
              {formatRupiah(summary.balance)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600">
            <Wallet size={20} />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase">
              Total Kas Masuk (IN)
            </div>
            <div className="text-lg font-mono font-bold text-emerald-600 mt-1">
              +{formatRupiah(summary.total_in)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
            <ArrowDownLeft size={20} />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase">
              Total Kas Keluar (OUT)
            </div>
            <div className="text-lg font-mono font-bold text-amber-600 mt-1">
              -{formatRupiah(summary.total_out)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600">
            <ArrowUpRight size={20} />
          </div>
        </div>
      </div>

      {/* Global DataTable */}
      <DataTable<PettyCashRecord>
        columns={columns}
        data={listRecords}
        meta={records}
        routeUrl="/petty-cash"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan keterangan transaksi atau kategori..."
        emptyIcon={<Wallet size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada transaksi kas kecil"
        emptyDescription="Catat pemasukan top-up kas kecil atau pengeluaran operasional harian cabang secara real-time."
        emptyActionLabel="Catat Transaksi Kas"
        onEmptyAction={openCreateModal}
      />

      {/* Modal Input Transaksi Kas Kecil */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Catat Transaksi Kas Kecil"
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Transaksi"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih cabang operasional</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {errors.branch_id && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.branch_id}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tipe Transaksi *
            </label>
            <select
              value={data.type}
              onChange={(e) => handleTypeChange(e.target.value as 'IN' | 'OUT')}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-medium focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="OUT">Pengeluaran (OUT)</option>
              <option value="IN">Isi Ulang / Masuk (IN)</option>
            </select>
            {errors.type && <p className="text-[11px] text-rose-600 mt-1">{errors.type}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nominal (Rp) *
            </label>
            <input
              type="number"
              min="100"
              step="100"
              placeholder="Nominal transaksi kas"
              value={data.amount}
              onChange={(e) => setData('amount', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-right focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.amount && <p className="text-[11px] text-rose-600 mt-1">{errors.amount}</p>}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
          <select
            value={data.category}
            onChange={(e) => setData('category', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          {errors.category && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.category}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Keterangan *
          </label>
          <input
            type="text"
            value={data.description}
            onChange={(e) => setData('description', e.target.value)}
            placeholder="Masukkan deskripsi rincian kebutuhan atau sumber kas"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.description && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.description}</p>
          )}
        </div>

        {activeShiftForSelectedBranch && (
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={data.link_active_shift}
              onChange={(e) => setData('link_active_shift', e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            <div>
              <div className="font-semibold text-indigo-900 flex items-center gap-1">
                <Clock size={12} /> Potong / Tambah ke Laci Shift Kasir Aktif (#
                {activeShiftForSelectedBranch.id})
              </div>
              <div className="text-[11px] text-indigo-700 mt-0.5">
                Kasir: {activeShiftForSelectedBranch.user?.name || 'POS'} — otomatis dihitung
                saat tutup shift.
              </div>
            </div>
          </label>
        )}
      </FormModal>
    </DashboardLayout>
  );
}