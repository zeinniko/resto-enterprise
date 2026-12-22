import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const urlBranchId = useMemo(() => {
    if (typeof window === 'undefined') return undefined;
    const raw = new URLSearchParams(window.location.search).get('branch_id');
    return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
  }, []);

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

  // Sinkronkan state ikon fullscreen bila user menekan Esc
  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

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

  // Nada chime panggilan nomor antrean (Web Audio API, reuse 1 AudioContext)
  const playQueueCallChime = useCallback((force = false) => {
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
  }, []);

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        playQueueCallChime(true);
      }
      return next;
    });
  };

  // Bootstrap Cabang
  const initQueue = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await axios.get('/api/queue/bootstrap', {
        params: urlBranchId ? { branch_id: urlBranchId } : undefined,
        timeout: 10000,
      });
      const data = res.data?.data;
      if (!data?.branch?.id) {
        setBranch(null);
        setErrorMsg(
          res.data?.message || 'Konfigurasi cabang Monitor Antrean tidak ditemukan.'
        );
        setLoading(false);
        return;
      }

      setBranch({
        id: Number(data.branch.id),
        code: String(data.branch.code ?? ''),
        name: String(data.branch.name),
        address: String(data.branch.address ?? ''),
      });
      if (data.running_text) {
        setRunningText(data.running_text);
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;
      const fallback =
        err?.code === 'ECONNABORTED'
          ? 'Koneksi ke server Monitor Antrean timeout (lebih dari 10 detik).'
          : status
            ? `Gagal memuat konfigurasi Monitor Antrean (HTTP ${status}).`
            : 'Gagal memuat konfigurasi Monitor Antrean.';

      setBranch(null);
      setErrorMsg(serverMsg ? `${serverMsg}${status ? ` (HTTP ${status})` : ''}` : fallback);
      setLoading(false);
    }
  }, [urlBranchId]);

  useEffect(() => {
    initQueue();
  }, [initQueue]);

  // Fetch Daftar Antrean Aktif (Preparing & Ready)
  const fetchQueueActive = useCallback(
    async (silent = false) => {
      if (!branch?.id) return;
      const seq = ++fetchSeqRef.current;

      if (!silent) setLoading(true);
      else setSyncing(true);

      try {
        const res = await axios.get('/api/queue/active', {
          params: { branch_id: branch.id },
          timeout: 10000,
        });

        if (seq !== fetchSeqRef.current) return;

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
        if (seq !== fetchSeqRef.current) return;
        const status = err?.response?.status;
        const serverMsg = err?.response?.data?.message;
        const fallback =
          err?.code === 'ECONNABORTED'
            ? 'Sinkronisasi antrean timeout (lebih dari 10 detik).'
            : status
              ? `Gagal menyinkronkan data antrean (HTTP ${status}).`
              : 'Gagal menyinkronkan data antrean.';

        setErrorMsg(serverMsg ? `${serverMsg}${status ? ` (HTTP ${status})` : ''}` : fallback);
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setSyncing(false);
        }
      }
    },
    [branch?.id, playQueueCallChime]
  );

  // Polling otomatis rekursif setiap 3 detik tanpa overlap
  useEffect(() => {
    if (!branch?.id) return;

    isInitialLoadRef.current = true;
    lastCallTokenRef.current = null;

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const runLoop = async (silent: boolean) => {
      await fetchQueueActive(silent);
      if (!cancelled) {
        timeoutId = setTimeout(() => runLoop(true), 3000);
      }
    };

    runLoop(false);

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [branch?.id, fetchQueueActive]);

  const handleRetry = () => {
    if (!branch?.id) {
      initQueue();
    } else {
      fetchQueueActive(false);
    }
  };

  // Panggil ulang nomor antrean
  const handleRecallOrder = async (orderId: number) => {
    if (busyOrderId === orderId) return;
    setBusyOrderId(orderId);
    try {
      await axios.post(`/api/queue/orders/${orderId}/recall`, undefined, {
        timeout: 10000,
      });
      await fetchQueueActive(true);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal memanggil ulang nomor antrean.');
    } finally {
      setBusyOrderId(null);
    }
  };

  // Tandai pesanan sudah diambil pelanggan (READY -> SERVED)
  const handleMarkCollected = async (orderId: number) => {
    if (busyOrderId === orderId) return;
    setBusyOrderId(orderId);
    try {
      await axios.post(`/api/queue/orders/${orderId}/collected`, undefined, {
        timeout: 10000,
      });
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
    } else {
      document.exitFullscreen?.();
    }
  };

  const renderSourceBadge = (source: QueueTicket['source'], isHighlighted = false) => {
    const baseClass = isHighlighted
      ? 'bg-white/20 text-white border border-white/25'
      : 'bg-slate-100 text-slate-700 border border-slate-200';

    if (source === 'QR_TABLE') {
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${baseClass}`}
        >
          <QrCode size={12} /> QR MEJA
        </span>
      );
    }
    if (source === 'KIOSK') {
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${baseClass}`}
        >
          <Touchpad size={12} /> KIOSK
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${baseClass}`}
      >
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
                {branch ? branch.name : errorMsg ? 'Tidak Terhubung' : 'RESTO DISPLAY ANTREAN'}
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

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => playQueueCallChime(true)}
            className="px-3 py-2 rounded-xl border bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700 text-xs font-bold transition-colors"
            title="Tes suara panggilan antrean (Ding-Dong)"
          >
            Tes Suara
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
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
            onClick={handleRetry}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-slate-700"
            title="Refresh Antrean"
          >
            <RefreshCw
              size={16}
              className={loading || syncing ? 'animate-spin text-indigo-600' : ''}
            />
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
          <p className="text-base font-bold text-center">{errorMsg}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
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
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 ${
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
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors disabled:opacity-50 ${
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