// resources/js/Components/UI/FormModal.tsx
import React from 'react';
import { X } from 'lucide-react';

interface FormModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  onSubmit: (e: React.FormEvent) => void;
  processing?: boolean;
  submitLabel?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  children: React.ReactNode;
}

export default function FormModal({
  isOpen,
  onClose,
  title,
  onSubmit,
  processing = false,
  submitLabel = 'Simpan',
  maxWidth = 'md',
  children,
}: FormModalProps) {
  if (!isOpen) return null;

  const widthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
  }[maxWidth];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div
        data-tour="form-modal"
        className={`bg-white rounded-xl border border-slate-200 shadow-2xl w-full ${widthClass} max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50 shrink-0">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div data-tour="form-fields" className="p-6 space-y-4 overflow-y-auto flex-1">{children}</div>

          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/50 flex justify-end gap-2 shrink-0">
            <button
              type="button"
              data-tour="form-cancel"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 bg-white rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              data-tour="form-submit"
              disabled={processing}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium shadow-sm disabled:opacity-50 transition-colors"
            >
              {processing ? 'Menyimpan...' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}