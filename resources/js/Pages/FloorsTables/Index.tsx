import React, { useEffect, useRef, useState } from 'react';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Head, router, useForm } from '@inertiajs/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  ExternalLink,
  Filter,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  MapPin,
  Move,
  Plus,
  Printer,
  QrCode,
  RectangleHorizontal,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import FormModal from '@/Components/UI/FormModal';

type TableShape = 'ROUNDED' | 'CIRCLE' | 'RECTANGLE';

interface TableItem {
  id: number;
  number: string;
  barcode_code: string | null;
  qr_order_url: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING';
  pos_x: number | null;
  pos_y: number | null;
  shape?: TableShape;
}

interface FloorItem {
  id: number;
  name: string;
  branch_id: number;
  layout_image: string | null;
  layout_image_url: string | null;
  branch?: { id: number; name: string; code: string };
  tables?: TableItem[];
}

interface Branch {
  id: number;
  name: string;
  code: string;
}

interface Props {
  floors?: FloorItem[] | { data: FloorItem[]; total: number };
  branches?: Branch[];
  filters?: { branch_id?: string };
}

interface DraftTableLayout {
  pos_x: number;
  pos_y: number;
  shape: TableShape;
}

const TABLE_STATUS_STYLE: Record<
  TableItem['status'],
  { card: string; pin: string }
> = {
  AVAILABLE: {
    card: 'bg-emerald-50/60 border-emerald-200 text-emerald-950',
    pin: 'bg-emerald-600 border-white text-white shadow-emerald-950/30',
  },
  OCCUPIED: {
    card: 'bg-rose-50/60 border-rose-200 text-rose-950',
    pin: 'bg-rose-600 border-white text-white shadow-rose-950/30',
  },
  RESERVED: {
    card: 'bg-amber-50/60 border-amber-200 text-amber-950',
    pin: 'bg-amber-500 border-white text-slate-950 shadow-amber-950/30',
  },
  CLEANING: {
    card: 'bg-sky-50/60 border-sky-200 text-sky-950',
    pin: 'bg-sky-600 border-white text-white shadow-sky-950/30',
  },
};

function getAutoCoords(index: number): { x: number; y: number } {
  const col = index % 5;
  const row = Math.floor(index / 5);
  return {
    x: Number(Math.min(90, 15 + col * 17).toFixed(2)),
    y: Number(Math.min(88, 20 + row * 18).toFixed(2)),
  };
}

export default function FloorsTablesIndex({
  floors = [],
  branches = [],
  filters = {},
}: Props) {
  const floorsList: FloorItem[] = Array.isArray(floors)
    ? floors
    : Array.isArray((floors as any)?.data)
      ? (floors as any).data
      : [];

  const [selectedBranchFilter, setSelectedBranchFilter] = useState(filters.branch_id || '');

  const [expandedFloorIds, setExpandedFloorIds] = useState<number[]>(() =>
    floorsList.map((f) => f.id)
  );

  useEffect(() => {
    setExpandedFloorIds((prev) => {
      const allIds = floorsList.map((f) => f.id);
      if (prev.length === 0 && allIds.length > 0) return allIds;
      const merged = new Set([...prev, ...allIds]);
      return Array.from(merged);
    });
  }, [floorsList.length]);

  const toggleFloorAccordion = (floorId: number) => {
    setExpandedFloorIds((prev) =>
      prev.includes(floorId) ? prev.filter((id) => id !== floorId) : [...prev, floorId]
    );
  };

  const [isFloorModalOpen, setIsFloorModalOpen] = useState(false);
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);

  const [barcodeModal, setBarcodeModal] = useState<{
    table: TableItem;
    floorName: string;
    branchName: string;
  } | null>(null);
  const [bulkBarcodeFloor, setBulkBarcodeFloor] = useState<FloorItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // State Visual Floor Plan Editor
  const [editingFloorId, setEditingFloorId] = useState<number | null>(null);
  const [draftPositions, setDraftPositions] = useState<Record<number, DraftTableLayout>>({});
  const [selectedPinId, setSelectedPinId] = useState<number | null>(null);
  const [draggingTableId, setDraggingTableId] = useState<number | null>(null);
  const [savingLayout, setSavingLayout] = useState(false);

  // Ref langsung ke wrapper gambar denah (ukuran persis mengikuti dimensi gambar)
  const imageStageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const layoutFileRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const floorForm = useForm<{
    branch_id: string;
    name: string;
    layout_image: File | null;
  }>({
    branch_id: '',
    name: '',
    layout_image: null,
  });

  const tableForm = useForm({
    floor_id: '',
    number: '',
    barcode_code: '',
    capacity: 2 as number | string,
  });

  const enterLayoutEditMode = (floor: FloorItem) => {
    if (!expandedFloorIds.includes(floor.id)) {
      setExpandedFloorIds((prev) => [...prev, floor.id]);
    }
    const initialDraft: Record<number, DraftTableLayout> = {};
    (floor.tables || []).forEach((t, idx) => {
      const auto = getAutoCoords(idx);
      initialDraft[t.id] = {
        pos_x: t.pos_x !== null && t.pos_x !== undefined ? Number(t.pos_x) : auto.x,
        pos_y: t.pos_y !== null && t.pos_y !== undefined ? Number(t.pos_y) : auto.y,
        shape: t.shape || 'ROUNDED',
      };
    });
    setDraftPositions(initialDraft);
    setEditingFloorId(floor.id);
    setSelectedPinId(floor.tables?.[0]?.id ?? null);
  };

  const exitLayoutEditMode = () => {
    setEditingFloorId(null);
    setDraftPositions({});
    setSelectedPinId(null);
    setDraggingTableId(null);
  };

  const handleAutoArrangeGrid = (floor: FloorItem) => {
    const nextDraft: Record<number, DraftTableLayout> = {};
    (floor.tables || []).forEach((t, idx) => {
      const auto = getAutoCoords(idx);
      nextDraft[t.id] = {
        pos_x: auto.x,
        pos_y: auto.y,
        shape: draftPositions[t.id]?.shape || t.shape || 'ROUNDED',
      };
    });
    setDraftPositions(nextDraft);
  };

  // Hitung koordinat persentase presisi mengacu langsung pada bounding box gambar denah
  const computePercentCoords = (
    clientX: number,
    clientY: number,
    floorId: number
  ): { x: number; y: number } | null => {
    const stageEl = imageStageRefs.current[floorId];
    if (!stageEl) return null;

    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;

    // Kunci di dalam area gambar denah (2% - 98%) agar pin tidak pernah keluar gambar
    return {
      x: Number(Math.min(98, Math.max(2, rawX)).toFixed(3)),
      y: Number(Math.min(98, Math.max(2, rawY)).toFixed(3)),
    };
  };

  const handlePointerMoveOnStage = (
    e: React.PointerEvent<HTMLDivElement>,
    floorId: number
  ) => {
    if (editingFloorId !== floorId || draggingTableId === null) return;
    const coords = computePercentCoords(e.clientX, e.clientY, floorId);
    if (!coords) return;

    setDraftPositions((prev) => ({
      ...prev,
      [draggingTableId]: {
        pos_x: coords.x,
        pos_y: coords.y,
        shape: prev[draggingTableId]?.shape || 'ROUNDED',
      },
    }));
  };

  const handlePointerUpOnStage = () => {
    if (draggingTableId !== null) {
      setDraggingTableId(null);
    }
  };

  const handleStageBackgroundClick = (
    e: React.MouseEvent<HTMLDivElement>,
    floorId: number
  ) => {
    if (editingFloorId !== floorId || selectedPinId === null) return;
    const coords = computePercentCoords(e.clientX, e.clientY, floorId);
    if (!coords) return;

    setDraftPositions((prev) => ({
      ...prev,
      [selectedPinId]: {
        pos_x: coords.x,
        pos_y: coords.y,
        shape: prev[selectedPinId]?.shape || 'ROUNDED',
      },
    }));
  };

  const handleChangePinShape = (tableId: number, shape: TableShape) => {
    setDraftPositions((prev) => ({
      ...prev,
      [tableId]: {
        pos_x: prev[tableId]?.pos_x ?? 50,
        pos_y: prev[tableId]?.pos_y ?? 50,
        shape,
      },
    }));
  };

  const handleSaveFloorPositions = (floor: FloorItem) => {
    const payload = (floor.tables || []).map((t, idx) => {
      const auto = getAutoCoords(idx);
      const draft = draftPositions[t.id];
      return {
        id: t.id,
        pos_x: draft ? draft.pos_x : t.pos_x ?? auto.x,
        pos_y: draft ? draft.pos_y : t.pos_y ?? auto.y,
        shape: draft ? draft.shape : t.shape || 'ROUNDED',
      };
    });

    setSavingLayout(true);
    router.post(
      `/floors/${floor.id}/table-positions`,
      { positions: payload },
      {
        preserveScroll: true,
        onSuccess: () => {
          exitLayoutEditMode();
        },
        onFinish: () => {
          setSavingLayout(false);
        },
      }
    );
  };

  const openFloorModal = () => {
    floorForm.clearErrors();
    floorForm.setData({
      branch_id: selectedBranchFilter || '',
      name: '',
      layout_image: null,
    });
    setIsFloorModalOpen(true);
  };

  const openTableModal = (defaultFloorId?: number) => {
    tableForm.clearErrors();
    tableForm.setData({
      floor_id: defaultFloorId
        ? String(defaultFloorId)
        : floorsList.length === 1
          ? String(floorsList[0].id)
          : '',
      number: '',
      barcode_code: '',
      capacity: 2,
    });
    setIsTableModalOpen(true);
  };

  const handleBranchFilterChange = (branchId: string) => {
    setSelectedBranchFilter(branchId);
    const query: Record<string, string> = {};
    if (branchId) query.branch_id = branchId;
    router.get('/floors-tables', query, {
      preserveState: true,
      preserveScroll: true,
      replace: true,
    });
  };

  const handleFloorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    floorForm.post('/floors', {
      forceFormData: true,
      preserveScroll: true,
      onSuccess: () => {
        setIsFloorModalOpen(false);
        floorForm.reset();
      },
    });
  };

  const handleUploadFloorLayout = (floorId: number, file?: File) => {
    if (!file) return;
    router.post(
      `/floors/${floorId}/layout`,
      { layout_image: file },
      {
        forceFormData: true,
        preserveScroll: true,
        onSuccess: () => {
          if (!expandedFloorIds.includes(floorId)) {
            setExpandedFloorIds((prev) => [...prev, floorId]);
          }
        },
      }
    );
  };

  const handleRemoveFloorLayout = (floor: FloorItem) => {
    if (confirm(`Hapus foto template denah untuk area "${floor.name}"?`)) {
      router.delete(`/floors/${floor.id}/layout`, {
        preserveScroll: true,
        onSuccess: () => {
          if (editingFloorId === floor.id) exitLayoutEditMode();
        },
      });
    }
  };

  const handleTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    tableForm.post('/tables', {
      preserveScroll: true,
      onSuccess: () => {
        setIsTableModalOpen(false);
        tableForm.reset();
      },
    });
  };

  const handleTableStatusChange = (
    tableId: number,
    status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING'
  ) => {
    router.patch(`/tables/${tableId}/status`, { status }, { preserveScroll: true });
  };

  const handleDeleteFloor = (floor: FloorItem) => {
    if (confirm(`Hapus area "${floor.name}" beserta seluruh meja di dalamnya?`)) {
      router.delete(`/floors/${floor.id}`, { preserveScroll: true });
    }
  };

  const handleDeleteTable = (table: TableItem) => {
    if (confirm(`Hapus Meja ${table.number}?`)) {
      router.delete(`/tables/${table.id}`, { preserveScroll: true });
    }
  };

  const handleCopyQrUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const getQrImageSrc = (url: string, size = 240) =>
    `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(
      url
    )}`;

  // Ukuran pin proporsional dan responsif terhadap layar (clamp) agar tetap selaras saat zoom in/out
  const getPinShapeClasses = (shape: TableShape = 'ROUNDED') => {
    if (shape === 'CIRCLE') {
      return 'w-[clamp(2.25rem,3.6vw,3.1rem)] h-[clamp(2.25rem,3.6vw,3.1rem)] rounded-full justify-center';
    }
    if (shape === 'RECTANGLE') {
      return 'px-[clamp(0.5rem,1vw,1rem)] py-[clamp(0.25rem,0.5vw,0.5rem)] rounded-lg min-w-[clamp(3.6rem,5.5vw,4.75rem)] justify-center';
    }
    return 'px-[clamp(0.45rem,0.85vw,0.8rem)] py-[clamp(0.22rem,0.45vw,0.4rem)] rounded-xl justify-center';
  };

  const resolveFloorImageUrl = (floor: FloorItem): string | null => {
    const raw =
      floor.layout_image_url ||
      (floor.layout_image ? `/storage/${floor.layout_image}` : null);
    if (!raw) return null;
    return `${raw}?v=${encodeURIComponent(floor.layout_image || String(floor.id))}`;
  };

  return (
    <DashboardLayout>
      <Head title="Layout Meja, Denah & Barcode" />

      {/* Header */}
      <div data-tour="page-header" className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Denah Lantai, Posisi Meja & QR Barcode
          </h1>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Kelola denah setiap lantai dalam accordion, atur titik posisi seluruh meja langsung di atas gambar denah, dan cetak QR Barcode meja.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openFloorModal}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-xs rounded-lg shadow-xs whitespace-nowrap transition-colors"
          >
            <Layers size={15} className="text-indigo-600 shrink-0" />
            <span>Tambah Denah</span>
          </button>
          <button
            type="button"
            data-tour="btn-add"
            onClick={() => openTableModal()}
            disabled={floorsList.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs rounded-lg shadow-sm shadow-indigo-200 whitespace-nowrap transition-colors"
          >
            <Plus size={16} className="shrink-0" />
            <span>Tambah Meja</span>
          </button>
        </div>
      </div>

      {/* Filter Cabang, Kontrol Accordion & Legenda */}
      <div data-tour="page-filter" className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <Filter size={15} className="text-slate-400 shrink-0" />
          <select
            value={selectedBranchFilter}
            onChange={(e) => handleBranchFilterChange(e.target.value)}
            className="w-full sm:w-60 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Semua Cabang Outlets</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>

          {floorsList.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setExpandedFloorIds(floorsList.map((f) => f.id))}
                className="px-2.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
              >
                Buka Semua
              </button>
              <button
                type="button"
                onClick={() => setExpandedFloorIds([])}
                className="px-2.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
              >
                Tutup Semua
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Occupied
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Reserved
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Cleaning
          </span>
        </div>
      </div>

      {/* ACCORDION PER FLOOR */}
      <div className="space-y-4">
        {floorsList.length > 0 ? (
          floorsList.map((f) => {
            const isExpanded = expandedFloorIds.includes(f.id);
            const isEditingThisFloor = editingFloorId === f.id;
            const tablesInFloor = f.tables || [];
            const imageUrl = resolveFloorImageUrl(f);

            const availCount = tablesInFloor.filter((t) => t.status === 'AVAILABLE').length;
            const occCount = tablesInFloor.filter((t) => t.status === 'OCCUPIED').length;

            const resolvedTables = tablesInFloor.map((t, idx) => {
              const auto = getAutoCoords(idx);
              if (isEditingThisFloor && draftPositions[t.id]) {
                return {
                  ...t,
                  pos_x: draftPositions[t.id].pos_x,
                  pos_y: draftPositions[t.id].pos_y,
                  shape: draftPositions[t.id].shape,
                };
              }
              return {
                ...t,
                pos_x:
                  t.pos_x !== null && t.pos_x !== undefined ? Number(t.pos_x) : auto.x,
                pos_y:
                  t.pos_y !== null && t.pos_y !== undefined ? Number(t.pos_y) : auto.y,
                shape: t.shape || ('ROUNDED' as TableShape),
              };
            });

            const activeSelectedTable = resolvedTables.find(
              (t) => t.id === selectedPinId
            );

            return (
              <div
                key={f.id}
                className={`bg-white rounded-2xl border overflow-hidden shadow-sm transition-all ${isEditingThisFloor
                  ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                  : 'border-slate-200'
                  }`}
              >
                {/* ACCORDION HEADER */}
                <div
                  onClick={() => toggleFloorAccordion(f.id)}
                  className="px-5 py-4 bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer flex flex-wrap items-center justify-between gap-3 select-none transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                      <Layers size={17} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-extrabold text-slate-900">{f.name}</h2>
                        {imageUrl && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                            Denah Aktif
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-500 font-semibold">
                        <span>Total: {tablesInFloor.length} Meja</span>
                        <span className="text-emerald-600">• {availCount} Available</span>
                        <span className="text-rose-600">• {occCount} Occupied</span>
                      </div>
                    </div>
                  </div>

                  {/* Tombol Aksi di Header Accordion */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      ref={(el) => {
                        layoutFileRefs.current[f.id] = el;
                      }}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadFloorLayout(f.id, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />

                    {imageUrl && !isEditingThisFloor && (
                      <button
                        type="button"
                        onClick={() => enterLayoutEditMode(f)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 hover:bg-amber-500 text-slate-950 rounded-lg text-[11px] font-extrabold shadow-xs transition-colors"
                      >
                        <Sliders size={13} /> Atur Posisi Meja
                      </button>
                    )}

                    {isEditingThisFloor && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAutoArrangeGrid(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-bold"
                          title="Rapikan semua meja dalam susunan grid"
                        >
                          <LayoutGrid size={13} /> Rapikan Grid
                        </button>
                        <button
                          type="button"
                          onClick={exitLayoutEditMode}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-[11px] font-bold"
                        >
                          <RotateCcw size={13} /> Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingLayout}
                          onClick={() => handleSaveFloorPositions(f)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-[11px] font-extrabold shadow-sm"
                        >
                          <Save size={13} />
                          {savingLayout ? 'Menyimpan...' : 'Simpan Posisi'}
                        </button>
                      </>
                    )}

                    {!isEditingThisFloor && (
                      <>
                        {tablesInFloor.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setBulkBarcodeFloor(f)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold shadow-xs transition-colors"
                            title="Preview & Cetak Semua QR Barcode Meja di Lantai Ini"
                          >
                            <Printer size={13} />
                            Cetak All Barcode ({tablesInFloor.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => layoutFileRefs.current[f.id]?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-[11px] font-semibold transition-colors"
                        >
                          <Upload size={13} className="text-indigo-600" />
                          {imageUrl ? 'Ganti Denah' : 'Upload Denah'}
                        </button>

                        {imageUrl && (
                          <button
                            type="button"
                            onClick={() => handleRemoveFloorLayout(f)}
                            className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg transition-colors"
                            title="Hapus Foto Template Denah"
                          >
                            <ImageIcon size={14} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openTableModal(f.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-semibold shadow-xs transition-colors"
                        >
                          <Plus size={13} /> Meja
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteFloor(f)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                          title="Hapus Lantai Ini"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleFloorAccordion(f.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
                      title={isExpanded ? 'Tutup Accordion' : 'Buka Accordion'}
                    >
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                  </div>
                </div>

                {/* ACCORDION BODY */}
                {isExpanded && (
                  <div className="p-5 border-t border-slate-200 space-y-5">
                    {/* KANVAS DENAH LANTAI & POSISI SEMUA MEJA */}
                    {imageUrl ? (
                      <div className="space-y-3">
                        {isEditingThisFloor ? (
                          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                              <Move size={14} className="text-indigo-600" />
                              Geser (Drag) pin meja tepat di atas gambar denah (posisi terkunci pada rasio gambar), lalu klik Simpan Posisi.
                            </p>
                            {activeSelectedTable && (
                              <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-indigo-200 shadow-xs">
                                <span className="text-[11px] font-extrabold text-indigo-700 mr-1">
                                  Meja {activeSelectedTable.number}:
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleChangePinShape(activeSelectedTable.id, 'ROUNDED')
                                  }
                                  title="Bentuk Kotak"
                                  className={`p-1 rounded ${activeSelectedTable.shape === 'ROUNDED'
                                    ? 'bg-indigo-600 text-white'
                                    : 'text-slate-500 hover:bg-slate-100'
                                    }`}
                                >
                                  <Square size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleChangePinShape(activeSelectedTable.id, 'CIRCLE')
                                  }
                                  title="Bentuk Bulat"
                                  className={`p-1 rounded ${activeSelectedTable.shape === 'CIRCLE'
                                    ? 'bg-indigo-600 text-white'
                                    : 'text-slate-500 hover:bg-slate-100'
                                    }`}
                                >
                                  <Circle size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleChangePinShape(activeSelectedTable.id, 'RECTANGLE')
                                  }
                                  title="Bentuk Persegi Panjang"
                                  className={`p-1 rounded ${activeSelectedTable.shape === 'RECTANGLE'
                                    ? 'bg-indigo-600 text-white'
                                    : 'text-slate-500 hover:bg-slate-100'
                                    }`}
                                >
                                  <RectangleHorizontal size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-700 flex items-center gap-1.5">
                              <MapPin size={14} className="text-indigo-600" /> Peta Posisi Semua Meja ({resolvedTables.length} Meja)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Klik meja pada denah untuk melihat QR Barcode
                            </span>
                          </div>
                        )}

                        {/* Outer Frame Abu-abu, Inner Stage Mengikuti Ukuran Persis Gambar Denah */}
                        <div className="w-full rounded-2xl bg-slate-100/90 border border-slate-200 p-2 sm:p-4 flex justify-center items-center overflow-hidden">
                          <div
                            ref={(el) => {
                              imageStageRefs.current[f.id] = el;
                            }}
                            onPointerMove={(e) => handlePointerMoveOnStage(e, f.id)}
                            onPointerUp={handlePointerUpOnStage}
                            onPointerLeave={handlePointerUpOnStage}
                            onClick={(e) => handleStageBackgroundClick(e, f.id)}
                            className={`relative inline-block max-w-full rounded-xl overflow-hidden shadow-md select-none touch-none ${isEditingThisFloor
                              ? 'ring-2 ring-indigo-500'
                              : 'ring-1 ring-slate-300'
                              }`}
                          >
                            <img
                              src={imageUrl}
                              alt={`Denah ${f.name}`}
                              draggable={false}
                              onError={(e) => {
                                const target = e.currentTarget;
                                if (!target.dataset.retried && f.layout_image) {
                                  target.dataset.retried = '1';
                                  target.src = `/public/storage/${f.layout_image}`;
                                }
                              }}
                              className="block w-auto h-auto max-w-full max-h-[540px] pointer-events-none"
                            />

                            {/* Pin Meja Tepat di Atas Gambar Denah (0%..100% dari dimensi gambar) */}
                            {resolvedTables.map((t) => {
                              const isSelected = isEditingThisFloor && selectedPinId === t.id;
                              const isDragging = isEditingThisFloor && draggingTableId === t.id;

                              return (
                                <div
                                  key={t.id}
                                  onPointerDown={(e) => {
                                    if (!isEditingThisFloor) return;
                                    e.stopPropagation();
                                    setSelectedPinId(t.id);
                                    setDraggingTableId(t.id);
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isEditingThisFloor) {
                                      setSelectedPinId(t.id);
                                    } else {
                                      setBarcodeModal({
                                        table: t,
                                        floorName: f.name,
                                        branchName: f.branch?.name || '',
                                      });
                                    }
                                  }}
                                  style={{ left: `${t.pos_x}%`, top: `${t.pos_y}%` }}
                                  title={
                                    isEditingThisFloor
                                      ? `Geser Meja ${t.number} (${t.pos_x}%, ${t.pos_y}%)`
                                      : `Meja ${t.number} (${t.capacity} Org) • Klik untuk QR Barcode`
                                  }
                                  className={`-translate-x-1/2 -translate-y-1/2 absolute border-2 shadow-lg text-[clamp(9px,0.8vw,11px)] font-extrabold flex flex-col items-center leading-tight transition-shadow ${getPinShapeClasses(
                                    t.shape
                                  )} ${TABLE_STATUS_STYLE[t.status].pin} ${isEditingThisFloor
                                    ? 'cursor-grab active:cursor-grabbing'
                                    : 'cursor-pointer hover:scale-110 transition-transform'
                                    } ${isSelected
                                      ? 'ring-4 ring-amber-400 scale-110 z-20'
                                      : 'z-10'
                                    } ${isDragging ? 'opacity-90 scale-110' : ''}`}
                                >
                                  <span>M-{t.number}</span>
                                  <span className="text-[clamp(8px,0.65vw,9px)] opacity-85 font-semibold">
                                    {t.capacity}p
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-6 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="p-3 rounded-xl bg-white border border-slate-200 text-indigo-600">
                            <ImageIcon size={22} />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-800">
                              Belum ada foto template denah untuk {f.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Unggah gambar denah lantai (JPG/PNG/WEBP) agar semua meja tampil di atas denah.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => layoutFileRefs.current[f.id]?.click()}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-xs"
                        >
                          <Upload size={14} /> Upload Foto Denah
                        </button>
                      </div>
                    )}

                    {/* GRID KARTU MEJA & BARCODE */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                      {tablesInFloor.length > 0 ? (
                        tablesInFloor.map((t) => (
                          <div
                            key={t.id}
                            className={`p-3 rounded-xl border text-center space-y-2 transition-all relative group ${TABLE_STATUS_STYLE[t.status].card
                              }`}
                          >
                            <button
                              onClick={() => handleDeleteTable(t)}
                              className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition-opacity"
                              title="Hapus Meja"
                            >
                              <X size={13} />
                            </button>

                            <div>
                              <p className="font-extrabold text-sm tracking-tight">
                                Meja {t.number}
                              </p>
                              <p className="text-[10px] flex items-center justify-center gap-1 font-semibold opacity-75">
                                <Users size={11} /> {t.capacity} Orang
                              </p>
                            </div>

                            <div className="px-2 py-1 rounded-lg bg-white/85 border border-slate-200/80 font-mono text-[10px] font-bold text-slate-700 tracking-wider">
                              {t.barcode_code || `TBL-${t.id}`}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBarcodeModal({
                                    table: t,
                                    floorName: f.name,
                                    branchName: f.branch?.name || '',
                                  })
                                }
                                className="flex-1 py-1.5 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold flex items-center justify-center gap-1 shadow-xs"
                              >
                                <QrCode size={12} /> QR Code
                              </button>

                              {imageUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    enterLayoutEditMode(f);
                                    setSelectedPinId(t.id);
                                  }}
                                  title="Atur Posisi Meja Ini di Denah"
                                  className="p-1.5 rounded-lg border bg-white border-slate-200 text-slate-600 hover:border-indigo-500 hover:text-indigo-600 transition-colors"
                                >
                                  <MapPin size={12} />
                                </button>
                              )}
                            </div>

                            <select
                              value={t.status}
                              onChange={(e) =>
                                handleTableStatusChange(t.id, e.target.value as any)
                              }
                              className="w-full text-[9px] font-bold uppercase rounded bg-white/90 border border-slate-200 py-1 px-1 focus:outline-none cursor-pointer shadow-xs text-center"
                            >
                              <option value="AVAILABLE">AVAILABLE</option>
                              <option value="OCCUPIED">OCCUPIED</option>
                              <option value="RESERVED">RESERVED</option>
                              <option value="CLEANING">CLEANING</option>
                            </select>
                          </div>
                        ))
                      ) : (
                        <div className="col-span-full py-6 text-center text-xs text-slate-400 italic">
                          Belum ada meja fisik terdaftar di lantai ini.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center mx-auto mb-3">
              <LayoutGrid size={24} className="text-indigo-500" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Belum ada denah area atau lantai terdaftar
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Buat area makan dan unggah foto template denah untuk mulai menata posisi meja serta QR Barcode pelanggan.
            </p>
            <button
              onClick={openFloorModal}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm shadow-indigo-200 transition-colors"
            >
              <Plus size={15} /> Tambah Area / Denah
            </button>
          </div>
        )}
      </div>

      {/* Modal Tambah Area / Lantai + Foto Template Denah */}
      <FormModal
        isOpen={isFloorModalOpen}
        onClose={() => setIsFloorModalOpen(false)}
        title="Tambah Area / Template Denah Lantai"
        onSubmit={handleFloorSubmit}
        processing={floorForm.processing}
        submitLabel="Simpan Area"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
          <select
            value={floorForm.data.branch_id}
            onChange={(e) => floorForm.setData('branch_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih outlet cabang lokasi area</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.code}] {b.name}
              </option>
            ))}
          </select>
          {floorForm.errors.branch_id && (
            <p className="text-[11px] text-rose-600 mt-1">{floorForm.errors.branch_id}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nama Area / Lantai *
          </label>
          <input
            type="text"
            value={floorForm.data.name}
            onChange={(e) => floorForm.setData('name', e.target.value)}
            placeholder="Contoh: Lantai 1 Indoor, VIP Room, Outdoor Terrace"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {floorForm.errors.name && (
            <p className="text-[11px] text-rose-600 mt-1">{floorForm.errors.name}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Foto Template Denah Lantai (Opsional, JPG/PNG/WEBP Maks 5MB)
          </label>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) =>
              floorForm.setData('layout_image', e.target.files?.[0] || null)
            }
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg file:mr-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
          />
          {floorForm.errors.layout_image && (
            <p className="text-[11px] text-rose-600 mt-1">
              {floorForm.errors.layout_image}
            </p>
          )}
        </div>
      </FormModal>

      {/* Modal Tambah Meja + Kode Barcode */}
      <FormModal
        isOpen={isTableModalOpen}
        onClose={() => setIsTableModalOpen(false)}
        title="Tambah Meja Fisik & Barcode"
        onSubmit={handleTableSubmit}
        processing={tableForm.processing}
        submitLabel="Simpan Meja"
        maxWidth="md"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Area / Lantai *
          </label>
          <select
            value={tableForm.data.floor_id}
            onChange={(e) => tableForm.setData('floor_id', e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Pilih area atau lantai penempatan meja</option>
            {floorsList.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.branch?.name})
              </option>
            ))}
          </select>
          {tableForm.errors.floor_id && (
            <p className="text-[11px] text-rose-600 mt-1">{tableForm.errors.floor_id}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              No. / Kode Meja *
            </label>
            <input
              type="text"
              value={tableForm.data.number}
              onChange={(e) => tableForm.setData('number', e.target.value)}
              placeholder="Contoh: 01, VIP-1"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-bold focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {tableForm.errors.number && (
              <p className="text-[11px] text-rose-600 mt-1">{tableForm.errors.number}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kapasitas (Orang) *
            </label>
            <input
              type="number"
              min="1"
              value={tableForm.data.capacity}
              onChange={(e) =>
                tableForm.setData('capacity', parseInt(e.target.value) || 2)
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 font-mono"
            />
            {tableForm.errors.capacity && (
              <p className="text-[11px] text-rose-600 mt-1">{tableForm.errors.capacity}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Kode Barcode Meja (Opsional — Otomatis jika dikosongkan)
          </label>
          <input
            type="text"
            value={tableForm.data.barcode_code}
            onChange={(e) =>
              tableForm.setData('barcode_code', e.target.value.toUpperCase())
            }
            placeholder="Kosongkan untuk auto-generate (Contoh: TBL-A1B2C3)"
            className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {tableForm.errors.barcode_code && (
            <p className="text-[11px] text-rose-600 mt-1">
              {tableForm.errors.barcode_code}
            </p>
          )}
        </div>
      </FormModal>

      {/* Modal QR Code & Barcode Meja Siap Cetak */}
      {barcodeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  QR & Barcode Meja {barcodeModal.table.number}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {barcodeModal.branchName} • {barcodeModal.floorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBarcodeModal(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal QR Code & Barcode Meja Siap Cetak */}
            {barcodeModal && (
              <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
                {/* CSS Khusus Print: Sembunyikan seluruh halaman, tampilkan hanya area kartu bergaris putus-putus */}
                <style>{`
            @media print {
              @page {
                margin: 10mm;
              }
              body * {
                visibility: hidden !important;
              }
              #printable-table-qr,
              #printable-table-qr * {
                visibility: visible !important;
              }
              #printable-table-qr {
                position: fixed !important;
                left: 50% !important;
                top: 24px !important;
                transform: translateX(-50%) !important;
                width: 270px !important;
                margin: 0 !important;
                border: 2px dashed #6366f1 !important;
                background-color: #eef2ff !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
            }
          `}</style>

                <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
                  <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        QR & Barcode Meja {barcodeModal.table.number}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {barcodeModal.branchName} • {barcodeModal.floorName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBarcodeModal(null)}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="p-6 text-center space-y-4">
                    {/* AREA YANG DICETAK (GARIS PUTUS-PUTUS) */}
                    <div
                      id="printable-table-qr"
                      className="mx-auto max-w-[270px] p-5 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 space-y-3"
                    >
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600">
                        SCAN UNTUK PESAN & BAYAR
                      </p>
                      <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200 inline-block">
                        <img
                          src={getQrImageSrc(barcodeModal.table.qr_order_url, 200)}
                          alt={`QR Meja ${barcodeModal.table.number}`}
                          className="w-44 h-44 mx-auto"
                        />
                      </div>
                      <div>
                        <p className="text-xl font-black text-slate-900">
                          MEJA {barcodeModal.table.number}
                        </p>
                        <p className="font-mono text-xs font-bold text-indigo-700 mt-0.5">
                          {barcodeModal.table.barcode_code}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2 text-left">
                      <input
                        type="text"
                        readOnly
                        value={barcodeModal.table.qr_order_url}
                        className="flex-1 bg-transparent text-[11px] font-mono text-slate-600 focus:outline-none px-1"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyQrUrl(barcodeModal.table.qr_order_url)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1"
                      >
                        {copiedUrl ? (
                          <>
                            <Check size={13} className="text-emerald-600" /> Tersalin
                          </>
                        ) : (
                          <>
                            <Copy size={13} /> Salin
                          </>
                        )}
                      </button>
                      <a
                        href={barcodeModal.table.qr_order_url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                        title="Buka Halaman QR Order Meja Ini"
                      >
                        <ExternalLink size={15} />
                      </a>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          router.post(
                            `/tables/${barcodeModal.table.id}/regenerate-barcode`,
                            {},
                            {
                              preserveScroll: true,
                              onSuccess: () => setBarcodeModal(null),
                            }
                          );
                        }}
                        className="py-2.5 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw size={14} /> Reset Barcode
                      </button>

                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Printer size={14} /> Cetak Kartu QR
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Cetak Semua QR & Barcode dalam 1 Lantai */}
      {bulkBarcodeFloor && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 10mm;
              }
              body * {
                visibility: hidden !important;
              }
              #printable-bulk-table-qr,
              #printable-bulk-table-qr * {
                visibility: visible !important;
              }
              #printable-bulk-table-qr {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                display: grid !important;
                grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
                gap: 12px !important;
                padding: 0 !important;
                margin: 0 !important;
                background: transparent !important;
              }
              #printable-bulk-table-qr .qr-cut-card {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
                border: 2px dashed #6366f1 !important;
                background-color: #eef2ff !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
            }
          `}</style>

          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            {/* Header Modal */}
            <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Cetak Semua QR Barcode — {bulkBarcodeFloor.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {bulkBarcodeFloor.branch?.name ? `${bulkBarcodeFloor.branch.name} • ` : ''}
                  Total {(bulkBarcodeFloor.tables || []).length} Kartu Meja Siap Cetak
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
                >
                  <Printer size={14} /> Cetak Semua ({(bulkBarcodeFloor.tables || []).length} Kartu)
                </button>
                <button
                  type="button"
                  onClick={() => setBulkBarcodeFloor(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body Grid Kartu QR */}
            <div className="p-6 overflow-y-auto bg-slate-50/60">
              <div
                id="printable-bulk-table-qr"
                className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4"
              >
                {(bulkBarcodeFloor.tables || []).map((t) => (
                  <div
                    key={t.id}
                    className="qr-cut-card p-4 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 text-center space-y-2.5"
                  >
                    <p className="text-[9px] font-extrabold uppercase tracking-widest text-indigo-600">
                      SCAN UNTUK PESAN & BAYAR
                    </p>

                    <div className="bg-white p-2.5 rounded-xl shadow-xs border border-slate-200 inline-block">
                      <img
                        src={getQrImageSrc(t.qr_order_url, 180)}
                        alt={`QR Meja ${t.number}`}
                        className="w-36 h-36 mx-auto"
                      />
                    </div>

                    <div>
                      <p className="text-lg font-black text-slate-900 leading-tight">
                        MEJA {t.number}
                      </p>
                      <p className="font-mono text-[11px] font-bold text-indigo-700 mt-0.5">
                        {t.barcode_code || `TBL-${t.id}`}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                        {bulkBarcodeFloor.name}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}