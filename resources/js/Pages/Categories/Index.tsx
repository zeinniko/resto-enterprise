// resources/js/Pages/Categories/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, Tag } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Category {
  id: number;
  name: string;
  type: 'raw_material' | 'semi_finished' | 'packaging' | 'non_food';
  items_count?: number;
}

interface Props {
  categories?: PaginationMeta & { data: Category[] };
  filters?: Record<string, any>;
}

export default function CategoriesIndex({ categories, filters = {} }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    name: '',
    type: 'raw_material' as Category['type'],
  });

  const handleOpenModal = (cat: Category | null = null) => {
    clearErrors();
    setEditingCategory(cat);
    if (cat) {
      setData({ name: cat.name, type: cat.type });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCategory) {
      put(`/categories/${editingCategory.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/categories', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (cat: Category) => {
    if (confirm(`Hapus kategori "${cat.name}"?`)) {
      router.delete(`/categories/${cat.id}`, { preserveScroll: true });
    }
  };

  const getTypeBadge = (type: Category['type']) => {
    switch (type) {
      case 'raw_material':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            Bahan Mentah (Raw)
          </span>
        );
      case 'semi_finished':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Setengah Jadi / Bumbu
          </span>
        );
      case 'packaging':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Kemasan & Packaging
          </span>
        );
      case 'non_food':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            Non-Food & Perlengkapan
          </span>
        );
      default:
        return type;
    }
  };

  const columns: ColumnDef<Category>[] = [
    {
      header: 'Nama Kategori',
      accessorKey: 'name',
      sortable: true,
      cell: (cat) => (
        <div className="font-bold text-slate-900 flex items-center gap-2">
          <Tag size={14} className="text-indigo-600 shrink-0" />
          <span>{cat.name}</span>
        </div>
      ),
    },
    {
      header: 'Tipe Peruntukan',
      accessorKey: 'type',
      sortable: true,
      cell: (cat) => getTypeBadge(cat.type),
    },
    {
      header: 'Jumlah SKU Terkait',
      accessorKey: 'items_count',
      sortable: true,
      cell: (cat) => (
        <span className="text-slate-600 font-mono font-semibold">{cat.items_count || 0} Item</span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (cat, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(cat)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(cat)}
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
      key: 'type',
      label: 'Tipe Peruntukan',
      options: [
        { label: 'Bahan Mentah (Raw Material)', value: 'raw_material' },
        { label: 'Bahan Setengah Jadi / Prepped', value: 'semi_finished' },
        { label: 'Kemasan & Packaging', value: 'packaging' },
        { label: 'Non-Food & Operational Supplies', value: 'non_food' },
      ],
    },
  ];

  const listCategories = Array.isArray(categories?.data) ? categories.data : [];

  return (
    <DashboardLayout>
      <Head title="Kategori Item" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Kategori Item Inventaris</h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengelompokan bahan mentah, olahan setengah jadi, packaging, dan barang non-food.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Tambah Kategori
        </button>
      </div>

      <DataTable<Category>
        columns={columns}
        data={listCategories}
        meta={categories}
        routeUrl="/categories"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama kategori..."
        emptyIcon={<Tag size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada kategori terdaftar"
        emptyDescription="Tambahkan kelompok kategori bahan mentah, olahan setengah jadi, kemasan, atau perlengkapan."
        emptyActionLabel="Tambah Kategori"
        onEmptyAction={() => handleOpenModal(null)}
      />

      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingCategory ? 'Edit Kategori' : 'Tambah Kategori Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Kategori"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kategori *</label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama kelompok kategori inventaris"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[10px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Tipe Peruntukan *</label>
          <select
            value={data.type}
            onChange={(e) => setData('type', e.target.value as Category['type'])}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="raw_material">Bahan Mentah (Raw Material)</option>
            <option value="semi_finished">Bahan Setengah Jadi / Prepped / Bumbu</option>
            <option value="packaging">Kemasan & Packaging</option>
            <option value="non_food">Non-Food & Perlengkapan Operasional</option>
          </select>
          {errors.type && <p className="text-[10px] text-rose-600 mt-1">{errors.type}</p>}
        </div>
      </FormModal>
    </DashboardLayout>
  );
}