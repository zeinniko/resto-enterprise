// resources/js/Components/UI/DataTable.tsx
import React, { useState, useEffect, useRef } from 'react';
import { router } from '@inertiajs/react';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  SearchX,
  Plus,
  RotateCcw,
} from 'lucide-react';
import TableSkeleton from './TableSkeleton';

export interface ColumnDef<T> {
  header: string;
  accessorKey?: keyof T;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  cell?: (item: T, index: number) => React.ReactNode;
}

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterConfig {
  key: string;
  label: string;
  options: FilterOption[];
}

export interface PaginationMeta {
  current_page: number;
  last_page: number;
  from: number | null;
  to: number | null;
  total: number;
  per_page: number;
  links: { url: string | null; label: string; active: boolean }[];
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  meta?: PaginationMeta;
  routeUrl: string;
  filters?: Record<string, any>;
  filterConfigs?: FilterConfig[];
  searchPlaceholder?: string;
  actions?: React.ReactNode;
  // Props baru untuk Empty State
  emptyIcon?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

export default function DataTable<T extends { id: number | string }>({
  columns,
  data,
  meta,
  routeUrl,
  filters = {},
  filterConfigs = [],
  searchPlaceholder = 'Cari data...',
  actions,
  emptyIcon,
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Data yang Anda tambahkan akan muncul di daftar ini.',
  emptyActionLabel = 'Tambah Data',
  onEmptyAction,
}: DataTableProps<T>) {
  const [search, setSearch] = useState(filters.search || '');
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    filterConfigs.forEach((fc) => {
      initial[fc.key] = filters[fc.key] || '';
    });
    return initial;
  });
  const [sortBy, setSortBy] = useState(filters.sort_by || '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(filters.sort_dir || 'asc');
  const [isLoading, setIsLoading] = useState(false);

  const isFirstRender = useRef(true);

  // Cek apakah user sedang melakukan pencarian atau memilih filter
  const hasActiveSearchOrFilter =
    Boolean(search.trim()) || Object.values(activeFilters).some((val) => Boolean(val));

  useEffect(() => {
    const removeStart = router.on('start', (event) => {
      if (event.detail.visit.url.pathname === new URL(routeUrl, window.location.origin).pathname) {
        setIsLoading(true);
      }
    });
    const removeFinish = router.on('finish', () => setIsLoading(false));

    return () => {
      removeStart();
      removeFinish();
    };
  }, [routeUrl]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const timer = setTimeout(() => {
      fetchData({ page: 1 });
    }, 350);

    return () => clearTimeout(timer);
  }, [search, activeFilters, sortBy, sortDir]);

  const fetchData = (overrideParams: Record<string, any> = {}) => {
    const queryParams: Record<string, any> = {
      search: search || undefined,
      sort_by: sortBy || undefined,
      sort_dir: sortBy ? sortDir : undefined,
      ...activeFilters,
      ...overrideParams,
    };

    Object.keys(queryParams).forEach((key) => {
      if (!queryParams[key]) delete queryParams[key];
    });

    router.get(routeUrl, queryParams, {
      preserveState: true,
      preserveScroll: true,
      replace: true,
    });
  };

  const handleResetFilters = () => {
    setSearch('');
    const cleared: Record<string, string> = {};
    filterConfigs.forEach((fc) => {
      cleared[fc.key] = '';
    });
    setActiveFilters(cleared);
    setSortBy('');
  };

  const handleSort = (key?: keyof T) => {
    if (!key) return;
    const field = String(key);
    if (sortBy === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const handleFilterChange = (key: string, value: string) => {
    setActiveFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handlePageChange = (url: string | null) => {
    if (!url) return;
    const urlObj = new URL(url);
    const page = urlObj.searchParams.get('page');
    if (page) fetchData({ page });
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Toolbar: Search, Filters & Custom Actions */}
      <div data-tour="page-toolbar" className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div data-tour="page-search" className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
            />
          </div>

          {filterConfigs.map((fc) => (
            <select
              key={fc.key}
              value={activeFilters[fc.key] || ''}
              onChange={(e) => handleFilterChange(fc.key, e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              <option value="">Semua {fc.label}</option>
              {fc.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ))}

          {/* Tombol Reset cepat di toolbar jika filter aktif */}
          {hasActiveSearchOrFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-colors"
            >
              <RotateCcw size={13} /> Reset
            </button>
          )}
        </div>

        {actions && <div data-tour="page-actions" className="flex items-center gap-2">{actions}</div>}
      </div>

      {/* Table Wrapper */}
      <div data-tour="page-table" className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-500 uppercase tracking-wider">
              {columns.map((col, idx) => {
                const isSorted = col.accessorKey && sortBy === String(col.accessorKey);
                const alignClass =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';

                return (
                  <th
                    key={idx}
                    onClick={() => col.sortable && handleSort(col.accessorKey)}
                    className={`py-3.5 px-4 select-none ${alignClass} ${
                      col.sortable ? 'cursor-pointer hover:bg-slate-100/80 hover:text-slate-800 transition-colors' : ''
                    }`}
                  >
                    <div
                      className={`inline-flex items-center gap-1.5 ${
                        col.align === 'right' ? 'justify-end' : col.align === 'center' ? 'justify-center' : 'justify-start'
                      }`}
                    >
                      <span>{col.header}</span>
                      {col.sortable && (
                        <span className="text-slate-400">
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp size={13} className="text-indigo-600" />
                            ) : (
                              <ArrowDown size={13} className="text-indigo-600" />
                            )
                          ) : (
                            <ArrowUpDown size={13} className="opacity-50" />
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-slate-700">
            {isLoading ? (
              <TableSkeleton columns={columns.length} rows={meta?.per_page || 5} />
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-16 px-4 text-center">
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                    {/* Icon Container */}
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 mb-3.5 shadow-inner">
                      {hasActiveSearchOrFilter ? (
                        <SearchX size={24} className="text-slate-400" />
                      ) : (
                        emptyIcon || <FolderOpen size={24} className="text-indigo-500" />
                      )}
                    </div>

                    {/* Label & Keterangan */}
                    <h3 className="text-sm font-bold text-slate-900">
                      {hasActiveSearchOrFilter ? 'Data tidak ditemukan' : emptyTitle}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {hasActiveSearchOrFilter
                        ? 'Tidak ada data yang cocok dengan kata kunci pencarian atau filter yang dipilih.'
                        : emptyDescription}
                    </p>

                    {/* Action Button */}
                    <div className="mt-5">
                      {hasActiveSearchOrFilter ? (
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-sm transition-colors"
                        >
                          <RotateCcw size={14} /> Reset Pencarian & Filter
                        </button>
                      ) : (
                        onEmptyAction && (
                          <button
                            type="button"
                            onClick={onEmptyAction}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg shadow-sm transition-colors"
                          >
                            <Plus size={15} /> {emptyActionLabel}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              data.map((row, rowIdx) => (
                <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                  {columns.map((col, idx) => {
                    const alignClass =
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                    return (
                      <td key={idx} className={`py-3 px-4 ${alignClass}`}>
                        {col.cell
                          ? col.cell(row, rowIdx)
                          : col.accessorKey
                          ? String(row[col.accessorKey] ?? '-')
                          : null}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {meta && meta.total > 0 && (
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Menampilkan <span className="font-semibold text-slate-700">{meta.from}</span> sampai{' '}
            <span className="font-semibold text-slate-700">{meta.to}</span> dari{' '}
            <span className="font-semibold text-slate-700">{meta.total}</span> entitas
          </div>

          <div className="flex items-center gap-1">
            {meta.links.map((link, idx) => {
              const isPrev = link.label.includes('Previous');
              const isNext = link.label.includes('Next');

              return (
                <button
                  key={idx}
                  disabled={!link.url || link.active}
                  onClick={() => handlePageChange(link.url)}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                    link.active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : link.url
                      ? 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      : 'bg-slate-50 text-slate-300 border border-slate-100 cursor-not-allowed'
                  }`}
                >
                  {isPrev ? (
                    <ChevronLeft size={14} />
                  ) : isNext ? (
                    <ChevronRight size={14} />
                  ) : (
                    <span dangerouslySetInnerHTML={{ __html: link.label }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}