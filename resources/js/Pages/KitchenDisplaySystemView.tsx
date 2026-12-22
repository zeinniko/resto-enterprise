import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import axios from 'axios';
import {
  AlertCircle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Loader2,
  Monitor,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Touchpad,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface StationItem {
  id: number;
  name: string;
  code: string;
}

interface BranchInfo {
  id: number;
  code: string;
  name: string;
}

interface KdsOrderItem {
  id: number;
  order_id: number;
  menu_code: string;
  menu_name: string;
  qty: number;
  notes: string | null;
  kitchen_status: 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
  station_id?: number | null;
  created_at: string;
  updated_at: string;
}

interface KdsTicket {
  id: number;
  order_number: string;
  queue_code: string;
  source: 'POS_KASIR' | 'QR_TABLE' | 'KIOSK';
  order_type: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY_AGGREGATOR';
  table_number: string | null;
  order_status: string;
  created_at: string;
  elapsed_minutes: number;
  is_overdue: boolean;
  items: KdsOrderItem[];
}

interface KdsSummary {
  total_tickets: number;
  total_active_tickets?: number;
  pending_items: number;
  cooking_items: number;
  ready_items: number;
}

export default function KitchenDisplaySystemView() {
  const urlBranchId = useMemo(() => {
    if (typeof window === 'undefined') return undefined;
    const raw = new URLSearchParams(window.location.search).get('branch_id');
    return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
  }, []);

  const [branch, setBranch] = useState<BranchInfo | null>(null);
  const [stations, setStations] = useState<StationItem[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<number | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COOKING' | 'READY'>('ALL');

  const [tickets, setTickets] = useState<KdsTicket[]>([]);
  const [summary, setSummary] = useState<KdsSummary>({
    total_tickets: 0,
    total_active_tickets: 0,
    pending_items: 0,
    cooking_items: 0,
    ready_items: 0,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [busyItemId, setBusyItemId] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const knownOrderIdsRef = useRef<Set<number>>(new Set());
  const isFirstFetchRef = useRef<boolean>(true);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const fetchSeqRef = useRef<number>(0);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Fungsi utama bunyi chime (bisa dipakai otomatis maupun tombol Tes Suara)
  const playNewOrderChime = useCallback((force = false) => {
    if (!force && !soundEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      // Abaikan jika browser memblokir autoplay sebelum interaksi user
    }
  }, []);

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        playNewOrderChime(true);
      }
      return next;
    });
  };

  // Bootstrap Cabang & Stations
  const initKds = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await axios.get('/api/kds/bootstrap', {
        params: urlBranchId ? { branch_id: urlBranchId } : undefined,
        timeout: 10000,
      });
      const data = res.data?.data;
      if (!data?.branch?.id) {
        setBranch(null);
        setErrorMsg(
          res.data?.message || 'Konfigurasi cabang KDS tidak ditemukan dari server.'
        );
        setLoading(false);
        return;
      }

      const loadedStations: StationItem[] = (data.stations || []).map((st: any) => ({
        id: Number(st.id),
        name: String(st.name),
        code: String(st.code ?? ''),
      }));

      setBranch({
        id: Number(data.branch.id),
        code: String(data.branch.code ?? ''),
        name: String(data.branch.name),
      });
      setStations(loadedStations);
    } catch (err: any) {
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;
      const fallback =
        err?.code === 'ECONNABORTED'
          ? 'Koneksi ke server KDS timeout (lebih dari 10 detik).'
          : status
            ? `Gagal memuat konfigurasi KDS (HTTP ${status}).`
            : 'Gagal memuat konfigurasi KDS. Periksa koneksi jaringan/server.';

      setBranch(null);
      setErrorMsg(serverMsg ? `${serverMsg}${status ? ` (HTTP ${status})` : ''}` : fallback);
      setLoading(false);
    }
  }, [urlBranchId]);

  useEffect(() => {
    initKds();
  }, [initKds]);

  // Fetch Tiket Antrean Dapur
  const fetchKdsOrders = useCallback(
    async (silent = false) => {
      if (!branch?.id) return;
      const seq = ++fetchSeqRef.current;

      if (!silent) setLoading(true);
      else setSyncing(true);

      try {
        const params: Record<string, any> = {
          branch_id: branch.id,
        };
        if (selectedStationId !== 'ALL') {
          params.station_id = selectedStationId;
        }
        if (statusFilter !== 'ALL') {
          params.status = statusFilter;
        }

        const res = await axios.get('/api/kds/orders', {
          params,
          timeout: 10000,
        });

        if (seq !== fetchSeqRef.current) return;

        const data = res.data?.data;
        const incomingTickets: KdsTicket[] = data?.tickets || [];

        if (!isFirstFetchRef.current) {
          const hasBrandNew = incomingTickets.some(
            (t) => !knownOrderIdsRef.current.has(t.id)
          );
          if (hasBrandNew) {
            playNewOrderChime();
          }
        } else {
          isFirstFetchRef.current = false;
        }

        knownOrderIdsRef.current = new Set(incomingTickets.map((t) => t.id));
        setTickets(incomingTickets);
        if (data?.summary) {
          setSummary(data.summary);
        }
        setErrorMsg(null);
        setLastSyncedAt(
          new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } catch (err: any) {
        if (seq !== fetchSeqRef.current) return;
        const status = err?.response?.status;
        const serverMsg = err?.response?.data?.message;
        const fallback =
          err?.code === 'ECONNABORTED'
            ? 'Sinkronisasi antrean dapur timeout (lebih dari 10 detik).'
            : status
              ? `Gagal menyinkronkan antrean dapur (HTTP ${status}).`
              : 'Gagal menyinkronkan antrean dapur. Periksa koneksi server.';

        setErrorMsg(serverMsg ? `${serverMsg}${status ? ` (HTTP ${status})` : ''}` : fallback);
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setSyncing(false);
        }
      }
    },
    [branch?.id, selectedStationId, statusFilter, playNewOrderChime]
  );

  // Trigger fetch awal & polling otomatis rekursif setiap 3 detik tanpa overlap
  useEffect(() => {
    if (!branch?.id) return;

    isFirstFetchRef.current = true;
    knownOrderIdsRef.current = new Set();

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const runLoop = async (silent: boolean) => {
      await fetchKdsOrders(silent);
      if (!cancelled) {
        timeoutId = setTimeout(() => runLoop(true), 3000);
      }
    };

    runLoop(false);

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [branch?.id, selectedStationId, statusFilter, fetchKdsOrders]);

  const handleRetry = () => {
    if (!branch?.id) {
      initKds();
    } else {
      fetchKdsOrders(false);
    }
  };

  // Transisi status 1 item: PENDING -> COOKING -> READY -> SERVED
  const handleAdvanceItem = async (ticketId: number, item: KdsOrderItem) => {
    if (busyOrderId === ticketId || busyItemId === item.id) return;

    const nextMap: Record<string, 'COOKING' | 'READY' | 'SERVED'> = {
      PENDING: 'COOKING',
      COOKING: 'READY',
      READY: 'SERVED',
    };
    const nextStatus = nextMap[item.kitchen_status];
    if (!nextStatus) return;

    setBusyItemId(item.id);
    try {
      await axios.patch(
        `/api/kds/order-items/${item.id}/status`,
        { kitchen_status: nextStatus },
        { timeout: 10000 }
      );
      await fetchKdsOrders(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal memperbarui status item.');
    } finally {
      setBusyItemId(null);
    }
  };

  // Kembalikan item yang terlanjur READY kembali ke COOKING
  const handleRecallItem = async (
    e: React.MouseEvent,
    ticketId: number,
    itemId: number
  ) => {
    e.stopPropagation();
    if (busyOrderId === ticketId || busyItemId === itemId) return;

    setBusyItemId(itemId);
    try {
      await axios.post(`/api/kds/order-items/${itemId}/recall`, undefined, {
        timeout: 10000,
      });
      await fetchKdsOrders(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal melakukan recall item.');
    } finally {
      setBusyItemId(null);
    }
  };

  // Bump seluruh tiket order sekaligus
  const handleBumpOrder = async (
    orderId: number,
    targetStatus: 'COOKING' | 'READY' | 'SERVED'
  ) => {
    if (busyOrderId === orderId) return;

    setBusyOrderId(orderId);
    try {
      await axios.post(
        `/api/kds/orders/${orderId}/bump`,
        {
          target_status: targetStatus,
          station_id: selectedStationId === 'ALL' ? null : selectedStationId,
        },
        { timeout: 10000 }
      );
      await fetchKdsOrders(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal memperbarui status tiket.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const urgentCount = useMemo(
    () => tickets.filter((t) => t.elapsed_minutes >= 15).length,
    [tickets]
  );

  const allTabCount = summary.total_active_tickets ?? summary.total_tickets;

  const getSourceBadge = (source: KdsTicket['source']) => {
    switch (source) {
      case 'QR_TABLE':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-100 text-violet-800 text-[10px] font-extrabold">
            <QrCode size={11} /> QR MEJA
          </span>
        );
      case 'KIOSK':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-extrabold">
            <Touchpad size={11} /> KIOSK
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-extrabold">
            <Monitor size={11} /> POS KASIR
          </span>
        );
    }
  };

  const getItemStatusBadge = (status: KdsOrderItem['kitchen_status']) => {
    switch (status) {
      case 'PENDING':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 text-amber-800">
            BARU
          </span>
        );
      case 'COOKING':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-orange-100 text-orange-800 flex items-center gap-1">
            <Flame size={11} /> DIMASAK
          </span>
        );
      case 'READY':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-100 text-emerald-800 flex items-center gap-1">
            <BellRing size={11} /> SIAP PANGGIL
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-slate-200 text-slate-700">
            SELESAI
          </span>
        );
    }
  };

  const statusFilterTabs = [
    {
      key: 'ALL' as const,
      label: 'Semua Tiket',
      count: allTabCount,
      activeClass: 'bg-slate-900 text-white border-slate-900 shadow-sm',
      idleClass: 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100',
      badgeActive: 'bg-white/20 text-white',
      badgeIdle: 'bg-slate-200 text-slate-700',
    },
    {
      key: 'PENDING' as const,
      label: 'Baru Masuk',
      count: summary.pending_items,
      activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
      idleClass: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
      badgeActive: 'bg-white/25 text-white',
      badgeIdle: 'bg-amber-200/80 text-amber-900',
    },
    {
      key: 'COOKING' as const,
      label: 'Sedang Dimasak',
      count: summary.cooking_items,
      activeClass: 'bg-orange-500 text-white border-orange-500 shadow-sm',
      idleClass: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100',
      badgeActive: 'bg-white/25 text-white',
      badgeIdle: 'bg-orange-200/80 text-orange-900',
    },
    {
      key: 'READY' as const,
      label: 'Siap Panggil',
      count: summary.ready_items,
      activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
      idleClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
      badgeActive: 'bg-white/25 text-white',
      badgeIdle: 'bg-emerald-200/80 text-emerald-900',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 p-4 lg:p-6 font-sans select-none">
      <Head title="Kitchen Display System (KDS)" />

      {/* Header KDS */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm mb-5 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div className="flex items-center gap-3.5">
            <Link
              href="/dashboard"
              className="p-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-600 transition-colors"
              title="Kembali ke Backoffice"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="p-2.5 bg-indigo-600 text-white rounded-xl shadow-sm">
              <ChefHat size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-900 tracking-wide">
                  KITCHEN DISPLAY SYSTEM (KDS)
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                  LIVE SYNC {lastSyncedAt && `• ${lastSyncedAt}`}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Outlet:{' '}
                <span className="text-indigo-600 font-bold">
                  {branch ? branch.name : errorMsg ? 'Tidak terhubung' : 'Memuat cabang...'}
                </span>{' '}
                • Tersinkronisasi dengan Kasir, QR Meja, Kiosk & Monitor Antrean
              </p>
            </div>
          </div>

          {/* Indikator Urgent & Kontrol Audio/Refresh */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-mono">
              URGENT (&ge;15m): {urgentCount}
            </span>

            <button
              type="button"
              onClick={() => playNewOrderChime(true)}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 rounded-xl transition-colors"
              title="Klik untuk menguji suara notifikasi KDS"
            >
              Tes Suara
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              className={`p-2 rounded-xl border transition-colors ${
                soundEnabled
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-slate-100 border-slate-200 text-slate-500'
              }`}
              title={soundEnabled ? 'Suara Notifikasi Aktif' : 'Suara Notifikasi Bisu'}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              type="button"
              onClick={handleRetry}
              className="p-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-slate-700"
              title="Refresh Manual"
            >
              <RefreshCw
                size={16}
                className={loading || syncing ? 'animate-spin text-indigo-600' : ''}
              />
            </button>
          </div>
        </div>

        {/* Bar Filter Gabungan: Station & Status (dengan Counter) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          {/* Station Tabs (dari tabel `stations`) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedStationId('ALL')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                selectedStationId === 'ALL'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Semua Station
            </button>
            {stations.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStationId(st.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  selectedStationId === st.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st.name}
              </button>
            ))}
          </div>

          {/* Gabungan Counter + Filter Status */}
          <div className="flex flex-wrap items-center gap-2">
            {statusFilterTabs.map((tab) => {
              const isActive = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                    isActive ? tab.activeClass : tab.idleClass
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-lg font-mono text-[11px] font-extrabold ${
                      isActive ? tab.badgeActive : tab.badgeIdle
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Konten Tiket KDS */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 text-slate-500 gap-3">
          <Loader2 size={32} className="animate-spin text-indigo-600" />
          <p className="text-sm font-semibold">Memuat antrean pesanan dapur...</p>
        </div>
      ) : errorMsg ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center text-rose-700 space-y-3">
          <AlertCircle size={32} className="mx-auto" />
          <p className="text-sm font-bold">{errorMsg}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold"
          >
            Coba Hubungkan Ulang
          </button>
        </div>
      ) : tickets.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={34} />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900">
            {statusFilter !== 'ALL' || selectedStationId !== 'ALL'
              ? 'Tidak Ada Tiket pada Filter Ini'
              : 'Semua Pesanan Dapur Selesai!'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {statusFilter !== 'ALL' || selectedStationId !== 'ALL'
              ? 'Coba pilih tab "Semua Tiket" atau "Semua Station" untuk melihat antrean lain.'
              : 'Belum ada pesanan baru dari Kasir POS, QR Meja, maupun Kiosk. Layar ini otomatis memantau pesanan masuk setiap 3 detik.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {tickets.map((ticket) => {
            const severity =
              ticket.elapsed_minutes >= 15
                ? 'URGENT'
                : ticket.elapsed_minutes >= 8
                  ? 'WARNING'
                  : 'NORMAL';

            const isOrderBusy = busyOrderId === ticket.id;
            const hasPending = ticket.items.some((i) => i.kitchen_status === 'PENDING');
            const hasCooking = ticket.items.some((i) => i.kitchen_status === 'COOKING');
            const allReady =
              ticket.items.length > 0 &&
              ticket.items.every((i) => i.kitchen_status === 'READY');

            return (
              <div
                key={ticket.id}
                className={`bg-white rounded-2xl border flex flex-col overflow-hidden shadow-sm transition-all ${
                  severity === 'URGENT'
                    ? 'border-rose-300 ring-2 ring-rose-100'
                    : severity === 'WARNING'
                      ? 'border-amber-300 ring-2 ring-amber-100'
                      : 'border-slate-200'
                }`}
              >
                {/* Header Kartu Tiket */}
                <div
                  className={`p-4 flex justify-between items-start font-bold text-xs ${
                    severity === 'URGENT'
                      ? 'bg-rose-600 text-white'
                      : severity === 'WARNING'
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-800 text-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-black tracking-wide">
                        #{ticket.queue_code}
                      </span>
                      {getSourceBadge(ticket.source)}
                    </div>
                    <p className="font-mono text-[11px] opacity-80 mt-0.5">
                      {ticket.order_number}
                    </p>
                    <p className="text-xs font-extrabold mt-1 flex items-center gap-1.5">
                      {ticket.order_type === 'DINE_IN' ? (
                        <>
                          <Utensils size={13} />
                          <span>
                            {ticket.table_number ? `MEJA ${ticket.table_number}` : 'DINE-IN'}
                          </span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag size={13} />
                          <span>{ticket.order_type.replace('_', ' ')}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 font-mono text-xs px-2.5 py-1 bg-black/25 rounded-lg shrink-0">
                    <Clock size={13} /> {ticket.elapsed_minutes} mnt
                  </div>
                </div>

                {/* Daftar Item Pesanan (Klik item untuk majukan status masak) */}
                <div className="p-3.5 flex-1 space-y-2.5 bg-slate-50/50">
                  {ticket.items.map((item) => {
                    const isItemBusy = busyItemId === item.id || isOrderBusy;
                    const isReady = item.kitchen_status === 'READY';

                    return (
                      <div
                        key={item.id}
                        onClick={() => !isItemBusy && handleAdvanceItem(ticket.id, item)}
                        className={`p-3 rounded-xl border transition-all ${
                          isItemBusy
                            ? 'opacity-70 cursor-wait'
                            : 'cursor-pointer active:scale-[0.99]'
                        } ${
                          isReady
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : item.kitchen_status === 'COOKING'
                              ? 'bg-orange-50/60 border-orange-200 shadow-sm'
                              : 'bg-white border-slate-200 hover:border-indigo-500 shadow-sm'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-extrabold text-xs text-slate-900">
                            <span className="font-mono text-indigo-600 mr-1.5">
                              {item.qty}x
                            </span>
                            {item.menu_name}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {isItemBusy ? (
                              <Loader2 size={13} className="animate-spin text-indigo-600" />
                            ) : (
                              getItemStatusBadge(item.kitchen_status)
                            )}
                          </div>
                        </div>

                        {item.notes && (
                          <p className="text-[11px] text-rose-600 font-semibold mt-1.5 bg-rose-50/80 px-2 py-1 rounded">
                            Catatan: {item.notes}
                          </p>
                        )}

                        <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                          <span>
                            {item.kitchen_status === 'PENDING' && 'Tap untuk mulai masak'}
                            {item.kitchen_status === 'COOKING' && 'Tap bila siap panggil'}
                            {item.kitchen_status === 'READY' && 'Tap bila sudah disajikan'}
                          </span>
                          {isReady && (
                            <button
                              type="button"
                              disabled={isItemBusy}
                              onClick={(e) => handleRecallItem(e, ticket.id, item.id)}
                              className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-900 disabled:opacity-50 font-bold"
                            >
                              <RotateCcw size={11} /> Recall
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer Aksi Tiket (Bump Order) */}
                <div className="p-3.5 border-t border-slate-200 bg-white space-y-2">
                  {hasPending && (
                    <button
                      type="button"
                      disabled={isOrderBusy}
                      onClick={() => handleBumpOrder(ticket.id, 'COOKING')}
                      className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 font-extrabold text-white text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                    >
                      {isOrderBusy ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Play size={14} />
                      )}
                      MULAI MASAK SEMUA
                    </button>
                  )}

                  {(hasPending || hasCooking) && (
                    <button
                      type="button"
                      disabled={isOrderBusy}
                      onClick={() => handleBumpOrder(ticket.id, 'READY')}
                      className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 font-extrabold text-white text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                    >
                      {isOrderBusy ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <BellRing size={14} />
                      )}
                      SIAP PANGGIL (QUEUE TV)
                    </button>
                  )}

                  {allReady && (
                    <button
                      type="button"
                      disabled={isOrderBusy}
                      onClick={() => handleBumpOrder(ticket.id, 'SERVED')}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 font-extrabold text-white text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                    >
                      {isOrderBusy ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={15} />
                      )}
                      SELESAI DISAJIKAN (BUMP)
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}