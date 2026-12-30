// resources/js/Pages/AccountsReceivable/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, useForm } from '@inertiajs/react';
import {
  CheckCircle2,
  X,
  Eye,
  AlertTriangle,
  Clock,
  Plus,
  FileText,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Branch {
  id: number;
  name: string;
  code: string;
}
interface AccountOption {
  id: number;
  code: string;
  name: string;
}

interface JournalEntry {
  id: number;
  debit: number | string;
  credit: number | string;
  chart_of_account?: { id: number; code: string; name: string };
}

interface SettlementJournal {
  id: number;
  journal_number: string;
  transaction_date: string;
  description: string;
  creator?: { id: number; name: string } | null;
  entries?: JournalEntry[];
}

interface AccountsReceivable {
  id: number;
  branch_id: number;
  partner_name: string;
  total_amount: number | string;
  received_amount: number | string;
  due_date?: string | null;
  status: 'UNPAID' | 'PARTIAL' | 'PAID';
  created_at?: string;
  branch?: Branch;
  journals?: SettlementJournal[];
}

interface Props {
  receivables?: PaginationMeta & { data: AccountsReceivable[] };
  cashAccounts?: AccountOption[];
  expenseAccounts?: AccountOption[];
  branches?: Branch[];
  summary?: {
    unsettled_remaining: number;
    overdue_remaining: number;
    total_received: number;
  };
  filters?: Record<string, any>;
}

const PARTNER_SUGGESTIONS = [
  'GoFood',
  'GrabFood',
  'ShopeeFood',
  'QRIS / EDC BCA',
  'EDC Mandiri',
  'Traveloka Eats',
];

const STATUS_BADGE: Record<AccountsReceivable['status'], string> = {
  UNPAID: 'bg-amber-50 text-amber-700 border-amber-200',
  PARTIAL: 'bg-sky-50 text-sky-700 border-sky-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const formatDateOnly = (val?: string | null) => {
  if (!val) return '-';
  return val.split('T')[0];
};

const formatRupiah = (val?: number | string | null) =>
  `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

const formatRefCode = (id: number) => `AR-${String(id).padStart(5, '0')}`;

const isOverdue = (
  dueDate: string | null | undefined,
  status: AccountsReceivable['status']
) => {
  if (status === 'PAID' || !dueDate) return false;
  const today = new Date().toISOString().split('T')[0];
  return formatDateOnly(dueDate) < today;
};

export default function AccountsReceivableIndex({
  receivables,
  cashAccounts = [],
  expenseAccounts = [],
  branches = [],
  summary = { unsettled_remaining: 0, overdue_remaining: 0, total_received: 0 },
  filters = {},
}: Props) {
  const [selectedAr, setSelectedAr] = useState<AccountsReceivable | null>(null);
  const [viewingAr, setViewingAr] = useState<AccountsReceivable | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const settleForm = useForm({
    settled_amount: 0,
    admin_fee: 0,
    fee_account_id: '',
    cash_account_id: '',
    settlement_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const createForm = useForm({
    branch_id: '',
    partner_name: 'GoFood',
    total_amount: '' as number | string,
    due_date: '',
  });

  const handleOpenSettle = (ar: AccountsReceivable) => {
    settleForm.clearErrors();
    const remaining = Math.max(0, Number(ar.total_amount) - Number(ar.received_amount));
    settleForm.setData({
      settled_amount: remaining,
      admin_fee: 0,
      fee_account_id: expenseAccounts[0] ? String(expenseAccounts[0].id) : '',
      cash_account_id: cashAccounts[0] ? String(cashAccounts[0].id) : '',
      settlement_date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setSelectedAr(ar);
  };

  const handleSettleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAr) return;
    settleForm.post(`/accounts-receivable/${selectedAr.id}/settle`, {
      preserveScroll: true,
      onSuccess: () => {
        setSelectedAr(null);
        setViewingAr(null);
        settleForm.reset();
      },
    });
  };

  const handleOpenCreate = () => {
    createForm.clearErrors();
    createForm.setData({
      branch_id: branches.length === 1 ? String(branches[0].id) : '',
      partner_name: 'GoFood',
      total_amount: '',
      due_date: '',
    });
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createForm.post('/accounts-receivable', {
      preserveScroll: true,
      onSuccess: () => {
        setIsCreateOpen(false);
        createForm.reset();
      },
    });
  };

  const remainingForSelected = selectedAr
    ? Math.max(0, Number(selectedAr.total_amount) - Number(selectedAr.received_amount))
    : 0;

  const columns: ColumnDef<AccountsReceivable>[] = [
    {
      header: 'No. Ref',
      accessorKey: 'id',
      sortable: true,
      cell: (ar) => (
        <button
          onClick={() => setViewingAr(ar)}
          className="font-mono font-bold text-indigo-600 hover:underline text-left"
        >
          {formatRefCode(ar.id)}
        </button>
      ),
    },
    {
      header: 'Partner / Kanal & Cabang',
      accessorKey: 'partner_name',
      sortable: true,
      cell: (ar) => (
        <div>
          <div className="font-bold text-slate-900">{ar.partner_name}</div>
          <div className="text-[10px] text-slate-400">{ar.branch?.name || '-'}</div>
        </div>
      ),
    },
    {
      header: 'Estimasi Cair',
      accessorKey: 'due_date',
      sortable: true,
      cell: (ar) => {
        const overdue = isOverdue(ar.due_date, ar.status);
        return (
          <div className="whitespace-nowrap">
            <span
              className={`font-mono font-semibold ${
                overdue ? 'text-rose-600' : 'text-slate-600'
              }`}
            >
              {formatDateOnly(ar.due_date)}
            </span>
            {overdue && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-bold">
                OVERDUE
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'Total Piutang',
      accessorKey: 'total_amount',
      sortable: true,
      align: 'right',
      cell: (ar) => (
        <span className="font-mono font-semibold text-slate-900">
          {formatRupiah(ar.total_amount)}
        </span>
      ),
    },
    {
      header: 'Sudah Cair',
      accessorKey: 'received_amount',
      sortable: true,
      align: 'right',
      cell: (ar) => (
        <span className="font-mono text-emerald-600">
          {formatRupiah(ar.received_amount)}
        </span>
      ),
    },
    {
      header: 'Sisa Piutang',
      align: 'right',
      cell: (ar) => {
        const remaining = Math.max(0, Number(ar.total_amount) - Number(ar.received_amount));
        return (
          <span className="font-mono font-bold text-slate-900">
            {formatRupiah(remaining)}
          </span>
        );
      },
    },
    {
      header: 'Status',
      accessorKey: 'status',
      sortable: true,
      cell: (ar) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            STATUS_BADGE[ar.status] || STATUS_BADGE.UNPAID
          }`}
        >
          {ar.status}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (ar, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1.5">
          <button
            data-tour={idx === 0 ? 'btn-view' : undefined}
            onClick={() => setViewingAr(ar)}
            title="Detail & Riwayat Pencairan"
            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Eye size={14} />
          </button>

          {ar.status !== 'PAID' && (
            <button
              data-tour={idx === 0 ? 'btn-approve' : undefined}
              onClick={() => handleOpenSettle(ar)}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold shadow-sm transition-colors"
            >
              <CheckCircle2 size={12} /> Cairkan
            </button>
          )}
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
      label: 'Status Pencairan',
      options: [
        { label: 'UNPAID (Belum Cair)', value: 'UNPAID' },
        { label: 'PARTIAL (Cair Sebagian)', value: 'PARTIAL' },
        { label: 'OVERDUE (Lewat Jatuh Tempo)', value: 'OVERDUE' },
        { label: 'PAID (Cair Penuh)', value: 'PAID' },
      ],
    },
  ];

  const listReceivables = Array.isArray(receivables?.data) ? receivables.data : [];

  return (
    <DashboardLayout>
      <Head title="Piutang Aggregator (AR)" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Piutang Aggregator & EDC (Accounts Receivable)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pemantauan & pencairan saldo penjualan dari GoFood, GrabFood, ShopeeFood, QRIS, dan
            EDC Bank ke rekening.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Catat Piutang Manual
        </button>
      </div>

      {/* Ringkasan KPI Piutang */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase">
              Saldo Belum Dicairkan
            </div>
            <div className="text-lg font-mono font-bold text-slate-900 mt-1">
              {formatRupiah(summary.unsettled_remaining)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600">
            <Clock size={20} />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase">
              Lewat Estimasi Cair (Overdue)
            </div>
            <div className="text-lg font-mono font-bold text-rose-600 mt-1">
              {formatRupiah(summary.overdue_remaining)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600">
            <AlertTriangle size={20} />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase">
              Total Sudah Cair ke Bank
            </div>
            <div className="text-lg font-mono font-bold text-emerald-600 mt-1">
              {formatRupiah(summary.total_received)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={20} />
          </div>
        </div>
      </div>

      {/* Global DataTable */}
      <DataTable<AccountsReceivable>
        columns={columns}
        data={listReceivables}
        meta={receivables}
        routeUrl="/accounts-receivable"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama partner aggregator, kanal EDC, atau ID referensi..."
        emptyIcon={<FileText size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada catatan piutang aggregator atau EDC"
        emptyDescription="Catat piutang manual atau pantau pencairan dana otomatis dari transaksi non-tunai dan pesan antar."
        emptyActionLabel="Catat Piutang Manual"
        onEmptyAction={handleOpenCreate}
      />

      {/* Modal Pencairan Dana Aggregator */}
      <FormModal
        isOpen={Boolean(selectedAr)}
        onClose={() => setSelectedAr(null)}
        title="Pencairan Dana Aggregator / EDC"
        onSubmit={handleSettleSubmit}
        processing={settleForm.processing}
        submitLabel="Proses Pencairan"
        maxWidth="md"
      >
        {selectedAr && (
          <div className="space-y-4 text-xs">
            <div className="text-slate-600 bg-indigo-50/60 border border-indigo-100 rounded-lg px-3.5 py-2">
              <strong className="text-slate-900">{selectedAr.partner_name}</strong> —{' '}
              <span className="font-mono font-semibold text-indigo-700">
                {formatRefCode(selectedAr.id)}
              </span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between text-slate-600">
                <span>Total Piutang:</span>
                <span className="font-mono font-semibold">
                  {formatRupiah(selectedAr.total_amount)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Sudah Dicairkan:</span>
                <span className="font-mono text-emerald-600">
                  {formatRupiah(selectedAr.received_amount)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                <span>Sisa Saldo Mengendap:</span>
                <span className="font-mono text-indigo-600">
                  {formatRupiah(remainingForSelected)}
                </span>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Masuk ke Akun Kas / Bank *
              </label>
              <select
                value={settleForm.data.cash_account_id}
                onChange={(e) => settleForm.setData('cash_account_id', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
              >
                <option value="">Pilih rekening bank tujuan pencairan</option>
                {cashAccounts.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.code}] {c.name}
                  </option>
                ))}
              </select>
              {settleForm.errors.cash_account_id && (
                <p className="text-[11px] text-rose-600 mt-1">
                  {settleForm.errors.cash_account_id}
                </p>
              )}
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-semibold text-slate-700">
                  Nominal Bersih Masuk Bank (Rp) *
                </label>
                <button
                  type="button"
                  onClick={() =>
                    settleForm.setData(
                      'settled_amount',
                      Math.max(
                        0,
                        remainingForSelected - (Number(settleForm.data.admin_fee) || 0)
                      )
                    )
                  }
                  className="text-[11px] font-semibold text-emerald-600 hover:underline"
                >
                  Cairkan Sisa Penuh
                </button>
              </div>
              <input
                type="number"
                min="1"
                max={remainingForSelected}
                step="any"
                placeholder="Nominal bersih yang diterima di rekening"
                value={settleForm.data.settled_amount}
                onChange={(e) =>
                  settleForm.setData('settled_amount', parseFloat(e.target.value) || 0)
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-emerald-600 text-right focus:bg-white focus:outline-none focus:border-indigo-500"
              />
              {settleForm.errors.settled_amount && (
                <p className="text-[11px] text-rose-600 mt-1">
                  {settleForm.errors.settled_amount}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Potongan MDR / Admin (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Biaya komisi atau potongan MDR"
                  value={settleForm.data.admin_fee}
                  onChange={(e) =>
                    settleForm.setData('admin_fee', parseFloat(e.target.value) || 0)
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono text-right focus:bg-white focus:outline-none focus:border-indigo-500"
                />
                {settleForm.errors.admin_fee && (
                  <p className="text-[11px] text-rose-600 mt-1">
                    {settleForm.errors.admin_fee}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal Cair *</label>
                <input
                  type="date"
                  value={settleForm.data.settlement_date}
                  onChange={(e) => settleForm.setData('settlement_date', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                />
                {settleForm.errors.settlement_date && (
                  <p className="text-[11px] text-rose-600 mt-1">
                    {settleForm.errors.settlement_date}
                  </p>
                )}
              </div>
            </div>

            {Number(settleForm.data.admin_fee) > 0 && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Akun Beban MDR / Admin *
                </label>
                <select
                  value={settleForm.data.fee_account_id}
                  onChange={(e) => settleForm.setData('fee_account_id', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Pilih rekening akun beban MDR</option>
                  {expenseAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      [{acc.code}] {acc.name}
                    </option>
                  ))}
                </select>
                {settleForm.errors.fee_account_id && (
                  <p className="text-[11px] text-rose-600 mt-1">
                    {settleForm.errors.fee_account_id}
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Catatan Settlement (Opsional)
              </label>
              <input
                type="text"
                placeholder="Nomor batch pencairan atau catatan rekonsiliasi"
                value={settleForm.data.notes}
                onChange={(e) => settleForm.setData('notes', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        )}
      </FormModal>

      {/* Modal Detail & Riwayat Pencairan */}
      {viewingAr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/70">
              <div className="flex items-center gap-2">
                <FileText size={16} className="text-indigo-600" />
                <h2 className="text-sm font-bold font-mono text-slate-900">
                  {formatRefCode(viewingAr.id)}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                    STATUS_BADGE[viewingAr.status]
                  }`}
                >
                  {viewingAr.status}
                </span>
              </div>
              <button
                onClick={() => setViewingAr(null)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Partner / Kanal
                  </div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {viewingAr.partner_name}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Cabang</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {viewingAr.branch?.name}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Estimasi Cair
                  </div>
                  <div className="font-mono font-semibold text-slate-800 mt-0.5">
                    {formatDateOnly(viewingAr.due_date)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Sisa Piutang
                  </div>
                  <div className="font-mono font-bold text-amber-600 mt-0.5">
                    {formatRupiah(
                      Math.max(
                        0,
                        Number(viewingAr.total_amount) - Number(viewingAr.received_amount)
                      )
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-bold text-slate-800 mb-2">Riwayat Jurnal Pencairan</h3>
                {viewingAr.journals && viewingAr.journals.length > 0 ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                          <th className="py-2 px-3">No. Jurnal</th>
                          <th className="py-2 px-3">Tanggal</th>
                          <th className="py-2 px-3">Keterangan / Akun Masuk</th>
                          <th className="py-2 px-3 text-right">Piutang Cair</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {viewingAr.journals.map((j) => {
                          const creditAr = j.entries?.find((e) => Number(e.credit) > 0);
                          return (
                            <tr key={j.id}>
                              <td className="py-2 px-3 font-mono font-bold text-indigo-600">
                                {j.journal_number}
                              </td>
                              <td className="py-2 px-3 font-mono">
                                {formatDateOnly(j.transaction_date)}
                              </td>
                              <td className="py-2 px-3">{j.description}</td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-600">
                                {formatRupiah(creditAr?.credit ?? 0)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
                    Belum ada riwayat pencairan dana untuk piutang ini.
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/50 flex justify-end gap-2">
              {viewingAr.status !== 'PAID' && (
                <button
                  onClick={() => handleOpenSettle(viewingAr)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
                >
                  <CheckCircle2 size={13} /> Cairkan Saldo
                </button>
              )}
              <button
                onClick={() => setViewingAr(null)}
                className="px-4 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Catat Piutang Manual */}
      <FormModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Catat Piutang Aggregator / EDC"
        onSubmit={handleCreateSubmit}
        processing={createForm.processing}
        submitLabel="Simpan Piutang"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={createForm.data.branch_id}
            onChange={(e) => createForm.setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih cabang operasional</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {createForm.errors.branch_id && (
            <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.branch_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Partner / Kanal *
          </label>
          <input
            type="text"
            list="partner-suggestions"
            value={createForm.data.partner_name}
            onChange={(e) => createForm.setData('partner_name', e.target.value)}
            placeholder="Pilih atau ketik nama partner pembayaran"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          <datalist id="partner-suggestions">
            {PARTNER_SUGGESTIONS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          {createForm.errors.partner_name && (
            <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.partner_name}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nominal Piutang (Rp) *
            </label>
            <input
              type="number"
              min="1"
              step="any"
              placeholder="Total tagihan piutang"
              value={createForm.data.total_amount}
              onChange={(e) => createForm.setData('total_amount', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-right focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {createForm.errors.total_amount && (
              <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.total_amount}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Estimasi Tgl Cair
            </label>
            <input
              type="date"
              value={createForm.data.due_date}
              onChange={(e) => createForm.setData('due_date', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {createForm.errors.due_date && (
              <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.due_date}</p>
            )}
          </div>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}