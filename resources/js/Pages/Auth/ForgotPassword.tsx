import React, { FormEventHandler } from 'react';
import GuestLayout from '@/Layouts/GuestLayout';
import InputError from '@/Components/InputError';
import { Head, Link, useForm } from '@inertiajs/react';
import { Mail, Send, ArrowLeft, CheckCircle2 } from 'lucide-react';

export default function ForgotPassword({ status }: { status?: string }) {
    const { data, setData, post, processing, errors } = useForm({
        email: '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('password.email'));
    };

    return (
        <GuestLayout
            title="Lupa Kata Sandi?"
            subtitle="Masukkan alamat email terdaftar dan kami akan mengirimkan tautan untuk mengatur ulang kata sandi Anda."
        >
            <Head title="Lupa Kata Sandi" />

            {status && (
                <div className="mb-5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 size={15} className="shrink-0" />
                    <span>{status}</span>
                </div>
            )}

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <label htmlFor="email" className="block text-xs font-bold text-slate-700 mb-1.5">
                        Alamat Email Terdaftar
                    </label>
                    <div className="relative">
                        <Mail size={15} className="absolute left-3.5 top-3 text-slate-400" />
                        <input
                            id="email"
                            type="email"
                            name="email"
                            value={data.email}
                            autoFocus
                            required
                            placeholder="nama@restoran.com"
                            onChange={(e) => setData('email', e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                    </div>
                    <InputError message={errors.email} className="mt-1.5 text-xs" />
                </div>

                <button
                    type="submit"
                    disabled={processing}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2"
                >
                    <Send size={14} />
                    <span>{processing ? 'Mengirim Tautan...' : 'Kirim Tautan Reset Sandi'}</span>
                </button>

                <div className="text-center pt-3 border-t border-slate-100">
                    <Link
                        href={route('login')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600"
                    >
                        <ArrowLeft size={13} /> Kembali ke Halaman Login
                    </Link>
                </div>
            </form>
        </GuestLayout>
    );
}