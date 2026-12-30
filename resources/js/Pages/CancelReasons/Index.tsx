// resources/js/Pages/CancelReasons/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, AlertCircle, Edit3, Trash2 } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface ReasonItem {
  id: number;
  reason: string;
  type: 'ORDER_CANCEL' | 'ITEM_VOID';
  is_active: boolean;
}

interface Props {
  reasons?: PaginationMeta & { data: ReasonItem[] };
  filters?: Record<string, any>;
}

export default function CancelReasonsIndex({
  reasons,
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReason, setEditingReason] = useState<ReasonItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    reason: '',
    type: 'ORDER_CANCEL' as 'ORDER_CANCEL' | 'ITEM_VOID',
    is_active: true,
  });

  const handleOpenModal = (item: ReasonItem | null = null) => {
    clearErrors();
    setEditingReason(item);
    if (item) {
      setData({
        reason: item.reason,
        type: item.type,
        is_active: Boolean(item.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingReason) {
      put(`/cancel-reasons/${editingReason.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/cancel-reasons', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (item: ReasonItem) => {
    if (confirm(`Hapus alasan pembatalan "${item.reason}"?`)) {
      router.delete(`/cancel-reasons/${item.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<ReasonItem>[] = [
    {
      header: 'Keterangan Alasan',
      accessorKey: 'reason',
      sortable: true,
      cell: (r) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <AlertCircle size={15} className="text-amber-500 shrink-0" />
          <span>{r.reason}</span>
        </span>
      ),
    },
    {
      header: 'Tipe Pembatalan',
      accessorKey: 'type',
      sortable: true,
      cell: (r) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${
            r.type === 'ITEM_VOID'
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {r.type === 'ITEM_VOID' ? 'ITEM VOID (Per Porsi)' : 'ORDER CANCEL (Satu Nota)'}
        </span>
      ),
    },
    {
      header: 'Status POS',
      accessorKey: 'is_active',
      sortable: true,
      cell: (r) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            r.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {r.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (r, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(r)}
            title="Edit Alasan"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(r)}
            title="Hapus Alasan"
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
      label: 'Tipe Pembatalan',
      options: [
        { label: 'ORDER CANCEL (Satu Nota)', value: 'ORDER_CANCEL' },
        { label: 'ITEM VOID (Per Porsi)', value: 'ITEM_VOID' },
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

  const listData = Array.isArray(reasons?.data) ? reasons.data : [];

  return (
    <DashboardLayout>
      <Head title="Alasan Pembatalan (Void)" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Alasan Pembatalan (Void/Cancel)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Daftar standar alasan pembatalan item atau nota transaksi oleh kasir.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Alasan
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<ReasonItem>
        columns={columns}
        data={listData}
        meta={reasons}
        routeUrl="/cancel-reasons"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan keterangan alasan pembatalan..."
        emptyIcon={<AlertCircle size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada alasan pembatalan terdaftar"
        emptyDescription="Tambahkan alasan standar void item atau pembatalan nota untuk audit transaksi kasir POS."
        emptyActionLabel="Tambah Alasan"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingReason ? 'Edit Alasan Void' : 'Tambah Alasan Pembatalan Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingReason ? 'Simpan Perubahan' : 'Simpan Alasan'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Tipe Pembatalan *
          </label>
          <select
            value={data.type}
            onChange={(e) => setData('type', e.target.value as 'ORDER_CANCEL' | 'ITEM_VOID')}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="ORDER_CANCEL">ORDER_CANCEL (Batal Seluruh Nota Pesanan)</option>
            <option value="ITEM_VOID">ITEM_VOID (Hapus Porsi Item Spesifik)</option>
          </select>
          {errors.type && <p className="text-[11px] text-rose-600 mt-1">{errors.type}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Keterangan Alasan *
          </label>
          <input
            type="text"
            value={data.reason}
            onChange={(e) => setData('reason', e.target.value)}
            placeholder="Masukkan keterangan alasan pembatalan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.reason && <p className="text-[11px] text-rose-600 mt-1">{errors.reason}</p>}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="cr_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="cr_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Alasan Aktif di POS
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}