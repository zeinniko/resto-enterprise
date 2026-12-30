// resources/js/Pages/Branches/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, Building2 } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

interface Branch {
  id: number;
  code: string;
  name: string;
  type: string;
  address: string | null;
  phone: string | null;
  is_active: boolean;
}

interface Props {
  branches: PaginationMeta & { data: Branch[] };
  filters: Record<string, any>;
}

export default function BranchesIndex({ branches, filters }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  const { data, setData, post, put, processing, reset, errors, clearErrors } = useForm({
    code: '',
    name: '',
    type: 'OUTLET',
    address: '',
    phone: '',
    is_active: true,
  });

  const handleOpenModal = (branch: Branch | null = null) => {
    clearErrors();
    setEditingBranch(branch);
    if (branch) {
      setData({
        code: branch.code,
        name: branch.name,
        type: branch.type,
        address: branch.address || '',
        phone: branch.phone || '',
        is_active: Boolean(branch.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingBranch) {
      put(`/branches/${editingBranch.id}`, {
        preserveScroll: true,
        onSuccess: () => setIsModalOpen(false),
      });
    } else {
      post('/branches', {
        preserveScroll: true,
        onSuccess: () => setIsModalOpen(false),
      });
    }
  };

  const columns: ColumnDef<Branch>[] = [
    {
      header: 'Kode',
      accessorKey: 'code',
      sortable: true,
      cell: (b) => <span className="font-mono font-bold text-indigo-600">{b.code}</span>,
    },
    {
      header: 'Nama Cabang',
      accessorKey: 'name',
      sortable: true,
      cell: (b) => <span className="font-bold text-slate-900">{b.name}</span>,
    },
    {
      header: 'Tipe Entitas',
      accessorKey: 'type',
      sortable: true,
      cell: (b) => <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[11px]">{b.type}</span>,
    },
    {
      header: 'No. Telepon',
      accessorKey: 'phone',
      cell: (b) => <span className="font-mono">{b.phone || '-'}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (b) => (
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
            b.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
          }`}
        >
          {b.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (b, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="space-x-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(b)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() =>
              confirm(`Hapus cabang ${b.name}?`) &&
              router.delete(`/branches/${b.id}`, { preserveScroll: true })
            }
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
            title="Hapus"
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
      label: 'Tipe Entitas',
      options: [
        { label: 'HQ (Headquarter)', value: 'HQ' },
        { label: 'Central Kitchen', value: 'CENTRAL_KITCHEN' },
        { label: 'Outlet Penjualan', value: 'OUTLET' },
      ],
    },
    {
      key: 'is_active',
      label: 'Status',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  return (
    <DashboardLayout>
      <Head title="Daftar Cabang" />

      <div data-tour="page-header" className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Daftar Cabang (Entitas Outlets)</h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengaturan kantor pusat (HQ), Central Kitchen (CK), dan outlet cabang.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm transition-colors"
        >
          <Plus size={16} className="inline mr-1" /> Tambah Cabang
        </button>
      </div>

      <DataTable<Branch>
        columns={columns}
        data={branches.data}
        meta={branches}
        routeUrl="/branches"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari kode, nama cabang, atau telepon..."
        emptyIcon={<Building2 size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada cabang terdaftar"
        emptyDescription="Tambahkan kantor pusat (HQ), Central Kitchen, atau outlet cabang pertama Anda untuk mulai mengelola operasional."
        emptyActionLabel="Tambah Cabang Pertama"
        onEmptyAction={() => handleOpenModal(null)}
      />

      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingBranch ? 'Edit Data Cabang' : 'Input Data Cabang'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingBranch ? 'Simpan Perubahan' : 'Simpan Cabang'}
      >
        <div className={editingBranch ? 'grid grid-cols-2 gap-3' : ''}>
          {editingBranch && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Cabang *</label>
              <input
                type="text"
                value={data.code}
                disabled
                className="w-full px-3 py-2 text-xs border border-slate-200 bg-slate-100 text-slate-500 rounded-lg font-mono uppercase cursor-not-allowed"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tipe Entitas *</label>
            <select
              value={data.type}
              onChange={(e) => setData('type', e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
            >
              <option value="HQ">HQ (Headquarter)</option>
              <option value="CENTRAL_KITCHEN">Central Kitchen</option>
              <option value="OUTLET">Outlet Penjualan</option>
            </select>
            {errors.type && <p className="text-[10px] text-rose-600 mt-1">{errors.type}</p>}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Cabang *</label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama lengkap cabang atau unit"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
            required
          />
          {errors.name && <p className="text-[10px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon</label>
          <input
            type="text"
            value={data.phone}
            onChange={(e) => setData('phone', e.target.value)}
            placeholder="Masukkan nomor telepon yang dapat dihubungi"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-indigo-500"
          />
          {errors.phone && <p className="text-[10px] text-rose-600 mt-1">{errors.phone}</p>}
        </div>

        <StatusToggle
          label="Status Operasional Cabang"
          description="Aktifkan agar cabang dapat digunakan dalam transaksi dan operasional."
          checked={data.is_active}
          onChange={(val) => setData('is_active', val)}
        />
      </FormModal>
    </DashboardLayout>
  );
}