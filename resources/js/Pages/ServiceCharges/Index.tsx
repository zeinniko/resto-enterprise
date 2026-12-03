// resources/js/Pages/ServiceCharges/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Coins,
  Edit3,
  Trash2,
  Building2,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface BranchOption {
  id: number;
  name: string;
  code: string;
}

interface ServiceChargeItem {
  id: number;
  branch_id: number;
  period: string;
  total_collected: number;
  allocated_percentage: number;
  total_amount_allocated: number;
  status: 'DRAFT' | 'DISTRIBUTED';
  branch?: BranchOption;
}

interface Props {
  records?: PaginationMeta & { data: ServiceChargeItem[] };
  branches?: BranchOption[];
  filters?: Record<string, any>;
}

export default function ServiceChargesIndex({
  records,
  branches = [],
  filters = {},
}: Props) {
  const currentPeriod = new Date().toISOString().substring(0, 7);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<ServiceChargeItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    branch_id: '' as string | number,
    period: currentPeriod,
    total_collected: 0,
    allocated_percentage: 100,
    status: 'DRAFT' as ServiceChargeItem['status'],
  });

  const handleOpenModal = (item: ServiceChargeItem | null = null) => {
    clearErrors();
    setEditingRecord(item);
    if (item) {
      setData({
        branch_id: item.branch_id,
        period: item.period,
        total_collected: Number(item.total_collected),
        allocated_percentage: Number(item.allocated_percentage),
        status: item.status,
      });
    } else {
      reset();
      setData('period', currentPeriod);
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRecord) {
      put(`/service-charges/${editingRecord.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/service-charges', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (item: ServiceChargeItem) => {
    if (
      confirm(`Hapus alokasi service charge periode ${item.period} (${item.branch?.name})?`)
    ) {
      router.delete(`/service-charges/${item.id}`, { preserveScroll: true });
    }
  };

  const calculatedAllocation =
    (Number(data.total_collected) * Number(data.allocated_percentage)) / 100;

  const columns: ColumnDef<ServiceChargeItem>[] = [
    {
      header: 'Periode Bulan',
      accessorKey: 'period',
      sortable: true,
      cell: (sc) => <span className="font-mono font-bold text-indigo-600">{sc.period}</span>,
    },
    {
      header: 'Cabang Restaurant',
      cell: (sc) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <Building2 size={14} className="text-slate-400 shrink-0" />
          <span>
            {sc.branch ? `[${sc.branch.code}] ${sc.branch.name}` : '-'}
          </span>
        </span>
      ),
    },
    {
      header: 'Total Terkumpul (Rp)',
      accessorKey: 'total_collected',
      sortable: true,
      align: 'right',
      cell: (sc) => (
        <span className="font-mono font-semibold text-slate-800">
          Rp {Number(sc.total_collected).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      header: 'Persentase (%)',
      accessorKey: 'allocated_percentage',
      sortable: true,
      align: 'center',
      cell: (sc) => (
        <span className="font-mono font-bold text-indigo-600">
          {Number(sc.allocated_percentage)}%
        </span>
      ),
    },
    {
      header: 'Total Alokasi Staf (Rp)',
      accessorKey: 'total_amount_allocated',
      sortable: true,
      align: 'right',
      cell: (sc) => (
        <span className="font-mono font-bold text-emerald-600">
          Rp {Number(sc.total_amount_allocated).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      header: 'Status Alokasi',
      accessorKey: 'status',
      sortable: true,
      cell: (sc) =>
        sc.status === 'DISTRIBUTED' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={11} /> Distributed
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock size={11} /> Draft Pool
          </span>
        ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (sc) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            onClick={() => handleOpenModal(sc)}
            title="Edit Alokasi"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            onClick={() => handleDelete(sc)}
            title="Hapus Alokasi"
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const filterConfigs: FilterConfig[] = [
    ...(branches.length > 0
      ? [
          {
            key: 'branch_id',
            label: 'Cabang',
            options: branches.map((b) => ({
              label: `[${b.code}] ${b.name}`,
              value: String(b.id),
            })),
          },
        ]
      : []),
    {
      key: 'status',
      label: 'Status Alokasi',
      options: [
        { label: 'DRAFT (Dalam Pengumpulan)', value: 'DRAFT' },
        { label: 'DISTRIBUTED (Siap Bagikan)', value: 'DISTRIBUTED' },
      ],
    },
  ];

  const recordList = Array.isArray(records?.data) ? records.data : [];

  return (
    <DashboardLayout>
      <Head title="Alokasi Service Charge" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Alokasi Service Charge Resto
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengelolaan & akumulasi pool service charge bulanan untuk didistribusikan ke komponen
            gaji staf.
          </p>
        </div>
        <button
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Alokasikan Service Charge
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<ServiceChargeItem>
        columns={columns}
        data={recordList}
        meta={records}
        routeUrl="/service-charges"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan periode bulan atau nama cabang..."
        emptyIcon={<Coins size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada alokasi service charge terdaftar"
        emptyDescription="Catat akumulasi dana service charge bulanan per cabang untuk perhitungan pembagian ke payroll staf."
        emptyActionLabel="Alokasikan Service Charge"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingRecord ? 'Edit Service Charge Pool' : 'Input Service Charge Pool Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingRecord ? 'Simpan Perubahan' : 'Simpan Alokasi'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Cabang Resto *
          </label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih cabang operasional</option>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Periode (YYYY-MM) *
            </label>
            <input
              type="month"
              value={data.period}
              onChange={(e) => setData('period', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.period && <p className="text-[11px] text-rose-600 mt-1">{errors.period}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Persentase Alokasi (%) *
            </label>
            <input
              type="number"
              step="any"
              min="0"
              max="100"
              placeholder="Persentase pembagian staf"
              value={data.allocated_percentage}
              onChange={(e) =>
                setData('allocated_percentage', parseFloat(e.target.value) || 0)
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.allocated_percentage && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.allocated_percentage}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Total Pool Service Charge Terkumpul (Rp) *
          </label>
          <input
            type="number"
            min="0"
            step="any"
            placeholder="Total nominal dana service charge terkumpul"
            value={data.total_collected}
            onChange={(e) => setData('total_collected', parseFloat(e.target.value) || 0)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.total_collected && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.total_collected}</p>
          )}
        </div>

        {/* Live Preview Calculation Box */}
        <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-lg flex items-center justify-between">
          <div className="flex items-center gap-2 text-indigo-900 font-medium text-xs">
            <Coins size={16} className="text-indigo-600" />
            <span>Est. Total Alokasi Staf:</span>
          </div>
          <span className="font-mono font-bold text-sm text-indigo-700">
            Rp {calculatedAllocation.toLocaleString('id-ID')}
          </span>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Status Alokasi *
          </label>
          <select
            value={data.status}
            onChange={(e) => setData('status', e.target.value as ServiceChargeItem['status'])}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-semibold focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="DRAFT">DRAFT (Dalam Pengumpulan)</option>
            <option value="DISTRIBUTED">DISTRIBUTED (Siap Bagikan ke Payroll)</option>
          </select>
          {errors.status && <p className="text-[11px] text-rose-600 mt-1">{errors.status}</p>}
        </div>
      </FormModal>
    </DashboardLayout>
  );
}