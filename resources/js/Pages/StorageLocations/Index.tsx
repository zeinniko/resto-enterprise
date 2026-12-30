// resources/js/Pages/StorageLocations/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Edit3,
  Trash2,
  Warehouse,
  Building2,
  Snowflake,
  Thermometer,
  Sun,
  Monitor,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface StorageLocation {
  id: number;
  branch_id: number;
  name: string;
  type: 'dry' | 'cold' | 'freezer' | 'display';
  is_active: boolean;
  branch?: Branch;
}

interface Props {
  storageLocations?: PaginationMeta & { data: StorageLocation[] };
  branches?: Branch[];
  filters?: Record<string, any>;
}

export default function StorageLocationsIndex({
  storageLocations,
  branches = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<StorageLocation | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    branch_id: '',
    name: '',
    type: 'dry' as StorageLocation['type'],
    is_active: true,
  });

  const handleOpenModal = (loc: StorageLocation | null = null) => {
    clearErrors();
    setEditingLocation(loc);
    if (loc) {
      setData({
        branch_id: String(loc.branch_id),
        name: loc.name,
        type: loc.type,
        is_active: Boolean(loc.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingLocation) {
      put(`/storage-locations/${editingLocation.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/storage-locations', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (loc: StorageLocation) => {
    if (confirm(`Hapus lokasi penyimpanan "${loc.name}"?`)) {
      router.delete(`/storage-locations/${loc.id}`, { preserveScroll: true });
    }
  };

  const getTypeBadge = (type: StorageLocation['type']) => {
    switch (type) {
      case 'dry':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Sun size={11} /> DRY STORAGE
          </span>
        );
      case 'cold':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
            <Thermometer size={11} /> COLD / CHILLER
          </span>
        );
      case 'freezer':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Snowflake size={11} /> FREEZER
          </span>
        );
      case 'display':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <Monitor size={11} /> DISPLAY / ETALASE
          </span>
        );
      default:
        return type;
    }
  };

  const columns: ColumnDef<StorageLocation>[] = [
    {
      header: 'Cabang',
      cell: (loc) => (
        <div className="font-semibold text-slate-800 flex items-center gap-1.5">
          <Building2 size={13} className="text-slate-400 shrink-0" />
          <span>{loc.branch?.name || '-'}</span>
        </div>
      ),
    },
    {
      header: 'Nama Lokasi Penyimpanan',
      accessorKey: 'name',
      sortable: true,
      cell: (loc) => <span className="font-bold text-slate-900">{loc.name}</span>,
    },
    {
      header: 'Tipe Suhu / Ruangan',
      accessorKey: 'type',
      sortable: true,
      cell: (loc) => getTypeBadge(loc.type),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (loc) => (
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
            loc.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {loc.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (loc, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(loc)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(loc)}
            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-100 transition-colors"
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
      key: 'branch_id',
      label: 'Cabang',
      options: branches.map((b) => ({
        label: `[${b.code}] ${b.name}`,
        value: String(b.id),
      })),
    },
    {
      key: 'type',
      label: 'Tipe Suhu',
      options: [
        { label: 'Dry Storage', value: 'dry' },
        { label: 'Cold / Chiller', value: 'cold' },
        { label: 'Freezer', value: 'freezer' },
        { label: 'Display / Etalase', value: 'display' },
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

  const listLocations = Array.isArray(storageLocations?.data) ? storageLocations.data : [];

  return (
    <DashboardLayout>
      <Head title="Lokasi Penyimpanan" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Lokasi Penyimpanan (Gudang)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengelompokan area penyimpanan barang per cabang (Dry, Cold, Freezer, Display).
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Tambah Lokasi
        </button>
      </div>

      <DataTable<StorageLocation>
        columns={columns}
        data={listLocations}
        meta={storageLocations}
        routeUrl="/storage-locations"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama lokasi penyimpanan..."
        emptyIcon={<Warehouse size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada lokasi penyimpanan terdaftar"
        emptyDescription="Tambahkan area penyimpanan barang seperti gudang kering, chiller, freezer, atau etalase untuk masing-masing cabang."
        emptyActionLabel="Tambah Lokasi"
        onEmptyAction={() => handleOpenModal(null)}
      />

      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingLocation ? 'Edit Lokasi Penyimpanan' : 'Tambah Lokasi Penyimpanan'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Lokasi"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih cabang pemilik lokasi penyimpanan</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {errors.branch_id && <p className="text-[10px] text-rose-600 mt-1">{errors.branch_id}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Lokasi Penyimpanan *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama ruangan atau area penyimpanan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[10px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Tipe Suhu / Ruangan *
          </label>
          <select
            value={data.type}
            onChange={(e) => setData('type', e.target.value as StorageLocation['type'])}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="dry">DRY STORAGE (Suhu Ruangan)</option>
            <option value="cold">COLD STORAGE / CHILLER (0°C - 4°C)</option>
            <option value="freezer">FREEZER (&lt; -18°C)</option>
            <option value="display">DISPLAY / ETALASE DEPAN</option>
          </select>
          {errors.type && <p className="text-[10px] text-rose-600 mt-1">{errors.type}</p>}
        </div>

        <StatusToggle
          label="Status Lokasi Penyimpanan"
          description="Aktifkan agar lokasi ini dapat dipilih pada pencatatan dan mutasi stok."
          checked={data.is_active}
          onChange={(val) => setData('is_active', val)}
        />
      </FormModal>
    </DashboardLayout>
  );
}