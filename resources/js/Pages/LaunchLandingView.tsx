import React, { useEffect, useMemo, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import {
  ArrowRight,
  Bell,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Crown,
  Gift,
  QrCode,
  Sparkles,
  Store,
  Ticket,
  Wifi,
} from 'lucide-react';

interface LaunchLandingProps {
  isAuthenticated?: boolean;
  homeUrl?: string;
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isLive: boolean;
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

function StoreBadges() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Google Play Badge */}
      <a
        href="#early-access"
        className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition-all"
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
          <path d="M3.61 1.814L13.793 12 3.61 22.186a1.48 1.48 0 0 1-.46-.974V2.788c0-.37.17-.716.46-.974zm11.24 11.24l2.49 2.49-9.9 5.56 7.41-8.05zm0-2.108L7.44 2.896l9.9 5.56-2.49 2.49zm3.43-.882l2.74 1.54a1 1 0 0 1 0 1.74l-2.74 1.54-2.18-2.18 2.18-2.64z" />
        </svg>
        <div className="text-left leading-tight">
          <span className="block text-[9px] uppercase tracking-wider text-slate-300 font-semibold">
            Available on
          </span>
          <span className="block text-xs font-extrabold tracking-tight">Google Play</span>
        </div>
      </a>

      {/* App Store Badge */}
      <a
        href="#early-access"
        className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition-all"
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.68-.83 1.14-1.98 1.01-3.13-.98.04-2.17.65-2.87 1.48-.63.73-1.18 1.9-1.03 3.03 1.1.08 2.21-.55 2.89-1.38z" />
        </svg>
        <div className="text-left leading-tight">
          <span className="block text-[9px] uppercase tracking-wider text-slate-300 font-semibold">
            Available on
          </span>
          <span className="block text-xs font-extrabold tracking-tight">App Store</span>
        </div>
      </a>
    </div>
  );
}

export default function LaunchLandingView({
  isAuthenticated = false,
  homeUrl = '/login',
}: LaunchLandingProps) {
  const targetMs = useMemo(() => new Date(LAUNCH_TARGET_ISO).getTime(), []);
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => getTimeLeft(targetMs));
  const [activeTab, setActiveTab] = useState<'member' | 'booking'>('member');

  useEffect(() => {
    const timer = setInterval(() => setTimeLeft(getTimeLeft(targetMs)), 1000);
    return () => clearInterval(timer);
  }, [targetMs]);

  const countdownUnits = [
    { label: 'Hari', value: pad2(timeLeft.days) },
    { label: 'Jam', value: pad2(timeLeft.hours) },
    { label: 'Menit', value: pad2(timeLeft.minutes) },
    { label: 'Detik', value: pad2(timeLeft.seconds) },
  ];

  const plans = [
    {
      name: 'Coffee Pass',
      price: 'Rp149.000',
      period: '/ bulan',
      desc: 'Cocok untuk pelanggan setia yang rutin ngopi setiap minggu.',
      benefits: ['10 cup kopi pilihan per bulan', 'Prioritas antrean QR Order', 'Bonus 500 poin loyalty'],
      highlight: false,
    },
    {
      name: 'All-Day Dining Pass',
      price: 'Rp299.000',
      period: '/ bulan',
      desc: 'Langganan paling hemat untuk makan, minum & reservasi meja.',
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
      desc: 'Satu paket langganan untuk hingga 4 anggota keluarga.',
      benefits: ['Berbagi saldo poin antar anggota', 'Cashback 15% setiap transaksi', 'Akses menu seasonal lebih awal'],
      highlight: false,
    },
  ];

  return (
    <div className="min-h-screen bg-[#FAFBF9] text-slate-900 font-sans selection:bg-emerald-100 selection:text-emerald-900">
      <Head title="RestoFlow App — Booking, Langganan & Loyalty Member" />

      {/* Top Ribbon */}
      <div className="bg-emerald-600 text-white text-[11px] font-bold tracking-wide">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-center gap-2">
          <Sparkles size={13} />
          <span>Peluncuran Resmi 1 Maret 2027 · Daftar early access untuk bonus 1.000 poin member</span>
        </div>
      </div>

      {/* Navbar */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Store size={19} />
            </div>
            <div>
              <span className="font-black text-base tracking-tight text-slate-900">
                Resto<span className="text-emerald-600">Flow</span>
              </span>
              <span className="hidden sm:inline-block ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
                COMING MAR 2027
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600">
            <a href="#aplikasi" className="hover:text-emerald-600 transition-colors">
              Fitur Aplikasi
            </a>
            <a href="#paket" className="hover:text-emerald-600 transition-colors">
              Paket Langganan
            </a>
            <a href="#early-access" className="hover:text-emerald-600 transition-colors">
              Unduh App
            </a>
          </nav>

          <Link
            href={homeUrl}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs sm:text-sm font-bold transition-colors"
          >
            {isAuthenticated ? 'Buka Panel' : 'Login Staf'}
            <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      {/* Hero Section: Kiri Copy & Countdown, Kanan Perangkat HP */}
      <section className="relative overflow-hidden py-14 lg:py-20">
        <div className="pointer-events-none absolute top-0 right-0 w-[520px] h-[520px] rounded-full bg-emerald-100/70 blur-[100px] -z-10" />
        <div className="pointer-events-none absolute bottom-0 left-0 w-[400px] h-[400px] rounded-full bg-amber-100/60 blur-[90px] -z-10" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Kolom Kiri */}
          <div className="lg:col-span-7 space-y-7">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-bold text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Aplikasi Booking, Langganan &amp; Loyalty Member
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-black tracking-tight leading-[1.1] text-slate-900">
              Pesan lebih mudah,{' '}
              <span className="text-emerald-600">berlangganan hemat</span>, dan kumpulkan{' '}
              <span className="text-amber-600">poin loyalitas</span> di HP Anda.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
              Satu aplikasi untuk booking meja &amp; paket langganan bulanan, bayar QRIS
              instan, hingga tukar poin reward tanpa repot bawa kartu fisik.
            </p>

            {/* Countdown Timer Light Mode */}
            <div className="pt-1">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-500 mb-3">
                Menuju Peluncuran · 1 Maret 2027 (WIB)
              </p>
              {timeLeft.isLive ? (
                <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-600 text-white font-extrabold text-sm shadow-sm">
                  <CheckCircle2 size={18} /> Aplikasi RestoFlow Sudah Tersedia!
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-3 max-w-md">
                  {countdownUnits.map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-2xl bg-white border border-slate-200 shadow-sm py-3.5 px-2 text-center"
                    >
                      <span className="block font-mono text-2xl sm:text-3xl font-black text-slate-900 tabular-nums">
                        {unit.value}
                      </span>
                      <span className="block text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 mt-0.5">
                        {unit.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Store Badges */}
            <div className="pt-2 space-y-2.5">
              <StoreBadges />
              <p className="text-xs text-slate-500 font-medium">
                Tersedia segera di Android &amp; iOS — notifikasi rilis otomatis saat 1 Maret 2027.
              </p>
            </div>
          </div>

          {/* Kolom Kanan: Mockup Perangkat HP Interaktif */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-[305px] sm:w-[325px]">
              {/* Soft Shadow Backdrop */}
              <div className="absolute -inset-4 bg-gradient-to-tr from-emerald-200/50 via-white to-amber-200/40 rounded-[3.5rem] blur-xl -z-10" />

              {/* Phone Bezel Frame */}
              <div className="rounded-[2.8rem] bg-slate-900 p-3 shadow-2xl shadow-slate-300/80 ring-1 ring-slate-900/10">
                <div className="rounded-[2.2rem] bg-[#F8FAFC] overflow-hidden flex flex-col">
                  {/* Status Bar + Notch */}
                  <div className="px-6 pt-3 pb-2 flex items-center justify-between text-[11px] font-bold text-slate-800 bg-white">
                    <span>09:41</span>
                    <div className="w-20 h-5 rounded-full bg-slate-900" />
                    <div className="flex items-center gap-1">
                      <Wifi size={12} />
                      <div className="w-5 h-2.5 rounded-[3px] border border-slate-800 p-[1px]">
                        <div className="w-full h-full bg-emerald-500 rounded-[1px]" />
                      </div>
                    </div>
                  </div>

                  {/* App Header */}
                  <div className="px-5 pt-2 pb-4 bg-white border-b border-slate-100">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[11px] text-slate-500 font-medium">Halo, Andi 👋</p>
                        <p className="text-sm font-black text-slate-900">RestoFlow Member</p>
                      </div>
                      <button
                        type="button"
                        aria-label="Notifikasi"
                        className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 relative"
                      >
                        <Bell size={15} />
                        <span className="w-2 h-2 rounded-full bg-emerald-500 absolute top-1.5 right-1.5" />
                      </button>
                    </div>

                    {/* Switcher di dalam layar HP */}
                    <div className="mt-3 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setActiveTab('member')}
                        className={`py-1.5 rounded-lg transition-all ${
                          activeTab === 'member'
                            ? 'bg-white text-emerald-700 shadow-sm'
                            : 'text-slate-500'
                        }`}
                      >
                        Loyalty Card
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('booking')}
                        className={`py-1.5 rounded-lg transition-all ${
                          activeTab === 'booking'
                            ? 'bg-white text-emerald-700 shadow-sm'
                            : 'text-slate-500'
                        }`}
                      >
                        Booking Pass
                      </button>
                    </div>
                  </div>

                  {/* App Body Content */}
                  <div className="p-4 space-y-3.5 min-h-[370px]">
                    {activeTab === 'member' ? (
                      <>
                        {/* Loyalty Card */}
                        <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 p-4 text-white shadow-md">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold">
                              <Crown size={11} /> GOLD MEMBER
                            </span>
                            <QrCode size={22} className="opacity-90" />
                          </div>
                          <div className="mt-4">
                            <p className="text-[10px] text-emerald-100 font-semibold uppercase tracking-wider">
                              Saldo Poin Aktif
                            </p>
                            <p className="text-2xl font-black font-mono mt-0.5">
                              12.450 <span className="text-xs font-bold text-amber-200">PTS</span>
                            </p>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-white/20 flex items-center justify-between text-[10px] font-semibold">
                            <span>ID: RF-8821</span>
                            <span className="text-amber-200">Cashback 15%</span>
                          </div>
                        </div>

                        {/* Langganan Aktif */}
                        <div className="rounded-2xl bg-white border border-slate-200 p-3.5 shadow-sm">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                                <CalendarCheck2 size={16} />
                              </div>
                              <div>
                                <p className="text-xs font-extrabold text-slate-900">
                                  All-Day Dining Pass
                                </p>
                                <p className="text-[10px] text-slate-500">Aktif s.d. 31 Mar 2027</p>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[9px] font-extrabold">
                              AKTIF
                            </span>
                          </div>
                          <div className="mt-3 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full w-3/4 rounded-full bg-emerald-500" />
                          </div>
                          <p className="text-[10px] text-slate-500 mt-1.5 font-medium">
                            Sisa 3x reservasi VIP bulan ini
                          </p>
                        </div>

                        {/* Voucher Row */}
                        <div className="rounded-2xl bg-white border border-slate-200 p-3.5 flex items-center justify-between shadow-sm">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                              <Ticket size={16} />
                            </div>
                            <div>
                              <p className="text-xs font-extrabold text-slate-900">Gratis Kopi Susu</p>
                              <p className="text-[10px] text-slate-500">Tukar 1.500 PTS</p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-bold">
                            Tukar
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Booking Meja & Langganan */}
                        <div className="rounded-2xl bg-white border border-emerald-200 p-4 shadow-sm space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                              TERKONFIRMASI
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-400">
                              #BK-2041
                            </span>
                          </div>
                          <div>
                            <p className="text-sm font-black text-slate-900">Meja VIP #04 · Window</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Sabtu, 6 Mar 2027 · 19:00 WIB · 4 Tamu
                            </p>
                          </div>
                          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 font-medium">Pembayaran</span>
                            <span className="font-extrabold text-emerald-700">Included in Pass</span>
                          </div>
                        </div>

                        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-amber-200/70 text-amber-800 flex items-center justify-center shrink-0">
                            <Gift size={18} />
                          </div>
                          <div>
                            <p className="text-xs font-extrabold text-amber-950">
                              Bonus Check-in +150 PTS
                            </p>
                            <p className="text-[10px] text-amber-800">
                              Scan QR di meja saat tiba untuk klaim poin otomatis.
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold shadow-sm"
                        >
                          + Buat Booking Baru
                        </button>
                      </>
                    )}
                  </div>

                  {/* Home Indicator */}
                  <div className="py-2 bg-white flex justify-center">
                    <div className="w-24 h-1 rounded-full bg-slate-300" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Fitur Aplikasi */}
      <section id="aplikasi" className="py-16 lg:py-20 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
              Kenapa Pelanggan Suka Aplikasi RestoFlow?
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2">
              Dirancang ringkas untuk kebutuhan sehari-hari: booking cepat, langganan hemat, dan reward instan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: CalendarCheck2,
                title: 'Booking Meja & Paket',
                desc: 'Pilih meja favorit dan jadwal kedatangan langsung dari HP tanpa perlu chat manual.',
                tint: 'bg-emerald-50 text-emerald-700',
              },
              {
                icon: Crown,
                title: 'Langganan Fleksibel',
                desc: 'Nikmati Coffee Pass atau Dining Pass bulanan dengan kuota & diskon otomatis di kasir.',
                tint: 'bg-amber-50 text-amber-700',
              },
              {
                icon: Gift,
                title: 'Poin & Voucher Loyalty',
                desc: 'Setiap transaksi langsung menambah poin yang bisa ditukar menu gratis atau potongan harga.',
                tint: 'bg-indigo-50 text-indigo-700',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-6 rounded-2xl bg-[#FAFBF9] border border-slate-200 hover:border-emerald-300 transition-colors"
              >
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${item.tint}`}>
                  <item.icon size={22} />
                </div>
                <h3 className="font-extrabold text-base text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Paket Langganan */}
      <section id="paket" className="py-16 lg:py-20 bg-[#FAFBF9]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
              Pilihan Paket Langganan Member
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              Bisa dibatalkan kapan saja · Berlaku di seluruh cabang yang terhubung.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-3xl p-7 flex flex-col border transition-all bg-white ${
                  plan.highlight
                    ? 'border-emerald-500 ring-4 ring-emerald-100 shadow-lg'
                    : 'border-slate-200 shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-black text-lg text-slate-900">{plan.name}</h3>
                  {plan.highlight && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                      TERPOPULER
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">{plan.desc}</p>

                <div className="my-6 flex items-baseline gap-1">
                  <span className="font-mono text-3xl font-black text-slate-900">{plan.price}</span>
                  <span className="text-xs font-semibold text-slate-500">{plan.period}</span>
                </div>

                <ul className="space-y-2.5 text-sm text-slate-700 flex-1 mb-7">
                  {plan.benefits.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <Check size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>

                <a
                  href="#early-access"
                  className={`w-full py-3 rounded-xl text-center text-sm font-extrabold transition-colors ${
                    plan.highlight
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
                  }`}
                >
                  Pilih Paket
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA: Available on Play Store & App Store */}
      <section id="early-access" className="py-16 bg-white border-t border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="rounded-3xl bg-emerald-50 border border-emerald-200 p-8 sm:p-12 space-y-5">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
              Siap Diluncurkan 1 Maret 2027
            </h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
              Segera unduh aplikasi RestoFlow di perangkat Android maupun iOS Anda untuk
              menikmati kemudahan booking, langganan, dan loyalty member.
            </p>
            <div className="flex justify-center pt-2">
              <StoreBadges />
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 border-t border-slate-200 bg-[#FAFBF9] text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© 2026 RestoFlow · Launching Resmi 1 Maret 2027.</p>
          <p className="font-semibold">Booking · Subscription · Loyalty Member</p>
        </div>
      </footer>
    </div>
  );
}