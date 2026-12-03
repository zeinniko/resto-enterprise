// resources/js/Pages/FloorsTables/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Users,
  X,
  Layers,
  Trash2,
  Filter,
  LayoutGrid,
} from 'lucide-react';
import FormModal from '@/Components/UI/FormModal';

interface TableItem {
  id: number;
  number: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING';
}

interface FloorItem {
  id: number;
  name: string;
  branch_id: number;
  branch?: { id: number; name: string; code: string };
  tables?: TableItem[];
}

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface Props {
  floors?: { data: FloorItem[]; total: number };
  branches?: Branch[];
  filters?: { branch_id?: string };
}

const TABLE_STATUS_STYLE: Record<TableItem['status'], string> = {
  AVAILABLE: 'bg-emerald-50/60 border-emerald-200 text-emerald-900',
  OCCUPIED: 'bg-rose-50/60 border-rose-200 text-rose-900',
  RESERVED: 'bg-amber-50/60 border-amber-200 text-amber-900',
  CLEANING: 'bg-sky-50/60 border-sky-200 text-sky-900',
};

export default function FloorsTablesIndex({
  floors = { data: [], total: 0 },
  branches = [],
  filters = {},
}: Props) {
  const [selectedBranchFilter, setSelectedBranchFilter] = useState(filters.branch_id || '');
  const [isFloorModalOpen, setIsFloorModalOpen] = useState(false);
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);

  const floorForm = useForm({
    branch_id: '',
    name: '',
  });

  const tableForm = useForm({
    floor_id: '',
    number: '',
    capacity: 2 as number | string,
  });

  const floorsList = Array.isArray(floors?.data) ? floors.data : [];

  const openFloorModal = () => {
    floorForm.clearErrors();
    floorForm.setData({
      branch_id: selectedBranchFilter || '',
      name: '',
    });
    setIsFloorModalOpen(true);
  };

  const openTableModal = (defaultFloorId?: number) => {
    tableForm.clearErrors();
    tableForm.setData({
      floor_id: defaultFloorId
        ? String(defaultFloorId)
        : floorsList.length === 1
        ? String(floorsList[0].id)
        : '',
      number: '',
      capacity: 2,
    });
    setIsTableModalOpen(true);
  };

  const handleBranchFilterChange = (branchId: string) => {
    setSelectedBranchFilter(branchId);
    const query: Record<string, string> = {};
    if (branchId) query.branch_id = branchId;
    router.get('/floors-tables', query, {
      preserveState: true,
      preserveScroll: true,
      replace: true,
    });
  };

  const handleFloorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    floorForm.post('/floors', {
      preserveScroll: true,
      onSuccess: () => {
        setIsFloorModalOpen(false);
        floorForm.reset();
      },
    });
  };

  const handleTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    tableForm.post('/tables', {
      preserveScroll: true,
      onSuccess: () => {
        setIsTableModalOpen(false);
        tableForm.reset();
      },
    });
  };

  const handleTableStatusChange = (
    tableId: number,
    status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING'
  ) => {
    router.patch(`/tables/${tableId}/status`, { status }, { preserveScroll: true });
  };

  const handleDeleteFloor = (floor: FloorItem) => {
    if (confirm(`Hapus area "${floor.name}" beserta seluruh meja di dalamnya?`)) {
      router.delete(`/floors/${floor.id}`, { preserveScroll: true });
    }
  };

  const handleDeleteTable = (table: TableItem) => {
    if (confirm(`Hapus Meja ${table.number}?`)) {
      router.delete(`/tables/${table.id}`, { preserveScroll: true });
    }
  };

  return (
    <DashboardLayout>
      <Head title="Layout Meja & Denah" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Layout Meja & Denah Outlets
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Atur denah area makan dan penomoran meja fisik untuk visualisasi POS Dine-In.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={openFloorModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-xs rounded-lg shadow-xs transition-colors"
          >
            <Layers size={15} className="text-indigo-600" />
            Tambah Area / Lantai
          </button>
          <button
            onClick={() => openTableModal()}
            disabled={floorsList.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
          >
            <Plus size={16} />
            Tambah Meja
          </button>
        </div>
      </div>

      {/* Filter Cabang */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Filter size={15} className="text-slate-400 shrink-0" />
          <select
            value={selectedBranchFilter}
            onChange={(e) => handleBranchFilterChange(e.target.value)}
            className="w-full sm:w-64 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Semua Cabang Outlets</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
        </div>

        {/* Legenda Status */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Occupied
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Reserved
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Cleaning
          </span>
        </div>
      </div>

      {/* Grid Denah & Meja */}
      <div className="space-y-6">
        {floorsList.length > 0 ? (
          floorsList.map((f) => (
            <div
              key={f.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-indigo-600" />
                  <h2 className="text-sm font-bold text-slate-900">{f.name}</h2>
                  <span className="text-xs font-normal text-slate-400">({f.branch?.name})</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                    {f.tables?.length || 0} Meja Terdaftar
                  </span>
                  <button
                    onClick={() => openTableModal(f.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-semibold transition-colors"
                  >
                    <Plus size={12} /> Meja
                  </button>
                  <button
                    onClick={() => handleDeleteFloor(f)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                    title="Hapus Area Ini"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {f.tables && f.tables.length > 0 ? (
                  f.tables.map((t) => (
                    <div
                      key={t.id}
                      className={`p-3 rounded-xl border text-center space-y-1.5 transition-all relative group ${
                        TABLE_STATUS_STYLE[t.status]
                      }`}
                    >
                      <button
                        onClick={() => handleDeleteTable(t)}
                        className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition-opacity"
                        title="Hapus Meja"
                      >
                        <X size={13} />
                      </button>

                      <p className="font-bold text-sm tracking-tight">Meja {t.number}</p>
                      <p className="text-[10px] flex items-center justify-center gap-1 font-semibold opacity-75">
                        <Users size={11} /> {t.capacity} Orang
                      </p>

                      <select
                        value={t.status}
                        onChange={(e) => handleTableStatusChange(t.id, e.target.value as any)}
                        className="w-full text-[9px] font-bold uppercase rounded bg-white/90 border border-slate-200 py-0.5 px-1 focus:outline-none cursor-pointer shadow-xs text-center"
                      >
                        <option value="AVAILABLE">AVAILABLE</option>
                        <option value="OCCUPIED">OCCUPIED</option>
                        <option value="RESERVED">RESERVED</option>
                        <option value="CLEANING">CLEANING</option>
                      </select>
                    </div>
                  ))
                ) : (
                  <div className="col-span-full py-6 text-center text-xs text-slate-400 italic">
                    Belum ada meja fisik terdaftar di area ini.
                  </div>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center mx-auto mb-3">
              <LayoutGrid size={24} className="text-indigo-500" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Belum ada denah area atau lantai terdaftar
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Buat area makan terlebih dahulu untuk mulai menata nomor dan kapasitas meja di kasir
              POS Dine-In.
            </p>
            <button
              onClick={openFloorModal}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm shadow-indigo-200 transition-colors"
            >
              <Plus size={15} /> Tambah Area / Lantai
            </button>
          </div>
        )}
      </div>

      {/* Modal Tambah Area / Lantai */}
      <FormModal
        isOpen={isFloorModalOpen}
        onClose={() => setIsFloorModalOpen(false)}
        title="Tambah Area / Lantai Baru"
        onSubmit={handleFloorSubmit}
        processing={floorForm.processing}
        submitLabel="Simpan Area"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={floorForm.data.branch_id}
            onChange={(e) => floorForm.setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih outlet cabang lokasi area</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {floorForm.errors.branch_id && (
            <p className="text-[11px] text-rose-600 mt-1">{floorForm.errors.branch_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Area / Lantai *
          </label>
          <input
            type="text"
            value={floorForm.data.name}
            onChange={(e) => floorForm.setData('name', e.target.value)}
            placeholder="Masukkan nama zona ruangan atau lantai"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {floorForm.errors.name && (
            <p className="text-[11px] text-rose-600 mt-1">{floorForm.errors.name}</p>
          )}
        </div>
      </FormModal>

      {/* Modal Tambah Meja */}
      <FormModal
        isOpen={isTableModalOpen}
        onClose={() => setIsTableModalOpen(false)}
        title="Tambah Meja Fisik Baru"
        onSubmit={handleTableSubmit}
        processing={tableForm.processing}
        submitLabel="Simpan Meja"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Area / Lantai *
          </label>
          <select
            value={tableForm.data.floor_id}
            onChange={(e) => tableForm.setData('floor_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih area atau lantai penempatan meja</option>
            {floorsList.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.branch?.name})
              </option>
            ))}
          </select>
          {tableForm.errors.floor_id && (
            <p className="text-[11px] text-rose-600 mt-1">{tableForm.errors.floor_id}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              No. / Kode Meja *
            </label>
            <input
              type="text"
              value={tableForm.data.number}
              onChange={(e) => tableForm.setData('number', e.target.value)}
              placeholder="Nomor atau kode meja"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-bold focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {tableForm.errors.number && (
              <p className="text-[11px] text-rose-600 mt-1">{tableForm.errors.number}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kapasitas (Orang) *
            </label>
            <input
              type="number"
              min="1"
              placeholder="Jumlah kursi"
              value={tableForm.data.capacity}
              onChange={(e) => tableForm.setData('capacity', parseInt(e.target.value) || 2)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
            />
            {tableForm.errors.capacity && (
              <p className="text-[11px] text-rose-600 mt-1">{tableForm.errors.capacity}</p>
            )}
          </div>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}