import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import axios from 'axios';
import {
  AlertCircle,
  ArrowLeft,
  BellRing,
  CheckCircle,
  CheckCircle2,
  Flame,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  QrCode,
  RefreshCw,
  ShoppingBag,
  Touchpad,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface BranchInfo {
  id: number;
  code: string;
  name: string;
  address: string;
}

interface QueueTicket {
  id: number;
  order_number: string;
  queue_code: string;
  source: 'POS_KASIR' | 'QR_TABLE' | 'KIOSK';
  order_type: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY_AGGREGATOR';
  table_number: string | null;
  customer_name: string | null;
  total_items: number;
  elapsed_minutes: number;
  stage: 'PREPARING' | 'READY';
  preparing_items_count?: number;
  cooking_count?: number;
  pending_count?: number;
  ready_items_count?: number;
  pending_items_count?: number;
  called_at?: string;
  call_token?: string;
}

export default function QueueDisplayView() {
  const [branch, setBranch] = useState<BranchInfo | null>(null);
  const [runningText, setRunningText] = useState<string>(
    'Silakan perhatikan nomor antrean Anda pada layar monitor.'
  );

  const [preparingList, setPreparingList] = useState<QueueTicket[]>([]);
  const [readyList, setReadyList] = useState<QueueTicket[]>([]);
  const [latestCall, setLatestCall] = useState<QueueTicket | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>('');

  const lastCallTokenRef = useRef<string | null>(null);
  const isInitialLoadRef = useRef<boolean>(true);

  // Jam digital WIB real-time
  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + ' WIB'
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Nada chime panggilan nomor antrean (Web Audio API)
  const playQueueCallChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
        gain.gain.setValueAtTime(0.22, ctx.currentTime + startOffset);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          ctx.currentTime + startOffset + duration
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffset);
        osc.stop(ctx.currentTime + startOffset + duration);
      };

      // Nada Ding-Dong klasik panggilan antrean
      playTone(659.25, 0, 0.35); // E5
      playTone(523.25, 0.28, 0.55); // C5
    } catch {
      // Abaikan jika browser belum mengizinkan audio otomatis
    }
  }, [soundEnabled]);

  // Bootstrap Cabang
  useEffect(() => {
    const initQueue = async () => {
      try {
        const res = await axios.get('/api/queue/bootstrap');
        const data = res.data?.data;
        if (data) {
          setBranch(data.branch);
          if (data.running_text) {
            setRunningText(data.running_text);
          }
        }
      } catch (err: any) {
        setErrorMsg(
          err?.response?.data?.message || 'Gagal memuat konfigurasi Monitor Antrean.'
        );
      }
    };
    initQueue();
  }, []);

  // Fetch Daftar Antrean Aktif (Preparing & Ready)
  const fetchQueueActive = useCallback(
    async (silent = false) => {
      if (!branch?.id) return;
      if (!silent) setLoading(true);
      else setSyncing(true);

      try {
        const res = await axios.get('/api/queue/active', {
          params: { branch_id: branch.id },
        });
        const data = res.data?.data;
        const incomingPreparing: QueueTicket[] = data?.preparing || [];
        const incomingReady: QueueTicket[] = data?.ready || [];
        const incomingLatest: QueueTicket | null = data?.latest_call || null;

        // Trigger chime & animasi jika ada call_token baru
        const newToken = incomingLatest?.call_token || null;
        if (!isInitialLoadRef.current && newToken && newToken !== lastCallTokenRef.current) {
          playQueueCallChime();
        }
        isInitialLoadRef.current = false;
        lastCallTokenRef.current = newToken;

        setPreparingList(incomingPreparing);
        setReadyList(incomingReady);
        setLatestCall(incomingLatest);
        setErrorMsg(null);
      } catch (err: any) {
        setErrorMsg(
          err?.response?.data?.message || 'Gagal menyinkronkan data antrean.'
        );
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [branch?.id, playQueueCallChime]
  );

  // Polling otomatis setiap 3 detik
  useEffect(() => {
    if (!branch?.id) return;
    fetchQueueActive(false);
    const timer = setInterval(() => {
      fetchQueueActive(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [branch?.id, fetchQueueActive]);

  // Panggil ulang nomor antrean
  const handleRecallOrder = async (orderId: number) => {
    setBusyOrderId(orderId);
    try {
      await axios.post(`/api/queue/orders/${orderId}/recall`);
      await fetchQueueActive(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal memanggil ulang nomor antrean.');
    } finally {
      setBusyOrderId(null);
    }
  };

  // Tandai pesanan sudah diambil pelanggan (READY -> SERVED)
  const handleMarkCollected = async (orderId: number) => {
    setBusyOrderId(orderId);
    try {
      await axios.post(`/api/queue/orders/${orderId}/collected`);
      await fetchQueueActive(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal menyelesaikan antrean.');
    } finally {
      setBusyOrderId(null);
    }
  };

  // Toggle Fullscreen TV Mode
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const renderSourceBadge = (source: QueueTicket['source'], isHighlighted = false) => {
    const baseClass = isHighlighted
      ? 'bg-white/20 text-white border border-white/25'
      : 'bg-slate-100 text-slate-700 border border-slate-200';

    if (source === 'QR_TABLE') {
      return (
        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${baseClass}`}>
          <QrCode size={12} /> QR MEJA
        </span>
      );
    }
    if (source === 'KIOSK') {
      return (
        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${baseClass}`}>
          <Touchpad size={12} /> KIOSK
        </span>
      );
    }
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${baseClass}`}>
        <Monitor size={12} /> KASIR
      </span>
    );
  };

  const renderDestinationLabel = (ticket: QueueTicket) => {
    if (ticket.order_type === 'DINE_IN') {
      return ticket.table_number ? `Meja ${ticket.table_number}` : 'Dine-In';
    }
    if (ticket.order_type === 'DELIVERY_AGGREGATOR') {
      return 'Delivery';
    }
    return 'Counter Take Away';
  };

  return (
    <div className="h-screen bg-slate-100 text-slate-900 flex flex-col font-sans select-none overflow-hidden">
      <Head title="Monitor Antrean Queue Display" />

      {/* Header Banner TV */}
      <div className="h-20 bg-white px-6 lg:px-8 flex items-center justify-between border-b border-slate-200 shadow-sm shrink-0">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard"
            className="p-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-600 transition-colors"
            title="Kembali ke Backoffice"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-extrabold text-lg text-slate-900 tracking-wider uppercase">
                {branch ? branch.name : 'RESTO DISPLAY ANTREAN'}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                LIVE SYNC
              </span>
            </div>
            <p className="text-xs text-slate-500 uppercase tracking-widest font-semibold">
              Order Pick-Up & Table Serving Status
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSoundEnabled((s) => !s);
              if (!soundEnabled) playQueueCallChime();
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
              soundEnabled
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                : 'bg-slate-100 border-slate-200 text-slate-500'
            }`}
            title="Toggle Suara Panggilan Chime"
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span className="hidden sm:inline">{soundEnabled ? 'Suara Aktif' : 'Bisu'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchQueueActive(false)}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-slate-700"
            title="Refresh Antrean"
          >
            <RefreshCw size={16} className={syncing ? 'animate-spin text-indigo-600' : ''} />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-slate-700"
            title="Mode Layar Penuh TV"
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>

          <div className="text-right pl-2 border-l border-slate-200">
            <span className="font-mono text-xl font-extrabold text-indigo-600">
              {clockText}
            </span>
          </div>
        </div>
      </div>

      {/* Konten Utama: 2 Kolom Monitor Antrean */}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-3">
          <Loader2 size={36} className="animate-spin text-indigo-600" />
          <p className="text-sm font-semibold">Menghubungkan monitor antrean ke dapur...</p>
        </div>
      ) : errorMsg ? (
        <div className="flex-1 flex flex-col items-center justify-center text-rose-600 gap-3 p-6">
          <AlertCircle size={40} />
          <p className="text-base font-bold">{errorMsg}</p>
          <button
            type="button"
            onClick={() => fetchQueueActive(false)}
            className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold"
          >
            Coba Hubungkan Ulang
          </button>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
          {/* KOLOM KIRI: SEDANG DISIAPKAN (PREPARING) */}
          <div className="p-6 lg:p-8 bg-slate-50 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-6 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-100 text-amber-600">
                  <Flame className="animate-pulse" size={26} />
                </div>
                <div>
                  <h2 className="text-xl font-black text-amber-600 tracking-wider uppercase">
                    Sedang Disiapkan
                  </h2>
                  <p className="text-xs text-slate-500 font-semibold">
                    Pesanan sedang diproses oleh tim dapur
                  </p>
                </div>
              </div>
              <span className="px-3.5 py-1.5 rounded-xl bg-amber-100 text-amber-800 font-mono text-sm font-extrabold">
                {preparingList.length} Antrean
              </span>
            </div>

            {preparingList.length === 0 ? (
              <div className="flex-1 rounded-3xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 p-8 text-center">
                <Flame size={40} className="opacity-30 mb-2" />
                <p className="text-sm font-bold">Belum ada antrean yang sedang dimasak</p>
                <p className="text-xs mt-1">
                  Pesanan baru dari Kasir, QR Meja, atau Kiosk akan muncul otomatis di sini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 overflow-y-auto pr-1">
                {preparingList.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 text-center shadow-sm flex flex-col items-center justify-between"
                  >
                    <div className="w-full flex items-center justify-between gap-1 mb-2">
                      {renderSourceBadge(ticket.source)}
                      <span className="font-mono text-[11px] font-bold text-slate-400">
                        {ticket.elapsed_minutes} mnt
                      </span>
                    </div>

                    <span className="font-mono font-black text-4xl lg:text-5xl text-slate-800 tracking-widest my-1">
                      #{ticket.queue_code}
                    </span>

                    {ticket.customer_name && (
                      <p className="text-xs font-extrabold text-indigo-600 truncate max-w-full">
                        {ticket.customer_name}
                      </p>
                    )}

                    <div className="mt-3 pt-2.5 border-t border-slate-100 w-full flex items-center justify-center gap-1.5 text-xs font-bold text-slate-500">
                      {ticket.order_type === 'DINE_IN' ? (
                        <Utensils size={13} className="text-amber-600" />
                      ) : (
                        <ShoppingBag size={13} className="text-amber-600" />
                      )}
                      <span>{renderDestinationLabel(ticket)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* KOLOM KANAN: SIAP DIAMBIL / DISAJIKAN (READY) */}
          <div className="p-6 lg:p-8 bg-emerald-50/60 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-6 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-emerald-100 text-emerald-700">
                  <CheckCircle size={26} />
                </div>
                <div>
                  <h2 className="text-xl font-black text-emerald-700 tracking-wider uppercase">
                    Siap Diambil / Disajikan
                  </h2>
                  <p className="text-xs text-emerald-800/70 font-semibold">
                    Silakan ambil pesanan Anda di counter atau tunggu staf mengantar ke meja
                  </p>
                </div>
              </div>
              <span className="px-3.5 py-1.5 rounded-xl bg-emerald-200/80 text-emerald-900 font-mono text-sm font-extrabold">
                {readyList.length} Siap
              </span>
            </div>

            {readyList.length === 0 ? (
              <div className="flex-1 rounded-3xl border-2 border-dashed border-emerald-200 bg-white/40 flex flex-col items-center justify-center text-emerald-700/60 p-8 text-center">
                <CheckCircle2 size={40} className="opacity-40 mb-2" />
                <p className="text-sm font-bold">Belum ada nomor antrean yang siap diambil</p>
                <p className="text-xs mt-1">
                  Nomor antrean otomatis muncul & berbunyi saat dapur menandai pesanan READY.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 overflow-y-auto pr-1">
                {readyList.map((ticket, idx) => {
                  const isNewestCall = idx === 0 && latestCall?.id === ticket.id;
                  const isBusy = busyOrderId === ticket.id;

                  return (
                    <div
                      key={ticket.id}
                      className={`rounded-3xl p-5 text-center shadow-md border flex flex-col items-center justify-between transition-all ${
                        isNewestCall
                          ? 'bg-emerald-600 border-emerald-500 text-white ring-4 ring-emerald-300/60'
                          : 'bg-white border-emerald-200 text-emerald-950'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between gap-2">
                        {renderSourceBadge(ticket.source, isNewestCall)}
                        {isNewestCall && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase animate-pulse">
                            <BellRing size={11} /> DIPANGGIL
                          </span>
                        )}
                      </div>

                      <div className="my-3">
                        <span className="font-mono font-black text-5xl lg:text-6xl tracking-widest block">
                          #{ticket.queue_code}
                        </span>
                        {ticket.customer_name && (
                          <p
                            className={`text-sm font-extrabold mt-1 ${
                              isNewestCall ? 'text-emerald-100' : 'text-emerald-700'
                            }`}
                          >
                            {ticket.customer_name}
                          </p>
                        )}
                      </div>

                      <span
                        className={`text-xs font-extrabold uppercase tracking-wider px-3.5 py-1 rounded-full ${
                          isNewestCall
                            ? 'bg-black/20 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {renderDestinationLabel(ticket)}
                      </span>

                      {/* Aksi Staf Counter: Panggil Ulang & Tandai Sudah Diambil */}
                      <div
                        className={`mt-4 pt-3 border-t w-full grid grid-cols-2 gap-2 ${
                          isNewestCall ? 'border-white/20' : 'border-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRecallOrder(ticket.id)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                            isNewestCall
                              ? 'bg-white/15 hover:bg-white/25 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <BellRing size={12} /> Panggil Ulang
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkCollected(ticket.id)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                            isNewestCall
                              ? 'bg-white text-emerald-800 hover:bg-emerald-50'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          <CheckCircle2 size={12} /> Diambil
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Running Banner */}
      <div className="h-11 bg-slate-900 text-white px-6 flex items-center justify-between text-xs shrink-0">
        <span className="font-bold text-emerald-400 uppercase tracking-wider shrink-0 mr-4">
          INFO OUTLET:
        </span>
        <p className="truncate text-slate-200 font-medium flex-1">{runningText}</p>
        <span className="font-mono text-[11px] text-slate-400 ml-4 shrink-0">
          Auto-Sync 3s
        </span>
      </div>
    </div>
  );
}