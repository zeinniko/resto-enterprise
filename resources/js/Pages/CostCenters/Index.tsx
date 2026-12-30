// resources/js/Pages/CostCenters/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, PieChart } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface CostCenterItem {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
}

interface Props {
  costCenters?: PaginationMeta & { data: CostCenterItem[] };
  filters?: Record<string, any>;
}

export default function CostCentersIndex({
  costCenters,
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCc, setEditingCc] = useState<CostCenterItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    code: '',
    name: '',
    is_active: true,
  });

  const handleOpenModal = (cc: CostCenterItem | null = null) => {
    clearErrors();
    setEditingCc(cc);
    if (cc) {
      setData({
        code: cc.code,
        name: cc.name,
        is_active: Boolean(cc.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCc) {
      put(`/cost-centers/${editingCc.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/cost-centers', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (cc: CostCenterItem) => {
    if (confirm(`Hapus Cost Center "${cc.code} - ${cc.name}"?`)) {
      router.delete(`/cost-centers/${cc.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<CostCenterItem>[] = [
    {
      header: 'Kode CC',
      accessorKey: 'code',
      sortable: true,
      cell: (cc) => <span className="font-mono font-bold text-indigo-600">{cc.code}</span>,
    },
    {
      header: 'Nama Divisi / Cost Center',
      accessorKey: 'name',
      sortable: true,
      cell: (cc) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <PieChart size={15} className="text-slate-400 shrink-0" />
          <span>{cc.name}</span>
        </span>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (cc) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            cc.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {cc.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (cc, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(cc)}
            title="Edit Cost Center"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(cc)}
            title="Hapus Cost Center"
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
      label: 'Status',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listData = Array.isArray(costCenters?.data) ? costCenters.data : [];

  return (
    <DashboardLayout>
      <Head title="Cost Center" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Cost Center & Divisi Operasional
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pusat alokasi pengelompokan biaya per departemen operasional resto.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Cost Center
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<CostCenterItem>
        columns={columns}
        data={listData}
        meta={costCenters}
        routeUrl="/cost-centers"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode atau nama divisi cost center..."
        emptyIcon={<PieChart size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada Cost Center terdaftar"
        emptyDescription="Tambahkan departemen atau pusat biaya operasional untuk mengelompokkan pencatatan beban di jurnal akuntansi."
        emptyActionLabel="Tambah Cost Center"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingCc ? 'Edit Cost Center' : 'Input Cost Center Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingCc ? 'Simpan Perubahan' : 'Simpan Cost Center'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Kode Cost Center *
          </label>
          <input
            type="text"
            value={data.code}
            onChange={(e) => setData('code', e.target.value.toUpperCase())}
            placeholder="Masukkan kode unik departemen"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono uppercase focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.code && <p className="text-[11px] text-rose-600 mt-1">{errors.code}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Divisi / Cost Center *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama divisi atau departemen operasional"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="cc_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="cc_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Cost Center Aktif
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}