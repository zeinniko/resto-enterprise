// resources/js/Pages/Items/ItemModal.tsx
import React, { useEffect } from 'react';
import { useForm } from '@inertiajs/react';
import FormModal from '@/Components/UI/FormModal';
import StatusToggle from '@/Components/UI/StatusToggle';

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
  shelf_life_days: number;
  is_active: boolean;
}

interface ItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: Item | null;
  categories: Category[];
  units: Unit[];
}

export default function ItemModal({
  isOpen,
  onClose,
  item,
  categories,
  units,
}: ItemModalProps) {
  const isEditing = Boolean(item);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    sku: '',
    name: '',
    category_id: '',
    primary_unit_id: '',
    purchase_unit_id: '',
    shelf_life_days: 0,
    is_active: true,
  });

  useEffect(() => {
    if (item) {
      setData({
        sku: item.sku,
        name: item.name,
        category_id: String(item.category_id),
        primary_unit_id: String(item.primary_unit_id),
        purchase_unit_id: String(item.purchase_unit_id),
        shelf_life_days: item.shelf_life_days,
        is_active: Boolean(item.is_active),
      });
    } else {
      reset();
    }
    clearErrors();
  }, [item, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isEditing && item) {
      put(`/items/${item.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          reset();
          onClose();
        },
      });
    } else {
      post('/items', {
        preserveScroll: true,
        onSuccess: () => {
          reset();
          onClose();
        },
      });
    }
  };

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit SKU Item' : 'Tambah SKU Item Baru'}
      onSubmit={handleSubmit}
      processing={processing}
      submitLabel="Simpan SKU"
      maxWidth="lg"
    >
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kode SKU *</label>
          <input
            type="text"
            value={data.sku}
            onChange={(e) => setData('sku', e.target.value.toUpperCase())}
            placeholder="Masukkan kode unik SKU item"
            className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono uppercase ${
              errors.sku ? 'border-rose-500' : 'border-slate-300'
            }`}
          />
          {errors.sku && <p className="text-[10px] text-rose-500 mt-1">{errors.sku}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
          <select
            value={data.category_id}
            onChange={(e) => setData('category_id', e.target.value)}
            className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 ${
              errors.category_id ? 'border-rose-500' : 'border-slate-300'
            }`}
          >
            <option value="">Pilih kategori inventaris item</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          {errors.category_id && (
            <p className="text-[10px] text-rose-500 mt-1">{errors.category_id}</p>
          )}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Item *</label>
        <input
          type="text"
          value={data.name}
          onChange={(e) => setData('name', e.target.value)}
          placeholder="Masukkan nama lengkap barang atau bahan baku"
          className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 ${
            errors.name ? 'border-rose-500' : 'border-slate-300'
          }`}
        />
        {errors.name && <p className="text-[10px] text-rose-500 mt-1">{errors.name}</p>}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Satuan Utama (Stok) *
          </label>
          <select
            value={data.primary_unit_id}
            onChange={(e) => setData('primary_unit_id', e.target.value)}
            className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 ${
              errors.primary_unit_id ? 'border-rose-500' : 'border-slate-300'
            }`}
          >
            <option value="">Pilih satuan penyimpanan stok</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name} ({unit.symbol})
              </option>
            ))}
          </select>
          {errors.primary_unit_id && (
            <p className="text-[10px] text-rose-500 mt-1">{errors.primary_unit_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Satuan Pembelian *
          </label>
          <select
            value={data.purchase_unit_id}
            onChange={(e) => setData('purchase_unit_id', e.target.value)}
            className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 ${
              errors.purchase_unit_id ? 'border-rose-500' : 'border-slate-300'
            }`}
          >
            <option value="">Pilih satuan pembelian ke pemasok</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name} ({unit.symbol})
              </option>
            ))}
          </select>
          {errors.purchase_unit_id && (
            <p className="text-[10px] text-rose-500 mt-1">{errors.purchase_unit_id}</p>
          )}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Masa Simpan (Hari)
        </label>
        <input
          type="number"
          min="0"
          value={data.shelf_life_days}
          onChange={(e) => setData('shelf_life_days', parseInt(e.target.value) || 0)}
          placeholder="Masukkan jumlah hari masa simpan (isi 0 jika tidak ada kadaluwarsa)"
          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
        />
      </div>

      <StatusToggle
        label="Status SKU Item"
        description="Aktifkan agar SKU ini dapat dialokasikan ke cabang dan digunakan dalam transaksi."
        checked={data.is_active}
        onChange={(val) => setData('is_active', val)}
      />
    </FormModal>
  );
}