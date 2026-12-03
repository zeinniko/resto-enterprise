import React, { FormEventHandler } from 'react';
import GuestLayout from '@/Layouts/GuestLayout';
import { Head, Link, useForm } from '@inertiajs/react';
import { MailCheck, Send, LogOut, CheckCircle2 } from 'lucide-react';

export default function VerifyEmail({ status }: { status?: string }) {
    const { post, processing } = useForm({});

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('verification.send'));
    };

    return (
        <GuestLayout
            title="Verifikasi Email Anda"
            subtitle="Terima kasih telah mendaftar. Silakan klik tautan verifikasi yang baru saja kami kirimkan ke email Anda."
        >
            <Head title="Verifikasi Email" />

            <div className="mb-5 p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 flex items-center gap-3 text-xs text-indigo-900">
                <MailCheck size={22} className="text-indigo-600 shrink-0" />
                <span>
                    Jika belum menerima email, periksa folder <strong>Spam/Promosi</strong> atau
                    kirim ulang tautan di bawah ini.
                </span>
            </div>

            {status === 'verification-link-sent' && (
                <div className="mb-5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 size={15} className="shrink-0" />
                    <span>Tautan verifikasi baru telah dikirim ke alamat email Anda.</span>
                </div>
            )}

            <form onSubmit={submit} className="space-y-4">
                <button
                    type="submit"
                    disabled={processing}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2"
                >
                    <Send size={14} />
                    <span>{processing ? 'Mengirim...' : 'Kirim Ulang Email Verifikasi'}</span>
                </button>

                <div className="text-center pt-3 border-t border-slate-100">
                    <Link
                        href={route('logout')}
                        method="post"
                        as="button"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600"
                    >
                        <LogOut size={13} /> Keluar dari Akun
                    </Link>
                </div>
            </form>
        </GuestLayout>
    );
}