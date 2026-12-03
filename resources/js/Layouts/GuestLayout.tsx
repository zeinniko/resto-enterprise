import React, { PropsWithChildren } from 'react';
import { Link } from '@inertiajs/react';
import { UtensilsCrossed, ShieldCheck, Store, BarChart3 } from 'lucide-react';

interface GuestLayoutProps extends PropsWithChildren {
    title?: string;
    subtitle?: string;
}

export default function GuestLayout({ children, title, subtitle }: GuestLayoutProps) {
    return (
        <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row font-sans text-slate-900">
            {/* PANEL KIRI: BRANDING & HIGHLIGHT SISTEM (Tampil di Desktop) */}
            <div className="hidden lg:flex lg:w-[46%] xl:w-[44%] bg-slate-900 text-white p-12 flex-col justify-between relative overflow-hidden">
                {/* Dekorasi Gradient Halus */}
                <div className="absolute -top-24 -left-24 w-96 h-96 bg-indigo-600/25 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-32 -right-24 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />

                {/* Logo */}
                <div className="relative z-10">
                    <Link href="/" className="inline-flex items-center gap-3 group">
                        <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30 group-hover:scale-105 transition-transform">
                            <UtensilsCrossed size={20} className="text-white" />
                        </div>
                        <div>
                            <span className="font-extrabold text-lg tracking-tight block leading-none">
                                RESTO<span className="text-indigo-400">ERP</span>
                            </span>
                            <span className="text-[11px] text-slate-400 font-medium">
                                Enterprise POS & Backoffice
                            </span>
                        </div>
                    </Link>
                </div>

                {/* Copywriting & Feature Highlights */}
                <div className="relative z-10 space-y-6 my-auto">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/10 text-xs font-medium text-indigo-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        Multi-Outlet & Real-Time Inventory
                    </div>

                    <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight leading-tight">
                        Kendali penuh operasional restoran dalam satu ekosistem.
                    </h1>

                    <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                        Terintegrasi langsung mulai dari kasir POS, KDS dapur, stok bahan baku FEFO,
                        hingga laporan akuntansi cabang secara otomatis.
                    </p>

                    <div className="grid grid-cols-1 gap-3.5 pt-2 max-w-md">
                        <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10">
                            <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-300 shrink-0">
                                <Store size={18} />
                            </div>
                            <div>
                                <h3 className="text-xs font-bold text-white">POS Kasir & Shift Terpadu</h3>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                    Dine-in, Take Away, Delivery Aggregator, dan rekonsiliasi shift kasir.
                                </p>
                            </div>
                        </div>

                        <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10">
                            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 shrink-0">
                                <BarChart3 size={18} />
                            </div>
                            <div>
                                <h3 className="text-xs font-bold text-white">Auto-Deduct Resep & Jurnal</h3>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                    Setiap transaksi otomatis memotong batch stok FEFO dan membentuk jurnal.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer Kiri */}
                <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-5">
                    <span className="flex items-center gap-1.5">
                        <ShieldCheck size={14} className="text-emerald-400" />
                        Role-Based Access Control
                    </span>
                    <span>v2.0 Enterprise</span>
                </div>
            </div>

            {/* PANEL KANAN: FORM AUTH */}
            <div className="flex-1 flex flex-col justify-center items-center p-6 sm:p-10">
                {/* Mobile Header Logo */}
                <div className="lg:hidden mb-8 text-center">
                    <Link href="/" className="inline-flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-200">
                            <UtensilsCrossed size={18} className="text-white" />
                        </div>
                        <span className="font-extrabold text-lg tracking-tight text-slate-900">
                            RESTO<span className="text-indigo-600">ERP</span>
                        </span>
                    </Link>
                </div>

                <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-slate-200/50 p-7 sm:p-9">
                    {(title || subtitle) && (
                        <div className="mb-6">
                            {title && (
                                <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                                    {title}
                                </h2>
                            )}
                            {subtitle && (
                                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                                    {subtitle}
                                </p>
                            )}
                        </div>
                    )}

                    {children}
                </div>

                <p className="mt-6 text-[11px] text-slate-400 text-center">
                    &copy; {new Date().getFullYear()} Resto Enterprise POS & ERP System. All rights reserved.
                </p>
            </div>
        </div>
    );
}