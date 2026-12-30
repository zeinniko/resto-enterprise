// resources/js/Pages/Units/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, ArrowRightLeft, Scale } from 'lucide-react';
import DataTable, { ColumnDef, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Unit {
  id: number;
  name: string;
  symbol: string;
}

interface UnitConversion {
  id: number;
  from_unit_id: number;
  to_unit_id: number;
  conversion_factor: number;
  from_unit?: Unit;
  to_unit?: Unit;
}

interface Props {
  units: PaginationMeta & { data: Unit[] };
  allUnits: Unit[];
  conversions: UnitConversion[];
  filters: Record<string, any>;
}

export default function UnitsIndex({ units, allUnits = [], conversions = [], filters = {} }: Props) {
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [isConversionModalOpen, setIsConversionModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);

  // Form Unit
  const unitForm = useForm({
    name: '',
    symbol: '',
  });

  // Form Conversion
  const conversionForm = useForm({
    from_unit_id: '',
    to_unit_id: '',
    conversion_factor: '',
  });

  const handleOpenUnitModal = (unit: Unit | null = null) => {
    setEditingUnit(unit);
    if (unit) {
      unitForm.setData({ name: unit.name, symbol: unit.symbol });
    } else {
      unitForm.reset();
    }
    unitForm.clearErrors();
    setIsUnitModalOpen(true);
  };

  const handleOpenConversionModal = () => {
    conversionForm.reset();
    conversionForm.clearErrors();
    setIsConversionModalOpen(true);
  };

  const handleUnitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingUnit) {
      unitForm.put(`/units/${editingUnit.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsUnitModalOpen(false);
          unitForm.reset();
        },
      });
    } else {
      unitForm.post('/units', {
        preserveScroll: true,
        onSuccess: () => {
          setIsUnitModalOpen(false);
          unitForm.reset();
        },
      });
    }
  };

  const handleConversionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    conversionForm.post('/unit-conversions', {
      preserveScroll: true,
      onSuccess: () => {
        setIsConversionModalOpen(false);
        conversionForm.reset();
      },
    });
  };

  const handleDeleteUnit = (unit: Unit) => {
    if (confirm(`Hapus satuan "${unit.name}"?`)) {
      router.delete(`/units/${unit.id}`, { preserveScroll: true });
    }
  };

  const handleDeleteConversion = (convId: number) => {
    if (confirm('Hapus aturan konversi ini?')) {
      router.delete(`/unit-conversions/${convId}`, { preserveScroll: true });
    }
  };

  // Definisi Kolom Tabel Satuan
  const columns: ColumnDef<Unit>[] = [
    {
      header: 'Nama Satuan',
      accessorKey: 'name',
      sortable: true,
      cell: (u) => <span className="font-semibold text-slate-900">{u.name}</span>,
    },
    {
      header: 'Simbol',
      accessorKey: 'symbol',
      sortable: true,
      cell: (u) => <span className="font-mono font-bold text-indigo-600">{u.symbol}</span>,
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (u, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenUnitModal(u)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDeleteUnit(u)}
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-100 rounded-lg transition-colors"
            title="Hapus"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const unitList = Array.isArray(units?.data) ? units.data : [];

  return (
    <DashboardLayout>
      <Head title="Satuan & Konversi Unit" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Satuan & Konversi Unit</h1>
          <p className="text-xs text-slate-500 mt-1">
            Kelola unit pengukuran stok dan rumus konversi antar satuan.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleOpenConversionModal}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs rounded-lg transition-colors"
          >
            <ArrowRightLeft size={15} />
            Tambah Konversi
          </button>
          <button
            data-tour="btn-add"
            onClick={() => handleOpenUnitModal(null)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
          >
            <Plus size={16} />
            Tambah Satuan
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Unit Master DataTable */}
        <div className="lg:col-span-2">
          <DataTable<Unit>
            columns={columns}
            data={unitList}
            meta={units}
            routeUrl="/units"
            filters={filters}
            searchPlaceholder="Cari berdasarkan nama atau simbol satuan..."
            emptyIcon={<Scale size={24} className="text-indigo-500" />}
            emptyTitle="Belum ada data satuan"
            emptyDescription="Tambahkan unit pengukuran stok untuk digunakan pada master bahan baku dan produk."
            emptyActionLabel="Tambah Satuan"
            onEmptyAction={() => handleOpenUnitModal(null)}
          />
        </div>

        {/* Conversions Side Card */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 bg-slate-50/50">
            <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Aturan Konversi Active
            </h2>
          </div>

          <div className="p-4 space-y-2.5">
            {conversions.length > 0 ? (
              conversions.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-800">1 {c.from_unit?.symbol}</span>
                    <span className="mx-1.5 text-slate-400">=</span>
                    <span className="font-mono font-bold text-indigo-600">{c.conversion_factor}</span>
                    <span className="ml-1 text-slate-700 font-medium">{c.to_unit?.symbol}</span>
                  </div>
                  <button
                    onClick={() => handleDeleteConversion(c.id)}
                    className="text-slate-400 hover:text-rose-600 p-1 rounded transition-colors"
                    title="Hapus Konversi"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            ) : (
              <div className="py-8 px-4 text-center flex flex-col items-center">
                <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-indigo-500 mb-2.5">
                  <ArrowRightLeft size={18} />
                </div>
                <p className="text-xs font-bold text-slate-800">Belum ada aturan konversi</p>
                <p className="text-[11px] text-slate-500 mt-1 mb-4">
                  Buat rumus konversi antar satuan untuk perhitungan resep dan stok otomatis.
                </p>
                <button
                  type="button"
                  onClick={handleOpenConversionModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors"
                >
                  <Plus size={14} /> Tambah Konversi
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal CRUD Satuan */}
      <FormModal
        isOpen={isUnitModalOpen}
        onClose={() => setIsUnitModalOpen(false)}
        title={editingUnit ? 'Edit Satuan' : 'Tambah Satuan Baru'}
        onSubmit={handleUnitSubmit}
        processing={unitForm.processing}
        submitLabel="Simpan Satuan"
        maxWidth="sm"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Satuan *</label>
          <input
            type="text"
            value={unitForm.data.name}
            onChange={(e) => unitForm.setData('name', e.target.value)}
            placeholder="Masukkan nama lengkap satuan pengukuran"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {unitForm.errors.name && (
            <p className="text-[10px] text-rose-600 mt-1">{unitForm.errors.name}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Simbol *</label>
          <input
            type="text"
            value={unitForm.data.symbol}
            onChange={(e) => unitForm.setData('symbol', e.target.value)}
            placeholder="Masukkan singkatan atau simbol satuan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
          />
          {unitForm.errors.symbol && (
            <p className="text-[10px] text-rose-600 mt-1">{unitForm.errors.symbol}</p>
          )}
        </div>
      </FormModal>

      {/* Modal CRUD Konversi */}
      <FormModal
        isOpen={isConversionModalOpen}
        onClose={() => setIsConversionModalOpen(false)}
        title="Tambah Aturan Konversi"
        onSubmit={handleConversionSubmit}
        processing={conversionForm.processing}
        submitLabel="Simpan Konversi"
        maxWidth="md"
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Dari Satuan (1 Unit) *
            </label>
            <select
              value={conversionForm.data.from_unit_id}
              onChange={(e) => conversionForm.setData('from_unit_id', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Pilih satuan asal</option>
              {allUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.symbol})
                </option>
              ))}
            </select>
            {conversionForm.errors.from_unit_id && (
              <p className="text-[10px] text-rose-600 mt-1">{conversionForm.errors.from_unit_id}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ke Satuan Target *
            </label>
            <select
              value={conversionForm.data.to_unit_id}
              onChange={(e) => conversionForm.setData('to_unit_id', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Pilih satuan tujuan</option>
              {allUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.symbol})
                </option>
              ))}
            </select>
            {conversionForm.errors.to_unit_id && (
              <p className="text-[10px] text-rose-600 mt-1">{conversionForm.errors.to_unit_id}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Faktor Pengali Konversi *
          </label>
          <input
            type="number"
            step="any"
            value={conversionForm.data.conversion_factor}
            onChange={(e) => conversionForm.setData('conversion_factor', e.target.value)}
            placeholder="Masukkan nilai pengali dari satuan asal ke satuan tujuan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
          />
          {conversionForm.errors.conversion_factor && (
            <p className="text-[10px] text-rose-600 mt-1">{conversionForm.errors.conversion_factor}</p>
          )}
        </div>
      </FormModal>
    </DashboardLayout>
  );
}