import React, { useState, useMemo, useEffect } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import axios from 'axios';
import {
  ChevronRight,
  Plus,
  Minus,
  Flame,
  ArrowLeft,
  ShoppingBag,
  QrCode,
  Search,
  Sparkles,
  X,
  Utensils,
  Clock,
  CheckCircle2,
  Receipt,
  Send,
  AlertCircle,
  User,
  Lock,
  Loader2,
  RefreshCw,
} from 'lucide-react';

declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

interface MenuExtra {
  id: number;
  name: string;
  price: number;
}

interface MenuItem {
  id: number;
  code: string;
  name: string;
  category_name?: string;
  description: string;
  price: number;
  is_popular: boolean;
  available_portions: number | null;
  is_in_stock: boolean;
  extras: MenuExtra[];
}

interface MenuPackage {
  id: number;
  menu_item_id: number;
  name: string;
  price: number;
  items: { name: string; qty: number }[];
}

interface TableInfo {
  id: number;
  number: string;
  capacity: number;
  status: string;
  floor_name: string;
}

interface ActiveOrder {
  id: number;
  order_number: string;
  status: string;
  subtotal: number;
  service_charge_amount: number;
  tax_amount: number;
  grand_total: number;
  items: {
    id: number;
    menu_name: string;
    qty: number;
    unit_price: number;
    subtotal: number;
    notes: string | null;
    kitchen_status: string;
  }[];
}

interface CartItem {
  uid: string;
  menu_item_id: number;
  name: string;
  base_price: number;
  qty: number;
  note: string;
  extras: MenuExtra[];
}

interface PageProps {
  branch: {
    id: number | null;
    name: string;
    address: string;
    tax_rate: number;
    service_charge_rate: number;
  };
  table: TableInfo | null;
  isQrLocked?: boolean;
  availableTables: TableInfo[];
  menus: MenuItem[];
  packages: MenuPackage[];
  activeOrder: ActiveOrder | null;
}

const formatRupiah = (val: number) =>
  `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;

export default function SelfOrderingQRView({
  branch,
  table,
  isQrLocked = false,
  availableTables = [],
  menus = [],
  packages = [],
  activeOrder = null,
}: PageProps) {
  const { props } = usePage<any>();
  const flashSuccess = props?.flash?.success;
  const serverErrors = props?.errors || {};

  // Filter & Search
  const [activeTab, setActiveTab] = useState<'ALL' | 'POPULAR' | 'PACKAGES'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Cart & Customer State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modals / Bottom Sheets
  const [customizingMenu, setCustomizingMenu] = useState<MenuItem | null>(null);
  const [tempExtras, setTempExtras] = useState<MenuExtra[]>([]);
  const [tempNote, setTempNote] = useState('');
  const [isCartSheetOpen, setIsCartSheetOpen] = useState(false);
  const [isBillSheetOpen, setIsBillSheetOpen] = useState(false);
  const [orderSentBanner, setOrderSentBanner] = useState(false);
  const [payingMidtrans, setPayingMidtrans] = useState(false);

  const isStaff = Boolean(props?.auth?.user);
  const [updatingTableStatus, setUpdatingTableStatus] = useState(false);

  const handleStaffTableStatus = async (nextStatus: 'CLEANING' | 'AVAILABLE') => {
    if (!table) return;
    setUpdatingTableStatus(true);
    try {
      await axios.post(`/api/qr-order/tables/${table.id}/status`, {
        status: nextStatus,
      });
      router.reload({ only: ['table', 'activeOrder'] });
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal memperbarui status meja.');
    } finally {
      setUpdatingTableStatus(false);
    }
  };

  // Auto-refresh status pesanan aktif setiap 12 detik agar status masak KDS terupdate di HP pelanggan
  useEffect(() => {
    if (!activeOrder) return;
    const interval = setInterval(() => {
      router.reload({ only: ['activeOrder', 'table'] });
    }, 12000);
    return () => clearInterval(interval);
  }, [activeOrder?.id]);

  // =========================================================================
  // LOGIKA KERANJANG & KALKULASI
  // =========================================================================
  const handleSelectMenu = (menu: MenuItem) => {
    if (!menu.is_in_stock) return;
    if (menu.extras && menu.extras.length > 0) {
      setCustomizingMenu(menu);
      setTempExtras([]);
      setTempNote('');
      return;
    }
    addToCart(menu.id, menu.name, menu.price, [], '');
  };

  const addToCart = (
    menuItemId: number,
    name: string,
    basePrice: number,
    extras: MenuExtra[],
    note: string
  ) => {
    const extraKey = extras
      .map((e) => e.id)
      .sort()
      .join('-');
    const uid = `${menuItemId}_${extraKey}_${note.trim()}`;

    setCart((prev) => {
      const found = prev.find((i) => i.uid === uid);
      if (found) {
        return prev.map((i) => (i.uid === uid ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          uid,
          menu_item_id: menuItemId,
          name,
          base_price: Number(basePrice),
          qty: 1,
          note: note.trim(),
          extras,
        },
      ];
    });
  };

  const updateQty = (uid: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.uid === uid) {
            const next = item.qty + delta;
            return next > 0 ? { ...item, qty: next } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const getItemUnitTotal = (item: CartItem) =>
    item.base_price + item.extras.reduce((sum, e) => sum + Number(e.price), 0);

  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.qty, 0), [cart]);

  const cartSubtotal = useMemo(
    () => cart.reduce((s, i) => s + getItemUnitTotal(i) * i.qty, 0),
    [cart]
  );

  const estServiceCharge = useMemo(
    () => Math.round(cartSubtotal * ((branch?.service_charge_rate || 0) / 100)),
    [cartSubtotal, branch]
  );

  const estTax = useMemo(
    () =>
      Math.round(
        (cartSubtotal + estServiceCharge) * ((branch?.tax_rate || 0) / 100)
      ),
    [cartSubtotal, estServiceCharge, branch]
  );

  const cartGrandTotal = cartSubtotal + estServiceCharge + estTax;

  // =========================================================================
  // KIRIM PESANAN KE DAPUR (OPEN BILL MEJA)
  // =========================================================================
  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!branch?.id || !table?.id || cart.length === 0) return;

    setSubmitting(true);
    router.post(
      '/qr-order/submit',
      {
        branch_id: branch.id,
        table_id: table.id,
        customer_name: customerName || null,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id,
          qty: c.qty,
          notes: c.note || null,
          extra_ids: c.extras.map((ext) => ext.id),
        })),
      },
      {
        preserveScroll: true,
        onSuccess: () => {
          setCart([]);
          setIsCartSheetOpen(false);
          setOrderSentBanner(true);
          setTimeout(() => setOrderSentBanner(false), 5000);
        },
        onFinish: () => setSubmitting(false),
      }
    );
  };

  // =========================================================================
  // BAYAR LANGSUNG TAGIHAN MEJA VIA MIDTRANS SNAP (OPSIONAL)
  // =========================================================================
  const handlePayActiveBillMidtrans = async () => {
    if (!activeOrder) return;
    setPayingMidtrans(true);
    try {
      const res = await axios.post(
        `/api/payments/midtrans/order/${activeOrder.order_number}`
      );
      const { snap_token, redirect_url, client_key } = res.data?.data || {};

      if (window.snap && snap_token) {
        window.snap.pay(snap_token, {
          onSuccess: async () => {
            await axios.post(`/api/payments/midtrans/${activeOrder.order_number}/sync`);
            setIsBillSheetOpen(false);
            router.reload();
          },
        });
      } else if (redirect_url) {
        window.open(redirect_url, '_blank', 'noopener,noreferrer');
      } else if (client_key) {
        alert('Token Midtrans berhasil dibuat. Silakan selesaikan pembayaran.');
      }
    } catch (err: any) {
      alert(
        err?.response?.data?.message ||
          'Pembayaran online belum aktif. Silakan lakukan pembayaran langsung di kasir.'
      );
    } finally {
      setPayingMidtrans(false);
    }
  };

  // =========================================================================
  // FILTER KATALOG
  // =========================================================================
  const filteredMenus = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return menus.filter((m) => {
      if (activeTab === 'POPULAR' && !m.is_popular) return false;
      if (activeTab === 'PACKAGES') return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [menus, activeTab, searchQuery]);

  const filteredPackages = useMemo(() => {
    if (activeTab === 'POPULAR') return [];
    const q = searchQuery.toLowerCase().trim();
    return packages.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [packages, activeTab, searchQuery]);

  const renderKitchenBadge = (status: string) => {
    switch (status) {
      case 'READY':
      case 'SERVED':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Siap Saji
          </span>
        );
      case 'COOKING':
      case 'PREPARING':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            Sedang Dimasak
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Antrean Dapur
          </span>
        );
    }
  };

  // Tampilan fallback jika QR meja tidak valid / belum terdaftar
  if (!table) {
    return (
      <div className="max-w-md mx-auto min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center font-sans">
        <Head title="QR Meja Tidak Ditemukan" />
        <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
          <QrCode size={32} />
        </div>
        <h1 className="text-lg font-extrabold text-slate-900">
          QR Meja Tidak Valid
        </h1>
        <p className="text-xs text-slate-500 mt-1 max-w-xs">
          Silakan scan ulang stiker QR Code yang tersedia di meja Anda atau hubungi staf restoran kami.
        </p>
        {availableTables.length > 0 && (
          <div className="mt-6 w-full max-w-xs">
            <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
              Atau pilih meja Anda secara manual:
            </label>
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) router.visit(`/qr-order/table/${e.target.value}`);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              <option value="" disabled>
                -- Pilih Nomor Meja --
              </option>
              {availableTables.map((t) => (
                <option key={t.id} value={t.id}>
                  Meja {t.number} ({t.floor_name})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans shadow-2xl relative border-x border-slate-200">
      <Head title={`QR Order - Meja ${table.number} (${branch.name})`} />

      {/* =====================================================================
          HEADER MOBILE QR
         ===================================================================== */}
      <div className="bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-5 pb-6 rounded-b-3xl shadow-lg relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex justify-between items-center mb-4 relative z-10">
          {props?.auth?.user ? (
            <Link
              href="/dashboard"
              className="p-2 bg-white/15 hover:bg-white/25 rounded-xl text-white transition-colors"
              title="Kembali ke Backoffice"
            >
              <ArrowLeft size={16} />
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-200">
              <Utensils size={12} /> Dine-In Self Order
            </span>
          )}

          {/* Badge Meja Hasil Scan QR */}
          <div className="flex items-center gap-1.5 bg-white/15 backdrop-blur-md border border-white/25 px-3 py-1.5 rounded-full">
            <QrCode size={13} className="text-amber-300" />
            {!isQrLocked && availableTables.length > 1 ? (
              <select
                value={table.id}
                onChange={(e) => router.visit(`/qr-order/table/${e.target.value}`)}
                className="bg-transparent text-[11px] font-bold text-white focus:outline-none cursor-pointer"
              >
                {availableTables.map((t) => (
                  <option key={t.id} value={t.id} className="text-slate-900">
                    MEJA {t.number} • {t.floor_name.toUpperCase()}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[11px] font-extrabold tracking-wide flex items-center gap-1">
                MEJA {table.number} • {table.floor_name.toUpperCase()}
                {isQrLocked && <Lock size={10} className="text-amber-300" />}
              </span>
            )}
          </div>
        </div>

        <div className="relative z-10">
          <h1 className="text-xl font-extrabold tracking-tight">{branch.name}</h1>
          <p className="text-xs text-indigo-100 mt-0.5">
            Scan berhasil! Pesan langsung dari <strong>Meja {table.number}</strong> tanpa antre di kasir.
          </p>
        </div>

        {/* Search Input di dalam Header */}
        <div className="relative mt-4 z-10">
          <Search size={15} className="absolute left-3.5 top-2.5 text-indigo-200" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari makanan, minuman, atau paket..."
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/15 border border-white/20 text-xs text-white placeholder-indigo-200 focus:bg-white focus:text-slate-900 focus:placeholder-slate-400 focus:outline-none transition-all"
          />
        </div>
      </div>

      {/* Notifikasi Sukses / Error */}
      {(orderSentBanner || flashSuccess) && (
        <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2.5 shadow-sm">
          <CheckCircle2 size={17} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Pesanan Terkirim ke Dapur!</p>
            <p className="text-[11px] text-emerald-700 mt-0.5">
              Tim dapur kami sedang menyiapkan hidangan untuk Meja {table.number}.
            </p>
          </div>
        </div>
      )}

      {/* Panel Khusus Karyawan / Cleaning (Otomatis muncul jika login & scan QR meja) */}
      {isStaff && (
        <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-md space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-extrabold text-amber-400">
              Mode Karyawan • Meja {table.number}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                table.status === 'AVAILABLE'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : table.status === 'CLEANING'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              }`}
            >
              {table.status}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={updatingTableStatus || table.status === 'CLEANING'}
              onClick={() => handleStaffTableStatus('CLEANING')}
              className="py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-extrabold text-[11px] transition-colors"
            >
              Perlu Bersihkan
            </button>
            <button
              type="button"
              disabled={updatingTableStatus || table.status === 'AVAILABLE'}
              onClick={() => handleStaffTableStatus('AVAILABLE')}
              className="py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-extrabold text-[11px] transition-colors"
            >
              Meja Bersih (Reset)
            </button>
          </div>
        </div>
      )}

      {serverErrors.order && (
        <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0" />
          <span>{serverErrors.order}</span>
        </div>
      )}

      {/* Banner Tagihan Aktif Meja (Jika Sudah Pernah Pesan) */}
      {activeOrder && (
        <div className="mx-4 mt-4">
          <button
            type="button"
            onClick={() => setIsBillSheetOpen(true)}
            className="w-full p-3.5 rounded-2xl bg-amber-50 hover:bg-amber-100/80 border border-amber-200 flex items-center justify-between text-left transition-colors shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Receipt size={17} />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-extrabold text-amber-950">
                    Pesanan & Tagihan Meja {table.number}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900">
                    {activeOrder.items.length} item
                  </span>
                </div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Total sementara:{' '}
                  <strong className="font-mono">{formatRupiah(activeOrder.grand_total)}</strong>
                </p>
              </div>
            </div>
            <ChevronRight size={16} className="text-amber-700" />
          </button>
        </div>
      )}

      {/* =====================================================================
          CATEGORY FILTER PILLS
         ===================================================================== */}
      <div className="px-4 pt-4 pb-2 flex gap-2 overflow-x-auto no-scrollbar">
        {[
          { key: 'ALL', label: 'Semua Menu' },
          { key: 'POPULAR', label: 'Favorit' },
          { key: 'PACKAGES', label: `Paket Hemat (${packages.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === tab.key
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* =====================================================================
          DAFTAR PAKET & MENU
         ===================================================================== */}
      <div className="flex-1 p-4 space-y-3.5 pb-28">
        {filteredPackages.map((pkg) => (
          <div
            key={`pkg-${pkg.id}`}
            className="bg-gradient-to-br from-indigo-50/70 to-white rounded-2xl p-4 border border-indigo-200 shadow-sm flex gap-3.5 items-center"
          >
            <div className="w-16 h-16 bg-indigo-600 text-white rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-sm">
              <Sparkles size={18} />
              <span className="text-[9px] font-extrabold mt-0.5 tracking-wider">PAKET</span>
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-bold text-sm text-slate-900 truncate">{pkg.name}</h3>
              <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                {pkg.items.map((i) => `${i.qty}x ${i.name}`).join(' • ')}
              </p>
              <div className="mt-2.5 flex items-center justify-between">
                <span className="font-mono font-extrabold text-sm text-indigo-700">
                  {formatRupiah(pkg.price)}
                </span>
                <button
                  type="button"
                  onClick={() => addToCart(pkg.menu_item_id, pkg.name, pkg.price, [], 'Paket Combo')}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
                >
                  <Plus size={14} /> Tambah
                </button>
              </div>
            </div>
          </div>
        ))}

        {filteredMenus.map((item) => {
          const qtyInCart = cart
            .filter((c) => c.menu_item_id === item.id)
            .reduce((s, c) => s + c.qty, 0);

          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex gap-3.5 items-center transition-opacity ${
                !item.is_in_stock ? 'opacity-55' : ''
              }`}
            >
              <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center shrink-0">
                <Utensils size={22} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  {item.is_popular && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                      <Flame size={11} /> REKOMENDASI
                    </span>
                  )}
                  {item.available_portions !== null && item.available_portions <= 5 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                      {item.available_portions > 0
                        ? `Sisa ${item.available_portions} porsi`
                        : 'Habis'}
                    </span>
                  )}
                </div>

                <h3 className="font-bold text-sm text-slate-900 truncate">{item.name}</h3>
                <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                  {item.description}
                </p>

                <div className="mt-2.5 flex items-center justify-between">
                  <span className="font-mono font-extrabold text-sm text-indigo-600">
                    {formatRupiah(item.price)}
                  </span>

                  {!item.is_in_stock ? (
                    <span className="px-3 py-1 bg-slate-100 text-slate-400 font-bold text-[11px] rounded-xl">
                      Stok Habis
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectMenu(item)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
                    >
                      <Plus size={14} />
                      <span>{qtyInCart > 0 ? `Tambah (${qtyInCart})` : 'Pesan'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filteredMenus.length === 0 && filteredPackages.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            <ShoppingBag size={30} className="mx-auto mb-2 opacity-40" />
            <p className="text-xs font-semibold">Menu tidak ditemukan</p>
            <p className="text-[11px] mt-0.5">Coba kata kunci pencarian lain</p>
          </div>
        )}
      </div>

      {/* =====================================================================
          FLOATING ORDER BAR (BAWAH)
         ===================================================================== */}
      {cartCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto p-4 bg-white/95 backdrop-blur-md border-t border-slate-200 z-30">
          <button
            type="button"
            onClick={() => setIsCartSheetOpen(true)}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white p-3.5 rounded-2xl font-bold text-xs flex items-center justify-between shadow-lg shadow-indigo-600/30 active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 bg-white/20 rounded-full flex items-center justify-center font-mono text-xs font-extrabold">
                {cartCount}
              </span>
              <span>Lihat Keranjang & Pesan</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="font-mono text-sm font-extrabold">
                {formatRupiah(cartGrandTotal)}
              </span>
              <ChevronRight size={16} />
            </div>
          </button>
        </div>
      )}

      {/* =====================================================================
          BOTTOM SHEET 1: CUSTOMIZE EXTRAS & CATATAN MENU
         ===================================================================== */}
      {customizingMenu && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">{customizingMenu.name}</h3>
                <p className="text-xs font-mono font-bold text-indigo-600">
                  {formatRupiah(customizingMenu.price)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingMenu(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-2">
                  Tambahan / Topping (Opsional)
                </label>
                <div className="space-y-2">
                  {customizingMenu.extras.map((ext) => {
                    const checked = tempExtras.some((e) => e.id === ext.id);
                    return (
                      <label
                        key={ext.id}
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-indigo-50/70 border-indigo-400'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setTempExtras([...tempExtras, ext]);
                              } else {
                                setTempExtras(tempExtras.filter((x) => x.id !== ext.id));
                              }
                            }}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="font-semibold text-slate-800">{ext.name}</span>
                        </div>
                        <span className="font-mono font-bold text-indigo-600">
                          +{formatRupiah(ext.price)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Catatan Khusus untuk Dapur
                </label>
                <input
                  type="text"
                  value={tempNote}
                  onChange={(e) => setTempNote(e.target.value)}
                  placeholder="Contoh: Tidak pedas, es sedikit, tanpa bawang..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  addToCart(
                    customizingMenu.id,
                    customizingMenu.name,
                    customizingMenu.price,
                    tempExtras,
                    tempNote
                  );
                  setCustomizingMenu(null);
                }}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-2xl shadow-md shadow-indigo-200"
              >
                Tambahkan ke Keranjang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          BOTTOM SHEET 2: KERANJANG & KONFIRMASI KIRIM KE DAPUR
         ===================================================================== */}
      {isCartSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
          <form
            onSubmit={handleSubmitOrder}
            className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Konfirmasi Pesanan Meja</h3>
                <p className="text-[11px] text-slate-500">
                  Meja {table.number} ({table.floor_name})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCartSheetOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Nama Pemesan (Opsional)
                </label>
                <div className="relative">
                  <User size={14} className="absolute left-3.5 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={`Contoh: Budi / Meja ${table.number}`}
                    className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="space-y-3 divide-y divide-slate-100">
                {cart.map((item) => {
                  const unitTotal = getItemUnitTotal(item);
                  return (
                    <div key={item.uid} className="pt-3 first:pt-0">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <h4 className="font-bold text-slate-900">{item.name}</h4>
                          {item.extras.length > 0 && (
                            <p className="text-[11px] text-slate-500">
                              + {item.extras.map((e) => e.name).join(', ')}
                            </p>
                          )}
                          {item.note && (
                            <p className="text-[11px] text-indigo-600 italic mt-0.5">
                              "{item.note}"
                            </p>
                          )}
                        </div>
                        <span className="font-mono font-bold text-slate-900">
                          {formatRupiah(unitTotal * item.qty)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatRupiah(unitTotal)} / porsi
                        </span>
                        <div className="flex items-center gap-2.5 bg-slate-100 rounded-xl px-2.5 py-1">
                          <button
                            type="button"
                            onClick={() => updateQty(item.uid, -1)}
                            className="text-slate-600 hover:text-slate-900"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="font-mono font-bold text-slate-900 w-4 text-center">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.uid, 1)}
                            className="text-slate-600 hover:text-slate-900"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal Menu</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRupiah(cartSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Service Charge ({branch.service_charge_rate}%)</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRupiah(estServiceCharge)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>PB1 Resto ({branch.tax_rate}%)</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRupiah(estTax)}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold text-sm text-slate-900 pt-2 border-t border-slate-200">
                  <span>Estimasi Total</span>
                  <span className="font-mono text-indigo-600">
                    {formatRupiah(cartGrandTotal)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 shrink-0">
              <button
                type="submit"
                disabled={submitting || cart.length === 0}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs rounded-2xl shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 uppercase tracking-wider"
              >
                <Send size={15} />
                <span>{submitting ? 'Mengirim ke Dapur...' : 'Kirim Pesanan ke Dapur'}</span>
              </button>
              <p className="text-[10px] text-center text-slate-400 mt-2">
                Pesanan langsung masuk ke dapur. Anda bisa tambah menu kapan saja.
              </p>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          BOTTOM SHEET 3: STATUS PESANAN & TAGIHAN MEJA AKTIF
         ===================================================================== */}
      {isBillSheetOpen && activeOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Status Pesanan & Tagihan</h3>
                <p className="text-[11px] font-mono text-indigo-600 font-bold">
                  {activeOrder.order_number} • Meja {table.number}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => router.reload({ only: ['activeOrder'] })}
                  className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800"
                  title="Refresh Status Masak"
                >
                  <RefreshCw size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsBillSheetOpen(false)}
                  className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1 text-xs">
              {activeOrder.items.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {item.qty}x {item.menu_name}
                    </div>
                    {item.notes && (
                      <p className="text-[11px] text-slate-500 italic mt-0.5">{item.notes}</p>
                    )}
                    <div className="mt-1.5">{renderKitchenBadge(item.kitchen_status)}</div>
                  </div>
                  <span className="font-mono font-bold text-slate-800">
                    {formatRupiah(item.subtotal)}
                  </span>
                </div>
              ))}

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 mt-4">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold">{formatRupiah(activeOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Service Charge</span>
                  <span className="font-mono font-semibold">
                    {formatRupiah(activeOrder.service_charge_amount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>PB1 Resto</span>
                  <span className="font-mono font-semibold">
                    {formatRupiah(activeOrder.tax_amount)}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold text-sm text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Tagihan Meja</span>
                  <span className="font-mono text-indigo-600">
                    {formatRupiah(activeOrder.grand_total)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 shrink-0 space-y-2.5">
              <button
                type="button"
                disabled={payingMidtrans}
                onClick={handlePayActiveBillMidtrans}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-2xl shadow flex items-center justify-center gap-2"
              >
                {payingMidtrans ? (
                  <>
                    <Loader2 size={15} className="animate-spin" /> Menghubungkan Midtrans...
                  </>
                ) : (
                  <>
                    <QrCode size={15} /> Bayar Sekarang via QRIS / Midtrans
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
                <Clock size={13} className="text-indigo-600" />
                Atau tunjukkan nomor meja <strong>{table.number}</strong> ke kasir saat selesai.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}