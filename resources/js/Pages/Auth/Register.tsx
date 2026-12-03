import React, { FormEventHandler, useState } from 'react';
import GuestLayout from '@/Layouts/GuestLayout';
import InputError from '@/Components/InputError';
import { Head, Link, useForm } from '@inertiajs/react';
import { User, Mail, Lock, Eye, EyeOff, UserPlus } from 'lucide-react';

export default function Register() {
    const [showPassword, setShowPassword] = useState(false);

    const { data, setData, post, processing, errors, reset } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('register'), {
            onFinish: () => reset('password', 'password_confirmation'),
        });
    };

    return (
        <GuestLayout
            title="Buat Akun Staf Baru"
            subtitle="Daftarkan akun pengguna untuk mendapatkan akses ke sistem ERP & POS."
        >
            <Head title="Daftar Akun" />

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <label htmlFor="name" className="block text-xs font-bold text-slate-700 mb-1.5">
                        Nama Lengkap
                    </label>
                    <div className="relative">
                        <User size={15} className="absolute left-3.5 top-3 text-slate-400" />
                        <input
                            id="name"
                            name="name"
                            type="text"
                            value={data.name}
                            autoComplete="name"
                            autoFocus
                            required
                            placeholder="Nama lengkap staf"
                            onChange={(e) => setData('name', e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                    </div>
                    <InputError message={errors.name} className="mt-1.5 text-xs" />
                </div>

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
                            required
                            placeholder="nama@restoran.com"
                            onChange={(e) => setData('email', e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                    </div>
                    <InputError message={errors.email} className="mt-1.5 text-xs" />
                </div>

                <div>
                    <label htmlFor="password" className="block text-xs font-bold text-slate-700 mb-1.5">
                        Kata Sandi
                    </label>
                    <div className="relative">
                        <Lock size={15} className="absolute left-3.5 top-3 text-slate-400" />
                        <input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            name="password"
                            value={data.password}
                            autoComplete="new-password"
                            required
                            placeholder="Minimal 8 karakter"
                            onChange={(e) => setData('password', e.target.value)}
                            className="w-full pl-10 pr-10 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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

                <div>
                    <label
                        htmlFor="password_confirmation"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                        Konfirmasi Kata Sandi
                    </label>
                    <div className="relative">
                        <Lock size={15} className="absolute left-3.5 top-3 text-slate-400" />
                        <input
                            id="password_confirmation"
                            type={showPassword ? 'text' : 'password'}
                            name="password_confirmation"
                            value={data.password_confirmation}
                            autoComplete="new-password"
                            required
                            placeholder="Ulangi kata sandi"
                            onChange={(e) => setData('password_confirmation', e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                    </div>
                    <InputError message={errors.password_confirmation} className="mt-1.5 text-xs" />
                </div>

                <button
                    type="submit"
                    disabled={processing}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2 mt-2"
                >
                    <UserPlus size={15} />
                    <span>{processing ? 'Mendaftarkan...' : 'Daftar Akun'}</span>
                </button>

                <p className="text-center text-xs text-slate-500 pt-3 border-t border-slate-100">
                    Sudah punya akun?{' '}
                    <Link
                        href={route('login')}
                        className="font-bold text-indigo-600 hover:text-indigo-700"
                    >
                        Masuk di sini
                    </Link>
                </p>
            </form>
        </GuestLayout>
    );
}