// resources/js/Pages/BranchItems/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, Store, Boxes } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

interface Branch {
  id: number;
  name: string;
  code: string;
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
  primary_unit?: Unit;
}

interface BranchItem {
  id: number;
  branch_id: number;
  item_id: number;
  min_stock: number;
  reorder_point: number;
  purchase_price: number;
  is_active: boolean;
  branch?: Branch;
  item?: Item;
}

interface Props {
  branchItems?: PaginationMeta & { data: BranchItem[] };
  branches?: Branch[];
  items?: Item[];
  filters?: Record<string, any>;
}

export default function BranchItemsIndex({
  branchItems,
  branches = [],
  items = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranchItem, setEditingBranchItem] = useState<BranchItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    branch_id: '',
    item_id: '',
    min_stock: 0,
    reorder_point: 0,
    purchase_price: 0,
    is_active: true,
  });

  const handleOpenModal = (bi: BranchItem | null = null) => {
    clearErrors();
    setEditingBranchItem(bi);
    if (bi) {
      setData({
        branch_id: String(bi.branch_id),
        item_id: String(bi.item_id),
        min_stock: Number(bi.min_stock),
        reorder_point: Number(bi.reorder_point),
        purchase_price: Number(bi.purchase_price),
        is_active: Boolean(bi.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingBranchItem) {
      put(`/branch-items/${editingBranchItem.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/branch-items', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (bi: BranchItem) => {
    if (confirm(`Hapus alokasi item "${bi.item?.name}" untuk cabang "${bi.branch?.name}"?`)) {
      router.delete(`/branch-items/${bi.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<BranchItem>[] = [
    {
      header: 'Cabang',
      cell: (bi) => (
        <div className="font-bold text-slate-900 flex items-center gap-1.5">
          <Store size={14} className="text-indigo-600 shrink-0" />
          <span>{bi.branch?.name || '-'}</span>
        </div>
      ),
    },
    {
      header: 'Kode SKU / Nama Item',
      cell: (bi) => (
        <div>
          <div className="font-mono text-indigo-600 font-semibold text-[11px]">{bi.item?.sku}</div>
          <div className="font-medium text-slate-800">{bi.item?.name}</div>
        </div>
      ),
    },
    {
      header: 'Min. Stock',
      accessorKey: 'min_stock',
      sortable: true,
      cell: (bi) => (
        <span className="font-mono font-semibold text-amber-700">
          {Number(bi.min_stock).toLocaleString('id-ID')} {bi.item?.primary_unit?.symbol}
        </span>
      ),
    },
    {
      header: 'Reorder Point (ROP)',
      accessorKey: 'reorder_point',
      sortable: true,
      cell: (bi) => (
        <span className="font-mono font-semibold text-indigo-700">
          {Number(bi.reorder_point).toLocaleString('id-ID')} {bi.item?.primary_unit?.symbol}
        </span>
      ),
    },
    {
      header: 'Harga Beli Cabang',
      accessorKey: 'purchase_price',
      sortable: true,
      cell: (bi) => (
        <span className="font-mono font-bold text-slate-900">
          Rp {Number(bi.purchase_price).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (bi) => (
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
            bi.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {bi.is_active ? 'Aktif Cabang' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (bi, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(bi)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(bi)}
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
      key: 'is_active',
      label: 'Status',
      options: [
        { label: 'Aktif Cabang', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const listData = Array.isArray(branchItems?.data) ? branchItems.data : [];

  return (
    <DashboardLayout>
      <Head title="Setting Item & Stok per Cabang" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Setting Item & Stok per Cabang</h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengaturan safety stock, reorder point (ROP), dan harga beli khusus per outlet.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Alokasi Item Cabang
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<BranchItem>
        columns={columns}
        data={listData}
        meta={branchItems}
        routeUrl="/branch-items"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode SKU atau nama item..."
        emptyIcon={<Boxes size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada alokasi setting item cabang"
        emptyDescription="Atur batas stok minimum, reorder point, dan harga beli item untuk masing-masing cabang."
        emptyActionLabel="Alokasi Item Cabang"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Global FormModal */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingBranchItem ? 'Edit Setting Item Cabang' : 'Alokasi Item ke Cabang'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Setting"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih cabang tujuan alokasi item</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {errors.branch_id && <p className="text-[10px] text-rose-600 mt-1">{errors.branch_id}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">SKU Item Global *</label>
          <select
            value={data.item_id}
            onChange={(e) => setData('item_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih master item berdasarkan SKU</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                [{i.sku}] {i.name}
              </option>
            ))}
          </select>
          {errors.item_id && <p className="text-[10px] text-rose-600 mt-1">{errors.item_id}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Safety Stock (Min) *</label>
            <input
              type="number"
              step="any"
              value={data.min_stock}
              onChange={(e) => setData('min_stock', parseFloat(e.target.value) || 0)}
              placeholder="Masukkan batas stok minimum"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.min_stock && <p className="text-[10px] text-rose-600 mt-1">{errors.min_stock}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reorder Point (ROP) *</label>
            <input
              type="number"
              step="any"
              value={data.reorder_point}
              onChange={(e) => setData('reorder_point', parseFloat(e.target.value) || 0)}
              placeholder="Masukkan titik stok pemesanan ulang"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.reorder_point && (
              <p className="text-[10px] text-rose-600 mt-1">{errors.reorder_point}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Harga Beli Cabang (Rp) *</label>
          <input
            type="number"
            step="any"
            value={data.purchase_price}
            onChange={(e) => setData('purchase_price', parseFloat(e.target.value) || 0)}
            placeholder="Masukkan harga beli satuan untuk cabang ini"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.purchase_price && (
            <p className="text-[10px] text-rose-600 mt-1">{errors.purchase_price}</p>
          )}
        </div>

        <StatusToggle
          label="Status Item di Cabang Ini"
          description="Aktifkan agar item tersedia untuk transaksi dan stok di cabang terpilih."
          checked={data.is_active}
          onChange={(val) => setData('is_active', val)}
        />
      </FormModal>
    </DashboardLayout>
  );
}