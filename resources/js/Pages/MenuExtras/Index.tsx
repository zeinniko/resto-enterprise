// resources/js/Pages/MenuExtras/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, PlusCircle, Layers } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

interface MenuExtra {
  id: number;
  name: string;
  price: number;
  is_active: boolean;
}

interface Props {
  extras?: PaginationMeta & { data: MenuExtra[] };
  filters?: Record<string, any>;
}

export default function MenuExtrasIndex({ extras, filters = {} }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExtra, setEditingExtra] = useState<MenuExtra | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    name: '',
    price: 0,
    is_active: true,
  });

  const handleOpenModal = (item: MenuExtra | null = null) => {
    clearErrors();
    setEditingExtra(item);
    if (item) {
      setData({
        name: item.name,
        price: Number(item.price),
        is_active: Boolean(item.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingExtra) {
      put(`/menu-extras/${editingExtra.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/menu-extras', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (extra: MenuExtra) => {
    if (confirm(`Hapus topping / extra "${extra.name}"?`)) {
      router.delete(`/menu-extras/${extra.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<MenuExtra>[] = [
    {
      header: 'Nama Extra / Topping',
      accessorKey: 'name',
      sortable: true,
      cell: (ex) => (
        <div className="font-bold text-slate-900 flex items-center gap-2">
          <PlusCircle size={15} className="text-emerald-600 shrink-0" />
          <span>{ex.name}</span>
        </div>
      ),
    },
    {
      header: 'Harga Tambahan (Rp)',
      accessorKey: 'price',
      sortable: true,
      cell: (ex) => (
        <span className="font-mono font-bold text-slate-900">
          Rp {Number(ex.price).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      header: 'Ketersediaan',
      accessorKey: 'is_active',
      sortable: true,
      cell: (ex) => (
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
            ex.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {ex.is_active ? 'Tersedia' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (ex, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(ex)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(ex)}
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
      key: 'is_active',
      label: 'Ketersediaan',
      options: [
        { label: 'Tersedia', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listData = Array.isArray(extras?.data) ? extras.data : [];

  return (
    <DashboardLayout>
      <Head title="Menu Extras & Topping" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Menu Extras & Modifiers
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Kelola opsional topping, add-on, dan modifier item makanan/minuman POS.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Tambah Topping
        </button>
      </div>

      <DataTable<MenuExtra>
        columns={columns}
        data={listData}
        meta={extras}
        routeUrl="/menu-extras"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama topping atau extra..."
        emptyIcon={<Layers size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data menu extra terdaftar"
        emptyDescription="Tambahkan pilihan topping, add-on, atau modifier tambahan untuk menu POS."
        emptyActionLabel="Tambah Topping"
        onEmptyAction={() => handleOpenModal(null)}
      />

      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingExtra ? 'Edit Menu Extra' : 'Input Menu Extra Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Extra"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Extra / Topping *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama topping atau modifier tambahan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[10px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Harga Tambahan (Rp) *
          </label>
          <input
            type="number"
            step="any"
            value={data.price}
            onChange={(e) => setData('price', parseFloat(e.target.value) || 0)}
            placeholder="Masukkan nominal harga tambahan (isi 0 jika gratis)"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.price && <p className="text-[10px] text-rose-600 mt-1">{errors.price}</p>}
        </div>

        <StatusToggle
          label="Status Topping Tersedia (Aktif POS)"
          description="Aktifkan agar topping atau modifier ini dapat dipilih saat transaksi di kasir."
          checked={data.is_active}
          onChange={(val) => setData('is_active', val)}
        />
      </FormModal>
    </DashboardLayout>
  );
}