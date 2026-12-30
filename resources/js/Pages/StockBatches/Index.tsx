// resources/js/Pages/StockBatches/Index.tsx
import React from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head } from '@inertiajs/react';
import {
  Warehouse,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Package,
  Layers,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface Item {
  id: number;
  name: string;
  sku: string;
}

interface StorageLocation {
  id: number;
  name: string;
}

interface Unit {
  id: number;
  symbol: string;
}

interface StockBatch {
  id: number;
  batch_number: string;
  initial_qty: number | string;
  current_qty: number | string;
  unit_cost: number | string;
  exp_date: string | null;
  branch?: Branch;
  storage_location?: StorageLocation;
  item?: Item;
  unit?: Unit;
  goods_receipt_item?: {
    goods_receipt?: { receipt_number: string };
  };
  production_order?: {
    production_number: string;
  };
}

interface Summary {
  active_batches: number;
  near_expiry: number;
  expired: number;
  total_value: number;
}

interface Props {
  stockBatches?: PaginationMeta & { data: StockBatch[] };
  branches?: Branch[];
  summary?: Summary;
  filters?: Record<string, any>;
}

const formatDateOnly = (val?: string | null) => {
  if (!val) return null;
  return val.split('T')[0];
};

const formatRupiah = (val: number | string) =>
  `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

const formatQty = (val: number | string) =>
  Number(val || 0).toLocaleString('id-ID', { maximumFractionDigits: 4 });

function getExpiryBadge(expDate: string | null) {
  const cleanDate = formatDateOnly(expDate);
  if (!cleanDate) {
    return <span className="text-slate-400 text-[11px]">Non-Expiring</span>;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${cleanDate}T00:00:00`);
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return (
      <span className="inline-flex items-center gap-1 font-mono font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded text-[11px]">
        <AlertTriangle size={11} /> {cleanDate} (Exp)
      </span>
    );
  }

  if (diffDays <= 7) {
    return (
      <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-[11px]">
        <Clock size={11} /> {cleanDate} (H-{diffDays})
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-[11px]">
      <CheckCircle2 size={11} /> {cleanDate}
    </span>
  );
}

export default function StockBatchesIndex({
  stockBatches,
  branches = [],
  summary = {
    active_batches: 0,
    near_expiry: 0,
    expired: 0,
    total_value: 0,
  },
  filters = {},
}: Props) {
  const columns: ColumnDef<StockBatch>[] = [
    {
      header: 'No. Batch & Sumber',
      accessorKey: 'batch_number',
      sortable: true,
      cell: (b) => {
        const sourceRef =
          b.goods_receipt_item?.goods_receipt?.receipt_number ||
          b.production_order?.production_number ||
          null;

        return (
          <div>
            <div className="font-mono font-bold text-indigo-600">{b.batch_number}</div>
            {sourceRef && (
              <div className="font-mono text-[10px] text-slate-400 mt-0.5">Ref: {sourceRef}</div>
            )}
          </div>
        );
      },
    },
    {
      header: 'Item SKU',
      cell: (b) => (
        <div>
          <div className="font-semibold text-slate-900">{b.item?.name || '-'}</div>
          <div className="font-mono text-[10px] text-slate-400">{b.item?.sku || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Lokasi & Cabang',
      cell: (b) => (
        <div>
          <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
            <Warehouse size={11} className="text-slate-400" />
            {b.storage_location?.name || '-'}
          </span>
          <span className="text-slate-400 block text-[10px]">{b.branch?.name || '-'}</span>
        </div>
      ),
    },
    {
      header: 'Stok Tersisa / Awal',
      accessorKey: 'current_qty',
      sortable: true,
      align: 'right',
      cell: (b) => {
        const currentQty = Number(b.current_qty || 0);
        const initialQty = Number(b.initial_qty || 0);

        return (
          <div className="font-mono font-bold">
            <span className={currentQty > 0 ? 'text-emerald-600' : 'text-slate-400'}>
              {formatQty(currentQty)}
            </span>
            <span className="text-slate-400 font-normal">
              {' '}
              / {formatQty(initialQty)} {b.unit?.symbol}
            </span>
          </div>
        );
      },
    },
    {
      header: 'HPP Unit & Valuasi',
      accessorKey: 'unit_cost',
      sortable: true,
      align: 'right',
      cell: (b) => {
        const currentQty = Number(b.current_qty || 0);
        const unitCost = Number(b.unit_cost || 0);
        const batchValue = currentQty * unitCost;

        return (
          <div className="font-mono">
            <div className="text-slate-800">{formatRupiah(unitCost)}</div>
            <div className="text-[10px] text-slate-400">Total: {formatRupiah(batchValue)}</div>
          </div>
        );
      },
    },
    {
      header: 'Expired Date (FEFO)',
      accessorKey: 'exp_date',
      sortable: true,
      cell: (b) => getExpiryBadge(b.exp_date),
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
      key: 'expiry_status',
      label: 'Status Kadaluwarsa',
      options: [
        { label: 'Segera Expired (≤ 7 Hari)', value: 'near_expiry' },
        { label: 'Sudah Expired', value: 'expired' },
      ],
    },
    {
      key: 'active_only',
      label: 'Ketersediaan Stok',
      options: [{ label: 'Hanya Stok Ada (>0)', value: '1' }],
    },
  ];

  const listBatches = Array.isArray(stockBatches?.data) ? stockBatches.data : [];

  return (
    <DashboardLayout>
      <Head title="Batch Stok FEFO" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Batch Stok FEFO (First Expired, First Out)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Monitoring antrean stok aktif berdasarkan nomor batch, valuasi HPP, dan tanggal
            kadaluwarsa terdekat.
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Layers size={13} className="text-indigo-600" /> Batch Aktif (&gt;0)
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 mt-1">
            {Number(summary.active_batches || 0).toLocaleString('id-ID')}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Clock size={13} className="text-amber-600" /> Mendekati Expired (≤7 Hari)
          </div>
          <div className="text-lg font-bold font-mono text-amber-600 mt-1">
            {Number(summary.near_expiry || 0).toLocaleString('id-ID')}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <AlertTriangle size={13} className="text-rose-600" /> Sudah Expired
          </div>
          <div className="text-lg font-bold font-mono text-rose-600 mt-1">
            {Number(summary.expired || 0).toLocaleString('id-ID')}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Package size={13} className="text-emerald-600" /> Total Valuasi Batch
          </div>
          <div className="text-lg font-bold font-mono text-emerald-700 mt-1 truncate">
            {formatRupiah(summary.total_value)}
          </div>
        </div>
      </div>

      {/* Global DataTable */}
      <DataTable<StockBatch>
        columns={columns}
        data={listBatches}
        meta={stockBatches}
        routeUrl="/stock-batches"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nomor batch, SKU, atau nama item..."
        emptyIcon={<Layers size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data Batch Stok FEFO"
        emptyDescription="Batch stok otomatis tercatat saat proses Goods Receipt (GR) atau penyelesaian Produksi Central Kitchen."
      />
    </DashboardLayout>
  );
}