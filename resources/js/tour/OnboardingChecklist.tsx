import React from 'react';
import {
  CheckCircle2,
  Circle,
  Compass,
  Minus,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import { getVisibleModules } from './tourConfig';
import { normalizePathname, type ModuleId, type TourProgressState } from './tourStorage';

interface OnboardingChecklistProps {
  progress: TourProgressState;
  isSuperAdmin: boolean;
  allowedModules?: string[] | null;
  onToggleMinimize: () => void;
  onStartWelcome: () => void;
  onStartModule: (moduleId: ModuleId) => void;
  onResetModule: (moduleId: ModuleId) => void;
  onStopTour: () => void;
  onReset: () => void;
}

export default function OnboardingChecklist({
  progress,
  isSuperAdmin,
  allowedModules = null,
  onToggleMinimize,
  onStartWelcome,
  onStartModule,
  onResetModule,
  onStopTour,
  onReset,
}: OnboardingChecklistProps) {
  const modules = getVisibleModules(isSuperAdmin).filter(
    (m) => isSuperAdmin || !allowedModules || allowedModules.includes(m.id)
  );

  const moduleStats = modules.map((mod) => {
    const doneSet = new Set(progress.completedPagesByModule[mod.id] || []);
    const totalPages = mod.items.length;
    const donePages = mod.items.filter((it) => doneSet.has(normalizePathname(it.href))).length;
    const pct = totalPages > 0 ? Math.round((donePages / totalPages) * 100) : 0;
    const isDone = totalPages > 0 && donePages === totalPages;
    return { mod, totalPages, donePages, pct, isDone };
  });

  const totalPagesAll = moduleStats.reduce((s, m) => s + m.totalPages, 0);
  const donePagesAll = moduleStats.reduce((s, m) => s + m.donePages, 0);
  const totalPct = totalPagesAll > 0 ? Math.round((donePagesAll / totalPagesAll) * 100) : 0;
  const completedModulesCount = moduleStats.filter((m) => m.isDone).length;
  const allDone = totalPagesAll > 0 && donePagesAll === totalPagesAll;
  const hasActiveTour = Boolean(progress.activeTour);

  if (progress.checklistMinimized) {
    return (
      <div data-tour="onboarding-widget" className="fixed bottom-4 right-4 z-40">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label={`Buka panduan onboarding (${completedModulesCount} dari ${modules.length} modul selesai)`}
          className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-lg shadow-indigo-900/20 border border-indigo-500 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
        >
          <Compass size={15} className="shrink-0" aria-hidden="true" />
          <span>
            Panduan ({completedModulesCount}/{modules.length})
          </span>
        </button>
      </div>
    );
  }

  return (
    <aside
      data-tour="onboarding-widget"
      aria-label="Onboarding Aplikasi"
      className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-xs sm:max-w-sm bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            <Sparkles size={14} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 truncate">
              {allDone ? 'Setup Pemandu Selesai' : 'Onboarding Aplikasi'}
            </h3>
            <p className="text-[10px] font-medium text-slate-500">
              {donePagesAll}/{totalPagesAll} halaman selesai ({totalPct}%)
              {isSuperAdmin ? ' • Super Admin' : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label="Minimize panduan onboarding"
          title="Minimize"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors shrink-0"
        >
          <Minus size={15} aria-hidden="true" />
        </button>
      </div>

      {/* Total Progress Bar */}
      <div className="h-1 bg-slate-100 w-full">
        <div
          className={`h-full transition-all duration-300 ${
            allDone ? 'bg-emerald-500' : 'bg-indigo-600'
          }`}
          style={{ width: `${totalPct}%` }}
        />
      </div>

      {/* Checklist Steps with Per-Module Progress Bars */}
      <div className="p-2.5 space-y-1.5 max-h-[55vh] overflow-y-auto">
        {moduleStats.map(({ mod, totalPages, donePages, pct, isDone }, idx) => {
          const isRunning = progress.activeTour?.tourId === mod.id;
          const actionLabel = isRunning
            ? 'Aktif'
            : isDone
              ? 'Selesai'
              : donePages > 0
                ? 'Lanjut'
                : 'Mulai';

          return (
            <div
              key={mod.id}
              className={`rounded-xl border transition-colors ${
                isRunning
                  ? 'bg-indigo-50 border-indigo-400'
                  : isDone
                    ? 'bg-emerald-50/50 border-emerald-200/80'
                    : 'bg-white border-slate-200/80 hover:border-indigo-300'
              }`}
            >
              <button
                type="button"
                disabled={isDone}
                onClick={() => onStartModule(mod.id)}
                className="w-full text-left p-2.5 flex items-start gap-2.5 group disabled:cursor-default"
              >
                <div className="mt-0.5 shrink-0">
                  {isDone ? (
                    <CheckCircle2 size={16} className="text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Circle
                      size={16}
                      className={
                        isRunning
                          ? 'text-indigo-600'
                          : 'text-slate-300 group-hover:text-indigo-500'
                      }
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {idx + 1}. {mod.title}
                    </span>
                    <span
                      className={`text-[10px] font-semibold shrink-0 ${
                        isDone ? 'text-emerald-700' : 'text-indigo-600'
                      }`}
                    >
                      {actionLabel}
                    </span>
                  </div>

                  {/* Per-module Progress Bar */}
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isDone ? 'bg-emerald-500' : 'bg-indigo-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>
                      {isDone
                        ? `Selesai • ${donePages}/${totalPages}`
                        : `${donePages}/${totalPages} halaman • ${pct}%`}
                    </span>
                    <span>{mod.dropdownCount} dropdown</span>
                  </div>
                </div>
              </button>

              {donePages > 0 && (
                <div className="px-2.5 pb-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onResetModule(mod.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <RotateCcw size={10} aria-hidden="true" />
                    Reset Modul
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
        {hasActiveTour ? (
          <button
            type="button"
            onClick={onStopTour}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-semibold text-rose-700 transition-colors"
          >
            <Square size={11} aria-hidden="true" />
            <span>Hentikan Tour</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartWelcome}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 transition-colors"
          >
            <Play size={12} className="text-indigo-600" aria-hidden="true" />
            <span>Welcome Tour</span>
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
        >
          <RotateCcw size={12} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>
    </aside>
  );
}
