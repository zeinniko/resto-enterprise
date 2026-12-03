// resources/js/Pages/Attendances/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  UserCheck,
  Edit3,
  Trash2,
  CheckCircle,
  AlertTriangle,
  XCircle,
  CalendarCheck,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface EmployeeOption {
  id: number;
  name: string;
  employee_code?: string;
  nik?: string;
  branch_id: number;
  branch?: { id: number; name: string; code: string };
}

interface ShiftOption {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
}

interface AttendanceItem {
  id: number;
  employee_id: number;
  branch_id: number;
  work_shift_id?: number | null;
  date: string;
  clock_in?: string | null;
  clock_out?: string | null;
  status: 'PRESENT' | 'LATE' | 'ABSENT' | 'LEAVE' | 'SICK';
  overtime_hours: number;
  notes?: string | null;
  employee?: EmployeeOption;
  work_shift?: ShiftOption;
}

interface Props {
  attendances?: PaginationMeta & { data: AttendanceItem[] };
  employees?: EmployeeOption[];
  shifts?: ShiftOption[];
  filters?: Record<string, any>;
}

export default function AttendancesIndex({
  attendances,
  employees = [],
  shifts = [],
  filters = {},
}: Props) {
  const today = new Date().toISOString().split('T')[0];
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAttendance, setEditingAttendance] = useState<AttendanceItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    employee_id: '' as string | number,
    work_shift_id: '' as string | number,
    date: today,
    clock_in: '08:00',
    clock_out: '17:00',
    status: 'PRESENT' as AttendanceItem['status'],
    overtime_hours: 0,
    notes: '',
  });

  const handleOpenModal = (item: AttendanceItem | null = null) => {
    clearErrors();
    setEditingAttendance(item);
    if (item) {
      setData({
        employee_id: item.employee_id,
        work_shift_id: item.work_shift_id || '',
        date: item.date ? item.date.substring(0, 10) : today,
        clock_in: item.clock_in ? item.clock_in.substring(11, 16) : '',
        clock_out: item.clock_out ? item.clock_out.substring(11, 16) : '',
        status: item.status,
        overtime_hours: Number(item.overtime_hours || 0),
        notes: item.notes || '',
      });
    } else {
      reset();
      setData('date', today);
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingAttendance) {
      put(`/attendances/${editingAttendance.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/attendances', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (item: AttendanceItem) => {
    if (confirm(`Hapus presensi ${item.employee?.name} tanggal ${item.date}?`)) {
      router.delete(`/attendances/${item.id}`, { preserveScroll: true });
    }
  };

  const getStatusBadge = (status: AttendanceItem['status']) => {
    switch (status) {
      case 'PRESENT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle size={11} /> Hadir (Present)
          </span>
        );
      case 'LATE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <AlertTriangle size={11} /> Terlambat (Late)
          </span>
        );
      case 'ABSENT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle size={11} /> Alpa (Absent)
          </span>
        );
      case 'SICK':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Sakit (Sick)
          </span>
        );
      case 'LEAVE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
            Izin / Cuti (Leave)
          </span>
        );
      default:
        return status;
    }
  };

  const columns: ColumnDef<AttendanceItem>[] = [
    {
      header: 'Tanggal Absensi',
      accessorKey: 'date',
      sortable: true,
      cell: (a) => (
        <span className="font-mono font-semibold text-slate-900">
          {a.date ? a.date.substring(0, 10) : '-'}
        </span>
      ),
    },
    {
      header: 'Karyawan',
      cell: (a) => (
        <div>
          <div className="font-bold text-slate-900 flex items-center gap-2">
            <UserCheck size={14} className="text-slate-400 shrink-0" />
            <span>{a.employee?.name || '-'}</span>
          </div>
          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
            {a.employee?.employee_code || a.employee?.nik || '-'}
          </div>
        </div>
      ),
    },
    {
      header: 'Shift Kerja',
      cell: (a) =>
        a.work_shift ? (
          <span className="font-medium text-slate-700">{a.work_shift.name}</span>
        ) : (
          <span className="text-slate-400 italic">Default</span>
        ),
    },
    {
      header: 'Clock In / Out',
      cell: (a) => (
        <span className="font-mono text-[11px]">
          <span className="text-emerald-700 font-bold">
            {a.clock_in ? a.clock_in.substring(11, 16) : '--:--'}
          </span>
          {' - '}
          <span className="text-rose-700 font-bold">
            {a.clock_out ? a.clock_out.substring(11, 16) : '--:--'}
          </span>
        </span>
      ),
    },
    {
      header: 'Status Kehadiran',
      accessorKey: 'status',
      sortable: true,
      cell: (a) => getStatusBadge(a.status),
    },
    {
      header: 'Lembur (Jam)',
      accessorKey: 'overtime_hours',
      sortable: true,
      align: 'right',
      cell: (a) => (
        <span className="font-mono font-bold text-indigo-600">
          {Number(a.overtime_hours)} Jam
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (a) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            onClick={() => handleOpenModal(a)}
            title="Edit Presensi"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            onClick={() => handleDelete(a)}
            title="Hapus Presensi"
            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const filterConfigs: FilterConfig[] = [
    ...(shifts.length > 0
      ? [
          {
            key: 'work_shift_id',
            label: 'Shift Kerja',
            options: shifts.map((s) => ({
              label: s.name,
              value: String(s.id),
            })),
          },
        ]
      : []),
    {
      key: 'status',
      label: 'Status Kehadiran',
      options: [
        { label: 'PRESENT (Hadir)', value: 'PRESENT' },
        { label: 'LATE (Terlambat)', value: 'LATE' },
        { label: 'ABSENT (Alpa)', value: 'ABSENT' },
        { label: 'SICK (Sakit)', value: 'SICK' },
        { label: 'LEAVE (Izin / Cuti)', value: 'LEAVE' },
      ],
    },
  ];

  const attendanceList = Array.isArray(attendances?.data) ? attendances.data : [];

  return (
    <DashboardLayout>
      <Head title="Presensi Karyawan" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Presensi & Kehadiran Karyawan
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Rekap absensi harian, jam masuk/keluar, dan kalkulasi lembur tim restoran.
          </p>
        </div>
        <button
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Catat Absensi
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<AttendanceItem>
        columns={columns}
        data={attendanceList}
        meta={attendances}
        routeUrl="/attendances"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan kode karyawan, NIK, atau nama karyawan..."
        emptyIcon={<CalendarCheck size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada catatan presensi terdaftar"
        emptyDescription="Catat kehadiran harian, keterlambatan, maupun jam lembur karyawan untuk bahan perhitungan payroll."
        emptyActionLabel="Catat Absensi"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingAttendance ? 'Edit Record Presensi' : 'Catat Presensi Karyawan'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingAttendance ? 'Simpan Perubahan' : 'Simpan Presensi'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Karyawan *
          </label>
          <select
            value={data.employee_id}
            onChange={(e) => setData('employee_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih nama karyawan</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                [{emp.employee_code || emp.nik}] {emp.name}
              </option>
            ))}
          </select>
          {errors.employee_id && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.employee_id}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tanggal Absensi *
            </label>
            <input
              type="date"
              value={data.date}
              onChange={(e) => setData('date', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.date && <p className="text-[11px] text-rose-600 mt-1">{errors.date}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shift Kerja
            </label>
            <select
              value={data.work_shift_id}
              onChange={(e) => setData('work_shift_id', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Default Shift</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.start_time.substring(0, 5)}-{s.end_time.substring(0, 5)})
                </option>
              ))}
            </select>
            {errors.work_shift_id && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.work_shift_id}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Clock In (Masuk)
            </label>
            <input
              type="time"
              value={data.clock_in}
              onChange={(e) => setData('clock_in', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.clock_in && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.clock_in}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Clock Out (Pulang)
            </label>
            <input
              type="time"
              value={data.clock_out}
              onChange={(e) => setData('clock_out', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.clock_out && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.clock_out}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Status Kehadiran *
            </label>
            <select
              value={data.status}
              onChange={(e) => setData('status', e.target.value as AttendanceItem['status'])}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-semibold focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="PRESENT">PRESENT (Hadir Normal)</option>
              <option value="LATE">LATE (Terlambat)</option>
              <option value="ABSENT">ABSENT (Alpa / Tanpa Keterangan)</option>
              <option value="SICK">SICK (Sakit)</option>
              <option value="LEAVE">LEAVE (Izin / Cuti)</option>
            </select>
            {errors.status && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.status}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Lembur (Jam)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              placeholder="Total jam lembur"
              value={data.overtime_hours}
              onChange={(e) => setData('overtime_hours', parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.overtime_hours && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.overtime_hours}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Catatan (Opsional)
          </label>
          <textarea
            value={data.notes}
            onChange={(e) => setData('notes', e.target.value)}
            placeholder="Tambahkan keterangan keterlambatan, izin, atau tugas lembur"
            rows={2}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.notes && <p className="text-[11px] text-rose-600 mt-1">{errors.notes}</p>}
        </div>
      </FormModal>
    </DashboardLayout>
  );
}