// resources/js/Pages/TransferOrders/Index.tsx
import React, { useState, useMemo } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Plus,
  X,
  ArrowRight,
  Send,
  Trash2,
  Eye,
  Pencil,
  PackageCheck,
  Ban,
  FileText,
  ArrowRightLeft,
} from 'lucide-react';
import DataTable, { ColumnDef, FilterConfig, PaginationMeta } from '@/Components/UI/DataTable';
import FormModal from '@/Components/UI/FormModal';

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface StorageLocation {
  id: number;
  branch_id: number;
  name: string;
}

interface Unit {
  id: number;
  name: string;
  symbol: string;
}

interface Item {
  id: number;
  name: string;
  sku: string;
  primary_unit?: Unit;
}

type TOStatus = 'DRAFT' | 'REQUESTED' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';

interface TOItem {
  id?: number;
  item_id: number;
  qty_requested: number;
  qty_shipped: number;
  qty_received: number;
  unit_id: number;
  item?: Item;
  unit?: Unit;
}

interface TransferOrder {
  id: number;
  transfer_number: string;
  from_branch_id: number;
  to_branch_id: number;
  status: TOStatus;
  shipped_at: string | null;
  received_at: string | null;
  from_branch?: Branch;
  to_branch?: Branch;
  requester?: { id: number; name: string };
  shipper?: { id: number; name: string };
  receiver?: { id: number; name: string };
  items?: TOItem[];
}

interface Props {
  transferOrders?: PaginationMeta & { data: TransferOrder[] };
  branches?: Branch[];
  storageLocations?: StorageLocation[];
  items?: Item[];
  units?: Unit[];
  filters?: Record<string, any>;
}

const STATUS_BADGE: Record<TOStatus, string> = {
  DRAFT: 'bg-amber-50 text-amber-700 border-amber-200',
  REQUESTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  IN_TRANSIT: 'bg-sky-50 text-sky-700 border-sky-200',
  RECEIVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
};

const formatDateTime = (val?: string | null) => {
  if (!val) return '-';
  return val.replace('T', ' ').slice(0, 16);
};

export default function TransferOrdersIndex({
  transferOrders,
  branches = [],
  storageLocations = [],
  items = [],
  units = [],
  filters = {},
}: Props) {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingTO, setEditingTO] = useState<TransferOrder | null>(null);
  const [receivingTO, setReceivingTO] = useState<TransferOrder | null>(null);
  const [viewingTO, setViewingTO] = useState<TransferOrder | null>(null);

  const generateTRFNumber = () => {
    const yymmdd = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const rand = Math.floor(100 + Math.random() * 900);
    return `TRF-${yymmdd}-${rand}`;
  };

  const createForm = useForm({
    from_branch_id: '',
    to_branch_id: '',
    transfer_number: generateTRFNumber(),
    status: 'DRAFT' as 'DRAFT' | 'REQUESTED',
    items: [{ item_id: '', qty_requested: 1, unit_id: '' }],
  });

  const receiveForm = useForm({
    storage_location_id: '',
    items: [] as {
      id: number;
      item_name: string;
      item_sku: string;
      unit_symbol: string;
      qty_shipped: number;
      qty_received: number | string;
    }[],
  });

  const destinationLocations = useMemo(() => {
    if (!receivingTO) return [];
    const filtered = storageLocations.filter((s) => s.branch_id === receivingTO.to_branch_id);
    return filtered.length > 0 ? filtered : storageLocations;
  }, [receivingTO, storageLocations]);

  const openCreateModal = () => {
    setEditingTO(null);
    createForm.clearErrors();
    createForm.setData({
      from_branch_id: '',
      to_branch_id: '',
      transfer_number: generateTRFNumber(),
      status: 'DRAFT',
      items: [{ item_id: '', qty_requested: 1, unit_id: '' }],
    });
    setIsCreateModalOpen(true);
  };

  const openEditModal = (to: TransferOrder) => {
    setEditingTO(to);
    createForm.clearErrors();
    createForm.setData({
      from_branch_id: String(to.from_branch_id),
      to_branch_id: String(to.to_branch_id),
      transfer_number: to.transfer_number,
      status: to.status === 'REQUESTED' ? 'REQUESTED' : 'DRAFT',
      items:
        to.items && to.items.length > 0
          ? to.items.map((i) => ({
              item_id: String(i.item_id),
              qty_requested: Number(i.qty_requested),
              unit_id: String(i.unit_id),
            }))
          : [{ item_id: '', qty_requested: 1, unit_id: '' }],
    });
    setIsCreateModalOpen(true);
  };

  const openReceiveModal = (to: TransferOrder) => {
    receiveForm.clearErrors();
    const branchLocs = storageLocations.filter((s) => s.branch_id === to.to_branch_id);
    const defaultLoc = (branchLocs[0] || storageLocations[0])?.id || '';

    receiveForm.setData({
      storage_location_id: String(defaultLoc),
      items: (to.items || []).map((i) => ({
        id: i.id!,
        item_name: i.item?.name || 'Item',
        item_sku: i.item?.sku || '-',
        unit_symbol: i.unit?.symbol || '',
        qty_shipped: Number(i.qty_shipped || i.qty_requested),
        qty_received: Number(i.qty_shipped || i.qty_requested),
      })),
    });
    setReceivingTO(to);
  };

  const handleAddItemRow = () => {
    createForm.setData('items', [
      ...createForm.data.items,
      { item_id: '', qty_requested: 1, unit_id: '' },
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    if (createForm.data.items.length === 1) return;
    const updated = [...createForm.data.items];
    updated.splice(index, 1);
    createForm.setData('items', updated);
  };

  const handleItemChange = (index: number, field: string, value: string | number) => {
    const updated = [...createForm.data.items];
    updated[index] = { ...updated[index], [field]: value };

    if (field === 'item_id') {
      const selectedItem = items.find((i) => i.id === Number(value));
      if (selectedItem?.primary_unit) {
        updated[index].unit_id = String(selectedItem.primary_unit.id);
      }
    }

    createForm.setData('items', updated);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingTO) {
      createForm.put(`/transfer-orders/${editingTO.id}`, {
        preserveScroll: true,
        onSuccess: () => {
          setIsCreateModalOpen(false);
          setEditingTO(null);
          createForm.reset();
        },
      });
    } else {
      createForm.post('/transfer-orders', {
        preserveScroll: true,
        onSuccess: () => {
          setIsCreateModalOpen(false);
          createForm.reset();
        },
      });
    }
  };

  const handleShip = (to: TransferOrder) => {
    if (
      confirm(
        `Kirim Transfer Order ${to.transfer_number}? Stok cabang asal (${to.from_branch?.name}) akan dipotong FEFO.`
      )
    ) {
      router.patch(
        `/transfer-orders/${to.id}/ship`,
        {},
        {
          preserveScroll: true,
          onSuccess: () => setViewingTO(null),
        }
      );
    }
  };

  const handleReceiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingTO) return;
    receiveForm.patch(`/transfer-orders/${receivingTO.id}/receive`, {
      preserveScroll: true,
      onSuccess: () => {
        setReceivingTO(null);
        receiveForm.reset();
      },
    });
  };

  const handleCancel = (to: TransferOrder) => {
    if (confirm(`Batalkan Transfer Order ${to.transfer_number}?`)) {
      router.patch(`/transfer-orders/${to.id}/cancel`, {}, { preserveScroll: true });
    }
  };

  const handleDelete = (to: TransferOrder) => {
    if (confirm(`Hapus permanen Transfer Order ${to.transfer_number}?`)) {
      router.delete(`/transfer-orders/${to.id}`, { preserveScroll: true });
    }
  };

  const columns: ColumnDef<TransferOrder>[] = [
    {
      header: 'No. Transfer',
      accessorKey: 'transfer_number',
      sortable: true,
      cell: (to) => (
        <div className="font-mono font-bold text-indigo-600">
          <button onClick={() => setViewingTO(to)} className="hover:underline text-left">
            {to.transfer_number}
          </button>
          <div className="text-[10px] font-sans font-normal text-slate-400">
            {to.items?.length || 0} item
          </div>
        </div>
      ),
    },
    {
      header: 'Rute Mutasi (Asal → Tujuan)',
      cell: (to) => (
        <div className="inline-flex items-center gap-2 font-semibold text-slate-800">
          <span>{to.from_branch?.name || '-'}</span>
          <ArrowRight size={13} className="text-slate-400 shrink-0" />
          <span className="text-indigo-700">{to.to_branch?.name || '-'}</span>
        </div>
      ),
    },
    {
      header: 'Waktu Kirim / Terima',
      accessorKey: 'shipped_at',
      sortable: true,
      cell: (to) => (
        <div className="text-[11px] text-slate-500">
          <div>Kirim: {formatDateTime(to.shipped_at)}</div>
          <div>Terima: {formatDateTime(to.received_at)}</div>
        </div>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'status',
      sortable: true,
      cell: (to) => (
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${STATUS_BADGE[to.status]}`}
        >
          {to.status}
        </span>
      ),
    },
    {
      header: 'Aksi',
      align: 'right',
      cell: (to, idx) => (
        <div data-tour={idx === 0 ? 'row-actions' : undefined} className="inline-flex items-center justify-end gap-1">
          <button
            data-tour={idx === 0 ? 'btn-view' : undefined}
            onClick={() => setViewingTO(to)}
            title="Detail Transfer"
            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
          >
            <Eye size={14} />
          </button>

          {['DRAFT', 'REQUESTED'].includes(to.status) && (
            <>
              <button
                data-tour={idx === 0 ? 'btn-edit' : undefined}
                onClick={() => openEditModal(to)}
                title="Edit TO"
                className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors"
              >
                <Pencil size={14} />
              </button>
              <button
                data-tour={idx === 0 ? 'btn-approve' : undefined}
                onClick={() => handleShip(to)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded text-[11px] font-semibold transition-colors"
              >
                <Send size={11} /> Kirim
              </button>
              <button
                data-tour={idx === 0 ? 'btn-delete' : undefined}
                onClick={() => handleCancel(to)}
                title="Batalkan TO"
                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
              >
                <Ban size={14} />
              </button>
            </>
          )}

          {to.status === 'IN_TRANSIT' && (
            <button
              data-tour={idx === 0 ? 'btn-approve' : undefined}
              onClick={() => openReceiveModal(to)}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded text-[11px] font-semibold transition-colors"
            >
              <PackageCheck size={12} /> Terima Stok
            </button>
          )}

          {['DRAFT', 'CANCELLED'].includes(to.status) && (
            <button
              data-tour={idx === 0 ? 'btn-delete' : undefined}
              onClick={() => handleDelete(to)}
              title="Hapus TO"
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      ),
    },
  ];

  const filterConfigs: FilterConfig[] = [
    {
      key: 'status',
      label: 'Status Transfer',
      options: [
        { label: 'DRAFT', value: 'DRAFT' },
        { label: 'REQUESTED', value: 'REQUESTED' },
        { label: 'IN_TRANSIT', value: 'IN_TRANSIT' },
        { label: 'RECEIVED', value: 'RECEIVED' },
        { label: 'CANCELLED', value: 'CANCELLED' },
      ],
    },
    {
      key: 'from_branch_id',
      label: 'Cabang Asal',
      options: branches.map((b) => ({
        label: `[${b.code}] ${b.name}`,
        value: String(b.id),
      })),
    },
    {
      key: 'to_branch_id',
      label: 'Cabang Tujuan',
      options: branches.map((b) => ({
        label: `[${b.code}] ${b.name}`,
        value: String(b.id),
      })),
    },
  ];

  const listTO = Array.isArray(transferOrders?.data) ? transferOrders.data : [];

  return (
    <DashboardLayout>
      <Head title="Transfer Order Antar-Cabang" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Transfer Order Antar-Cabang
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pengiriman dan penerimaan mutasi stok bahan baku antar cabang / Central Kitchen.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg shadow-sm shadow-indigo-200 transition-colors"
        >
          <Plus size={16} /> Buat Transfer Order
        </button>
      </div>

      {/* Global DataTable */}
      <DataTable<TransferOrder>
        columns={columns}
        data={listTO}
        meta={transferOrders}
        routeUrl="/transfer-orders"
        filters={filters}
        filterConfigs={filterConfigs}
        searchPlaceholder="Cari berdasarkan No. Transfer atau nama cabang..."
        emptyIcon={<ArrowRightLeft size={24} className="text-indigo-500" />}
        emptyTitle="Belum ada riwayat Transfer Order"
        emptyDescription="Buat dokumen Transfer Order untuk mencatat pengiriman atau permintaan stok antar cabang."
        emptyActionLabel="Buat Transfer Order"
        onEmptyAction={openCreateModal}
      />

      {/* Modal Create / Edit TO */}
      <FormModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title={
          editingTO
            ? `Edit Transfer Order — ${editingTO.transfer_number}`
            : 'Buat Transfer Order Antar-Cabang'
        }
        onSubmit={handleCreateSubmit}
        processing={createForm.processing}
        submitLabel={editingTO ? 'Simpan Perubahan' : 'Simpan Transfer Order'}
        maxWidth="xl"
      >
        {(createForm.errors as Record<string, string>).message && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {(createForm.errors as Record<string, string>).message}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Cabang Asal (Pengirim) *
            </label>
            <select
              value={createForm.data.from_branch_id}
              onChange={(e) => createForm.setData('from_branch_id', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Pilih cabang pengirim stok</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.code}] {b.name}
                </option>
              ))}
            </select>
            {createForm.errors.from_branch_id && (
              <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.from_branch_id}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Cabang Tujuan (Penerima) *
            </label>
            <select
              value={createForm.data.to_branch_id}
              onChange={(e) => createForm.setData('to_branch_id', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Pilih cabang penerima stok</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.code}] {b.name}
                </option>
              ))}
            </select>
            {createForm.errors.to_branch_id && (
              <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.to_branch_id}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">No. Transfer *</label>
            <input
              type="text"
              value={createForm.data.transfer_number}
              onChange={(e) => createForm.setData('transfer_number', e.target.value.toUpperCase())}
              placeholder="Masukkan nomor dokumen mutasi transfer"
              className="w-full px-3 py-2 text-xs font-mono uppercase bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {createForm.errors.transfer_number && (
              <p className="text-[11px] text-rose-600 mt-1">
                {createForm.errors.transfer_number}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Status Awal</label>
            <select
              value={createForm.data.status}
              onChange={(e) =>
                createForm.setData('status', e.target.value as 'DRAFT' | 'REQUESTED')
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="DRAFT">DRAFT (Konsep)</option>
              <option value="REQUESTED">REQUESTED (Permintaan Cabang)</option>
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-slate-800">
              Item Bahan yang Ditransfer *
            </label>
            <button
              type="button"
              onClick={handleAddItemRow}
              className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
            >
              + Tambah Item
            </button>
          </div>

          <div className="space-y-2">
            {createForm.data.items.map((row, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200"
              >
                <select
                  value={row.item_id}
                  onChange={(e) => handleItemChange(idx, 'item_id', e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Pilih SKU barang yang dipindahkan</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      [{i.sku}] {i.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Jumlah"
                  value={row.qty_requested}
                  onChange={(e) => handleItemChange(idx, 'qty_requested', e.target.value)}
                  className="w-24 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono text-right focus:outline-none focus:border-indigo-500"
                />
                <select
                  value={row.unit_id}
                  onChange={(e) => handleItemChange(idx, 'unit_id', e.target.value)}
                  className="w-28 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Pilih satuan</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.symbol}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleRemoveItemRow(idx)}
                  disabled={createForm.data.items.length === 1}
                  className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 transition-colors"
                  title="Hapus baris"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          {createForm.errors.items && (
            <p className="text-[11px] text-rose-600 mt-1">{createForm.errors.items}</p>
          )}
        </div>
      </FormModal>

      {/* Modal Receive TO (Cabang Tujuan) */}
      <FormModal
        isOpen={Boolean(receivingTO)}
        onClose={() => setReceivingTO(null)}
        title={
          receivingTO
            ? `Terima Mutasi Stok — ${receivingTO.transfer_number}`
            : 'Terima Mutasi Stok'
        }
        onSubmit={handleReceiveSubmit}
        processing={receiveForm.processing}
        submitLabel="Konfirmasi Terima Stok"
        maxWidth="xl"
      >
        {receivingTO && (
          <>
            <div className="bg-indigo-50/70 border border-indigo-100 rounded-lg px-3.5 py-2 text-xs text-slate-700">
              Mutasi dari <span className="font-bold">{receivingTO.from_branch?.name}</span> menuju{' '}
              <span className="font-bold text-indigo-700">{receivingTO.to_branch?.name}</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lokasi Penyimpanan di {receivingTO.to_branch?.name} *
              </label>
              <select
                value={receiveForm.data.storage_location_id}
                onChange={(e) => receiveForm.setData('storage_location_id', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
              >
                <option value="">Pilih area penyimpanan cabang tujuan</option>
                {destinationLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
              {receiveForm.errors.storage_location_id && (
                <p className="text-[11px] text-rose-600 mt-1">
                  {receiveForm.errors.storage_location_id}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                Konfirmasi Kuantitas Diterima
              </label>
              {receiveForm.data.items.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                        [{item.item_sku}]
                      </span>
                      {item.item_name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Dikirim:{' '}
                      <strong className="font-mono">
                        {item.qty_shipped} {item.unit_symbol}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Jumlah diterima"
                      value={item.qty_received}
                      onChange={(e) => {
                        const updated = [...receiveForm.data.items];
                        updated[idx].qty_received = e.target.value;
                        receiveForm.setData('items', updated);
                      }}
                      className="w-24 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono text-right focus:outline-none focus:border-indigo-500"
                    />
                    <span className="text-xs font-medium text-slate-500 w-10">
                      {item.unit_symbol}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </FormModal>

      {/* Modal Detail TO */}
      {viewingTO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <FileText size={16} className="text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900 font-mono">
                  {viewingTO.transfer_number}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${STATUS_BADGE[viewingTO.status]}`}
                >
                  {viewingTO.status}
                </span>
              </div>
              <button
                onClick={() => setViewingTO(null)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs flex-1">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Cabang Asal (Pengirim)
                  </div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {viewingTO.from_branch?.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Dikirim: {formatDateTime(viewingTO.shipped_at)} (
                    {viewingTO.shipper?.name || '-'})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Cabang Tujuan (Penerima)
                  </div>
                  <div className="font-semibold text-indigo-700 mt-0.5">
                    {viewingTO.to_branch?.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Diterima: {formatDateTime(viewingTO.received_at)} (
                    {viewingTO.receiver?.name || '-'})
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="py-2.5 px-3">SKU / Item</th>
                      <th className="py-2.5 px-3 text-right">Diminta</th>
                      <th className="py-2.5 px-3 text-right">Dikirim</th>
                      <th className="py-2.5 px-3 text-right">Diterima</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingTO.items?.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                            [{item.item?.sku}]
                          </span>
                          <span className="font-medium text-slate-800">{item.item?.name}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {Number(item.qty_requested)} {item.unit?.symbol}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-sky-700">
                          {Number(item.qty_shipped)} {item.unit?.symbol}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700">
                          {Number(item.qty_received)} {item.unit?.symbol}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/50 flex justify-between items-center shrink-0">
              <div className="text-[11px] text-slate-400">
                Dibuat oleh:{' '}
                <span className="font-medium text-slate-600">
                  {viewingTO.requester?.name || 'System'}
                </span>
              </div>
              <div className="flex gap-2">
                {['DRAFT', 'REQUESTED'].includes(viewingTO.status) && (
                  <button
                    onClick={() => handleShip(viewingTO)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-medium transition-colors"
                  >
                    <Send size={13} /> Kirim Stok (IN_TRANSIT)
                  </button>
                )}
                {viewingTO.status === 'IN_TRANSIT' && (
                  <button
                    onClick={() => {
                      const target = viewingTO;
                      setViewingTO(null);
                      openReceiveModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors"
                  >
                    <PackageCheck size={13} /> Terima Stok
                  </button>
                )}
                <button
                  onClick={() => setViewingTO(null)}
                  className="px-4 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}