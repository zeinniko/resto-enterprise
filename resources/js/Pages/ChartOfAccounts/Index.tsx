// resources/js/Pages/ChartOfAccounts/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, BookOpen } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface AccountItem {
  id: number;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE' | 'COGS';
  parent_id?: number | null;
  parent?: { id: number; code: string; name: string };
  is_active: boolean;
}

interface ParentOption {
  id: number;
  code: string;
  name: string;
}

interface Props {
  accounts?: PaginationMeta & { data: AccountItem[] };
  parentAccounts?: ParentOption[];
  filters?: Record<string, any>;
}

const getNormalBalance = (type: string) =>
  ['ASSET', 'EXPENSE', 'COGS'].includes(type) ? 'DEBIT' : 'CREDIT';

export default function ChartOfAccountsIndex({
  accounts,
  parentAccounts = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    code: '',
    name: '',
    type: 'ASSET' as AccountItem['type'],
    parent_id: '' as string | number,
    is_active: true,
  });

  const handleOpenModal = (account: AccountItem | null = null) => {
    clearErrors();
    setEditingAccount(account);
    if (account) {
      setData({
        code: account.code,
        name: account.name,
        type: account.type,
        parent_id: account.parent_id || '',
        is_active: Boolean(account.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingAccount) {
      put(`/chart-of-accounts/${editingAccount.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/chart-of-accounts', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (account: AccountItem) => {
    if (confirm(`Hapus akun COA "${account.code} - ${account.name}"?`)) {
      router.delete(`/chart-of-accounts/${account.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<AccountItem>[] = [
    {
      header: 'Kode Akun',
      accessorKey: 'code',
      sortable: true,
      cell: (acc) => <span className="font-mono font-bold text-indigo-600">{acc.code}</span>,
    },
    {
      header: 'Nama Akun',
      accessorKey: 'name',
      sortable: true,
      cell: (acc) => (
        <span className="font-semibold text-slate-900 inline-flex items-center gap-2">
          <BookOpen size={14} className="text-slate-400 shrink-0" />
          <span>{acc.name}</span>
        </span>
      ),
    },
    {
      header: 'Akun Induk (Header)',
      cell: (acc) => (
        <span className="text-slate-500 font-mono text-[11px]">
          {acc.parent ? `[${acc.parent.code}] ${acc.parent.name}` : '- (Header Parent)'}
        </span>
      ),
    },
    {
      header: 'Kategori Tipe',
      accessorKey: 'type',
      sortable: true,
      cell: (acc) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-[10px] text-slate-700 uppercase">
          {acc.type}
        </span>
      ),
    },
    {
      header: 'Saldo Normal',
      cell: (acc) => {
        const normal = getNormalBalance(acc.type);
        return (
          <span
            className={`font-bold font-mono ${
              normal === 'DEBIT' ? 'text-emerald-700' : 'text-indigo-700'
            }`}
          >
            {normal}
          </span>
        );
      },
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (acc) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            acc.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {acc.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (acc, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(acc)}
            title="Edit Akun COA"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(acc)}
            title="Hapus Akun COA"
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const filterConfigs: FilterConfig[] = [
    {
      key: 'type',
      label: 'Tipe Akun',
      options: [
        { label: 'ASSET (Aset / Aktiva)', value: 'ASSET' },
        { label: 'LIABILITY (Kewajiban)', value: 'LIABILITY' },
        { label: 'EQUITY (Modal)', value: 'EQUITY' },
        { label: 'REVENUE (Pendapatan)', value: 'REVENUE' },
        { label: 'COGS (HPP Makanan/Minuman)', value: 'COGS' },
        { label: 'EXPENSE (Beban Operasional)', value: 'EXPENSE' },
      ],
    },
    {
      key: 'is_active',
      label: 'Status',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const accountsList = Array.isArray(accounts?.data) ? accounts.data : [];

  return (
    <DashboardLayout>
      <Head title="Chart of Accounts (COA)" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Chart of Accounts (COA)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Bagan akun standar akuntansi untuk pencatatan transaksi keuangan resto.
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Akun COA
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<AccountItem>
        columns={columns}
        data={accountsList}
        meta={accounts}
        routeUrl="/chart-of-accounts"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode atau nama akun COA..."
        emptyIcon={<BookOpen size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada Chart of Accounts terdaftar"
        emptyDescription="Tambahkan daftar kode dan klasifikasi akun akuntansi untuk pencatatan jurnal umum dan laporan keuangan."
        emptyActionLabel="Tambah Akun COA"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingAccount ? 'Edit Akun COA' : 'Input Akun COA Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingAccount ? 'Simpan Perubahan' : 'Simpan Akun'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Akun *</label>
          <input
            type="text"
            value={data.code}
            onChange={(e) => setData('code', e.target.value)}
            placeholder="Masukkan kode nomor akun akuntansi"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.code && <p className="text-[11px] text-rose-600 mt-1">{errors.code}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Akun *</label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama rekening atau pos akun"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Tipe Akun *</label>
          <select
            value={data.type}
            onChange={(e) => setData('type', e.target.value as AccountItem['type'])}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-medium focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="ASSET">ASSET (Aset / Aktiva Kas & Bank)</option>
            <option value="LIABILITY">LIABILITY (Kewajiban / Hutang Usaha)</option>
            <option value="EQUITY">EQUITY (Modal Usaha)</option>
            <option value="REVENUE">REVENUE (Pendapatan Penjualan Resto)</option>
            <option value="COGS">COGS (Harga Pokok Penjualan / HPP)</option>
            <option value="EXPENSE">EXPENSE (Beban Operasional & Gaji)</option>
          </select>
          {errors.type && <p className="text-[11px] text-rose-600 mt-1">{errors.type}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Akun Induk / Header (Opsional)
          </label>
          <select
            value={data.parent_id}
            onChange={(e) => setData('parent_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">- Tanpa Induk (Akun Utama) -</option>
            {parentAccounts
              .filter((p) => !editingAccount || p.id !== editingAccount.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.code}] {p.name}
                </option>
              ))}
          </select>
          {errors.parent_id && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.parent_id}</p>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="coa_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="coa_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Akun Aktif (Dapat Digunakan Jurnal)
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}