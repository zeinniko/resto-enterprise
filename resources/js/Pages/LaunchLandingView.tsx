import React, { useEffect, useMemo, useState } from 'react';
import { Head } from '@inertiajs/react';
import {
  ArrowRight,
  Bell,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Gift,
  MapPin,
  Music,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Ticket,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isLive: boolean;
}

type PhoneTab = 'member' | 'booking' | 'events';
type TableArea = 'Indoor' | 'Window' | 'Private';

interface Plan {
  name: string;
  price: string;
  period: string;
  desc: string;
  benefits: string[];
  highlight: boolean;
}

// Target launching: 1 Maret 2027 pukul 00:00 WIB
const LAUNCH_TARGET_ISO = '2027-03-01T00:00:00+07:00';

function getTimeLeft(targetMs: number): TimeLeft {
  const diff = Math.max(0, targetMs - Date.now());
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isLive: true };
  }
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / (1000 * 60)) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    isLive: false,
  };
}

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]';

const GOLD_TEXT = 'bg-gradient-to-r from-[#E8C975] via-[#D4AF37] to-[#B89335] bg-clip-text text-transparent';

const GOLD_BTN =
  'rf-sheen relative overflow-hidden bg-gradient-to-b from-[#E8C975] to-[#B89335] text-[#1A1407] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_24px_-12px_rgba(212,175,55,0.55)] hover:brightness-110 transition duration-300';

/* Scoped keyframes untuk komponen ini saja (tanpa mengubah CSS global). */
function ScopedStyles() {
  return (
    <style>{`
      @keyframes rf-sheen { 0% { transform: translateX(-120%) skewX(-20deg); } 100% { transform: translateX(260%) skewX(-20deg); } }
      .rf-sheen::after { content: ''; position: absolute; inset: 0; width: 40%; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent); transform: translateX(-120%) skewX(-20deg); pointer-events: none; }
      .rf-sheen:hover::after { animation: rf-sheen 0.9s ease-out; }
      @keyframes rf-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
      .rf-fade { animation: rf-fade 0.35s ease-out both; }
      .rf-grid { background-image: linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px); background-size: 56px 56px; }
      .rf-brushed { background-image: repeating-linear-gradient(115deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 3px), linear-gradient(135deg, #1b1b22 0%, #0b0b0f 45%, #1d1a12 100%); }
      @media (prefers-reduced-motion: reduce) { .rf-sheen:hover::after, .rf-fade { animation: none; } }
    `}</style>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#E8C975]">{children}</p>
  );
}

function StoreBadges({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const pad = size === 'lg' ? 'px-6 py-3.5 gap-3' : 'px-4 py-2.5 gap-2.5';
  const icon = size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';
  const title = size === 'lg' ? 'text-base' : 'text-sm';
  const base = `group rf-sheen relative overflow-hidden inline-flex items-center ${pad} rounded-xl bg-gradient-to-b from-[#1c1c24] to-[#0d0d12] border border-white/10 text-[#F5F2EB] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:-translate-y-0.5 hover:border-[#D4AF37]/50 transition duration-300 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${FOCUS_RING}`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a href="#unduh" className={base} aria-label="Unduh di Google Play">
        <svg viewBox="0 0 24 24" className={`${icon} fill-current shrink-0 text-[#E8C975]`} aria-hidden="true">
          <path d="M3.61 1.814L13.793 12 3.61 22.186a1.48 1.48 0 0 1-.46-.974V2.788c0-.37.17-.716.46-.974zm11.24 11.24l2.49 2.49-9.9 5.56 7.41-8.05zm0-2.108L7.44 2.896l9.9 5.56-2.49 2.49zm3.43-.882l2.74 1.54a1 1 0 0 1 0 1.74l-2.74 1.54-2.18-2.18 2.18-2.64z" />
        </svg>
        <span className="text-left leading-tight">
          <span className="block text-[9px] uppercase tracking-[0.18em] text-zinc-400 font-medium">Get it on</span>
          <span className={`block ${title} font-semibold tracking-tight`}>Google Play</span>
        </span>
      </a>
      <a href="#unduh" className={base} aria-label="Unduh di App Store">
        <svg viewBox="0 0 24 24" className={`${icon} fill-current shrink-0 text-[#F5F2EB]`} aria-hidden="true">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.140-2.53C4.25 17 2.94 12.450 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.68-.83 1.14-1.98 1.01-3.13-.98.04-2.170.65-2.87 1.48-.63.73-1.18 1.9-1.03 3.03 1.1.08 2.21-.55 2.89-1.38z" />
        </svg>
        <span className="text-left leading-tight">
          <span className="block text-[9px] uppercase tracking-[0.18em] text-zinc-400 font-medium">Download on the</span>
          <span className={`block ${title} font-semibold tracking-tight`}>App Store</span>
        </span>
      </a>
    </div>
  );
}

function CountdownBlock({ timeLeft, compact = false }: { timeLeft: TimeLeft; compact?: boolean }) {
  if (timeLeft.isLive) {
    return (
      <div className="rf-fade inline-flex items-center gap-2.5 px-5 py-3 rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F5F2EB] font-semibold text-sm">
        <CheckCircle2 size={18} className="text-[#E8C975]" aria-hidden="true" /> Aplikasi RestoFlow kini telah tersedia.
      </div>
    );
  }
  const units = [
    { label: 'Hari', value: pad2(timeLeft.days) },
    { label: 'Jam', value: pad2(timeLeft.hours) },
    { label: 'Menit', value: pad2(timeLeft.minutes) },
    { label: 'Detik', value: pad2(timeLeft.seconds) },
  ];
  return (
    <div
      className={`grid grid-cols-4 ${compact ? 'gap-2 max-w-xs mx-auto' : 'gap-2.5 sm:gap-3 max-w-md'}`}
      role="timer"
      aria-label={`${timeLeft.days} hari ${timeLeft.hours} jam ${timeLeft.minutes} menit menuju peluncuran`}
    >
      {units.map((u) => (
        <div
          key={u.label}
          className="relative rounded-2xl bg-gradient-to-b from-[#16161d] to-[#0b0b0f] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(232,201,117,0.18)] text-center overflow-hidden"
        >
          <div className="absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[#E8C975]/60 to-transparent" />
          <div className={compact ? 'py-2.5' : 'py-3.5 sm:py-4'}>
            <span
              className={`block font-mono tabular-nums font-semibold text-[#F5F2EB] ${compact ? 'text-xl' : 'text-2xl sm:text-[2rem]'} leading-none`}
            >
              {u.value}
            </span>
            <span className="block text-[9px] sm:text-[10px] font-medium uppercase tracking-[0.22em] text-[#D4AF37] mt-2">
              {u.label}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function PhoneMockup() {
  const [tab, setTab] = useState<PhoneTab>('member');
  // Simulasi frontend: pilihan area meja hanya state UI lokal, tanpa panggilan backend.
  const [area, setArea] = useState<TableArea>('Window');

  const tabs: { id: PhoneTab; label: string; icon: typeof Crown }[] = [
    { id: 'member', label: 'Member', icon: Crown },
    { id: 'booking', label: 'Booking', icon: CalendarCheck2 },
    { id: 'events', label: 'Events', icon: Music },
  ];

  const tableNo: Record<TableArea, string> = { Indoor: '#11', Window: '#04', Private: '#P2' };

  return (
    <div className="relative w-full max-w-[300px] sm:max-w-[320px] mx-auto">
      <div className="pointer-events-none absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgba(212,175,55,0.16),transparent)] blur-2xl" />
      {/* Titanium frame */}
      <div className="relative rounded-[3rem] p-[3px] bg-gradient-to-br from-[#5a5a63] via-[#26262c] to-[#4a4538] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.06)]">
        <div className="rounded-[2.85rem] bg-black p-[9px]">
          <div className="relative rounded-[2.4rem] bg-[#0A0A0D] overflow-hidden flex flex-col h-[600px]">
            {/* Status bar + Dynamic Island */}
            <div className="relative px-7 pt-3.5 pb-2 flex items-center justify-between text-[11px] font-semibold text-[#F5F2EB]">
              <span className="font-mono tabular-nums">09:41</span>
              <div className="absolute left-1/2 -translate-x-1/2 top-2.5 w-[92px] h-[26px] rounded-full bg-black ring-1 ring-white/5" />
              <div className="flex items-center gap-1">
                <Wifi size={12} aria-hidden="true" />
                <div className="w-5 h-2.5 rounded-[3px] border border-white/70 p-[1px]">
                  <div className="w-4/5 h-full bg-[#F5F2EB] rounded-[1px]" />
                </div>
              </div>
            </div>

            {/* App header */}
            <div className="px-5 pt-2 pb-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] text-zinc-400">Selamat malam, Andi</p>
                <p className="text-sm font-semibold text-[#F5F2EB] tracking-tight">
                  Resto<span className={GOLD_TEXT}>Flow</span> Priority
                </p>
              </div>
              <button
                type="button"
                aria-label="Notifikasi"
                className={`relative w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-zinc-300 ${FOCUS_RING}`}
              >
                <Bell size={14} aria-hidden="true" />
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
              </button>
            </div>

            {/* Body */}
            <div
              key={tab}
              id={`phone-panel-${tab}`}
              role="tabpanel"
              aria-labelledby={`phone-tab-${tab}`}
              className="rf-fade flex-1 px-4 space-y-3 overflow-hidden"
            >
              {tab === 'member' && (
                <>
                  <div className="relative rf-brushed rounded-2xl p-4 border border-[#D4AF37]/30 shadow-[inset_0_1px_0_rgba(232,201,117,0.25)] overflow-hidden">
                    <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-[#D4AF37]/15 blur-2xl" />
                    <div className="relative flex items-start justify-between">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#D4AF37]/40 text-[9px] font-semibold tracking-[0.18em] text-[#E8C975]">
                        <Crown size={10} aria-hidden="true" /> PRIORITY GOLD
                      </span>
                      <div className="w-10 h-10 rounded-lg bg-[#F5F2EB] flex items-center justify-center text-[#0A0A0D]">
                        <QrCode size={26} aria-hidden="true" />
                      </div>
                    </div>
                    <p className="relative mt-3 text-[9px] uppercase tracking-[0.22em] text-zinc-400">Saldo Poin</p>
                    <p className="relative font-mono tabular-nums text-2xl font-semibold text-[#F5F2EB]">
                      12.450 <span className="text-xs text-[#E8C975]">PTS</span>
                    </p>
                    <div className="relative mt-3 pt-2.5 border-t border-white/10 flex justify-between text-[10px]">
                      <span className="font-mono tabular-nums text-zinc-300">ID RF-8821</span>
                      <span className="text-[#E8C975]">Cashback 15%</span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#13131A] border border-white/[0.08] p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#F5F2EB]">All-Day Dining Pass</p>
                      <span className="text-[9px] font-semibold tracking-wider text-[#E8C975]">AKTIF</span>
                    </div>
                    <div className="mt-2.5 h-1 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-[#B89335] to-[#E8C975]" />
                    </div>
                    <p className="text-[10px] text-zinc-400 mt-1.5">Sisa 3x reservasi VIP · s.d. 31 Mar 2027</p>
                  </div>

                  <div className="rounded-2xl bg-[#13131A] border border-white/[0.08] p-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/10 text-[#E8C975] flex items-center justify-center">
                        <Ticket size={15} aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#F5F2EB]">Signature Coffee</p>
                        <p className="text-[10px] text-zinc-400 font-mono tabular-nums">Tukar 1.500 PTS</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#E8C975] to-[#B89335] text-[#1A1407] text-[10px] font-semibold">
                      Redeem
                    </span>
                  </div>
                </>
              )}

              {tab === 'booking' && (
                <>
                  <div className="relative rounded-2xl bg-[#13131A] border border-[#D4AF37]/30 p-4 overflow-hidden">
                    <div className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-[#E8C975]/70 to-transparent" />
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-[9px] font-semibold tracking-[0.18em] text-[#E8C975]">
                        <CheckCircle2 size={11} aria-hidden="true" /> TERKONFIRMASI
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-zinc-400">#BK-2041</span>
                    </div>
                    <p className="mt-2.5 text-base font-semibold text-[#F5F2EB] tracking-tight">
                      Meja VIP <span className="font-mono tabular-nums">{tableNo[area]}</span> · {area}
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-zinc-300">
                      <span className="inline-flex items-center gap-1.5"><Clock size={11} className="text-[#D4AF37]" aria-hidden="true" /> Sab, 6 Mar · 19:00</span>
                      <span className="inline-flex items-center gap-1.5"><Users size={11} className="text-[#D4AF37]" aria-hidden="true" /> 4 Tamu</span>
                    </div>
                    {/* Tiket perforasi */}
                    <div className="my-3 border-t border-dashed border-white/15" />
                    <div className="flex justify-between text-[10px]">
                      <span className="text-zinc-400">Pembayaran</span>
                      <span className="text-[#E8C975] font-semibold">Included in Pass</span>
                    </div>
                  </div>

                  <div>
                    <p className="text-[9px] uppercase tracking-[0.22em] text-zinc-400 mb-1.5 px-0.5">Pilih Area (simulasi)</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Indoor', 'Window', 'Private'] as TableArea[]).map((a) => (
                        <button
                          key={a}
                          type="button"
                          aria-pressed={area === a}
                          onClick={() => setArea(a)}
                          className={`py-2 rounded-lg text-[10px] font-semibold border transition duration-300 ${FOCUS_RING} ${
                            area === a
                              ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#E8C975]'
                              : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-gradient-to-r from-[#D4AF37]/15 to-transparent border border-[#D4AF37]/25 p-3 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/20 text-[#E8C975] flex items-center justify-center shrink-0">
                      <Gift size={15} aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#F5F2EB]">Bonus Check-in <span className="font-mono tabular-nums">+150 PTS</span></p>
                      <p className="text-[10px] text-zinc-400">Scan QR di meja saat tiba.</p>
                    </div>
                  </div>
                </>
              )}

              {tab === 'events' && (
                <>
                  <p className="text-[9px] uppercase tracking-[0.22em] text-[#E8C975] px-0.5">Live Highlights</p>
                  {[
                    { tag: 'MALAM INI', title: 'Acoustic Weekend Night', meta: 'Jumat · 20:30 · Lounge Stage', icon: Music },
                    { tag: 'MEMBER ONLY', title: 'Private Tasting: Reserve Wine', meta: 'Kuota 24 kursi · Gold+', icon: Star },
                    { tag: 'SEASONAL', title: 'Menu Musim Semi 2027', meta: 'Akses awal untuk member', icon: Sparkles },
                  ].map((e, i) => (
                    <div
                      key={e.title}
                      className="relative rounded-2xl bg-[#13131A] border border-white/[0.08] p-3.5 flex gap-3 overflow-hidden"
                    >
                      <div
                        className={`w-14 h-14 shrink-0 rounded-xl flex items-center justify-center text-[#E8C975] border border-[#D4AF37]/25 ${
                          i === 0 ? 'bg-gradient-to-br from-[#3a2f12] to-[#0d0d12]' : 'bg-gradient-to-br from-[#1f1f27] to-[#0d0d12]'
                        }`}
                      >
                        <e.icon size={20} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[8px] font-semibold tracking-[0.2em] text-[#D4AF37]">{e.tag}</span>
                        <p className="text-xs font-semibold text-[#F5F2EB] truncate">{e.title}</p>
                        <p className="text-[10px] text-zinc-400 truncate">{e.meta}</p>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>

            {/* Bottom tab bar */}
            <div className="mt-3 border-t border-white/[0.08] bg-[#0D0D12]/95 backdrop-blur-md px-3 pt-2 pb-1">
              <div role="tablist" aria-label="Navigasi aplikasi RestoFlow" className="grid grid-cols-3">
                {tabs.map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      id={`phone-tab-${t.id}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls={`phone-panel-${t.id}`}
                      onClick={() => setTab(t.id)}
                      className={`flex flex-col items-center gap-0.5 py-1.5 rounded-lg text-[10px] font-medium transition-colors duration-300 ${FOCUS_RING} ${
                        active ? 'text-[#E8C975]' : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      <t.icon size={17} aria-hidden="true" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-center pt-2 pb-1.5">
                <div className="w-28 h-1 rounded-full bg-white/70" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function BentoCard({
  className = '',
  icon: Icon,
  kicker,
  title,
  desc,
  children,
}: {
  className?: string;
  icon: typeof Crown;
  kicker: string;
  title: string;
  desc: string;
  children?: React.ReactNode;
}) {
  return (
    <article
      className={`group relative rounded-3xl bg-gradient-to-b from-[#13131A] to-[#0D0D12] border border-white/[0.08] p-6 sm:p-7 overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-[#D4AF37]/40 hover:-translate-y-0.5 transition duration-300 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${className}`}
    >
      <div className="pointer-events-none absolute -top-24 -right-24 w-56 h-56 rounded-full bg-[#D4AF37]/0 group-hover:bg-[#D4AF37]/[0.08] blur-3xl transition duration-500" />
      <div className="relative flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#E8C975] flex items-center justify-center">
          <Icon size={17} aria-hidden="true" />
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#E8C975]">{kicker}</span>
      </div>
      <h3 className="relative mt-5 text-lg sm:text-xl font-semibold tracking-tight text-[#F5F2EB]">{title}</h3>
      <p className="relative mt-2 text-sm text-zinc-400 leading-relaxed max-w-md">{desc}</p>
      {children && <div className="relative mt-6">{children}</div>}
    </article>
  );
}

export default function LaunchLandingView() {
  const targetMs = useMemo(() => new Date(LAUNCH_TARGET_ISO).getTime(), []);
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => getTimeLeft(targetMs));

  useEffect(() => {
    const timer = setInterval(() => setTimeLeft(getTimeLeft(targetMs)), 1000);
    return () => clearInterval(timer);
  }, [targetMs]);

  const plans: Plan[] = [
    {
      name: 'Coffee Pass',
      price: 'Rp149.000',
      period: '/ bulan',
      desc: 'Untuk penikmat kopi yang menjadikan setiap kunjungan sebuah ritual.',
      benefits: ['10 cup kopi pilihan per bulan', 'Prioritas antrean QR Order', 'Bonus 500 poin loyalty'],
      highlight: false,
    },
    {
      name: 'All-Day Dining Pass',
      price: 'Rp299.000',
      period: '/ bulan',
      desc: 'Privilege paling lengkap untuk bersantap, bersulang & reservasi meja.',
      benefits: [
        'Diskon 20% semua menu setiap hari',
        'Gratis reservasi meja VIP (4x/bulan)',
        'Tier Gold Member + Double Poin',
        'Voucher ulang tahun Rp100.000',
      ],
      highlight: true,
    },
    {
      name: 'Family & Group Pass',
      price: 'Rp499.000',
      period: '/ bulan',
      desc: 'Satu membership untuk berbagi momen dengan hingga 4 anggota keluarga.',
      benefits: ['Berbagi saldo poin antar anggota', 'Cashback 15% setiap transaksi', 'Akses menu seasonal lebih awal'],
      highlight: false,
    },
  ];

  const matrix: { label: string; values: [boolean, boolean, boolean] }[] = [
    { label: 'QR Order prioritas', values: [true, true, true] },
    { label: 'Reservasi meja VIP', values: [false, true, true] },
    { label: 'Double poin & tier Gold', values: [false, true, false] },
    { label: 'Berbagi poin keluarga', values: [false, false, true] },
  ];

  const navLink = `text-sm text-zinc-300 hover:text-[#E8C975] transition-colors duration-300 rounded ${FOCUS_RING}`;

  return (
    <div className="min-h-screen bg-[#070709] text-[#F5F2EB] font-sans antialiased selection:bg-[#D4AF37]/30 selection:text-[#F5F2EB] overflow-x-hidden">
      <Head title="RestoFlow App — Priority Booking, Membership & Loyalty" />
      <ScopedStyles />

      {/* Ambient layers */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-0">
        <div className="absolute inset-0 rf-grid [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[600px] bg-[radial-gradient(closest-side,rgba(212,175,55,0.10),transparent)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.65))]" />
      </div>

      <div className="relative">
        {/* Announcement ribbon */}
        <div className="border-b border-[#D4AF37]/20 bg-gradient-to-r from-[#0D0D12] via-[#1a160b] to-[#0D0D12] text-[11px] tracking-wide">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center gap-2 text-center text-zinc-300">
            <Sparkles size={12} className="shrink-0 text-[#E8C975]" aria-hidden="true" />
            <span>
              Peluncuran Resmi <span className="text-[#E8C975] font-medium">1 Maret 2027</span>
              <span className="mx-2 text-white/20">|</span>
              Bonus <span className="font-mono tabular-nums text-[#E8C975]">1.000</span> poin untuk member perdana
            </span>
          </div>
        </div>

        {/* Header */}
        <header className="sticky top-0 z-40 bg-[#070709]/75 backdrop-blur-md border-b border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <a href="#" className={`flex items-center gap-2.5 rounded-lg ${FOCUS_RING}`} aria-label="RestoFlow beranda">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#E8C975] via-[#D4AF37] to-[#8a6d22] p-px">
                <span className="w-full h-full rounded-[11px] bg-[#0D0D12] flex items-center justify-center text-[#E8C975]">
                  <Crown size={17} aria-hidden="true" />
                </span>
              </span>
              <span className="font-semibold text-base tracking-tight">
                Resto<span className={GOLD_TEXT}>Flow</span>
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full border border-[#D4AF37]/30 text-[9px] font-semibold tracking-[0.18em] text-[#E8C975]">
                LAUNCHING MAR 2027
              </span>
            </a>
            <nav aria-label="Navigasi utama" className="flex items-center gap-4 sm:gap-8">
              <a href="#aplikasi" className={`hidden md:inline ${navLink}`}>Pengalaman</a>
              <a href="#paket" className={`hidden md:inline ${navLink}`}>Membership</a>
              <a href="#unduh" className={`hidden md:inline ${navLink}`}>Unduh</a>
              <a href="#unduh" className={`${GOLD_BTN} px-4 py-2 rounded-full text-xs font-semibold ${FOCUS_RING}`}>
                Dapatkan Akses
              </a>
            </nav>
          </div>
        </header>

        <main>
          {/* Hero */}
          <section className="relative py-16 lg:py-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-10 items-center">
              <div className="lg:col-span-7 space-y-8">
                <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border border-white/10 bg-white/[0.03] text-xs text-zinc-300">
                  <span className="relative flex w-2 h-2">
                    <span className="absolute inset-0 rounded-full bg-[#D4AF37] opacity-60 animate-ping motion-reduce:animate-none" />
                    <span className="relative w-2 h-2 rounded-full bg-[#E8C975]" />
                  </span>
                  Priority Booking · Membership · Loyalty
                </div>

                <h1 className="text-[2.5rem] sm:text-5xl lg:text-[3.75rem] font-semibold tracking-tight leading-[1.03] text-[#F5F2EB]">
                  Setiap kunjungan,{' '}
                  <span className={GOLD_TEXT}>diperlakukan istimewa.</span>
                </h1>

                <p className="text-base sm:text-lg text-zinc-300 max-w-xl leading-relaxed">
                  Reservasi meja VIP, pesan & bayar lewat QR, hingga privilege member yang otomatis
                  aktif di kasir — semuanya dalam satu aplikasi yang elegan.
                </p>

                <div className="space-y-3">
                  <Eyebrow>Menuju Peluncuran · 1 Maret 2027 (WIB)</Eyebrow>
                  <CountdownBlock timeLeft={timeLeft} />
                </div>

                <div className="space-y-4">
                  <StoreBadges />
                  <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-400">
                    {[
                      { icon: Smartphone, t: 'iOS & Android' },
                      { icon: QrCode, t: 'Single QR' },
                      { icon: MapPin, t: 'Berlaku di Seluruh Outlet' },
                    ].map((x) => (
                      <li key={x.t} className="inline-flex items-center gap-1.5">
                        <x.icon size={13} className="text-[#D4AF37]" aria-hidden="true" />
                        {x.t}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="lg:col-span-5">
                <PhoneMockup />
              </div>
            </div>
          </section>

          {/* Bento */}
          <section id="aplikasi" className="py-20 lg:py-28 border-t border-white/[0.08] scroll-mt-16">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl mb-12 lg:mb-16 space-y-4">
                <Eyebrow>Pengalaman</Eyebrow>
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight leading-[1.05]">
                  Dirancang untuk malam yang <span className={GOLD_TEXT}>tak terburu-buru.</span>
                </h2>
                <p className="text-zinc-400 text-base leading-relaxed">
                  Dari meja favorit hingga voucher eksklusif — semua privilege Anda berada dalam genggaman.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-6 gap-4 lg:gap-5">
                <BentoCard
                  className="md:col-span-4 md:row-span-2"
                  icon={CalendarCheck2}
                  kicker="Priority Table"
                  title="Reservasi VIP dalam tiga ketukan, tanpa chat manual."
                  desc="Pilih area, jam, dan jumlah tamu. Konfirmasi instan dengan pass digital yang siap dipindai saat Anda tiba."
                >
                  <div className="grid grid-cols-6 gap-2 max-w-md" aria-hidden="true">
                    {Array.from({ length: 18 }).map((_, i) => {
                      const vip = i === 3 || i === 4;
                      const taken = [1, 7, 10, 14, 16].includes(i);
                      return (
                        <div
                          key={i}
                          className={`h-9 rounded-lg border text-[9px] font-mono flex items-center justify-center ${
                            vip
                              ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#E8C975]'
                              : taken
                                ? 'border-white/5 bg-white/[0.02] text-zinc-600'
                                : 'border-white/10 bg-white/[0.04] text-zinc-400'
                          }`}
                        >
                          {pad2(i + 1)}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#D4AF37]/30 bg-black/30 text-[11px] text-zinc-300">
                    <CheckCircle2 size={12} className="text-[#E8C975]" aria-hidden="true" />
                    Meja VIP <span className="font-mono tabular-nums">#04</span> terkonfirmasi · 19:00
                  </div>
                </BentoCard>

                <BentoCard
                  className="md:col-span-2"
                  icon={Zap}
                  kicker="QR Order"
                  title="Pesan & bayar QRIS instan."
                  desc="Scan di meja, pilih menu, selesai tanpa menunggu bill."
                >
                  <div className="flex items-center justify-between rounded-xl bg-black/30 border border-white/10 px-3 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 text-zinc-300"><CreditCard size={14} className="text-[#D4AF37]" aria-hidden="true" /> QRIS</span>
                    <span className="font-mono tabular-nums text-[#E8C975]">Rp186.000 ✓</span>
                  </div>
                </BentoCard>

                <BentoCard
                  className="md:col-span-2"
                  icon={Crown}
                  kicker="Tiered Membership"
                  title="Perks otomatis di kasir."
                  desc="Diskon & poin langsung terhitung sesuai tier Anda."
                >
                  <div className="flex gap-1.5" aria-hidden="true">
                    {['Silver', 'Gold', 'Black'].map((t, i) => (
                      <span
                        key={t}
                        className={`flex-1 text-center py-1.5 rounded-lg text-[10px] font-semibold border ${
                          i === 1 ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#E8C975]' : 'border-white/10 text-zinc-500'
                        }`}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </BentoCard>

                <BentoCard
                  className="md:col-span-6"
                  icon={Gift}
                  kicker="Exclusive Drops"
                  title="Event member-only & voucher reward yang selalu terasa baru."
                  desc="Akses awal ke malam akustik, private tasting, hingga menu seasonal — tukar poin menjadi pengalaman."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { t: 'Acoustic Weekend', m: 'Jumat · 20:30' },
                      { t: 'Voucher Rp100.000', m: 'Tukar 5.000 PTS' },
                      { t: 'Seasonal Preview', m: 'Gold+ early access' },
                    ].map((d) => (
                      <div key={d.t} className="rounded-xl bg-black/30 border border-white/10 px-4 py-3 flex items-center justify-between">
                        <div>
                          <p className="text-sm text-[#F5F2EB]">{d.t}</p>
                          <p className="text-[11px] text-zinc-400">{d.m}</p>
                        </div>
                        <ArrowRight size={14} className="text-[#D4AF37]" aria-hidden="true" />
                      </div>
                    ))}
                  </div>
                </BentoCard>
              </div>
            </div>
          </section>

          {/* Membership */}
          <section id="paket" className="relative py-20 lg:py-28 border-t border-white/[0.08] scroll-mt-16">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-2xl mx-auto mb-14 space-y-4">
                <Eyebrow>Membership</Eyebrow>
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight leading-[1.05]">
                  Pilih pass, nikmati <span className={GOLD_TEXT}>privilege setiap hari.</span>
                </h2>
                <p className="text-zinc-400">Berlaku di seluruh cabang terhubung · Fleksibel, bisa dibatalkan kapan saja.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-5 items-stretch">
                {plans.map((plan) => (
                  <div
                    key={plan.name}
                    className={
                      plan.highlight
                        ? 'relative rounded-[1.75rem] p-px bg-gradient-to-b from-[#E8C975] via-[#D4AF37]/40 to-[#B89335]/20 lg:-my-3 shadow-[0_30px_80px_-30px_rgba(212,175,55,0.35)]'
                        : 'relative rounded-[1.75rem] p-px bg-white/[0.08]'
                    }
                  >
                    <div
                      className={`relative h-full rounded-[calc(1.75rem-1px)] p-7 sm:p-8 flex flex-col overflow-hidden ${
                        plan.highlight ? 'bg-[#0F0E0B]' : 'bg-gradient-to-b from-[#13131A] to-[#0D0D12]'
                      }`}
                    >
                      {plan.highlight && (
                        <div className="pointer-events-none absolute -top-24 -right-16 w-64 h-64 rounded-full bg-[radial-gradient(closest-side,rgba(212,175,55,0.22),transparent)]" />
                      )}
                      <div className="relative flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-lg tracking-tight">{plan.name}</h3>
                        {plan.highlight && (
                          <span className="px-2.5 py-1 rounded-full bg-gradient-to-b from-[#E8C975] to-[#B89335] text-[#1A1407] text-[9px] font-bold tracking-[0.18em]">
                            TERPOPULER
                          </span>
                        )}
                      </div>
                      <p className="relative text-sm text-zinc-400 mt-2 leading-relaxed">{plan.desc}</p>

                      <div className="relative my-7 flex items-baseline gap-1.5">
                        <span className={`font-mono tabular-nums text-3xl sm:text-4xl font-semibold ${plan.highlight ? GOLD_TEXT : 'text-[#F5F2EB]'}`}>
                          {plan.price}
                        </span>
                        <span className="text-sm text-zinc-400">{plan.period}</span>
                      </div>

                      <ul className="relative space-y-3 text-sm text-zinc-300 flex-1 mb-8 border-t border-white/[0.08] pt-6">
                        {plan.benefits.map((b) => (
                          <li key={b} className="flex items-start gap-2.5">
                            <Check size={16} className="text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>

                      <a
                        href="#unduh"
                        className={`relative w-full py-3 rounded-full text-center text-sm font-semibold ${FOCUS_RING} ${
                          plan.highlight
                            ? GOLD_BTN
                            : 'border border-white/15 text-[#F5F2EB] hover:border-[#D4AF37]/50 hover:text-[#E8C975] transition duration-300'
                        }`}
                      >
                        Dapatkan Saat Rilis
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              {/* Privilege matrix */}
              <div className="mt-14 rounded-2xl border border-white/[0.08] bg-[#0D0D12]/80 overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <caption className="sr-only">Perbandingan privilege antar paket</caption>
                  <thead>
                    <tr className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">
                      <th scope="col" className="text-left font-medium px-5 py-3.5">Privilege</th>
                      {plans.map((p) => (
                        <th key={p.name} scope="col" className={`font-medium px-3 py-3.5 ${p.highlight ? 'text-[#E8C975]' : ''}`}>
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.map((row) => (
                      <tr key={row.label} className="border-t border-white/[0.06]">
                        <th scope="row" className="text-left font-normal text-zinc-300 px-5 py-3">{row.label}</th>
                        {row.values.map((v, i) => (
                          <td key={i} className="text-center px-3 py-3">
                            {v ? (
                              <Check size={15} className="inline text-[#D4AF37]" aria-label="Termasuk" />
                            ) : (
                              <span className="text-zinc-600" aria-label="Tidak termasuk">—</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-center text-xs text-zinc-400 inline-flex w-full items-center justify-center gap-1.5">
                <ShieldCheck size={13} className="text-[#D4AF37]" aria-hidden="true" /> Pembayaran aman · Tanpa biaya tersembunyi
              </p>
            </div>
          </section>

          {/* How it works */}
          <section className="py-20 lg:py-28 border-t border-white/[0.08]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl mb-12 space-y-4">
                <Eyebrow>Cara Kerja</Eyebrow>
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.05]">Tiga langkah menuju meja terbaik.</h2>
              </div>
              <ol className="grid grid-cols-1 md:grid-cols-3 gap-px rounded-3xl overflow-hidden bg-white/[0.08] border border-white/[0.08]">
                {[
                  { n: '01', t: 'Download App', d: 'Unduh RestoFlow di App Store atau Google Play saat rilis 1 Maret 2027.' },
                  { n: '02', t: 'Aktivasi Akun & Tier', d: 'Daftar dalam hitungan detik dan pilih pass yang sesuai gaya Anda.' },
                  { n: '03', t: 'Booking, Order & Nikmati', d: 'Reservasi, pesan via QR, dan privilege aktif otomatis di setiap outlet.' },
                ].map((s) => (
                  <li key={s.n} className="bg-[#0D0D12] p-7 sm:p-8">
                    <span className="font-mono tabular-nums text-sm text-[#D4AF37]">{s.n}</span>
                    <h3 className="mt-4 text-lg font-semibold tracking-tight">{s.t}</h3>
                    <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{s.d}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Download CTA */}
          <section id="unduh" className="py-20 lg:py-28 scroll-mt-16">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="relative rounded-[2rem] p-px bg-gradient-to-b from-[#D4AF37]/50 via-white/[0.08] to-white/[0.04]">
                <div className="relative rounded-[calc(2rem-1px)] bg-[#0B0B0F] px-6 py-14 sm:px-12 sm:py-20 text-center overflow-hidden">
                  <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[640px] h-[360px] bg-[radial-gradient(closest-side,rgba(232,201,117,0.18),transparent)]" />
                  <div className="relative space-y-6">
                    <Eyebrow>Rilis Resmi · 1 Maret 2027</Eyebrow>
                    <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.05]">
                      Meja Anda <span className={GOLD_TEXT}>sudah menunggu.</span>
                    </h2>
                    <p className="text-zinc-300 max-w-xl mx-auto leading-relaxed">
                      Unduh RestoFlow di Android maupun iOS dan klaim bonus 1.000 poin sebagai member perdana.
                    </p>
                    <CountdownBlock timeLeft={timeLeft} compact />
                    <div className="flex justify-center pt-2">
                      <StoreBadges size="lg" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>

        <footer className="border-t border-white/[0.08] py-10 text-xs text-zinc-400">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-5">
            <div className="flex items-center gap-2">
              <Crown size={14} className="text-[#D4AF37]" aria-hidden="true" />
              <p>© 2026 RestoFlow · Launching Resmi 1 Maret 2027.</p>
            </div>
            <nav aria-label="Navigasi footer" className="flex items-center gap-6">
              <a href="#aplikasi" className={`hover:text-[#E8C975] transition-colors rounded ${FOCUS_RING}`}>Pengalaman</a>
              <a href="#paket" className={`hover:text-[#E8C975] transition-colors rounded ${FOCUS_RING}`}>Membership</a>
              <a href="#unduh" className={`hover:text-[#E8C975] transition-colors rounded ${FOCUS_RING}`}>Unduh</a>
            </nav>
          </div>
        </footer>
      </div>
    </div>
  );
}
