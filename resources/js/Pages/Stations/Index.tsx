// resources/js/Pages/Stations/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Printer, Edit3, Trash2 } from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface StationItem {
  id: number;
  branch_id: number;
  name: string;
  printer_ip: string | null;
  is_active: boolean;
  branch?: { id: number; name: string; code: string };
}

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface Props {
  stations?: PaginationMeta & { data: StationItem[] };
  branches?: Branch[];
  filters?: Record<string, any>;
}

export default function StationsIndex({
  stations,
  branches = [],
  filters = {},
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<StationItem | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    branch_id: '',
    name: '',
    printer_ip: '',
    is_active: true,
  });

  const handleOpenModal = (station: StationItem | null = null) => {
    clearErrors();
    setEditingStation(station);
    if (station) {
      setData({
        branch_id: String(station.branch_id),
        name: station.name,
        printer_ip: station.printer_ip || '',
        is_active: Boolean(station.is_active),
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingStation) {
      put(`/stations/${editingStation.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/stations', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (station: StationItem) => {
    if (confirm(`Hapus station "${station.name}"?`)) {
      router.delete(`/stations/${station.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<StationItem>[] = [
    {
      header: 'Nama Station Dapur',
      accessorKey: 'name',
      sortable: true,
      cell: (s) => <span className="font-bold text-slate-900">{s.name}</span>,
    },
    {
      header: 'Cabang',
      cell: (s) => (
        <span className="font-semibold text-slate-800">
          {s.branch ? `[${s.branch.code}] ${s.branch.name}` : '-'}
        </span>
      ),
    },
    {
      header: 'IP Thermal Printer LAN',
      accessorKey: 'printer_ip',
      sortable: true,
      cell: (s) => (
        <span className="font-mono text-indigo-600 inline-flex items-center gap-1.5">
          <Printer size={13} className="text-slate-400 shrink-0" />
          {s.printer_ip || <span className="text-slate-400 font-sans">Tanpa Printer Direct</span>}
        </span>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      sortable: true,
      cell: (s) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
            s.is_active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {s.is_active ? 'Aktif' : 'Non-Aktif'}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (s, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(s)}
            title="Edit Station"
            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(s)}
            title="Hapus Station"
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
      key: 'branch_id',
      label: 'Cabang',
      options: branches.map((b) => ({
        label: `[${b.code}] ${b.name}`,
        value: String(b.id),
      })),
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

  const stationsList = Array.isArray(stations?.data) ? stations.data : [];

  return (
    <DashboardLayout>
      <Head title="Station Dapur" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Station Dapur & Thermal Printer
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Routing order cetak tiket otomatis per divisi dapur (Bar, Hot Kitchen, Cold Kitchen).
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Tambah Station
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<StationItem>
        columns={columns}
        data={stationsList}
        meta={stations}
        routeUrl="/stations"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan nama station atau IP printer..."
        emptyIcon={<Printer size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada station dapur terdaftar"
        emptyDescription="Tambahkan divisi dapur dan IP thermal printer untuk routing cetak order otomatis dari POS & KDS."
        emptyActionLabel="Tambah Station"
        onEmptyAction={() => handleOpenModal(null)}
      />

      {/* Modal Form CRUD */}
      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingStation ? 'Edit Station Dapur' : 'Tambah Station Dapur Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel={editingStation ? 'Simpan Perubahan' : 'Simpan Station'}
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={data.branch_id}
            onChange={(e) => setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-medium"
          >
            <option value="">Pilih cabang lokasi station dapur</option>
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
            Nama Station Dapur *
          </label>
          <input
            type="text"
            value={data.name}
            onChange={(e) => setData('name', e.target.value)}
            placeholder="Masukkan nama divisi dapur atau bar"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.name && <p className="text-[11px] text-rose-600 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            IP Address Thermal Printer LAN (Opsional)
          </label>
          <input
            type="text"
            value={data.printer_ip}
            onChange={(e) => setData('printer_ip', e.target.value)}
            placeholder="Masukkan IP lokal printer jaringan"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {errors.printer_ip && (
            <p className="text-[11px] text-rose-600 mt-1">{errors.printer_ip}</p>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id="st_is_active"
            checked={data.is_active}
            onChange={(e) => setData('is_active', e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 h-4 w-4"
          />
          <label
            htmlFor="st_is_active"
            className="text-xs font-medium text-slate-700 cursor-pointer select-none"
          >
            Status Station Aktif
          </label>
        </div>
      </FormModal>
    </DashboardLayout>
  );
}