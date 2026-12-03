// resources/js/Pages/WorkShifts/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  Clock,
  Edit3,
  Trash2,
  Moon,
  Sun,
  Building2,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface WorkShiftItem {
  id: number;
  branch_id?: number | null;
  name: string;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  branch?: { id: number; name: string; code: string };
}

interface BranchItem {
  id: number;
  name: string;
  code: string;
}

interface Props {
  shifts?: PaginationMeta & { data: WorkShiftItem[] };
  branches?: BranchItem[];
  filters?: Record<string, any>;
}

export default function WorkShiftsIndex({
  shifts,
  branches = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<WorkShiftItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    branch_id: '' as string | number,
    name: '',
    start_time: '08:00',
    end_time: '16:00',
    is_overnight: false,
  });

  const handleOpenModal = (shift: WorkShiftItem | null = null) => {
    clearErrors();
    setEditingShift(shift);
    if (shift) {
      setData({
        branch_id: shift.branch_id || '',
        name: shift.name,
        start_time: shift.start_time.substring(0, 5),
        end_time: shift.end_time.substring(0, 5),
        is_overnight: Boolean(shift.is_overnight),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingShift) {
      put(`/work-shifts/${editingShift.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/work-shifts', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (shift: WorkShiftItem) => {
    if (confirm(`Hapus jam shift kerja "${shift.name}"?`)) {
      router.delete(`/work-shifts/${shift.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<WorkShiftItem>[] = [
    {
      header: 'Nama Shift Operasional',
      accessorKey: 'name',
      sortable: true,
      cell: (s) => (
        <span className="font-bold text-slate-900 inline-flex items-center gap-2">
          <Clock size={15} className="text-indigo-600 shrink-0" />
          <span>{s.name}</span>
        </span>
      ),
    },
    {
      header: 'Cabang Penugasan',
      cell: (s) =>
        s.branch ? (
          <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
            <Building2 size={13} className="text-slate-400 shrink-0" />
            <span>
              [{s.branch.code}] {s.branch.name}
            </span>
          </span>
        ) : (
          <span className="text-slate-400 italic">Semua Cabang (Global)</span>
        ),
    },
    {
      header: 'Jam Masuk',
      accessorKey: 'start_time',
      sortable: true,
      cell: (s) => (
        <span className="font-mono font-bold text-emerald-600">
          {s.start_time.substring(0, 5)} WIB
        </span>
      ),
    },
    {
      header: 'Jam Pulang',
      accessorKey: 'end_time',
      sortable: true,
      cell: (s) => (
        <span className="font-mono font-bold text-rose-600">
          {s.end_time.substring(0, 5)} WIB
        </span>
      ),
    },
    {
      header: 'Tipe Shift',
      accessorKey: 'is_overnight',
      sortable: true,
      cell: (s) =>
        s.is_overnight ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <Moon size={11} /> Shift Night / Lintas Hari
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Sun size={11} /> Shift Normal Daring
          </span>
        ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (s) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            onClick={() => handleOpenModal(s)}
            title="Edit Shift Kerja"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            onClick={() => handleDelete(s)}
            title="Hapus Shift Kerja"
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
      key: 'is_overnight',
      label: 'Tipe Shift',
      options: [
        { label: 'Shift Normal (Reguler)', value: '0' },
        { label: 'Shift Lintas Hari (Overnight)', value: '1' },
      ],
    },
  ];

  const shiftList = Array.isArray(shifts?.data) ? shifts.data : [];

  return (
    <DashboardLayout>
      <Head title="Jadwal Shift Kerja" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Master Jam Shift Kerja HR
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengaturan jadwal jam masuk dan jam pulang operasional karyawan (Shift Pagi, Middle,
            Malam).
          </p>
        </div>
        <button
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Buat Shift Jam
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<WorkShiftItem>
        columns={columns}
        data={shiftList}
        meta={shifts}
        routeUrl="/work-shifts"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama jadwal shift kerja..."
        emptyIcon={<Clock size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada master shift kerja terdaftar"
        emptyDescription="Tambahkan jadwal shift kerja untuk mengatur jam masuk, jam pulang, dan aturan absensi karyawan."
        emptyActionLabel="Buat Shift Jam"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingShift ? 'Edit Shift Kerja' : 'Tambah Shift Kerja Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingShift ? 'Simpan Perubahan' : 'Simpan Shift'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Lokasi Cabang (Opsional)
          </label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Berlaku Semua Cabang (Global)</option>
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
            Nama Shift *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama jadwal shift operasional"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Jam Masuk *
            </label>
            <input
              type="time"
              value={data.start_time}
              onChange={(e) => setData('start_time', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.start_time && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.start_time}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Jam Pulang *
            </label>
            <input
              type="time"
              value={data.end_time}
              onChange={(e) => setData('end_time', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.end_time && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.end_time}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="ws_is_overnight"
            checked={data.is_overnight}
            onChange={(e) => setData('is_overnight', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4 focus:ring-indigo-500"
          />
          <label
            htmlFor="ws_is_overnight"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Shift Lintas Hari / Shift Malam (Overnight)
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}