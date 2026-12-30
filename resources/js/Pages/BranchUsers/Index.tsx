// resources/js/Pages/BranchUsers/Index.tsx
import React from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router } from '@inertiajs/react';
import { UserCheck, Building2, Users } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';

interface BranchItem {
  id: number;
  name: string;
  code: string;
}

interface UserItem {
  id: number;
  name: string;
  email: string;
  branch_id?: number | null;
  branch_user?: {
    id: number;
    branch_id: number;
    role?: string;
    branch?: BranchItem;
  };
}

interface Props {
  users?: PaginationMeta & { data: UserItem[] };
  branches?: BranchItem[];
  filters?: Record<string, any>;
}

export default function BranchUsersIndex({
  users,
  branches = [],
  filters = {},
}: Props) {
  const handleBranchChange = (userId: number, branchId: string) => {
    if (!branchId) return;
    router.put(
      `/branch-users/${userId}`,
      { branch_id: branchId, role: 'STAFF' },
      { preserveState: true, preserveScroll: true }
    );
  };

  const columns: ColumnDef<UserItem>[] = [
    {
      header: 'Pengguna (User)',
      accessorKey: 'name',
      sortable: true,
      cell: (u) => (
        <div className="font-bold text-slate-900 flex items-center gap-2">
          <UserCheck size={15} className="text-indigo-600 shrink-0" />
          <span>{u.name}</span>
        </div>
      ),
    },
    {
      header: 'Email',
      accessorKey: 'email',
      sortable: true,
      cell: (u) => <span className="text-slate-500 font-mono">{u.email}</span>,
    },
    {
      header: 'Cabang Penugasan Saat Ini',
      cell: (u) => {
        const assignedBranchName = u.branch_user?.branch?.name;
        return assignedBranchName ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Building2 size={12} />
            {assignedBranchName}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            Belum Ditempatkan
          </span>
        );
      },
    },
    {
      header: 'Pilih / Ubah Outlet Cabang',
      cell: (u) => {
        const assignedBranchId = u.branch_user?.branch_id || u.branch_id || '';
        return (
          <select
            value={assignedBranchId}
            onChange={(e) => handleBranchChange(u.id, e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer transition-colors"
          >
            <option value="">Pilih lokasi cabang penugasan</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
        );
      },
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
  ];

  const userList = Array.isArray(users?.data) ? users.data : [];

  return (
    <DashboardLayout>
      <Head title="Hak Akses User Cabang" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Hak Akses User Cabang</h1>
          <p className="text-xs text-slate-500 mt-1">
            Penugasan akun pengguna/kasir ke lokasi outlet atau Central Kitchen tertentu.
          </p>
        </div>
      </div>

      <DataTable<UserItem>
        columns={columns}
        data={userList}
        meta={users}
        routeUrl="/branch-users"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama pengguna atau alamat email..."
        emptyIcon={<Users size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data pengguna terdaftar"
        emptyDescription="Data akun pengguna yang terdaftar akan tampil di daftar ini untuk diatur penugasan cabangnya."
      />
    </DashboardLayout>
  );
}