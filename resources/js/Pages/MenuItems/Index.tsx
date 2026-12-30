// resources/js/Pages/MenuItems/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Edit3,
  Trash2,
  UtensilsCrossed,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

interface MenuItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  selling_price: number;
  is_active: boolean;
  recipe?: { id: number };
}

interface Props {
  menuItems?: PaginationMeta & { data: MenuItem[] };
  filters?: Record<string, any>;
}

export default function MenuItemsIndex({ menuItems, filters = {} }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    code: '',
    name: '',
    description: '',
    selling_price: '',
    is_active: true,
  });

  const handleOpenModal = (item: MenuItem | null = null) => {
    clearErrors();
    setEditingItem(item);
    if (item) {
      setData({
        code: item.code,
        name: item.name,
        description: item.description || '',
        selling_price: String(item.selling_price),
        is_active: Boolean(item.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingItem) {
      put(`/menu-items/${editingItem.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/menu-items', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (item: MenuItem) => {
    if (confirm(`Apakah Anda yakin ingin menghapus menu "${item.name}"?`)) {
      router.delete(`/menu-items/${item.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<MenuItem>[] = [
    {
      header: 'Kode Menu',
      accessorKey: 'code',
      sortable: true,
      cell: (item) => <span className="font-mono font-semibold text-indigo-600">{item.code}</span>,
    },
    {
      header: 'Nama Menu Penjualan',
      accessorKey: 'name',
      sortable: true,
      cell: (item) => <span className="font-semibold text-slate-900">{item.name}</span>,
    },
    {
      header: 'Harga Jual',
      accessorKey: 'selling_price',
      sortable: true,
      cell: (item) => (
        <span className="font-mono font-bold text-slate-800">
          Rp {Number(item.selling_price).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      header: 'Resep (BOM)',
      cell: (item) =>
        item.recipe ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={11} /> Resep Ada
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <AlertCircle size={11} /> Belum Ada Resep
          </span>
        ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (item) =>
        item.is_active ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-600 border border-emerald-200">
            Aktif
          </span>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-600 border border-rose-200">
            Non-Aktif
          </span>
        ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (item, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(item)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(item)}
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
      label: 'Status',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listMenuItems = Array.isArray(menuItems?.data) ? menuItems.data : [];

  return (
    <DashboardLayout>
      <Head title="Daftar Menu POS" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Daftar Menu POS</h1>
          <p className="text-xs text-slate-500 mt-1">
            Katalog makanan dan minuman yang dijual langsung di mesin kasir (POS).
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Tambah Menu Baru
        </button>
      </div>

      <DataTable<MenuItem>
        columns={columns}
        data={listMenuItems}
        meta={menuItems}
        routeUrl="/menu-items"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode atau nama menu..."
        emptyIcon={<UtensilsCrossed size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada menu penjualan terdaftar"
        emptyDescription="Tambahkan katalog makanan dan minuman yang akan dijual melalui mesin kasir (POS)."
        emptyActionLabel="Tambah Menu Baru"
        onEmptyAction={() => handleOpenModal(null)}
      />

      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingItem ? 'Edit Menu Penjualan' : 'Tambah Menu Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Menu"
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Menu *</label>
            <input
              type="text"
              value={data.code}
              onChange={(e) => setData('code', e.target.value.toUpperCase())}
              placeholder="Masukkan kode unik menu"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono uppercase focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.code && <p className="text-[10px] text-rose-500 mt-1">{errors.code}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Harga Jual (Rp) *
            </label>
            <input
              type="number"
              min="0"
              value={data.selling_price}
              onChange={(e) => setData('selling_price', e.target.value)}
              placeholder="Masukkan nominal harga jual menu"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.selling_price && (
              <p className="text-[10px] text-rose-500 mt-1">{errors.selling_price}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Menu *</label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama menu makanan atau minuman"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[10px] text-rose-500 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Deskripsi Singkat
          </label>
          <textarea
            rows={2}
            value={data.description}
            onChange={(e) => setData('description', e.target.value)}
            placeholder="Masukkan keterangan singkat atau catatan penyajian menu"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <StatusToggle
          label="Status Aktif Menu"
          description="Aktifkan agar menu tampil dan dapat dipilih pada layar kasir (POS)."
          checked={data.is_active}
          onChange={(val) => setData('is_active', val)}
        />
      </FormModal>
    </DashboardLayout>
  );
}