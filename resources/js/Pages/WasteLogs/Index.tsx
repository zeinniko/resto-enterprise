// resources/js/Pages/WasteLogs/Index.tsx
import React, { useState, useMemo } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, useForm } from '@inertiajs/react';
import {
  Plus,
  AlertTriangle,
  Warehouse,
  User,
  DollarSign,
  FileWarning,
  Trash2,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

type WasteReason = 'EXPIRED' | 'SPOILED_PREP' | 'SPILLED_ACCIDENT' | 'QUALITY_REJECT';

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface StorageLocation {
  id: number;
  branch_id: number;
  name: string;
}

interface Unit {
  id: number;
  name: string;
  symbol: string;
}

interface Item {
  id: number;
  name: string;
  sku: string;
  primary_unit?: Unit;
}

interface WasteLog {
  id: number;
  qty: number | string;
  unit_cost: number | string;
  total_cost: number | string;
  reason: WasteReason;
  created_at: string;
  branch?: Branch;
  storage_location?: StorageLocation;
  item?: Item;
  stock_batch?: { id: number; batch_number: string; exp_date?: string | null };
  unit?: Unit;
  logger?: { id: number; name: string } | null;
}

interface AvailableStock {
  branch_id: number;
  storage_location_id: number;
  item_id: number;
  available_qty: number | string;
}

interface Summary {
  total_entries: number;
  total_loss: number;
  expired_loss: number;
}

interface Props {
  wasteLogs?: PaginationMeta & { data: WasteLog[] };
  branches?: Branch[];
  storageLocations?: StorageLocation[];
  items?: Item[];
  units?: Unit[];
  availableStocks?: AvailableStock[];
  summary?: Summary;
  filters?: Record<string, any>;
}

const REASON_CONFIG: Record<WasteReason, { label: string; badge: string }> = {
  EXPIRED: {
    label: 'Kadaluwarsa (Expired)',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  SPOILED_PREP: {
    label: 'Basi / Rusak Saat Prep',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  SPILLED_ACCIDENT: {
    label: 'Tumpah / Kecelakaan Dapur',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  QUALITY_REJECT: {
    label: 'Kualitas Reject / Tidak Layak',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
  },
};

const formatDateTime = (val: string) =>
  new Date(val).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const formatRupiah = (val: number | string) =>
  `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

const formatQty = (val: number | string) =>
  Number(val || 0).toLocaleString('id-ID', { maximumFractionDigits: 4 });

export default function WasteLogsIndex({
  wasteLogs,
  branches = [],
  storageLocations = [],
  items = [],
  units = [],
  availableStocks = [],
  summary = {
    total_entries: 0,
    total_loss: 0,
    expired_loss: 0,
  },
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const { data, setData, post, processing, errors, reset, clearErrors } = useForm({
    branch_id: '',
    storage_location_id: '',
    item_id: '',
    qty: 1 as number | string,
    unit_id: '',
    reason: 'EXPIRED' as WasteReason,
  });

  const filteredLocations = useMemo(() => {
    if (!data.branch_id) return storageLocations;
    const matched = storageLocations.filter((s) => s.branch_id === Number(data.branch_id));
    return matched.length > 0 ? matched : storageLocations;
  }, [data.branch_id, storageLocations]);

  const currentAvailableStock = useMemo(() => {
    if (!data.branch_id || !data.storage_location_id || !data.item_id) return null;
    const found = availableStocks.find(
      (s) =>
        s.branch_id === Number(data.branch_id) &&
        s.storage_location_id === Number(data.storage_location_id) &&
        s.item_id === Number(data.item_id)
    );
    return found ? Number(found.available_qty) : 0;
  }, [data.branch_id, data.storage_location_id, data.item_id, availableStocks]);

  const selectedItemObj = useMemo(
    () => items.find((i) => i.id === Number(data.item_id)),
    [data.item_id, items]
  );

  const openModal = () => {
    clearErrors();
    reset();
    setIsModalOpen(true);
  };

  const handleItemSelect = (itemId: string) => {
    const selected = items.find((i) => i.id === Number(itemId));
    setData((prev) => ({
      ...prev,
      item_id: itemId,
      unit_id: selected?.primary_unit ? String(selected.primary_unit.id) : prev.unit_id,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    post('/waste-logs', {
      preserveScroll: true,
      onSuccess: () => {
        setIsModalOpen(false);
        reset();
      },
    });
  };

  const columns: ColumnDef<WasteLog>[] = [
    {
      header: 'Waktu & Operator',
      accessorKey: 'created_at',
      sortable: true,
      cell: (w) => (
        <div className="whitespace-nowrap">
          <div className="text-slate-700 font-medium">{formatDateTime(w.created_at)}</div>
          <div className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
            <User size={10} /> {w.logger?.name || 'System'}
          </div>
        </div>
      ),
    },
    {
      header: 'Cabang & Lokasi',
      cell: (w) => (
        <div>
          <div className="inline-flex items-center gap-1 font-semibold text-slate-800">
            <Warehouse size={11} className="text-slate-400" />
            {w.storage_location?.name || '-'}
          </div>
          <div className="text-[10px] text-slate-400">{w.branch?.name || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Item SKU & Batch',
      cell: (w) => (
        <div>
          <div className="font-bold text-slate-900">{w.item?.name || '-'}</div>
          <div className="font-mono text-[10px] text-indigo-600 mt-0.5">
            Batch: {w.stock_batch?.batch_number || '-'}
          </div>
        </div>
      ),
    },
    {
      header: 'Alasan',
      accessorKey: 'reason',
      sortable: true,
      cell: (w) => {
        const reasonInfo = REASON_CONFIG[w.reason] || {
          label: w.reason,
          badge: 'bg-slate-100 text-slate-700 border-slate-200',
        };

        return (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${reasonInfo.badge}`}
          >
            {reasonInfo.label}
          </span>
        );
      },
    },
    {
      header: 'Qty Terbuang',
      accessorKey: 'qty',
      sortable: true,
      align: 'right',
      cell: (w) => (
        <span className="font-mono font-bold text-rose-600 whitespace-nowrap">
          -{formatQty(w.qty)} {w.unit?.symbol}
        </span>
      ),
    },
    {
      header: 'Kerugian (HPP)',
      accessorKey: 'total_cost',
      sortable: true,
      align: 'right',
      cell: (w) => (
        <div className="font-mono whitespace-nowrap">
          <div className="font-semibold text-slate-900">{formatRupiah(w.total_cost)}</div>
          <div className="text-[10px] text-slate-400">@{formatRupiah(w.unit_cost)}</div>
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
      key: 'reason',
      label: 'Kategori Alasan',
      options: Object.entries(REASON_CONFIG).map(([key, cfg]) => ({
        label: cfg.label,
        value: key,
      })),
    },
  ];

  const listWaste = Array.isArray(wasteLogs?.data) ? wasteLogs.data : [];

  return (
    <DashboardLayout>
      <Head title="Pencatatan Waste" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Pencatatan Waste / Kerusakan
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pencatatan bahan terbuang atau kadaluwarsa dengan pemotongan batch stok FEFO & kalkulasi
            kerugian HPP otomatis.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={openModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Catat Waste Baru
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <FileWarning size={13} className="text-indigo-600" /> Total Kejadian Waste
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 mt-1">
            {Number(summary.total_entries || 0).toLocaleString('id-ID')} catatan
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <DollarSign size={13} className="text-rose-600" /> Total Kerugian HPP
          </div>
          <div className="text-lg font-bold font-mono text-rose-600 mt-1">
            {formatRupiah(summary.total_loss)}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <AlertTriangle size={13} className="text-amber-600" /> Kerugian Akibat Expired
          </div>
          <div className="text-lg font-bold font-mono text-amber-700 mt-1">
            {formatRupiah(summary.expired_loss)}
          </div>
        </div>
      </div>

      {/* Global DataTable */}
      <DataTable<WasteLog>
        columns={columns}
        data={listWaste}
        meta={wasteLogs}
        routeUrl="/waste-logs"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan SKU item, nama bahan, atau nomor batch..."
        emptyIcon={<Trash2 size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada catatan waste atau kerusakan"
        emptyDescription="Catat bahan baku yang kadaluwarsa, rusak saat prep, atau tumpah agar stok FEFO dan laporan HPP tetap akurat."
        emptyActionLabel="Catat Waste Baru"
        onEmptyAction={openModal}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Input Waste / Kerusakan Bahan"
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Waste"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={data.branch_id}
            onChange={(e) =>
              setData((prev) => ({
                ...prev,
                branch_id: e.target.value,
                storage_location_id: '',
              }))
            }
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih cabang tempat terjadinya waste</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {errors.branch_id && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.branch_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Lokasi Penyimpanan *
          </label>
          <select
            value={data.storage_location_id}
            onChange={(e) => setData('storage_location_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih gudang atau area penyimpanan stok</option>
            {filteredLocations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {errors.storage_location_id && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.storage_location_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Item SKU *</label>
          <select
            value={data.item_id}
            onChange={(e) => handleItemSelect(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih bahan baku atau item yang rusak</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                [{i.sku}] {i.name}
              </option>
            ))}
          </select>
          {errors.item_id && <p className="text-[11px] text-rose-600 mt-1">{errors.item_id}</p>}

          {currentAvailableStock !== null && (
            <p
              className={`text-[11px] mt-1 font-medium ${
                currentAvailableStock > 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              Stok tersedia di lokasi ini:{' '}
              <span className="font-mono font-bold">
                {formatQty(currentAvailableStock)} {selectedItemObj?.primary_unit?.symbol || ''}
              </span>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Qty Terbuang *
            </label>
            <input
              type="number"
              step="0.0001"
              min="0.0001"
              placeholder="Jumlah yang terbuang"
              value={data.qty}
              onChange={(e) => setData('qty', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono text-right focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.qty && <p className="text-[11px] text-rose-600 mt-1">{errors.qty}</p>}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan *</label>
            <select
              value={data.unit_id}
              onChange={(e) => setData('unit_id', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Pilih satuan</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.symbol}
                </option>
              ))}
            </select>
            {errors.unit_id && <p className="text-[11px] text-rose-600 mt-1">{errors.unit_id}</p>}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Kategori Alasan Waste *
          </label>
          <select
            value={data.reason}
            onChange={(e) => setData('reason', e.target.value as WasteReason)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            {Object.entries(REASON_CONFIG).map(([key, cfg]) => (
              <option key={key} value={key}>
                {cfg.label}
              </option>
            ))}
          </select>
          {errors.reason && <p className="text-[11px] text-rose-600 mt-1">{errors.reason}</p>}
        </div>
      </FormModal>
    </DashboardLayout>
  );
}