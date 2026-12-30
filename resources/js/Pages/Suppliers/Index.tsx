// resources/js/Pages/Suppliers/Index.tsx
import React, { useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import { Plus, Edit3, Trash2, Truck, Phone, Mail, Clock } from 'lucide-react';
import DataTable, { ColumnDef, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Supplier {
  id: number;
  code: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  lead_time_days: number;
}

interface Props {
  suppliers?: PaginationMeta & { data: Supplier[] };
  filters?: Record<string, any>;
}

export default function SuppliersIndex({ suppliers, filters = {} }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);

  const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
    code: '',
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    lead_time_days: 1,
  });

  const handleOpenModal = (sup: Supplier | null = null) => {
    clearErrors();
    setEditingSupplier(sup);
    if (sup) {
      setData({
        code: sup.code,
        name: sup.name,
        contact_person: sup.contact_person || '',
        phone: sup.phone || '',
        email: sup.email || '',
        address: sup.address || '',
        lead_time_days: sup.lead_time_days,
      });
    } else {
      reset();
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingSupplier) {
      put(`/suppliers/${editingSupplier.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    } else {
      post('/suppliers', {
        preserveScroll: true,
        onSuccess: () => {
          setIsModalOpen(false);
          reset();
        },
      });
    }
  };

  const handleDelete = (sup: Supplier) => {
    if (confirm(`Apakah Anda yakin ingin menghapus supplier "${sup.name}"?`)) {
      router.delete(`/suppliers/${sup.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<Supplier>[] = [
    {
      header: 'Kode',
      accessorKey: 'code',
      sortable: true,
      cell: (sup) => <span className="font-mono font-semibold text-indigo-600">{sup.code}</span>,
    },
    {
      header: 'Nama Supplier',
      accessorKey: 'name',
      sortable: true,
      cell: (sup) => <span className="font-semibold text-slate-900">{sup.name}</span>,
    },
    {
      header: 'Kontak Person',
      accessorKey: 'contact_person',
      sortable: true,
      cell: (sup) => <span className="text-slate-600">{sup.contact_person || '-'}</span>,
    },
    {
      header: 'Telepon / Email',
      cell: (sup) => (
        <div className="space-y-0.5">
          {sup.phone && (
            <div className="flex items-center gap-1.5 text-slate-600">
              <Phone size={12} className="text-slate-400 shrink-0" />
              <span>{sup.phone}</span>
            </div>
          )}
          {sup.email && (
            <div className="flex items-center gap-1.5 text-slate-500">
              <Mail size={12} className="text-slate-400 shrink-0" />
              <span>{sup.email}</span>
            </div>
          )}
          {!sup.phone && !sup.email && <span className="text-slate-400">-</span>}
        </div>
      ),
    },
    {
      header: 'Lead Time',
      accessorKey: 'lead_time_days',
      sortable: true,
      cell: (sup) => (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
          <Clock size={11} className="text-slate-500" />
          {sup.lead_time_days} Hari
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (sup, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-edit' : undefined}
            onClick={() => handleOpenModal(sup)}
            className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Edit"
          >
            <Edit3 size={15} />
          </button>
          <button
            data-tour={idx === 0 ? 'btn-delete' : undefined}
            onClick={() => handleDelete(sup)}
            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Hapus"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const listSuppliers = Array.isArray(suppliers?.data) ? suppliers.data : [];

  return (
    <DashboardLayout>
      <Head title="Master Supplier" />

      <div data-tour="page-header" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Master Supplier</h1>
          <p className="text-xs text-slate-500 mt-1">
            Daftar penyedia bahan baku dan estimasi durasi pengiriman (Lead Time).
          </p>
        </div>
        <button
          data-tour="btn-add"
          onClick={() => handleOpenModal(null)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-colors shadow-sm shadow-indigo-200"
        >
          <Plus size={16} />
          Tambah Supplier
        </button>
      </div>

      <DataTable<Supplier>
        columns={columns}
        data={listSuppliers}
        meta={suppliers}
        routeUrl="/suppliers"
        filters={filters}
        searchPlaceholder="Cari berdasarkan kode, nama supplier, atau kontak..."
        emptyIcon={<Truck size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada data supplier terdaftar"
        emptyDescription="Tambahkan penyedia bahan baku beserta kontak dan estimasi waktu pengiriman untuk keperluan pembelian."
        emptyActionLabel="Tambah Supplier"
        onEmptyAction={() => handleOpenModal(null)}
      />

      <FormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingSupplier ? 'Edit Supplier' : 'Tambah Supplier Baru'}
        onSubmit={handleSubmit}
        processing={processing}
        submitLabel="Simpan Supplier"
        maxWidth="lg"
      >
        <div className={editingSupplier ? 'grid grid-cols-2 gap-4' : ''}>
          {editingSupplier && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Supplier *</label>
              <input
                type="text"
                value={data.code}
                disabled
                className="w-full px-3 py-2 text-xs bg-slate-100 border border-slate-200 text-slate-500 rounded-lg font-mono uppercase cursor-not-allowed"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Perusahaan / Supplier *
            </label>
            <input
              type="text"
              value={data.name}
              onChange={(e) => setData('name', e.target.value)}
              placeholder="Masukkan nama resmi perusahaan atau pemasok"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.name && <p className="text-[10px] text-rose-500 mt-1">{errors.name}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Person</label>
            <input
              type="text"
              value={data.contact_person}
              onChange={(e) => setData('contact_person', e.target.value)}
              placeholder="Masukkan nama narahubung atau sales"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon / WA</label>
            <input
              type="text"
              value={data.phone}
              onChange={(e) => setData('phone', e.target.value)}
              placeholder="Masukkan nomor telepon atau WhatsApp aktif"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={data.email}
              onChange={(e) => setData('email', e.target.value)}
              placeholder="Masukkan alamat email korespondensi"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {errors.email && <p className="text-[10px] text-rose-500 mt-1">{errors.email}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Lead Time (Hari) *</label>
            <input
              type="number"
              min="0"
              value={data.lead_time_days}
              onChange={(e) => setData('lead_time_days', parseInt(e.target.value) || 0)}
              placeholder="Masukkan estimasi hari pengiriman"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
            />
            {errors.lead_time_days && (
              <p className="text-[10px] text-rose-500 mt-1">{errors.lead_time_days}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap</label>
          <textarea
            rows={2}
            value={data.address}
            onChange={(e) => setData('address', e.target.value)}
            placeholder="Masukkan alamat lengkap kantor atau gudang pemasok"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
        </div>
      </FormModal>
    </DashboardLayout>
  );
}