// resources/js/Pages/Employees/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Edit3,
  Trash2,
  UserCheck,
  Phone,
  Building2,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface EmployeeItem {
  id: number;
  branch_id: number;
  user_id?: number | null;
  employee_code: string;
  nik?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  position: 'MANAGER' | 'HEAD_CHEF' | 'COOK' | 'WAITER' | 'CASHIER' | 'DISHWASHER' | 'BARISTA';
  employment_status: 'PERMANENT' | 'CONTRACT' | 'DAILY_WORKER';
  basic_salary: number;
  hourly_rate?: number;
  joined_date: string;
  is_active: boolean;
  branch?: { id: number; name: string; code: string };
}

interface BranchItem {
  id: number;
  name: string;
  code: string;
}

interface Props {
  employees?: PaginationMeta & { data: EmployeeItem[] };
  branches?: BranchItem[];
  filters?: Record<string, any>;
}

export default function EmployeesIndex({
  employees,
  branches = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(null);

  const today = new Date().toISOString().split('T')[0];

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    branch_id: '' as string | number,
    employee_code: '',
    nik: '',
    name: '',
    phone: '',
    email: '',
    position: 'CASHIER' as EmployeeItem['position'],
    employment_status: 'CONTRACT' as EmployeeItem['employment_status'],
    basic_salary: 0,
    hourly_rate: 0,
    joined_date: today,
    is_active: true,
  });

  const handleOpenModal = (employee: EmployeeItem | null = null) => {
    clearErrors();
    setEditingEmployee(employee);
    if (employee) {
      setData({
        branch_id: employee.branch_id,
        employee_code: employee.employee_code,
        nik: employee.nik || '',
        name: employee.name,
        phone: employee.phone || '',
        email: employee.email || '',
        position: employee.position,
        employment_status: employee.employment_status,
        basic_salary: Number(employee.basic_salary),
        hourly_rate: Number(employee.hourly_rate || 0),
        joined_date: employee.joined_date ? employee.joined_date.substring(0, 10) : today,
        is_active: Boolean(employee.is_active),
      });
    } else {
      reset();
      setData('joined_date', today);
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingEmployee) {
      put(`/employees/${editingEmployee.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/employees', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (employee: EmployeeItem) => {
    if (confirm(`Hapus karyawan "${employee.name}" (${employee.employee_code})?`)) {
      router.delete(`/employees/${employee.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<EmployeeItem>[] = [
    {
      header: 'Kode / NIK',
      accessorKey: 'employee_code',
      sortable: true,
      cell: (emp) => (
        <div className="font-mono font-bold text-indigo-600">
          <div>{emp.employee_code}</div>
          {emp.nik && <div className="text-[10px] text-slate-400 font-normal">NIK: {emp.nik}</div>}
        </div>
      ),
    },
    {
      header: 'Nama Lengkap',
      accessorKey: 'name',
      sortable: true,
      cell: (emp) => (
        <div>
          <div className="font-bold text-slate-900 flex items-center gap-2">
            <UserCheck size={14} className="text-slate-400 shrink-0" />
            <span>{emp.name}</span>
          </div>
          {emp.phone && (
            <span className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5 font-mono">
              <Phone size={10} /> {emp.phone}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Jabatan',
      accessorKey: 'position',
      sortable: true,
      cell: (emp) => (
        <div>
          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-[10px] text-slate-700 uppercase">
            {emp.position}
          </span>
          <div className="text-[10px] text-slate-400 mt-0.5">{emp.employment_status}</div>
        </div>
      ),
    },
    {
      header: 'Cabang Penugasan',
      cell: (emp) => (
        <div className="font-semibold text-slate-800 flex items-center gap-1.5">
          <Building2 size={13} className="text-slate-400 shrink-0" />
          <span>
            {emp.branch ? `[${emp.branch.code}] ${emp.branch.name}` : '-'}
          </span>
        </div>
      ),
    },
    {
      header: 'Tgl Gabung',
      accessorKey: 'joined_date',
      sortable: true,
      cell: (emp) => (
        <span className="font-mono text-slate-600">
          {emp.joined_date ? emp.joined_date.substring(0, 10) : '-'}
        </span>
      ),
    },
    {
      header: 'Gaji Pokok',
      accessorKey: 'basic_salary',
      sortable: true,
      align: 'right',
      cell: (emp) => (
        <span className="font-mono font-bold text-slate-900">
          Rp {Number(emp.basic_salary).toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (emp) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            emp.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {emp.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (emp) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            onClick={() => handleOpenModal(emp)}
            title="Edit Data Karyawan"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            onClick={() => handleDelete(emp)}
            title="Hapus Data Karyawan"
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
      key: 'position',
      label: 'Jabatan',
      options: [
        { label: 'MANAGER', value: 'MANAGER' },
        { label: 'HEAD_CHEF', value: 'HEAD_CHEF' },
        { label: 'COOK', value: 'COOK' },
        { label: 'WAITER', value: 'WAITER' },
        { label: 'CASHIER', value: 'CASHIER' },
        { label: 'DISHWASHER', value: 'DISHWASHER' },
        { label: 'BARISTA', value: 'BARISTA' },
      ],
    },
    {
      key: 'employment_status',
      label: 'Status Kerja',
      options: [
        { label: 'PERMANENT (Tetap)', value: 'PERMANENT' },
        { label: 'CONTRACT (Kontrak)', value: 'CONTRACT' },
        { label: 'DAILY_WORKER (Harian)', value: 'DAILY_WORKER' },
      ],
    },
    {
      key: 'is_active',
      label: 'Status Aktif',
      options: [
        { label: 'Aktif', value: '1' },
        { label: 'Non-Aktif', value: '0' },
      ],
    },
  ];

  const employeeList = Array.isArray(employees?.data) ? employees.data : [];

  return (
    <DashboardLayout>
      <Head title="Data Karyawan" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Data Karyawan & SDM Resto
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Master data staf, chef, kasir, supervisor, dan penugasan lokasi cabang.
          </p>
        </div>
        <button
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Karyawan
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<EmployeeItem>
        columns={columns}
        data={employeeList}
        meta={employees}
        routeUrl="/employees"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode karyawan, NIK, nama lengkap, atau no. telepon..."
        emptyIcon={<UserCheck size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data karyawan terdaftar"
        emptyDescription="Tambahkan master data karyawan untuk mengatur penugasan cabang, absensi shift, dan perhitungan penggajian."
        emptyActionLabel="Tambah Karyawan"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingEmployee ? 'Edit Data Karyawan' : 'Input Data Karyawan Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingEmployee ? 'Simpan Perubahan' : 'Simpan Karyawan'}
        maxWidth="lg"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Cabang Penugasan *
          </label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih cabang penugasan karyawan</option>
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
              Kode Karyawan *
            </label>
            <input
              type="text"
              value={data.employee_code}
              onChange={(e) => setData('employee_code', e.target.value.toUpperCase())}
              placeholder="Masukkan nomor induk internal karyawan"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono uppercase focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.employee_code && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.employee_code}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              NIK (Opsional)
            </label>
            <input
              type="text"
              value={data.nik}
              onChange={(e) => setData('nik', e.target.value)}
              placeholder="Nomor Induk Kependudukan sesuai KTP"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.nik && <p className="text-[11px] text-rose-600 mt-1">{errors.nik}</p>}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Lengkap *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama lengkap karyawan sesuai identitas"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Jabatan (Position) *
            </label>
            <select
              value={data.position}
              onChange={(e) => setData('position', e.target.value as EmployeeItem['position'])}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-semibold focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="MANAGER">MANAGER</option>
              <option value="HEAD_CHEF">HEAD_CHEF</option>
              <option value="COOK">COOK</option>
              <option value="WAITER">WAITER</option>
              <option value="CASHIER">CASHIER</option>
              <option value="DISHWASHER">DISHWASHER</option>
              <option value="BARISTA">BARISTA</option>
            </select>
            {errors.position && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.position}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Status Kepegawaian *
            </label>
            <select
              value={data.employment_status}
              onChange={(e) =>
                setData(
                  'employment_status',
                  e.target.value as EmployeeItem['employment_status']
                )
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-medium focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="CONTRACT">CONTRACT (Kontrak)</option>
              <option value="PERMANENT">PERMANENT (Tetap)</option>
              <option value="DAILY_WORKER">DAILY_WORKER (Harian)</option>
            </select>
            {errors.employment_status && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.employment_status}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              No. HP / WhatsApp
            </label>
            <input
              type="text"
              value={data.phone}
              onChange={(e) => setData('phone', e.target.value)}
              placeholder="Nomor telepon seluler aktif karyawan"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.phone && <p className="text-[11px] text-rose-600 mt-1">{errors.phone}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tanggal Bergabung *
            </label>
            <input
              type="date"
              value={data.joined_date}
              onChange={(e) => setData('joined_date', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.joined_date && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.joined_date}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Gaji Pokok (Rp) *
            </label>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Nominal gaji pokok bulanan"
              value={data.basic_salary}
              onChange={(e) => setData('basic_salary', parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.basic_salary && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.basic_salary}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tarif Per Jam (Rp)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Upah per jam atau lembur"
              value={data.hourly_rate}
              onChange={(e) => setData('hourly_rate', parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.hourly_rate && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.hourly_rate}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="emp_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="emp_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Karyawan Aktif Bekerja
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}