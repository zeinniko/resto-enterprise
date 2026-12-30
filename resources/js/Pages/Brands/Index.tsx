// resources/js/Pages/Brands/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, X, Award, Image as ImageIcon } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';

interface Brand {
  id: number;
  code: string;
  name: string;
  logo_path: string | null;
  is_active: boolean;
}

interface Props {
  brands?: PaginationMeta & { data: Brand[] };
  filters?: Record<string, any>;
}

export default function BrandsIndex({ brands, filters = {} }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);

  const { data, setData, post, put, processing, reset, errors, clearErrors } = useForm({
    code: '',
    name: '',
    logo_path: '',
    is_active: true,
  });

  const handleOpenModal = (brand: Brand | null = null) => {
    clearErrors();
    setEditingBrand(brand);
    if (brand) {
      setData({
        code: brand.code,
        name: brand.name,
        logo_path: brand.logo_path || '',
        is_active: Boolean(brand.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingBrand) {
      put(`/brands/${editingBrand.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/brands', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (brand: Brand) => {
    if (confirm(`Hapus brand "${brand.name}"?`)) {
      router.delete(`/brands/${brand.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<Brand>[] = [
    {
      header: 'Kode',
      accessorKey: 'code',
      sortable: true,
      cell: (b) => <span className="font-mono font-bold text-indigo-600">{b.code}</span>,
    },
    {
      header: 'Nama Brand',
      accessorKey: 'name',
      sortable: true,
      cell: (b) => (
        <div className="font-bold text-slate-900 flex items-center gap-2">
          <Award size={15} className="text-indigo-600 shrink-0" />
          <span>{b.name}</span>
        </div>
      ),
    },
    {
      header: 'Logo Path / URL',
      accessorKey: 'logo_path',
      cell: (b) =>
        b.logo_path ? (
          <span className="flex items-center gap-1 text-slate-600 font-mono text-[11px]">
            <ImageIcon size={13} className="text-slate-400 shrink-0" /> {b.logo_path}
          </span>
        ) : (
          <span className="text-slate-400 italic text-[11px]">Tanpa Logo</span>
        ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (b) => (
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
            b.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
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
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(b)}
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

  const listBrands = Array.isArray(brands?.data) ? brands.data : [];

  return (
    <DashboardLayout>
      <Head title="Master Brand / Merk" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Master Brand / Merk</h1>
          <p className="text-xs text-slate-500 mt-1">
            Kelola lini merek usaha kuliner di bawah induk perusahaan.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm transition-colors"
        >
          <Plus size={16} /> Tambah Brand
        </button>
      </div>

      <DataTable<Brand>
        columns={columns}
        data={listBrands}
        meta={brands}
        routeUrl="/brands"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari kode atau nama brand..."
        emptyIcon={<Award size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data brand"
        emptyDescription="Silakan tambah data brand baru untuk mulai mengelola lini merek usaha kuliner."
        emptyActionLabel="Tambah Brand"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div data-tour="form-modal" className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">
                {editingBrand ? 'Edit Data Brand' : 'Input Data Brand Baru'}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div data-tour="form-fields" className="space-y-4">
              {editingBrand && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Brand *</label>
                  <input
                    type="text"
                    value={data.code}
                    disabled
                    className="w-full px-3 py-2 text-xs border border-slate-200 bg-slate-100 text-slate-500 rounded-lg font-mono uppercase cursor-not-allowed"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Brand *</label>
                <input
                  type="text"
                  value={data.name}
                  onChange={(e) => setData('name', e.target.value)}
                  placeholder="Gourmet Resto & Kitchen"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-indigo-500"
                />
                {errors.name && <p className="text-[10px] text-rose-600 mt-1">{errors.name}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Logo Path / URL (Opsional)</label>
                <input
                  type="text"
                  value={data.logo_path}
                  onChange={(e) => setData('logo_path', e.target.value)}
                  placeholder="/images/brands/gourmet-logo.png"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="brand_is_active"
                  checked={data.is_active}
                  onChange={(e) => setData('is_active', e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                />
                <label htmlFor="brand_is_active" className="text-xs font-medium text-slate-700 cursor-pointer">
                  Status Brand Aktif
                </label>
              </div>

              </div>
              <div className="pt-3 border-t flex justify-end gap-2">
                <button
                  type="button"
                  data-tour="form-cancel"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  data-tour="form-submit"
                  disabled={processing}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium shadow-sm transition-colors"
                >
                  {editingBrand ? 'Simpan Perubahan' : 'Simpan Brand'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}