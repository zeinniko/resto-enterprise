// resources/js/Pages/SalesModes/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, ShoppingBag } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface SalesModeItem {
  id: number;
  code: string;
  name: string;
  markup_percentage: number;
  is_active: boolean;
}

interface Props {
  salesModes?: PaginationMeta & { data: SalesModeItem[] };
  filters?: Record<string, any>;
}

export default function SalesModesIndex({
  salesModes,
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMode, setEditingMode] = useState<SalesModeItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    code: '',
    name: '',
    markup_percentage: 0 as number | string,
    is_active: true,
  });

  const handleOpenModal = (mode: SalesModeItem | null = null) => {
    clearErrors();
    setEditingMode(mode);
    if (mode) {
      setData({
        code: mode.code,
        name: mode.name,
        markup_percentage: Number(mode.markup_percentage),
        is_active: Boolean(mode.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingMode) {
      put(`/sales-modes/${editingMode.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/sales-modes', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (mode: SalesModeItem) => {
    if (confirm(`Hapus sales mode "${mode.name}"?`)) {
      router.delete(`/sales-modes/${mode.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<SalesModeItem>[] = [
    {
      header: 'Kode Mode',
      accessorKey: 'code',
      sortable: true,
      cell: (m) => <span className="font-mono font-bold text-indigo-600">{m.code}</span>,
    },
    {
      header: 'Nama Mode Penjualan',
      accessorKey: 'name',
      sortable: true,
      cell: (m) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <ShoppingBag size={14} className="text-slate-400 shrink-0" />
          {m.name}
        </span>
      ),
    },
    {
      header: 'Markup Harga (%)',
      accessorKey: 'markup_percentage',
      sortable: true,
      align: 'right',
      cell: (m) => (
        <span className="font-mono font-bold text-amber-700">
          +{Number(m.markup_percentage)}%
        </span>
      ),
    },
    {
      header: 'Status POS',
      accessorKey: 'is_active',
      sortable: true,
      cell: (m) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            m.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {m.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (m, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(m)}
            title="Edit Sales Mode"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(m)}
            title="Hapus Sales Mode"
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const filterConfigs: FilterConfig[] = [
    {
      key: 'is_active',
      label: 'Status POS',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listData = Array.isArray(salesModes?.data) ? salesModes.data : [];

  return (
    <DashboardLayout>
      <Head title="Mode Penjualan (Sales Modes)" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Mode Penjualan (Sales Modes)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Kanal penjualan POS (Dine-In, Takeaway, GoFood, GrabFood) beserta persentase harga
            markup margin.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Sales Mode
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<SalesModeItem>
        columns={columns}
        data={listData}
        meta={salesModes}
        routeUrl="/sales-modes"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode atau nama kanal penjualan..."
        emptyIcon={<ShoppingBag size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada mode penjualan terdaftar"
        emptyDescription="Tambahkan kanal penjualan seperti Dine-In, Takeaway, atau aplikasi ojek online beserta aturan markup harga."
        emptyActionLabel="Tambah Sales Mode"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingMode ? 'Edit Sales Mode' : 'Input Sales Mode Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingMode ? 'Simpan Perubahan' : 'Simpan Sales Mode'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Kode Sales Mode *
          </label>
          <input
            type="text"
            value={data.code}
            onChange={(e) => setData('code', e.target.value.toUpperCase())}
            placeholder="Masukkan kode unik kanal penjualan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono uppercase focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.code && <p className="text-[11px] text-rose-600 mt-1">{errors.code}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Sales Mode *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama tampilan di kasir POS"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Persentase Markup Harga (%)
          </label>
          <input
            type="number"
            step="any"
            placeholder="Persentase kenaikan harga jual"
            value={data.markup_percentage}
            onChange={(e) => setData('markup_percentage', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono text-right focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.markup_percentage && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.markup_percentage}</p>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="sm_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4"
          />
          <label
            htmlFor="sm_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Mode Penjualan Aktif
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}