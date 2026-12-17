import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import axios from 'axios';
import {
  ShoppingCart,
  Search,
  CreditCard,
  Banknote,
  QrCode,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
  Utensils,
  ShoppingBag,
  Truck,
  Crown,
  Tag,
  Receipt,
  Clock,
  CheckCircle2,
  X,
  LockOpen,
  Wallet,
  RefreshCw,
  AlertCircle,
  Printer,
  Edit3,
} from 'lucide-react';

interface Branch {
  id: number;
  code: string;
  name: string;
  address?: string;
  phone?: string;
  tax_rate: number;
  service_charge_rate: number;
}

interface TableItem {
  id: number;
  floor_id: number;
  number: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING';
}

interface FloorItem {
  id: number;
  name: string;
  tables: TableItem[];
}

interface SalesMode {
  id: number;
  code: string;
  name: string;
  markup_percentage: number;
}

interface DiscountItem {
  id: number;
  name: string;
  type: 'PERCENTAGE' | 'FIXED_AMOUNT';
  value: number;
}

interface MembershipTier {
  id: number;
  code: string;
  name: string;
  min_points: number;
  discount_percentage: number;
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
  description?: string;
  selling_price: number;
  extras: MenuExtra[];
  available_portions: number | null;
  is_in_stock: boolean;
}

interface MenuPackage {
  id: number;
  menu_item_id: number;
  name: string;
  package_price: number;
  items: { menu_item_id: number; code: string; name: string; qty: number }[];
}

interface CartItem {
  uid: string;
  menu_item_id: number;
  code: string;
  name: string;
  base_price: number;
  qty: number;
  note: string;
  selected_extras: MenuExtra[];
}

interface ActiveOrder {
  id: number;
  order_number: string;
  order_type: string;
  status: string;
  table_id: number | null;
  table_number?: string;
  subtotal: number;
  discount_amount: number;
  service_charge_amount: number;
  tax_amount: number;
  grand_total: number;
  items?: any[];
}

const formatRupiah = (val: number | string) =>
  `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;

export default function POSCashierView() {
  const { props } = usePage<any>();
  const authUser = props?.auth?.user;

  // Bootstrap & Master States
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [branch, setBranch] = useState<Branch | null>(null);
  const [openShift, setOpenShift] = useState<any | null>(null);
  const [floors, setFloors] = useState<FloorItem[]>([]);
  const [salesModes, setSalesModes] = useState<SalesMode[]>([]);
  const [discounts, setDiscounts] = useState<DiscountItem[]>([]);
  const [membershipTypes, setMembershipTypes] = useState<MembershipTier[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [packages, setPackages] = useState<MenuPackage[]>([]);
  const [activeOrders, setActiveOrders] = useState<ActiveOrder[]>([]);

  // Filter & Catalog States
  const [activeTab, setActiveTab] = useState<'ALL' | 'MENUS' | 'PACKAGES'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Order & Cart States
  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY_AGGREGATOR'>('DINE_IN');
  const [selectedSalesModeCode, setSelectedSalesModeCode] = useState<string>('DINE_IN');
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [selectedDiscountId, setSelectedDiscountId] = useState<number | ''>('');
  const [selectedMemberId, setSelectedMemberId] = useState<number | ''>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [editingOrder, setEditingOrder] = useState<ActiveOrder | null>(null);

  // Payment States
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'QRIS' | 'DEBIT_CARD'>('CASH');
  const [cashTendered, setCashTendered] = useState<string>('');

  // Modals
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [startingCash, setStartingCash] = useState<string>('500000');
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [isOpenBillsModalOpen, setIsOpenBillsModalOpen] = useState(false);
  const [customizingMenu, setCustomizingMenu] = useState<MenuItem | null>(null);
  const [tempExtras, setTempExtras] = useState<MenuExtra[]>([]);
  const [tempNote, setTempNote] = useState('');
  const [receiptResult, setReceiptResult] = useState<any | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [kitchenTicket, setKitchenTicket] = useState<any | null>(null);
  const [loadingPrint, setLoadingPrint] = useState(false);

  const handlePrintKitchenTicket = async (orderId: number, stationId?: number, reprint = true) => {
    try {
      setLoadingPrint(true);
      const res = await axios.get(`/api/kds/orders/${orderId}/ticket`, {
        params: {
          station_id: stationId || undefined,
          paper: '80mm',
          reprint: reprint ? 1 : 0,
        },
      });
      setKitchenTicket(res.data?.data || null);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memuat tiket dapur.');
    } finally {
      setLoadingPrint(false);
    }
  };

  const handleReprintCustomerReceipt = async (orderId: number) => {
    try {
      setLoadingPrint(true);
      const res = await axios.get(`/api/pos/orders/${orderId}/reprint-receipt`, {
        params: { paper: '80mm' },
      });
      const r = res.data?.data;
      if (r) {
        setReceiptResult({
          order: { order_number: r.transaction?.order_number },
          payment_method: r.payment?.method_label || 'LUNAS',
          grand_total: r.totals?.grand_total || 0,
          amount_paid: r.payment?.amount_paid || r.totals?.grand_total || 0,
          change_amount: r.payment?.change_given || 0,
          is_reprint: true,
        });
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memuat struk reprint.');
    } finally {
      setLoadingPrint(false);
    }
  };

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // =========================================================================
  // FETCH DATA DARI API POS
  // =========================================================================
  const loadPosData = useCallback(async () => {
    try {
      setLoading(true);
      const branchParam = authUser?.branch_id ? { branch_id: authUser.branch_id } : {};

      const [bootRes, catalogRes] = await Promise.all([
        axios.get('/api/pos/bootstrap', { params: branchParam }),
        axios.get('/api/pos/menu-catalog', { params: branchParam }),
      ]);

      const bootData = bootRes.data?.data;
      const catData = catalogRes.data?.data;

      setBranch(bootData.branch);
      setOpenShift(bootData.open_shift);
      setFloors(bootData.floors || []);
      setSalesModes(bootData.sales_modes || []);
      setDiscounts(bootData.discounts || []);
      setMembershipTypes(bootData.membership_types || []);
      setMenus(catData.menus || []);
      setPackages(catData.packages || []);

      if (!bootData.open_shift) {
        setIsShiftModalOpen(true);
      }

      if (bootData.branch?.id) {
        const ordersRes = await axios.get('/api/pos/orders', {
          params: { branch_id: bootData.branch.id, active_only: 1 },
        });
        setActiveOrders(ordersRes.data?.data?.data || []);
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memuat data POS dari server.');
    } finally {
      setLoading(false);
    }
  }, [authUser?.branch_id]);

  useEffect(() => {
    loadPosData();
  }, [loadPosData]);

  // =========================================================================
  // KALKULASI HARGA (MARKUP, DISKON, SERVICE CHARGE, PB1)
  // =========================================================================
  const currentMarkupPct = useMemo(() => {
    const mode = salesModes.find((m) => m.code === selectedSalesModeCode);
    return Number(mode?.markup_percentage || 0);
  }, [salesModes, selectedSalesModeCode]);

  const getEffectiveUnitPrice = useCallback(
    (item: CartItem) => {
      const markedUp = Math.round(item.base_price * (1 + currentMarkupPct / 100));
      const extrasSum = item.selected_extras.reduce((s, e) => s + Number(e.price), 0);
      return markedUp + extrasSum;
    },
    [currentMarkupPct]
  );

  const subtotal = useMemo(() => {
    if (editingOrder && cart.length === 0) {
      return Number(editingOrder.subtotal || 0);
    }
    const existingSub = editingOrder ? Number(editingOrder.subtotal || 0) : 0;
    const cartSub = cart.reduce((acc, item) => acc + getEffectiveUnitPrice(item) * item.qty, 0);
    return existingSub + cartSub;
  }, [cart, editingOrder, getEffectiveUnitPrice]);

  const discountAmount = useMemo(() => {
    let disc = 0;
    if (selectedDiscountId) {
      const found = discounts.find((d) => d.id === Number(selectedDiscountId));
      if (found) {
        disc +=
          found.type === 'PERCENTAGE'
            ? subtotal * (Number(found.value) / 100)
            : Number(found.value);
      }
    }
    if (selectedMemberId) {
      const member = membershipTypes.find((m) => m.id === Number(selectedMemberId));
      if (member && Number(member.discount_percentage) > 0) {
        disc += subtotal * (Number(member.discount_percentage) / 100);
      }
    }
    return Math.min(subtotal, Math.round(disc));
  }, [subtotal, selectedDiscountId, selectedMemberId, discounts, membershipTypes]);

  const netSubtotal = Math.max(0, subtotal - discountAmount);

  const serviceCharge = useMemo(() => {
    if (orderType !== 'DINE_IN' || !branch) return 0;
    return Math.round(netSubtotal * (Number(branch.service_charge_rate || 0) / 100));
  }, [netSubtotal, orderType, branch]);

  const taxAmount = useMemo(() => {
    if (!branch) return 0;
    return Math.round((netSubtotal + serviceCharge) * (Number(branch.tax_rate || 0) / 100));
  }, [netSubtotal, serviceCharge, branch]);

  const grandTotal = netSubtotal + serviceCharge + taxAmount;

  const changeAmount = useMemo(() => {
    if (paymentMethod !== 'CASH') return 0;
    const paid = Number(cashTendered || 0);
    return Math.max(0, paid - grandTotal);
  }, [paymentMethod, cashTendered, grandTotal]);

  // =========================================================================
  // AKSI SHIFT, MEJA & KERANJANG
  // =========================================================================
  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branch) return;
    try {
      setSubmitting(true);
      const res = await axios.post('/api/pos/shifts/open', {
        branch_id: branch.id,
        user_id: authUser?.id,
        starting_cash: Number(startingCash || 0),
        notes: 'Buka shift dari POS Front-End',
      });
      setOpenShift(res.data?.data);
      setIsShiftModalOpen(false);
      showToast('success', 'Shift kasir berhasil dibuka.');
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal membuka shift.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMenuClick = (menu: MenuItem) => {
    if (!menu.is_in_stock) {
      showToast('error', `Stok bahan baku untuk ${menu.name} sedang habis.`);
      return;
    }

    if (menu.extras && menu.extras.length > 0) {
      setCustomizingMenu(menu);
      setTempExtras([]);
      setTempNote('');
      return;
    }

    addItemToCart(menu, [], '');
  };

  const addItemToCart = (menu: MenuItem, extras: MenuExtra[], note: string) => {
    const extraKey = extras
      .map((e) => e.id)
      .sort()
      .join('-');
    const uid = `${menu.id}_${extraKey}_${note.trim()}`;

    setCart((prev) => {
      const existing = prev.find((i) => i.uid === uid);
      if (existing) {
        return prev.map((i) => (i.uid === uid ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          uid,
          menu_item_id: menu.id,
          code: menu.code,
          name: menu.name,
          base_price: Number(menu.selling_price),
          qty: 1,
          note: note.trim(),
          selected_extras: extras,
        },
      ];
    });
  };

  const addPackageToCart = (pkg: MenuPackage) => {
    const uid = `PKG_${pkg.id}`;
    setCart((prev) => {
      const existing = prev.find((i) => i.uid === uid);
      if (existing) {
        return prev.map((i) => (i.uid === uid ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          uid,
          menu_item_id: pkg.menu_item_id,
          code: `PKG-${pkg.id}`,
          name: pkg.name,
          base_price: Number(pkg.package_price),
          qty: 1,
          note: 'Paket Combo',
          selected_extras: [],
        },
      ];
    });
  };

  const updateCartQty = (uid: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.uid === uid) {
            const nextQty = item.qty + delta;
            return nextQty > 0 ? { ...item, qty: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const resetTransactionState = () => {
    setCart([]);
    setEditingOrder(null);
    setSelectedTable(null);
    setSelectedDiscountId('');
    setSelectedMemberId('');
    setCashTendered('');
  };

  const handleLoadActiveOrder = async (orderId: number) => {
    try {
      const res = await axios.get(`/api/pos/orders/${orderId}`);
      const ord: ActiveOrder = res.data?.data;
      setEditingOrder(ord);
      setOrderType(ord.order_type as any);
      setCart([]);
      setIsOpenBillsModalOpen(false);
      showToast('success', `Memuat tagihan ${ord.order_number}`);
    } catch (err: any) {
      showToast('error', 'Gagal memuat detail order aktif.');
    }
  };

  // =========================================================================
  // SUBMIT ORDER KE DAPUR (SAVE / OPEN BILL)
  // =========================================================================
  const handleSendToKitchen = async () => {
    if (!branch || !openShift) {
      setIsShiftModalOpen(true);
      return;
    }
    if (cart.length === 0) {
      showToast('error', 'Keranjang masih kosong.');
      return;
    }
    if (orderType === 'DINE_IN' && !selectedTable && !editingOrder) {
      setIsTableModalOpen(true);
      showToast('error', 'Pilih meja terlebih dahulu untuk Dine-In.');
      return;
    }

    try {
      setSubmitting(true);
      const itemsPayload = cart.map((c) => ({
        menu_item_id: c.menu_item_id,
        qty: c.qty,
        notes: c.note || null,
        extra_ids: c.selected_extras.map((e) => e.id),
      }));

      if (editingOrder) {
        await axios.post(`/api/pos/orders/${editingOrder.id}/items`, {
          sales_mode_code: selectedSalesModeCode,
          discount_id: selectedDiscountId || null,
          membership_type_id: selectedMemberId || null,
          items: itemsPayload,
        });
        showToast('success', `Item tambahan dikirim ke dapur (${editingOrder.order_number}).`);
      } else {
        await axios.post('/api/pos/orders', {
          branch_id: branch.id,
          shift_id: openShift.id,
          table_id: orderType === 'DINE_IN' ? selectedTable?.id : null,
          order_type: orderType,
          sales_mode_code: selectedSalesModeCode,
          discount_id: selectedDiscountId || null,
          membership_type_id: selectedMemberId || null,
          user_id: authUser?.id,
          items: itemsPayload,
        });
        showToast('success', 'Pesanan berhasil dikirim ke dapur (KDS).');
      }

      resetTransactionState();
      await loadPosData();
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal mengirim pesanan.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // BAYAR & CETAK STRUK (DIRECT PAY ATAU SETTLE OPEN BILL)
  // =========================================================================
  const handlePayAndPrint = async () => {
    if (!branch || !openShift) {
      setIsShiftModalOpen(true);
      return;
    }
    if (cart.length === 0 && !editingOrder) {
      showToast('error', 'Tambahkan minimal 1 menu ke pesanan.');
      return;
    }
    if (orderType === 'DINE_IN' && !selectedTable && !editingOrder) {
      setIsTableModalOpen(true);
      showToast('error', 'Pilih meja untuk transaksi Dine-In.');
      return;
    }

    const paidAmount = paymentMethod === 'CASH' ? Number(cashTendered || grandTotal) : grandTotal;
    if (paymentMethod === 'CASH' && paidAmount < grandTotal) {
      showToast('error', 'Nominal uang tunai kurang dari Total Tagihan.');
      return;
    }

    try {
      setSubmitting(true);
      let targetOrderId = editingOrder?.id;

      // 1. Buat order baru atau tambahkan item baru jika belum tersimpan
      if (!targetOrderId) {
        const createRes = await axios.post('/api/pos/orders', {
          branch_id: branch.id,
          shift_id: openShift.id,
          table_id: orderType === 'DINE_IN' ? selectedTable?.id : null,
          order_type: orderType,
          sales_mode_code: selectedSalesModeCode,
          discount_id: selectedDiscountId || null,
          membership_type_id: selectedMemberId || null,
          user_id: authUser?.id,
          items: cart.map((c) => ({
            menu_item_id: c.menu_item_id,
            qty: c.qty,
            notes: c.note || null,
            extra_ids: c.selected_extras.map((e) => e.id),
          })),
        });
        targetOrderId = createRes.data?.data?.id;
      } else if (cart.length > 0) {
        await axios.post(`/api/pos/orders/${targetOrderId}/items`, {
          sales_mode_code: selectedSalesModeCode,
          discount_id: selectedDiscountId || null,
          membership_type_id: selectedMemberId || null,
          items: cart.map((c) => ({
            menu_item_id: c.menu_item_id,
            qty: c.qty,
            notes: c.note || null,
            extra_ids: c.selected_extras.map((e) => e.id),
          })),
        });
      }

      // 2. Proses Pembayaran, Potong Stok FEFO & Auto-Jurnal
      const payRes = await axios.post(`/api/pos/orders/${targetOrderId}/pay`, {
        payment_method: paymentMethod,
        amount_paid: paidAmount,
        discount_id: selectedDiscountId || null,
        membership_type_id: selectedMemberId || null,
        user_id: authUser?.id,
      });

      setReceiptResult(payRes.data?.data);
      resetTransactionState();
      await loadPosData();
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memproses pembayaran.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // FILTER KATALOG
  // =========================================================================
  const filteredMenus = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return menus.filter(
      (m) =>
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q)
    );
  }, [menus, searchQuery]);

  const filteredPackages = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return packages.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [packages, searchQuery]);

  return (
    <div className="h-screen bg-slate-100 text-slate-900 flex overflow-hidden font-sans select-none">
      <Head title="Platform POS Kasir" />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${toastMessage.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
            }`}
        >
          <AlertCircle size={15} />
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* =====================================================================
          PANEL KIRI: KATALOG MENU & KONTROL OPERASIONAL
         ===================================================================== */}
      <div className="flex-1 flex flex-col border-r border-slate-200 min-w-0">
        {/* Top Bar */}
        <div className="h-16 px-5 bg-white flex items-center justify-between border-b border-slate-200 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="p-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-600 transition-colors shrink-0"
              title="Kembali ke Backoffice"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="truncate">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm text-slate-900 truncate">
                  {branch?.name || 'Platform Kasir POS'}
                </h2>
                {openShift ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    SHIFT OPEN
                  </span>
                ) : (
                  <button
                    onClick={() => setIsShiftModalOpen(true)}
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                  >
                    BUKA SHIFT
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Kasir: <span className="font-semibold text-slate-700">{authUser?.name || 'Kasir POS'}</span> •{' '}
                {editingOrder ? (
                  <span className="text-amber-600 font-bold">
                    Edit Bill: {editingOrder.order_number}
                  </span>
                ) : selectedTable ? (
                  <span className="text-indigo-600 font-bold">Meja {selectedTable.number}</span>
                ) : (
                  <span className="text-slate-600 font-medium">{orderType.replace('_', ' ')}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Tombol Open Bills */}
            <button
              onClick={() => setIsOpenBillsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold transition-colors"
            >
              <Clock size={14} />
              <span>Open Bills</span>
              {activeOrders.length > 0 && (
                <span className="px-1.5 py-0.2 bg-amber-600 text-white rounded-full text-[10px] font-bold">
                  {activeOrders.length}
                </span>
              )}
            </button>

            {/* Search Input */}
            <div className="relative w-56 hidden md:block">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari menu / kode SKU..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              onClick={loadPosData}
              title="Sinkronisasi Ulang Data & Stok"
              className="p-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-600 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Filter Tabs & Sales Mode Bar */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex gap-2">
            {[
              { key: 'ALL', label: `Semua (${menus.length + packages.length})` },
              { key: 'MENUS', label: `Menu Satuan (${menus.length})` },
              { key: 'PACKAGES', label: `Paket Combo (${packages.length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as any)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${activeTab === tab.key
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Sales Mode Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">Channel:</span>
            <select
              value={selectedSalesModeCode}
              onChange={(e) => {
                const code = e.target.value;
                setSelectedSalesModeCode(code);
                if (code === 'DINE_IN' || code === 'TAKE_AWAY') {
                  setOrderType(code);
                } else {
                  setOrderType('DELIVERY_AGGREGATOR');
                }
              }}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
            >
              {salesModes.map((sm) => (
                <option key={sm.id} value={sm.code}>
                  {sm.name} {Number(sm.markup_percentage) > 0 ? `(+${sm.markup_percentage}%)` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 p-5 overflow-y-auto">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              Memuat katalog menu & stok cabang...
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {/* Paket Combo */}
              {(activeTab === 'ALL' || activeTab === 'PACKAGES') &&
                filteredPackages.map((pkg) => {
                  const displayPrice = Math.round(
                    Number(pkg.package_price) * (1 + currentMarkupPct / 100)
                  );
                  return (
                    <button
                      key={`pkg-${pkg.id}`}
                      onClick={() => addPackageToCart(pkg)}
                      className="bg-gradient-to-br from-indigo-50/70 to-white hover:border-indigo-500 border border-indigo-200 rounded-2xl p-4 text-left flex flex-col justify-between transition-all group shadow-sm active:scale-95"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold uppercase">
                            PAKET COMBO
                          </span>
                        </div>
                        <h3 className="font-bold text-sm text-slate-800 mt-2 group-hover:text-indigo-600 line-clamp-2">
                          {pkg.name}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                          {pkg.items?.map((i) => `${i.qty}x ${i.name}`).join(' + ')}
                        </p>
                      </div>

                      <div className="mt-4 pt-2.5 border-t border-indigo-100 flex items-center justify-between">
                        <span className="text-sm font-extrabold text-indigo-700 font-mono">
                          {formatRupiah(displayPrice)}
                        </span>
                        <span className="w-7 h-7 bg-indigo-600 text-white rounded-lg flex items-center justify-center font-bold text-sm">
                          +
                        </span>
                      </div>
                    </button>
                  );
                })}

              {/* Menu Items */}
              {(activeTab === 'ALL' || activeTab === 'MENUS') &&
                filteredMenus.map((product) => {
                  const displayPrice = Math.round(
                    Number(product.selling_price) * (1 + currentMarkupPct / 100)
                  );
                  return (
                    <button
                      key={product.id}
                      onClick={() => handleMenuClick(product)}
                      disabled={!product.is_in_stock}
                      className={`bg-white border rounded-2xl p-4 text-left flex flex-col justify-between transition-all group shadow-sm ${product.is_in_stock
                          ? 'hover:border-indigo-500 border-slate-200 active:scale-95'
                          : 'opacity-55 border-slate-200 cursor-not-allowed'
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono text-indigo-600 font-bold uppercase">
                            {product.code}
                          </span>
                          {product.available_portions !== null && (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${product.available_portions > 5
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : product.available_portions > 0
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                            >
                              {product.available_portions > 0
                                ? `Sisa ${product.available_portions} porsi`
                                : 'Habis'}
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-sm text-slate-800 mt-1.5 group-hover:text-indigo-600 line-clamp-2">
                          {product.name}
                        </h3>
                        {product.extras?.length > 0 && (
                          <span className="inline-block mt-1 text-[10px] text-slate-400">
                            +{product.extras.length} opsi tambahan
                          </span>
                        )}
                      </div>

                      <div className="mt-4 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-sm font-extrabold text-indigo-700 font-mono">
                          {formatRupiah(displayPrice)}
                        </span>
                        <span className="w-7 h-7 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center font-bold text-sm group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                          +
                        </span>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          PANEL KANAN: RINGKASAN PESANAN & PEMBAYARAN
         ===================================================================== */}
      <div className="w-[410px] bg-white flex flex-col border-l border-slate-200 shrink-0">
        {/* Header Keranjang + Tipe Order */}
        <div className="p-4 border-b border-slate-200 space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <ShoppingCart size={17} className="text-indigo-600" />
              <span>{editingOrder ? editingOrder.order_number : 'Ringkasan Pesanan'}</span>
            </h3>
            <button
              onClick={resetTransactionState}
              title="Reset Pesanan"
              className="text-slate-400 hover:text-rose-600 p-1 transition-colors"
            >
              <Trash2 size={15} />
            </button>
          </div>

          {/* Order Type Switcher */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setOrderType('DINE_IN');
                setSelectedSalesModeCode('DINE_IN');
              }}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all ${orderType === 'DINE_IN'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Utensils size={13} /> Dine In
            </button>
            <button
              type="button"
              onClick={() => {
                setOrderType('TAKE_AWAY');
                setSelectedSalesModeCode('TAKE_AWAY');
                setSelectedTable(null);
              }}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all ${orderType === 'TAKE_AWAY'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <ShoppingBag size={13} /> Take Away
            </button>
            <button
              type="button"
              onClick={() => {
                setOrderType('DELIVERY_AGGREGATOR');
                const agg = salesModes.find((s) => s.code === 'DELIVERY_AGGREGATOR');
                if (agg) setSelectedSalesModeCode(agg.code);
                setSelectedTable(null);
              }}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all ${orderType === 'DELIVERY_AGGREGATOR'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Truck size={13} /> Delivery
            </button>
          </div>

          {/* Pilih Meja (Jika Dine In) */}
          {orderType === 'DINE_IN' && !editingOrder && (
            <button
              type="button"
              onClick={() => setIsTableModalOpen(true)}
              className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${selectedTable
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                }`}
            >
              <span>
                {selectedTable
                  ? `Meja Terpilih: ${selectedTable.number} (Kapasitas ${selectedTable.capacity} org)`
                  : 'Pilih Meja Pelanggan *'}
              </span>
              <Edit3 size={13} />
            </button>
          )}
        </div>

        {/* Daftar Item Keranjang */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 divide-y divide-slate-100">
          {/* Item yang sudah tersimpan di Open Bill */}
          {editingOrder?.items?.map((existing: any) => (
            <div key={`saved-${existing.id}`} className="pt-2 first:pt-0 opacity-75">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded mr-1.5">
                    TERKIRIM ({existing.kitchen_status})
                  </span>
                  <h4 className="font-bold text-xs text-slate-800 inline">{existing.menu_name}</h4>
                  {existing.notes && (
                    <p className="text-[10px] text-slate-500 italic mt-0.5">{existing.notes}</p>
                  )}
                </div>
                <span className="font-mono text-xs font-bold text-slate-700">
                  {formatRupiah(existing.subtotal)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-1">
                {existing.qty} x {formatRupiah(existing.unit_price)}
              </div>
            </div>
          ))}

          {/* Item Baru di Keranjang */}
          {cart.length > 0 ? (
            cart.map((item) => {
              const unitPrice = getEffectiveUnitPrice(item);
              return (
                <div key={item.uid} className="pt-3 first:pt-0">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <h4 className="font-bold text-xs text-slate-800 truncate">{item.name}</h4>
                      {item.selected_extras.length > 0 && (
                        <p className="text-[10px] text-slate-500">
                          + {item.selected_extras.map((e) => e.name).join(', ')}
                        </p>
                      )}
                      {item.note && (
                        <p className="text-[10px] text-indigo-600 font-medium italic mt-0.5">
                          "{item.note}"
                        </p>
                      )}
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-900 shrink-0">
                      {formatRupiah(unitPrice * item.qty)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[11px] text-slate-500 font-mono">
                      {formatRupiah(unitPrice)}
                    </span>
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                      <button
                        onClick={() => updateCartQty(item.uid, -1)}
                        className="text-slate-500 hover:text-slate-900"
                      >
                        <Minus size={12} />
                      </button>
                      <span className="font-mono font-bold text-xs text-slate-800 w-5 text-center">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateCartQty(item.uid, 1)}
                        className="text-slate-500 hover:text-slate-900"
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            !editingOrder && (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 py-10">
                <ShoppingCart size={28} className="mb-2 opacity-40" />
                <p className="text-xs font-medium">Keranjang pesanan masih kosong</p>
                <p className="text-[11px] mt-0.5">Klik menu di sebelah kiri untuk menambahkan item</p>
              </div>
            )
          )}
        </div>

        {/* Footer: Diskon, Member, Total & Metode Pembayaran */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0">
          {/* Promo & Tier Member */}
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <Tag size={12} className="absolute left-2.5 top-2.5 text-slate-400" />
              <select
                value={selectedDiscountId}
                onChange={(e) => setSelectedDiscountId(e.target.value ? Number(e.target.value) : '')}
                className="w-full pl-7 pr-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
              >
                <option value="">Tanpa Promo</option>
                {discounts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Crown size={12} className="absolute left-2.5 top-2.5 text-amber-500" />
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value ? Number(e.target.value) : '')}
                className="w-full pl-7 pr-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
              >
                <option value="">Non-Member</option>
                {membershipTypes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (-{m.discount_percentage}%)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Rincian Kalkulasi */}
          <div className="space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-mono text-slate-900 font-semibold">{formatRupiah(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Diskon & Member</span>
                <span className="font-mono font-semibold">-{formatRupiah(discountAmount)}</span>
              </div>
            )}
            {serviceCharge > 0 && (
              <div className="flex justify-between">
                <span>Service Charge ({branch?.service_charge_rate || 0}%)</span>
                <span className="font-mono text-slate-900 font-semibold">
                  {formatRupiah(serviceCharge)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>PB1 / Pajak ({branch?.tax_rate || 0}%)</span>
              <span className="font-mono text-slate-900 font-semibold">{formatRupiah(taxAmount)}</span>
            </div>
            <div className="flex justify-between font-bold text-slate-900 text-sm pt-2 border-t border-slate-200">
              <span>GRAND TOTAL</span>
              <span className="font-mono text-indigo-600 text-base">{formatRupiah(grandTotal)}</span>
            </div>
          </div>

          {/* Pilihan Metode Pembayaran */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { key: 'CASH', label: 'Tunai', icon: Banknote, color: 'text-emerald-600' },
              { key: 'QRIS', label: 'QRIS', icon: QrCode, color: 'text-indigo-600' },
              { key: 'DEBIT_CARD', label: 'EDC', icon: CreditCard, color: 'text-amber-600' },
            ].map((m) => {
              const Icon = m.icon;
              const active = paymentMethod === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setPaymentMethod(m.key as any)}
                  className={`flex flex-col items-center justify-center p-2 rounded-xl border text-xs font-semibold gap-1 transition-all ${active
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-sm'
                      : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                >
                  <Icon size={16} className={m.color} />
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Input Tunai & Kembalian */}
          {paymentMethod === 'CASH' && grandTotal > 0 && (
            <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">Uang Diterima:</span>
                <input
                  type="number"
                  placeholder={String(grandTotal)}
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                  className="w-36 px-2.5 py-1 text-right font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-500">Kembalian:</span>
                <span className="font-mono font-bold text-emerald-600">
                  {formatRupiah(changeAmount)}
                </span>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleSendToKitchen}
              className="py-2.5 px-3 bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-300 font-bold text-slate-800 text-[11px] rounded-xl transition-all uppercase tracking-wide"
            >
              Simpan / Kirim KDS
            </button>
            <button
              type="button"
              disabled={submitting || (cart.length === 0 && !editingOrder)}
              onClick={handlePayAndPrint}
              className="py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 font-bold text-white text-[11px] rounded-xl shadow-md shadow-indigo-200 transition-all uppercase tracking-wide"
            >
              {submitting ? 'Memproses...' : 'Bayar & Cetak'}
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MODAL 1: BUKA SHIFT KASIR
         ===================================================================== */}
      {isShiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <form
            onSubmit={handleOpenShift}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
              <LockOpen size={17} className="text-indigo-600" />
              <h3 className="font-bold text-sm text-slate-900">Buka Shift Kasir Baru</h3>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-500">
                Masukkan saldo modal kas awal (petty drawer) sebelum mulai mencatat transaksi POS.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Modal Kas Awal (Rp) *
                </label>
                <div className="relative">
                  <Wallet size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="number"
                    min="0"
                    required
                    value={startingCash}
                    onChange={(e) => setStartingCash(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Link
                href="/dashboard"
                className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white"
              >
                Kembali
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm"
              >
                {submitting ? 'Membuka...' : 'Mulai Shift Kasir'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: PILIH MEJA (FLOOR PLAN)
         ===================================================================== */}
      {isTableModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Pilih Meja Restoran</h3>
              <button onClick={() => setIsTableModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-5">
              {floors.map((floor) => (
                <div key={floor.id}>
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2.5">
                    {floor.name}
                  </h4>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                    {floor.tables.map((t) => {
                      const isAvailable = t.status === 'AVAILABLE';
                      return (
                        <button
                          key={t.id}
                          disabled={!isAvailable}
                          onClick={() => {
                            setSelectedTable(t);
                            setIsTableModalOpen(false);
                          }}
                          className={`p-3 rounded-xl border text-left transition-all ${isAvailable
                              ? 'bg-emerald-50/60 border-emerald-200 hover:border-indigo-500 text-slate-800'
                              : 'bg-rose-50/70 border-rose-200 text-slate-400 cursor-not-allowed'
                            }`}
                        >
                          <div className="font-mono font-bold text-sm">{t.number}</div>
                          <div className="text-[10px] mt-0.5">Kapasitas: {t.capacity} org</div>
                          <span
                            className={`inline-block mt-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${isAvailable
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                              }`}
                          >
                            {t.status}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: CUSTOMIZE EXTRAS & NOTES MENU
         ===================================================================== */}
      {customizingMenu && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">{customizingMenu.name}</h3>
              <button onClick={() => setCustomizingMenu(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-2">Pilih Tambahan (Extras)</label>
                <div className="space-y-2">
                  {customizingMenu.extras.map((ext) => {
                    const checked = tempExtras.some((e) => e.id === ext.id);
                    return (
                      <label
                        key={ext.id}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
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
                            className="rounded border-slate-300 text-indigo-600"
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
                <label className="block font-bold text-slate-700 mb-1">Catatan Dapur / Bar</label>
                <input
                  type="text"
                  value={tempNote}
                  onChange={(e) => setTempNote(e.target.value)}
                  placeholder="Contoh: Pedas sedang, tanpa bawang, less ice..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setCustomizingMenu(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  addItemToCart(customizingMenu, tempExtras, tempNote);
                  setCustomizingMenu(null);
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
              >
                Tambahkan ke Pesanan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: DAFTAR OPEN BILLS (TAGIHAN AKTIF)
         ===================================================================== */}
      {isOpenBillsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Tagihan Aktif (Open Bills)</h3>
              <button onClick={() => setIsOpenBillsModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              {activeOrders.length === 0 ? (
                <p className="text-center text-slate-400 py-8">Tidak ada tagihan aktif saat ini.</p>
              ) : (
                activeOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-3.5 rounded-xl border border-slate-200 hover:border-indigo-400 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-mono font-bold text-indigo-600">{ord.order_number}</div>
                      <div className="text-slate-600 mt-0.5">
                        {ord.table_number ? `Meja ${ord.table_number}` : ord.order_type} •{' '}
                        <span className="font-semibold text-amber-700">{ord.status}</span>
                      </div>
                    </div>
                    <div className="text-right flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 mr-1">
                        {formatRupiah(ord.grand_total)}
                      </span>
                      <button
                        type="button"
                        disabled={loadingPrint}
                        onClick={() => handlePrintKitchenTicket(ord.id, undefined, true)}
                        title="Cetak Ulang Tiket Dapur / Kitchen Checker"
                        className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-lg"
                      >
                        <Printer size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={loadingPrint}
                        onClick={() => handleReprintCustomerReceipt(ord.id)}
                        title="Reprint Struk Pelanggan / Kiosk"
                        className="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-[10px]"
                      >
                        Reprint
                      </button>
                      <button
                        onClick={() => handleLoadActiveOrder(ord.id)}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-[11px]"
                      >
                        Pilih Bill
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: STRUK PEMBAYARAN SUKSES
         ===================================================================== */}
      {receiptResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="p-5 bg-emerald-600 text-white text-center">
              <CheckCircle2 size={36} className="mx-auto mb-2" />
              <h3 className="font-bold text-base">Pembayaran Berhasil</h3>
              <p className="text-xs opacity-90 font-mono mt-0.5">
                {receiptResult.order?.order_number}
              </p>
            </div>
            <div className="p-5 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Metode Bayar</span>
                <span className="font-bold text-slate-800">{receiptResult.payment_method}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Grand Total</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatRupiah(receiptResult.grand_total)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Dibayar</span>
                <span className="font-mono font-semibold text-slate-800">
                  {formatRupiah(receiptResult.amount_paid)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
                <span className="font-bold text-slate-700">Kembalian</span>
                <span className="font-mono font-extrabold text-emerald-600">
                  {formatRupiah(receiptResult.change_amount)}
                </span>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5"
              >
                <Printer size={14} /> Cetak Struk
              </button>
              <button
                onClick={() => setReceiptResult(null)}
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
              >
                Transaksi Baru
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 6: PREVIEW & CETAK TIKET DAPUR (KITCHEN CHECKER)
         ===================================================================== */}
      {kitchenTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Tiket Dapur (Kitchen Checker)</h3>
              <button onClick={() => setKitchenTicket(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <div className="p-4 bg-slate-100">
              <div
                id="kitchen-checker-print"
                className="w-full max-w-[300px] mx-auto bg-white p-4 font-mono text-xs text-black space-y-2 border border-dashed border-slate-400 rounded-xl"
              >
                <div className="text-center border-b-2 border-dashed border-black pb-2">
                  <p className="text-sm font-black uppercase">{kitchenTicket.ticket_title}</p>
                  <p className="text-2xl font-black my-0.5">#{kitchenTicket.transaction.queue_code}</p>
                  <p className="font-bold">
                    {kitchenTicket.transaction.order_type_label}
                    {kitchenTicket.transaction.table_number
                      ? ` • MEJA ${kitchenTicket.transaction.table_number}`
                      : ''}
                    {' • '}
                    {kitchenTicket.transaction.channel}
                  </p>
                  <p className="text-[10px]">{kitchenTicket.transaction.created_at}</p>
                </div>

                <div className="space-y-2 py-1 border-b-2 border-dashed border-black">
                  {kitchenTicket.items.map((item: any) => (
                    <div key={item.id} className="leading-tight">
                      <p className="text-sm font-black">
                        {item.qty}x {item.menu_name}
                      </p>
                      {item.notes && (
                        <p className="text-[11px] font-bold pl-4">* {item.notes}</p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex justify-between text-[10px] font-bold pt-1">
                  <span>TOTAL QTY: {kitchenTicket.total_qty}</span>
                  <span>{kitchenTicket.transaction.order_number}</span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Printer size={14} /> Cetak Tiket
              </button>
              <button
                type="button"
                onClick={() => setKitchenTicket(null)}
                className="flex-1 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}