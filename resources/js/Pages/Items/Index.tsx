// resources/js/Pages/Items/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import ItemModal from './ItemModal';
import { Head, router } from '@inertiajs/react';
import { Plus, Boxes, Edit3, Trash2, Tag } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';

interface Category {
  id: number;
  name: string;
}

interface Unit {
  id: number;
  name: string;
  symbol: string;
}

interface Item {
  id: number;
  sku: string;
  name: string;
  category_id: number;
  primary_unit_id: number;
  purchase_unit_id: number;
  category: Category;
  primary_unit: Unit;
  purchase_unit: Unit;
  shelf_life_days: number;
  is_active: boolean;
}

interface Props {
  items: PaginationMeta & { data: Item[] };
  categories: Category[];
  units: Unit[];
  filters?: Record<string, any>;
}

export default function ItemsIndex({
  items,
  categories = [],
  units = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);

  const handleCreateNew = () => {
    setEditingItem(null);
    setIsModalOpen(true);
  };

  const handleEdit = (item: Item) => {
    setEditingItem(item);
    setIsModalOpen(true);
  };

  const handleDelete = (item: Item) => {
    if (confirm(`Apakah Anda yakin ingin menghapus item "${item.name}"?`)) {
      router.delete(`/items/${item.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<Item>[] = [
    {
      header: 'Kode SKU',
      accessorKey: 'sku',
      sortable: true,
      cell: (item) => <span className="font-mono font-semibold text-indigo-600">{item.sku}</span>,
    },
    {
      header: 'Nama Item',
      accessorKey: 'name',
      sortable: true,
      cell: (item) => <span className="font-medium text-slate-900">{item.name}</span>,
    },
    {
      header: 'Kategori',
      cell: (item) => (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium text-[11px]">
          <Tag size={10} />
          {item.category?.name || '-'}
        </span>
      ),
    },
    {
      header: 'Satuan Utama',
      cell: (item) => (
        <span className="font-medium">
          {item.primary_unit?.name} ({item.primary_unit?.symbol})
        </span>
      ),
    },
    {
      header: 'Satuan Beli',
      cell: (item) => (
        <span className="text-slate-500">
          {item.purchase_unit?.name} ({item.purchase_unit?.symbol})
        </span>
      ),
    },
    {
      header: 'Masa Simpan',
      accessorKey: 'shelf_life_days',
      sortable: true,
      cell: (item) =>
        item.shelf_life_days > 0 ? `${item.shelf_life_days} Hari` : 'Tanpa Expired',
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
            onClick={() => handleEdit(item)}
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
      key: 'category_id',
      label: 'Kategori',
      options: categories.map((cat) => ({
        label: cat.name,
        value: String(cat.id),
      })),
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

  const listItems = Array.isArray(items?.data) ? items.data : [];

  return (
    <DashboardLayout>
      <Head title="Master SKU Item Global" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Master SKU Item Global</h1>
          <p className="text-xs text-slate-500 mt-1">
            Kelola katalog bahan baku, setengah jadi, dan barang operasional terpusat.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={handleCreateNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Tambah SKU Baru
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<Item>
        columns={columns}
        data={listItems}
        meta={items}
        routeUrl="/items"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode SKU atau nama barang..."
        emptyIcon={<Boxes size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data SKU Item"
        emptyDescription="Tambahkan katalog bahan baku, setengah jadi, dan barang operasional terpusat."
        emptyActionLabel="Tambah SKU Baru"
        onEmptyAction={handleCreateNew}
      />

      {/* Modal CRUD Component */}
      <ItemModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        item={editingItem}
        categories={categories}
        units={units}
      />
    </DashboardLayout>
  );
}