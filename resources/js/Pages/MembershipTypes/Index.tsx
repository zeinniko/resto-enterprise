// resources/js/Pages/MembershipTypes/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Crown,
  Edit3,
  Trash2,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Membership {
  id: number;
  code?: string;
  name: string;
  min_points: number;
  discount_percentage: number;
  is_active: boolean;
}

interface Props {
  memberships?: PaginationMeta & { data: Membership[] };
  filters?: Record<string, any>;
}

export default function MembershipTypesIndex({
  memberships,
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<Membership | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    code: '',
    name: '',
    min_points: 0,
    discount_percentage: 0,
    is_active: true,
  });

  const handleOpenModal = (type: Membership | null = null) => {
    clearErrors();
    setEditingType(type);
    if (type) {
      setData({
        code: type.code || '',
        name: type.name,
        min_points: type.min_points,
        discount_percentage: Number(type.discount_percentage),
        is_active: Boolean(type.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingType) {
      put(`/membership-types/${editingType.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/membership-types', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (type: Membership) => {
    if (confirm(`Hapus level keanggotaan "${type.name}"?`)) {
      router.delete(`/membership-types/${type.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<Membership>[] = [
    {
      header: 'Kode',
      accessorKey: 'code',
      sortable: true,
      cell: (m) => (
        <span className="font-mono font-bold text-indigo-600">
          {m.code || `MEM-${m.id}`}
        </span>
      ),
    },
    {
      header: 'Tingkat Membership',
      accessorKey: 'name',
      sortable: true,
      cell: (m) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <Crown size={15} className="text-amber-500 shrink-0" />
          <span>{m.name}</span>
        </span>
      ),
    },
    {
      header: 'Syarat Minimum Poin',
      accessorKey: 'min_points',
      sortable: true,
      align: 'right',
      cell: (m) => (
        <span className="font-mono font-bold text-indigo-600">
          {Number(m.min_points).toLocaleString('id-ID')} Poin
        </span>
      ),
    },
    {
      header: 'Diskon Member (%)',
      accessorKey: 'discount_percentage',
      sortable: true,
      align: 'right',
      cell: (m) => (
        <span className="font-mono font-bold text-emerald-600">
          +{Number(m.discount_percentage)}% Off
        </span>
      ),
    },
    {
      header: 'Status',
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
      cell: (m) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            onClick={() => handleOpenModal(m)}
            title="Edit Level Membership"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            onClick={() => handleDelete(m)}
            title="Hapus Level Membership"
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
      label: 'Status Level',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listData = Array.isArray(memberships?.data) ? memberships.data : [];

  return (
    <DashboardLayout>
      <Head title="Tingkat Membership" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Tingkat Keanggotaan (Membership Levels)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengaturan kriteria poin loyalti dan persentase diskon member (Silver, Gold, Platinum).
          </p>
        </div>
        <button
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Level Member
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<Membership>
        columns={columns}
        data={listData}
        meta={memberships}
        routeUrl="/membership-types"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode atau nama tingkat membership..."
        emptyIcon={<Crown size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada tingkat keanggotaan terdaftar"
        emptyDescription="Tambahkan tier membership beserta syarat minimum poin loyalti dan keuntungan diskon pelanggan."
        emptyActionLabel="Tambah Level Member"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingType ? 'Edit Level Membership' : 'Input Level Membership Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingType ? 'Simpan Perubahan' : 'Simpan Level'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Kode Tier (Opsional)
          </label>
          <input
            type="text"
            value={data.code}
            onChange={(e) => setData('code', e.target.value.toUpperCase())}
            placeholder="Kode singkatan level keanggotaan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono uppercase focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.code && <p className="text-[11px] text-rose-600 mt-1">{errors.code}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Tingkat *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama tingkat keanggotaan pelanggan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Min. Poin Loyalti *
            </label>
            <input
              type="number"
              min="0"
              placeholder="Batas akumulasi poin"
              value={data.min_points}
              onChange={(e) => setData('min_points', parseInt(e.target.value) || 0)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.min_points && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.min_points}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Diskon Member (%) *
            </label>
            <input
              type="number"
              step="any"
              min="0"
              max="100"
              placeholder="Persentase potongan harga"
              value={data.discount_percentage}
              onChange={(e) =>
                setData('discount_percentage', parseFloat(e.target.value) || 0)
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.discount_percentage && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.discount_percentage}</p>
            )}
          </div>
        </div>

        {/* Checkbox Status */}
        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="mt_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="mt_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Level Member Aktif
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}