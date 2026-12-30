// resources/js/Pages/StockMovements/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router } from '@inertiajs/react';
import {
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  User,
  History,
  Calendar,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';

interface StockMovement {
  id: number;
  movement_type:
    | 'IN_PURCHASE'
    | 'IN_PRODUCTION'
    | 'IN_TRANSFER'
    | 'OUT_SALE'
    | 'OUT_TRANSFER'
    | 'OUT_PRODUCTION'
    | 'WASTE'
    | 'ADJUSTMENT';
  qty: number | string;
  created_at: string;
  reference_label?: string | null;
  reference_short_type?: string | null;
  branch?: { id: number; name: string; code: string };
  item?: { id: number; name: string; sku: string };
  stock_batch?: { id: number; batch_number: string; exp_date?: string | null };
  from_location?: { id: number; name: string } | null;
  to_location?: { id: number; name: string } | null;
  unit?: { id: number; symbol: string };
  creator?: { id: number; name: string } | null;
}

interface Props {
  movements?: PaginationMeta & { data: StockMovement[] };
  branches?: { id: number; name: string; code: string }[];
  filters?: Record<string, any>;
}

const MOVEMENT_LABELS: Record<string, string> = {
  IN_PURCHASE: 'Penerimaan PO (IN)',
  IN_PRODUCTION: 'Hasil Produksi (IN)',
  IN_TRANSFER: 'Transfer Masuk (IN)',
  OUT_SALE: 'Penjualan POS (OUT)',
  OUT_TRANSFER: 'Transfer Keluar (OUT)',
  OUT_PRODUCTION: 'Bahan Produksi (OUT)',
  WASTE: 'Waste / Rusak (OUT)',
  ADJUSTMENT: 'Stock Opname (ADJ)',
};

const formatDateTime = (val: string) => {
  const d = new Date(val);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatQty = (val: number | string) =>
  Math.abs(Number(val || 0)).toLocaleString('id-ID', { maximumFractionDigits: 4 });

export default function StockMovementsIndex({
  movements,
  branches = [],
  filters = {},
}: Props) {
  const [dateFrom, setDateFrom] = useState(filters.date_from || '');
  const [dateTo, setDateTo] = useState(filters.date_to || '');

  const applyDateRange = (newFrom: string, newTo: string) => {
    const query: Record<string, any> = {
      ...filters,
      date_from: newFrom,
      date_to: newTo,
      page: 1,
    };

    Object.keys(query).forEach((k) => {
      if (query[k] === '' || query[k] === null || query[k] === undefined) {
        delete query[k];
      }
    });

    router.get('/stock-movements', query, {
      preserveState: true,
      preserveScroll: true,
      replace: true,
    });
  };

  const isIncoming = (m: StockMovement) => {
    if (m.movement_type.startsWith('IN_')) return true;
    if (m.movement_type === 'ADJUSTMENT') {
      if (Number(m.qty) < 0) return false;
      if (m.from_location && !m.to_location) return false;
      return true;
    }
    return false;
  };

  const columns: ColumnDef<StockMovement>[] = [
    {
      header: 'Waktu & Cabang',
      accessorKey: 'created_at',
      sortable: true,
      cell: (m) => (
        <div className="whitespace-nowrap">
          <div className="text-slate-700 font-medium">{formatDateTime(m.created_at)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">{m.branch?.name || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Tipe & Referensi',
      accessorKey: 'movement_type',
      sortable: true,
      cell: (m) => {
        const incoming = isIncoming(m);
        return (
          <div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                incoming
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {incoming ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
              {MOVEMENT_LABELS[m.movement_type] || m.movement_type}
            </span>
            {m.reference_label && (
              <div className="font-mono text-[10px] text-slate-500 mt-1">
                {m.reference_short_type}:{' '}
                <span className="font-semibold">{m.reference_label}</span>
              </div>
            )}
          </div>
        );
      },
    },
    {
      header: 'Item SKU',
      cell: (m) => (
        <div>
          <div className="font-semibold text-slate-900">{m.item?.name || '-'}</div>
          <div className="font-mono text-[10px] text-slate-400">{m.item?.sku || '-'}</div>
        </div>
      ),
    },
    {
      header: 'No. Batch',
      cell: (m) => (
        <span className="font-mono text-indigo-600 font-medium">
          {m.stock_batch?.batch_number || '-'}
        </span>
      ),
    },
    {
      header: 'Alur Lokasi',
      cell: (m) => (
        <div className="inline-flex items-center gap-1.5 flex-wrap text-slate-600">
          <span
            className={m.from_location ? 'font-medium text-slate-800' : 'text-slate-400 italic'}
          >
            {m.from_location?.name || 'Eksternal'}
          </span>
          <ArrowRight size={12} className="text-slate-400 shrink-0" />
          <span
            className={m.to_location ? 'font-medium text-slate-800' : 'text-slate-400 italic'}
          >
            {m.to_location?.name || 'Eksternal'}
          </span>
        </div>
      ),
    },
    {
      header: 'Mutasi Qty',
      accessorKey: 'qty',
      sortable: true,
      align: 'right',
      cell: (m) => {
        const incoming = isIncoming(m);
        return (
          <span
            className={`font-mono font-bold whitespace-nowrap ${
              incoming ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {incoming ? '+' : '-'}
            {formatQty(m.qty)} {m.unit?.symbol}
          </span>
        );
      },
    },
    {
      header: 'Operator',
      cell: (m) => (
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
          <User size={11} className="text-slate-400" />
          {m.creator?.name || 'System'}
        </span>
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
      key: 'movement_type',
      label: 'Jenis Pergerakan',
      options: [
        { label: 'Penerimaan PO (IN)', value: 'IN_PURCHASE' },
        { label: 'Penjualan POS (OUT)', value: 'OUT_SALE' },
        { label: 'Transfer Masuk (IN)', value: 'IN_TRANSFER' },
        { label: 'Transfer Keluar (OUT)', value: 'OUT_TRANSFER' },
        { label: 'Hasil Produksi (IN)', value: 'IN_PRODUCTION' },
        { label: 'Bahan Produksi (OUT)', value: 'OUT_PRODUCTION' },
        { label: 'Waste / Rusak (OUT)', value: 'WASTE' },
        { label: 'Stock Opname (ADJ)', value: 'ADJUSTMENT' },
      ],
    },
  ];

  const listMovements = Array.isArray(movements?.data) ? movements.data : [];

  return (
    <DashboardLayout>
      <Head title="Pergerakan Stok Ledger" />

      {/* Header + Filter Rentang Tanggal */}
      <div data-tour="page-header" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Pergerakan Stok (Audit Ledger)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Audit trail seluruh mutasi barang masuk, keluar, produksi, transfer, waste, dan
            penyesuaian opname.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-sm text-xs">
          <Calendar size={14} className="text-slate-400 shrink-0" />
          <span className="text-[11px] font-medium text-slate-500">Periode:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              applyDateRange(e.target.value, dateTo);
            }}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
            title="Dari Tanggal"
          />
          <span className="text-slate-400">s/d</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              applyDateRange(dateFrom, e.target.value);
            }}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
            title="Sampai Tanggal"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                applyDateRange('', '');
              }}
              className="text-[11px] font-medium text-rose-600 hover:text-rose-700 px-1.5"
            >
              Reset Tgl
            </button>
          )}
        </div>
      </div>

      {/* Global DataTable */}
      <DataTable<StockMovement>
        columns={columns}
        data={listMovements}
        meta={movements}
        routeUrl="/stock-movements"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan SKU, nama item, atau nomor batch..."
        emptyIcon={<History size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada riwayat pergerakan stok"
        emptyDescription="Seluruh catatan keluar-masuk stok dari PO, produksi, transfer, waste, dan opname akan tampil di sini."
      />
    </DashboardLayout>
  );
}