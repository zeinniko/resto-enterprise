// resources/js/Pages/MenuPackages/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Search, Edit3, Trash2, Package, Trash, Layers } from 'lucide-react';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

interface MenuItem {
  id: number;
  name: string;
  code: string;
  selling_price: number;
}

interface PackageItemDetail {
  id?: number;
  menu_item_id: number;
  qty: number;
  menu_item?: MenuItem;
}

interface MenuPackage {
  id: number;
  menu_item_id: number;
  name: string;
  package_price: number;
  is_active: boolean;
  menu_item?: MenuItem;
  items?: PackageItemDetail[];
}

interface Props {
  packages?: {
    data: MenuPackage[];
    links: { url: string | null; label: string; active: boolean }[];
    total: number;
  };
  menuItems?: MenuItem[];
  filters?: { search?: string };
}

export default function MenuPackagesIndex({
  packages = { data: [], links: [], total: 0 },
  menuItems = [],
  filters = {},
}: Props) {
  const [search, setSearch] = useState(filters.search || '');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<MenuPackage | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    menu_item_id: '',
    name: '',
    package_price: 0,
    is_active: true,
    items: [{ menu_item_id: '', qty: 1 }],
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.get('/menu-packages', { search }, { preserveState: true, preserveScroll: true });
  };

  const handleOpenModal = (pkg: MenuPackage | null = null) => {
    clearErrors();
    setEditingPackage(pkg);
    if (pkg) {
      setData({
        menu_item_id: String(pkg.menu_item_id),
        name: pkg.name,
        package_price: Number(pkg.package_price),
        is_active: Boolean(pkg.is_active),
        items:
          pkg.items && pkg.items.length > 0
            ? pkg.items.map((i) => ({
                menu_item_id: String(i.menu_item_id),
                qty: i.qty,
              }))
            : [{ menu_item_id: '', qty: 1 }],
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleAddItemRow = () => {
    setData('items', [...data.items, { menu_item_id: '', qty: 1 }]);
  };

  const handleRemoveItemRow = (index: number) => {
    if (data.items.length === 1) return;
    const updated = [...data.items];
    updated.splice(index, 1);
    setData('items', updated);
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    const updated = [...data.items];
    updated[index] = { ...updated[index], [field]: value };
    setData('items', updated);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingPackage) {
      put(`/menu-packages/${editingPackage.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/menu-packages', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (pkg: MenuPackage) => {
    if (confirm(`Hapus paket bundling "${pkg.name}"?`)) {
      router.delete(`/menu-packages/${pkg.id}`, { preserveScroll: true });
    }
  };

  const listData = Array.isArray(packages?.data) ? packages.data : [];

  return (
    <DashboardLayout>
      <Head title="Paket Combo & Bundling" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Paket Combo & Bundling Menu
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengelompokan beberapa menu POS menjadi satu paket hemat dengan harga khusus.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Buat Paket Combo
        </button>
      </div>

      {/* Search Bar */}
      <div data-tour="page-search" className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm mb-6">
        <form onSubmit={handleSearch} className="relative w-full sm:w-80">
          <input
            type="text"
            placeholder="Cari berdasarkan nama atau kode paket..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
          />
          <Search size={14} className="absolute left-3 top-3 text-slate-400" />
        </form>
      </div>

      {/* Grid Cards */}
      <div data-tour="page-table" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {listData.length > 0 ? (
          listData.map((pkg, idx) => (
            <div
              key={pkg.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
            >
              <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                      [{pkg.menu_item?.code}] {pkg.menu_item?.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        pkg.is_active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {pkg.is_active ? 'Aktif' : 'Non-Aktif'}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-slate-900 mt-1.5">{pkg.name}</h2>
                  <p className="text-xs font-mono font-bold text-emerald-600 mt-0.5">
                    Rp {Number(pkg.package_price).toLocaleString('id-ID')}
                  </p>
                </div>
                <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center gap-1">
                  <button
                    data-tour={idx === 0 ? 'btn-edit' : undefined}
                    onClick={() => handleOpenModal(pkg)}
                    className="p-1.5 text-slate-400 hover:text-indigo-600 rounded hover:bg-slate-100 transition-colors"
                    title="Edit"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    data-tour={idx === 0 ? 'btn-delete' : undefined}
                    onClick={() => handleDelete(pkg)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-slate-100 transition-colors"
                    title="Hapus"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Composition List */}
              <div className="space-y-2">
                <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Isi Menu Penyusun Paket
                </h3>
                <div className="bg-slate-50 rounded-lg p-3 space-y-2 border border-slate-200/60">
                  {pkg.items?.map((pi, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Package size={13} className="text-indigo-500 shrink-0" />
                        {pi.menu_item?.name}
                      </span>
                      <span className="font-mono font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {pi.qty} Porsi
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="col-span-2 bg-white rounded-xl border border-slate-200 p-10 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-indigo-500 mb-3">
              <Layers size={24} />
            </div>
            <p className="text-sm font-bold text-slate-800">
              Belum ada paket combo bundling terdaftar
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-4 max-w-sm">
              Gabungkan beberapa menu POS menjadi satu paket bundling dengan harga jual khusus.
            </p>
            <button
              type="button"
              onClick={() => handleOpenModal(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors shadow-sm shadow-indigo-200"
            >
              <Plus size={14} /> Buat Paket Combo
            </button>
          </div>
        )}
      </div>

      {/* Modal CRUD */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingPackage ? 'Edit Paket Combo' : 'Buat Paket Combo Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Paket"
        maxWidth="lg"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Menu POS Utama (Identitas Paket) *
          </label>
          <select
            value={data.menu_item_id}
            onChange={(e) => setData('menu_item_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih item menu induk di POS sebagai identitas paket</option>
            {menuItems.map((m) => (
              <option key={m.id} value={m.id}>
                [{m.code}] {m.name}
              </option>
            ))}
          </select>
          {errors.menu_item_id && (
            <p className="text-[10px] text-rose-600 mt-1">{errors.menu_item_id}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Paket Combo *
            </label>
            <input
              type="text"
              value={data.name}
              onChange={(e) => setData('name', e.target.value)}
              placeholder="Masukkan nama tampilan paket combo"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.name && <p className="text-[10px] text-rose-600 mt-1">{errors.name}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Harga Bundling (Rp) *
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={data.package_price}
              onChange={(e) => setData('package_price', parseFloat(e.target.value) || 0)}
              placeholder="Masukkan nominal harga jual paket"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.package_price && (
              <p className="text-[10px] text-rose-600 mt-1">{errors.package_price}</p>
            )}
          </div>
        </div>

        {/* Dynamic Items Builder */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-slate-800">Isi Menu Penyusun Paket *</label>
            <button
              type="button"
              onClick={handleAddItemRow}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <Plus size={13} /> Tambah Menu
            </button>
          </div>

          <div className="space-y-2">
            {data.items.map((row, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200"
              >
                <select
                  value={row.menu_item_id}
                  onChange={(e) => handleItemChange(idx, 'menu_item_id', e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Pilih komponen menu penyusun paket</option>
                  {menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.code}] {m.name}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min="1"
                  placeholder="Jumlah"
                  value={row.qty}
                  onChange={(e) => handleItemChange(idx, 'qty', parseInt(e.target.value) || 1)}
                  className="w-20 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono text-center focus:outline-none focus:border-indigo-500"
                />

                <button
                  type="button"
                  onClick={() => handleRemoveItemRow(idx)}
                  disabled={data.items.length === 1}
                  className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 transition-colors"
                  title="Hapus baris"
                >
                  <Trash size={14} />
                </button>
              </div>
            ))}
          </div>
          {errors.items && <p className="text-[10px] text-rose-600 mt-1">{errors.items}</p>}
        </div>

        <StatusToggle
          label="Status Paket Aktif (Tampil di POS)"
          description="Aktifkan agar paket bundling ini dapat dipilih dan dijual melalui kasir POS."
          checked={data.is_active}
          onChange={(val) => setData('is_active', val)}
        />
      </FormModal>
    </DashboardLayout>
  );
}