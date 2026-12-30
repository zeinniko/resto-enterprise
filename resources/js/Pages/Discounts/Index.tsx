// resources/js/Pages/Discounts/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, Tag } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface DiscountItem {
  id: number;
  name: string;
  type: 'PERCENTAGE' | 'FIXED_AMOUNT';
  value: number;
  is_active: boolean;
}

interface Props {
  discounts?: PaginationMeta & { data: DiscountItem[] };
  filters?: Record<string, any>;
}

export default function DiscountsIndex({
  discounts,
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<DiscountItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    name: '',
    type: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED_AMOUNT',
    value: 0 as number | string,
    is_active: true,
  });

  const handleOpenModal = (item: DiscountItem | null = null) => {
    clearErrors();
    setEditing(item);
    if (item) {
      setData({
        name: item.name,
        type: item.type,
        value: Number(item.value),
        is_active: Boolean(item.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      put(`/discounts/${editing.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/discounts', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (item: DiscountItem) => {
    if (confirm(`Hapus program diskon "${item.name}"?`)) {
      router.delete(`/discounts/${item.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<DiscountItem>[] = [
    {
      header: 'Nama Diskon / Promo',
      accessorKey: 'name',
      sortable: true,
      cell: (d) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <Tag size={15} className="text-indigo-600 shrink-0" />
          <span>{d.name}</span>
        </span>
      ),
    },
    {
      header: 'Skema Tipe',
      accessorKey: 'type',
      sortable: true,
      cell: (d) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-[10px] text-slate-700 uppercase">
          {d.type === 'PERCENTAGE' ? 'PERSENTASE (%)' : 'NOMINAL TETAP (RP)'}
        </span>
      ),
    },
    {
      header: 'Nilai Potongan',
      accessorKey: 'value',
      sortable: true,
      align: 'right',
      cell: (d) => (
        <span className="font-mono font-bold text-amber-700">
          {d.type === 'PERCENTAGE'
            ? `${Number(d.value)}%`
            : `Rp ${Number(d.value).toLocaleString('id-ID')}`}
        </span>
      ),
    },
    {
      header: 'Status POS',
      accessorKey: 'is_active',
      sortable: true,
      cell: (d) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            d.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {d.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (d, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(d)}
            title="Edit Diskon"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(d)}
            title="Hapus Diskon"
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
      key: 'type',
      label: 'Skema Tipe',
      options: [
        { label: 'Persentase (%)', value: 'PERCENTAGE' },
        { label: 'Nominal Tetap (Rp)', value: 'FIXED_AMOUNT' },
      ],
    },
    {
      key: 'is_active',
      label: 'Status POS',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listData = Array.isArray(discounts?.data) ? discounts.data : [];

  return (
    <DashboardLayout>
      <Head title="Manajemen Diskon" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Manajemen Diskon & Promosi
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Kelola program promosi dan skema diskon transaksi POS.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Diskon
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<DiscountItem>
        columns={columns}
        data={listData}
        meta={discounts}
        routeUrl="/discounts"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama program diskon..."
        emptyIcon={<Tag size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada program diskon terdaftar"
        emptyDescription="Tambahkan skema potongan persentase atau nominal tetap untuk digunakan saat transaksi di kasir POS."
        emptyActionLabel="Tambah Diskon"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editing ? 'Edit Data Diskon' : 'Input Data Diskon Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editing ? 'Simpan Perubahan' : 'Simpan Diskon'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Diskon / Promo *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama program promosi atau diskon"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tipe Diskon *
            </label>
            <select
              value={data.type}
              onChange={(e) => setData('type', e.target.value as 'PERCENTAGE' | 'FIXED_AMOUNT')}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
            >
              <option value="PERCENTAGE">Persentase (%)</option>
              <option value="FIXED_AMOUNT">Nominal Tetap (Rp)</option>
            </select>
            {errors.type && <p className="text-[11px] text-rose-600 mt-1">{errors.type}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nilai ({data.type === 'PERCENTAGE' ? '%' : 'Rp'}) *
            </label>
            <input
              type="number"
              step="any"
              placeholder="Besaran nilai potongan"
              value={data.value}
              onChange={(e) => setData('value', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono text-right focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.value && <p className="text-[11px] text-rose-600 mt-1">{errors.value}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="disc_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="disc_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Diskon Aktif (Tampil di Kasir POS)
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}