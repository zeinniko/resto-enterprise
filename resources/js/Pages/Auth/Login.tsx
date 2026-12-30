import React, { FormEventHandler, useState } from 'react';
import GuestLayout from '@/Layouts/GuestLayout';
import InputError from '@/Components/InputError';
import { Head, Link, useForm } from '@inertiajs/react';
import {
    Mail,
    Lock,
    Eye,
    EyeOff,
    LogIn,
    KeyRound,
    User,
    AlertCircle,
    CheckCircle2,
} from 'lucide-react';

export default function Login({
    status,
    canResetPassword,
}: {
    status?: string;
    canResetPassword: boolean;
}) {
    const [loginMode, setLoginMode] = useState<'EMAIL' | 'PIN'>('EMAIL');
    const [showPassword, setShowPassword] = useState(false);

    // State Form Breeze (Email & Password)
    const { data, setData, post, processing, errors, reset } = useForm({
        email: '',
        password: '',
        remember: false as boolean,
    });

    // State Form Quick PIN Kasir (Session-Based via route('login.pin'))
    const pinForm = useForm({
        login: '',
        pin: '',
    });

    const submitEmailLogin: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('login'), {
            onFinish: () => reset('password'),
        });
    };

    const submitPinLogin: FormEventHandler = (e) => {
        e.preventDefault();
        pinForm.post(route('login.pin'), {
            onFinish: () => pinForm.reset('pin'),
        });
    };

    return (
        <GuestLayout
            title="Selamat Datang Kembali"
            subtitle="Masuk ke akun Anda untuk mengelola operasional cabang atau membuka terminal kasir POS."
        >
            <Head title="Masuk ke Sistem" />

            {status && (
                <div className="mb-5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 size={15} className="shrink-0" />
                    <span>{status}</span>
                </div>
            )}

            {/* Switcher Mode Login */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl mb-6 text-xs font-semibold">
                <button
                    type="button"
                    onClick={() => setLoginMode('EMAIL')}
                    className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                        loginMode === 'EMAIL'
                            ? 'bg-white text-indigo-600 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <Mail size={14} /> Akun Backoffice
                </button>
                <button
                    type="button"
                    onClick={() => setLoginMode('PIN')}
                    className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                        loginMode === 'PIN'
                            ? 'bg-white text-indigo-600 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <KeyRound size={14} /> PIN Kasir POS
                </button>
            </div>

            {loginMode === 'EMAIL' ? (
                <form onSubmit={submitEmailLogin} className="space-y-4">
                    <div>
                        <label htmlFor="email" className="block text-xs font-bold text-slate-700 mb-1.5">
                            Alamat Email
                        </label>
                        <div className="relative">
                            <Mail size={15} className="absolute left-3.5 top-3 text-slate-400" />
                            <input
                                id="email"
                                type="email"
                                name="email"
                                value={data.email}
                                autoComplete="username"
                                autoFocus
                                placeholder="nama@restoran.com"
                                onChange={(e) => setData('email', e.target.value)}
                                className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                            />
                        </div>
                        <InputError message={errors.email} className="mt-1.5 text-xs" />
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label htmlFor="password" className="block text-xs font-bold text-slate-700">
                                Kata Sandi
                            </label>
                            {canResetPassword && (
                                <Link
                                    href={route('password.request')}
                                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                                >
                                    Lupa kata sandi?
                                </Link>
                            )}
                        </div>
                        <div className="relative">
                            <Lock size={15} className="absolute left-3.5 top-3 text-slate-400" />
                            <input
                                id="password"
                                type={showPassword ? 'text' : 'password'}
                                name="password"
                                value={data.password}
                                autoComplete="current-password"
                                placeholder="Masukkan kata sandi"
                                onChange={(e) => setData('password', e.target.value)}
                                className="w-full pl-10 pr-10 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                            >
                                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                        </div>
                        <InputError message={errors.password} className="mt-1.5 text-xs" />
                    </div>

                    <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                name="remember"
                                checked={data.remember}
                                onChange={(e) => setData('remember', e.target.checked)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="text-xs text-slate-600">Ingat sesi saya</span>
                        </label>
                    </div>

                    <button
                        type="submit"
                        disabled={processing}
                        className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2 mt-2"
                    >
                        <LogIn size={15} />
                        <span>{processing ? 'Memverifikasi...' : 'Masuk ke Dashboard'}</span>
                    </button>

                    {route().has('register') && (
                        <p className="text-center text-xs text-slate-500 pt-3 border-t border-slate-100">
                            Belum memiliki akun staf?{' '}
                            <Link
                                href={route('register')}
                                className="font-bold text-indigo-600 hover:text-indigo-700"
                            >
                                Daftar Sekarang
                            </Link>
                        </p>
                    )}
                </form>
            ) : (
                <form onSubmit={submitPinLogin} className="space-y-4">
                    {pinForm.errors.login && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                            <AlertCircle size={15} className="shrink-0" />
                            <span>{pinForm.errors.login}</span>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            Username atau Email Kasir
                        </label>
                        <div className="relative">
                            <User size={15} className="absolute left-3.5 top-3 text-slate-400" />
                            <input
                                type="text"
                                required
                                autoFocus
                                value={pinForm.data.login}
                                onChange={(e) => pinForm.setData('login', e.target.value)}
                                placeholder="Contoh: kasir1 atau kasir1@resto-erp.local"
                                className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            PIN Terminal POS (6 Digit)
                        </label>
                        <div className="relative">
                            <KeyRound size={15} className="absolute left-3.5 top-3 text-slate-400" />
                            <input
                                type="password"
                                inputMode="numeric"
                                maxLength={6}
                                required
                                value={pinForm.data.pin}
                                onChange={(e) => pinForm.setData('pin', e.target.value.replace(/\D/g, ''))}
                                placeholder="••••••"
                                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-[0.35em] bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                            />
                        </div>
                        <InputError message={pinForm.errors.pin} className="mt-1.5 text-xs" />
                    </div>

                    <button
                        type="submit"
                        disabled={pinForm.processing || pinForm.data.pin.length < 4}
                        className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-emerald-200 transition-all flex items-center justify-center gap-2"
                    >
                        <KeyRound size={15} />
                        <span>{pinForm.processing ? 'Membuka Terminal...' : 'Masuk ke Terminal POS'}</span>
                    </button>
                </form>
            )}
        </GuestLayout>
    );
}
