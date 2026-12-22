import React, { useState, useMemo, useEffect, useCallback } from 'react';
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
  AlertCircle,
  User,
  Lock,
  Loader2,
  RefreshCw,
  CreditCard,
  Trash2,
  Printer,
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

interface RecipeNeed {
  item_id: number;
  qty: number;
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
  selling_price?: number;
  is_package?: boolean;
  is_popular: boolean;
  available_portions: number | null;
  is_in_stock: boolean;
  recipe_needs?: RecipeNeed[];
  extras: MenuExtra[];
}

interface MenuPackage {
  id: number;
  menu_item_id: number;
  name: string;
  price: number;
  package_price?: number;
  available_portions?: number | null;
  is_in_stock?: boolean;
  recipe_needs?: RecipeNeed[];
  items: { menu_item_id?: number; code?: string; name: string; qty: number }[];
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
  queue_code?: string;
  status: string;
  payment_method?: string | null;
  hold_expires_at?: string | null;
  subtotal: number;
  discount_amount?: number;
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
    is_voided?: boolean;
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

interface OutOfStockShortage {
  menu_item_id: number;
  menu_name: string;
  requested_qty: number;
  available_qty: number;
  message: string;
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
  ingredientStocks?: Record<number, number>;
  activeOrder: ActiveOrder | null;
}

const formatRupiah = (val: number | string) =>
  `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;

const generateIdempotencyKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `qr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export default function SelfOrderingQRView({
  branch,
  table,
  isQrLocked = false,
  availableTables = [],
  menus: initialMenus = [],
  packages: initialPackages = [],
  ingredientStocks: initialIngredientStocks = {},
  activeOrder: initialActiveOrder = null,
}: PageProps) {
  const { props } = usePage<any>();
  const flashSuccess = props?.flash?.success;
  const serverErrors = props?.errors || {};

  // Data Katalog & Order Lokal (agar refresh stok cepat via API maupun Inertia)
  const [menus, setMenus] = useState<MenuItem[]>(initialMenus);
  const [packages, setPackages] = useState<MenuPackage[]>(initialPackages);
  const [ingredientStocks, setIngredientStocks] = useState<Record<number, number>>(
    initialIngredientStocks || {}
  );
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(initialActiveOrder);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);

  useEffect(() => {
    setMenus(initialMenus);
  }, [initialMenus]);

  useEffect(() => {
    setPackages(initialPackages);
  }, [initialPackages]);

  useEffect(() => {
    setIngredientStocks(initialIngredientStocks || {});
  }, [initialIngredientStocks]);

  useEffect(() => {
    setActiveOrder(initialActiveOrder);
  }, [initialActiveOrder]);

  // Filter & Search
  const [activeTab, setActiveTab] = useState<'ALL' | 'POPULAR' | 'PACKAGES'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Cart & Customer State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutKey, setCheckoutKey] = useState<string>(() => generateIdempotencyKey());

  // Modals / Bottom Sheets
  const [customizingMenu, setCustomizingMenu] = useState<MenuItem | null>(null);
  const [tempExtras, setTempExtras] = useState<MenuExtra[]>([]);
  const [tempNote, setTempNote] = useState('');
  const [isCartSheetOpen, setIsCartSheetOpen] = useState(false);
  const [isBillSheetOpen, setIsBillSheetOpen] = useState(false);
  const [payingMidtrans, setPayingMidtrans] = useState(false);
  const [syncingPayment, setSyncingPayment] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [receiptData, setReceiptData] = useState<any | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [paidBannerOrder, setPaidBannerOrder] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isStaff = Boolean(props?.auth?.user);
  const [updatingTableStatus, setUpdatingTableStatus] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 4500);
  }, []);

  // =========================================================================
  // SINKRONISASI KATALOG STOK & ORDER AKTIF
  // =========================================================================
  const refreshCatalogAndOrder = useCallback(async () => {
    if (!table) return;
    setRefreshingCatalog(true);
    try {
      const [catRes, ordRes] = await Promise.all([
        axios.get(`/api/qr-order/tables/${table.id}/catalog`, {
          params: branch?.id ? { branch_id: branch.id } : undefined,
        }),
        axios.get(`/api/qr-order/tables/${table.id}/active-order`, {
          params: branch?.id ? { branch_id: branch.id } : undefined,
        }),
      ]);

      const catData = catRes.data?.data;
      if (catData) {
        setMenus(catData.menus || []);
        setPackages(catData.packages || []);
        setIngredientStocks(catData.ingredient_stocks || {});
      }
      setActiveOrder(ordRes.data?.data ?? null);
    } catch {
      // Fallback ke Inertia reload bila route API catalog/active-order belum terdaftar
      router.reload({
        only: ['menus', 'packages', 'ingredientStocks', 'activeOrder', 'table'],
      });
    } finally {
      setRefreshingCatalog(false);
    }
  }, [table, branch?.id]);

  // Auto-refresh status pesanan & stok setiap 12 detik selama ada order aktif
  useEffect(() => {
    if (!activeOrder || !table) return;
    const interval = setInterval(() => {
      refreshCatalogAndOrder();
    }, 12000);
    return () => clearInterval(interval);
  }, [activeOrder?.id, table?.id, refreshCatalogAndOrder]);

  // Filter item soft-void pada bill aktif
  const visibleActiveOrderItems = useMemo(() => {
    if (!activeOrder?.items) return [];
    return activeOrder.items.filter(
      (i) => !i.is_voided && !['VOID', 'VOIDED'].includes(i.kitchen_status)
    );
  }, [activeOrder]);

  const handleStaffTableStatus = async (nextStatus: 'CLEANING' | 'AVAILABLE') => {
    if (!table) return;
    setUpdatingTableStatus(true);
    try {
      await axios.post(`/api/qr-order/tables/${table.id}/status`, {
        status: nextStatus,
        branch_id: branch?.id || undefined,
      });
      showToast('success', `Status meja diperbarui menjadi ${nextStatus}.`);
      router.reload({ only: ['table', 'activeOrder', 'menus', 'packages', 'ingredientStocks'] });
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memperbarui status meja.');
    } finally {
      setUpdatingTableStatus(false);
    }
  };

  // =========================================================================
  // PETA RESEP & VALIDASI STOK BAHAN BAKU BERSAMA (SERAGAM DENGAN POS)
  // =========================================================================
  const packageParentIds = useMemo(
    () => new Set(packages.map((p) => p.menu_item_id)),
    [packages]
  );

  // Hindari paket combo tampil ganda di daftar menu satuan
  const singleMenus = useMemo(
    () => menus.filter((m) => !m.is_package && !packageParentIds.has(m.id)),
    [menus, packageParentIds]
  );

  const itemNeedsByMenuId = useMemo(() => {
    const map = new Map<number, RecipeNeed[]>();
    for (const m of menus) {
      if (m.recipe_needs !== undefined) {
        map.set(m.id, m.recipe_needs);
      }
    }
    for (const p of packages) {
      if (p.recipe_needs !== undefined) {
        map.set(p.menu_item_id, p.recipe_needs);
      }
    }
    return map;
  }, [menus, packages]);

  const getUsedMenuQtyInCartFallback = useCallback(
    (cartItems: CartItem[], targetMenuId: number, excludeUid?: string): number => {
      return cartItems.reduce((sum, line) => {
        if (excludeUid && line.uid === excludeUid) return sum;
        const pkg = packages.find((p) => p.menu_item_id === line.menu_item_id);
        if (pkg) {
          const compQty = (pkg.items || [])
            .filter((c) => c.menu_item_id === targetMenuId)
            .reduce((s, c) => s + Number(c.qty || 1), 0);
          return compQty > 0 ? sum + line.qty * compQty : sum;
        }
        return line.menu_item_id === targetMenuId ? sum + line.qty : sum;
      }, 0);
    },
    [packages]
  );

  const getMaxAllowedForLine = useCallback(
    (
      menuItemId: number,
      currentCart: CartItem[],
      excludeUid?: string
    ): { max: number | null; reason?: string } => {
      const pkg = packages.find((p) => p.menu_item_id === menuItemId);
      const menu = menus.find((m) => m.id === menuItemId);
      const displayName = pkg?.name || menu?.name;
      const isInStock = pkg ? pkg.is_in_stock !== false : menu?.is_in_stock !== false;
      const serverPortions = pkg ? pkg.available_portions : menu?.available_portions;

      if (!isInStock || (serverPortions !== null && serverPortions !== undefined && Number(serverPortions) <= 0)) {
        return { max: 0, reason: displayName };
      }

      // 1. Validasi akurat berbasis bahan baku bersama (recipe_needs + ingredient_stocks)
      if (itemNeedsByMenuId.has(menuItemId)) {
        const targetNeeds = itemNeedsByMenuId.get(menuItemId) || [];
        if (targetNeeds.length === 0) {
          return {
            max:
              serverPortions !== null && serverPortions !== undefined
                ? Math.max(0, Number(serverPortions))
                : null,
            reason: displayName,
          };
        }

        const remaining: Record<number, number> = { ...ingredientStocks };
        for (const line of currentCart) {
          if (excludeUid && line.uid === excludeUid) continue;
          const lineNeeds = itemNeedsByMenuId.get(line.menu_item_id);
          if (!lineNeeds) continue;
          for (const n of lineNeeds) {
            remaining[n.item_id] = (remaining[n.item_id] ?? 0) - n.qty * line.qty;
          }
        }

        let maxAllowed = Infinity;
        for (const n of targetNeeds) {
          if (n.qty <= 0) continue;
          const avail = Math.max(0, remaining[n.item_id] ?? 0);
          maxAllowed = Math.min(maxAllowed, Math.floor((avail + 0.0001) / n.qty));
        }

        return {
          max: maxAllowed === Infinity ? null : Math.max(0, maxAllowed),
          reason: displayName,
        };
      }

      // 2. Fallback berbasis available_portions & isi paket (jika web controller belum kirim recipe_needs)
      if (pkg) {
        let maxAllowed: number | null =
          pkg.available_portions !== null && pkg.available_portions !== undefined
            ? Math.max(0, Number(pkg.available_portions))
            : null;
        let limitingName = pkg.name;

        if (maxAllowed !== null) {
          const otherSamePkg = currentCart.reduce((s, line) => {
            if (excludeUid && line.uid === excludeUid) return s;
            return line.menu_item_id === pkg.menu_item_id ? s + line.qty : s;
          }, 0);
          maxAllowed = Math.max(0, maxAllowed - otherSamePkg);
        }

        for (const comp of pkg.items || []) {
          if (!comp.menu_item_id) continue;
          const compMenu = menus.find((m) => m.id === comp.menu_item_id);
          const compQty = Math.max(1, Number(comp.qty || 1));
          if (!compMenu) continue;

          if (!compMenu.is_in_stock) {
            return { max: 0, reason: `${compMenu.name} (komponen ${pkg.name})` };
          }

          if (compMenu.available_portions !== null && compMenu.available_portions !== undefined) {
            const usedOthers = getUsedMenuQtyInCartFallback(currentCart, compMenu.id, excludeUid);
            const allowedByComp = Math.floor(
              Math.max(0, Number(compMenu.available_portions) - usedOthers) / compQty
            );
            if (maxAllowed === null || allowedByComp < maxAllowed) {
              maxAllowed = allowedByComp;
              limitingName = `${compMenu.name} (komponen ${pkg.name})`;
            }
          }
        }

        return { max: maxAllowed, reason: limitingName };
      }

      if (!menu) return { max: null };
      if (menu.available_portions === null || menu.available_portions === undefined) {
        return { max: null };
      }

      const usedOthers = getUsedMenuQtyInCartFallback(currentCart, menu.id, excludeUid);
      return {
        max: Math.max(0, Number(menu.available_portions) - usedOthers),
        reason: menu.name,
      };
    },
    [packages, menus, itemNeedsByMenuId, ingredientStocks, getUsedMenuQtyInCartFallback]
  );

  // Sisa porsi tambahan yang masih bisa dimasukkan ke keranjang untuk suatu menu/paket
  const getRemainingAddable = useCallback(
    (menuItemId: number): number | null => getMaxAllowedForLine(menuItemId, cart).max,
    [getMaxAllowedForLine, cart]
  );

  // =========================================================================
  // LOGIKA KERANJANG & KALKULASI
  // =========================================================================
  const handleSelectMenu = (menu: MenuItem) => {
    if (!menu.is_in_stock || (menu.available_portions !== null && Number(menu.available_portions) <= 0)) {
      showToast('error', `Stok bahan baku untuk ${menu.name} sedang habis.`);
      return;
    }

    const { max, reason } = getMaxAllowedForLine(menu.id, cart);
    if (max !== null && max <= 0) {
      showToast(
        'error',
        `Stok bahan untuk "${reason || menu.name}" sudah terpakai semua di keranjang.`
      );
      return;
    }

    if (menu.extras && menu.extras.length > 0) {
      setCustomizingMenu(menu);
      setTempExtras([]);
      setTempNote('');
      return;
    }
    addToCart(menu.id, menu.name, Number(menu.price ?? menu.selling_price ?? 0), [], '');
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
      .sort((a, b) => a - b)
      .join('-');
    const uid = `${menuItemId}_${extraKey}_${note.trim()}`;
    const existing = cart.find((i) => i.uid === uid);
    const nextQty = existing ? existing.qty + 1 : 1;

    const { max, reason } = getMaxAllowedForLine(menuItemId, cart, uid);
    if (max !== null && nextQty > max) {
      showToast(
        'error',
        max === 0
          ? `Stok "${reason || name}" habis / sudah terpakai semua di keranjang.`
          : `Stok "${reason || name}" tidak cukup (maks. ${max} porsi untuk pilihan ini).`
      );
      return;
    }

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
    setCheckoutKey(generateIdempotencyKey());
  };

  const addPackageToCart = (pkg: MenuPackage) => {
    if (
      pkg.is_in_stock === false ||
      (pkg.available_portions !== null && pkg.available_portions !== undefined && Number(pkg.available_portions) <= 0)
    ) {
      showToast('error', `Stok komponen untuk paket ${pkg.name} sedang habis.`);
      return;
    }

    addToCart(
      pkg.menu_item_id,
      pkg.name,
      Number(pkg.price ?? pkg.package_price ?? 0),
      [],
      'Paket Combo'
    );
  };

  const updateQty = (uid: string, delta: number) => {
    const target = cart.find((i) => i.uid === uid);
    if (!target) return;

    const rawNext = target.qty + delta;
    if (rawNext <= 0) {
      setCart((prev) => prev.filter((i) => i.uid !== uid));
      setCheckoutKey(generateIdempotencyKey());
      return;
    }

    if (delta > 0) {
      const { max, reason } = getMaxAllowedForLine(target.menu_item_id, cart, uid);
      if (max !== null && rawNext > max) {
        showToast(
          'error',
          `Stok "${reason || target.name}" tidak cukup (maks. ${max} porsi).`
        );
        return;
      }
    }

    setCart((prev) => prev.map((i) => (i.uid === uid ? { ...i, qty: rawNext } : i)));
    setCheckoutKey(generateIdempotencyKey());
  };

  const removeCartItem = (uid: string) => {
    setCart((prev) => prev.filter((i) => i.uid !== uid));
    setCheckoutKey(generateIdempotencyKey());
  };

  const applyShortagesToCart = useCallback((shortages: OutOfStockShortage[]) => {
    if (!shortages.length) return;

    const caps = new Map<number, number>();
    for (const s of shortages) {
      const avail = Math.max(0, Number(s.available_qty ?? 0));
      const prev = caps.get(s.menu_item_id);
      caps.set(s.menu_item_id, prev === undefined ? avail : Math.min(prev, avail));
    }

    setCart((prev) => {
      const used = new Map<number, number>();
      const next: CartItem[] = [];

      for (const line of prev) {
        if (!caps.has(line.menu_item_id)) {
          next.push(line);
          continue;
        }
        const allowedTotal = caps.get(line.menu_item_id)!;
        const already = used.get(line.menu_item_id) ?? 0;
        const room = Math.max(0, allowedTotal - already);
        if (room <= 0) continue;

        const adjustedQty = Math.min(line.qty, room);
        used.set(line.menu_item_id, already + adjustedQty);
        next.push({ ...line, qty: adjustedQty });
      }
      return next;
    });
  }, []);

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
    () => Math.round((cartSubtotal + estServiceCharge) * ((branch?.tax_rate || 0) / 100)),
    [cartSubtotal, estServiceCharge, branch]
  );

  const cartGrandTotal = cartSubtotal + estServiceCharge + estTax;

  // =========================================================================
  // HELPER PEMBAYARAN MIDTRANS & E-RECEIPT
  // =========================================================================
  const fetchReceipt = useCallback(
    async (orderNumber: string) => {
      setLoadingReceipt(true);
      try {
        const res = await axios.get(`/api/qr-order/orders/${orderNumber}/receipt`, {
          params: { paper: '80mm' },
        });
        setReceiptData(res.data?.data || null);
      } catch (err: any) {
        showToast('error', err?.response?.data?.message || 'E-Receipt belum tersedia.');
      } finally {
        setLoadingReceipt(false);
      }
    },
    [showToast]
  );

  const syncOrderPayment = useCallback(
    async (orderNumber: string, silent = false) => {
      setSyncingPayment(true);
      try {
        const res = await axios.post(`/api/payments/midtrans/${orderNumber}/sync`);
        const status = res.data?.data?.status;
        await refreshCatalogAndOrder();

        if (status === 'PAID') {
          setPaidBannerOrder(orderNumber);
          setIsBillSheetOpen(false);
          setTimeout(() => setPaidBannerOrder(null), 7000);
          showToast('success', 'Pembayaran terkonfirmasi! Pesanan sedang disiapkan dapur.');
          await fetchReceipt(orderNumber);
        } else if (!silent) {
          showToast('error', `Status pembayaran saat ini: ${status || 'PENDING'}.`);
        }
        return status;
      } catch (err: any) {
        if (!silent) {
          showToast('error', err?.response?.data?.message || 'Gagal memeriksa status pembayaran.');
        }
        return null;
      } finally {
        setSyncingPayment(false);
      }
    },
    [refreshCatalogAndOrder, showToast, fetchReceipt]
  );

  const openMidtransSnap = useCallback(
    (orderNumber: string, snapToken?: string, redirectUrl?: string) => {
      if (window.snap && snapToken) {
        let snapHandled = false;

        window.snap.pay(snapToken, {
          onSuccess: async () => {
            snapHandled = true;
            await syncOrderPayment(orderNumber, true);
          },
          onPending: async () => {
            snapHandled = true;
            await refreshCatalogAndOrder();
            setIsBillSheetOpen(true);
            showToast(
              'success',
              'Menunggu penyelesaian pembayaran. Anda bisa lanjutkan atau cek status dari menu Tagihan.'
            );
          },
          onError: async () => {
            snapHandled = true;
            await refreshCatalogAndOrder();
            setIsBillSheetOpen(true);
            showToast('error', 'Pembayaran gagal. Silakan coba lagi atau batalkan pesanan.');
          },
          onClose: async () => {
            if (snapHandled) return;
            await refreshCatalogAndOrder();
            setIsBillSheetOpen(true);
            showToast(
              'error',
              'Jendela pembayaran ditutup. Pesanan disimpan sementara sebagai menunggu pembayaran.'
            );
          },
        });
        return;
      }

      if (redirectUrl) {
        window.location.href = redirectUrl;
        return;
      }

      showToast('error', 'Token pembayaran Midtrans tidak tersedia. Hubungi kasir.');
    },
    [syncOrderPayment, refreshCatalogAndOrder, showToast]
  );

  // =========================================================================
  // BAYAR SEKARANG (PAY-FIRST VIA /api/qr-order/submit -> MIDTRANS SNAP)
  // =========================================================================
  const handlePayNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branch?.id || !table?.id || cart.length === 0) return;

    setSubmitting(true);
    try {
      const res = await axios.post('/api/qr-order/submit', {
        branch_id: branch.id,
        table_id: table.id,
        customer_name: customerName.trim() || null,
        idempotency_key: checkoutKey,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id,
          qty: c.qty,
          notes: c.note || null,
          extra_ids: c.extras.map((ext) => ext.id),
        })),
      });

      const checkout = res.data?.data || {};
      const orderNumber = checkout?.order?.order_number;

      // Order PENDING sudah dibuat & menahan stok di DB -> bersihkan cart agar tidak dobel order
      setCart([]);
      setIsCartSheetOpen(false);
      setCheckoutKey(generateIdempotencyKey());
      await refreshCatalogAndOrder();

      if (orderNumber) {
        openMidtransSnap(orderNumber, checkout.snap_token, checkout.redirect_url);
      } else {
        showToast('error', 'Nomor pesanan tidak ditemukan dari respons server.');
      }
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.error_code === 'OUT_OF_STOCK') {
        const shortages: OutOfStockShortage[] = data.out_of_stock_items || [];
        applyShortagesToCart(shortages);
        await refreshCatalogAndOrder();
        setCheckoutKey(generateIdempotencyKey());

        const detailText = shortages
          .map((s) => `${s.menu_name} (${s.message})`)
          .join(' • ');
        showToast(
          'error',
          detailText || data.message || 'Stok bahan baku berubah. Keranjang telah disesuaikan.'
        );
      } else {
        setCheckoutKey(generateIdempotencyKey());
        showToast(
          'error',
          data?.message || 'Gagal memulai pembayaran. Silakan coba kembali.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Lanjutkan pembayaran order PENDING dari Bottom Sheet Tagihan
  const handlePayActiveBillMidtrans = async () => {
    if (!activeOrder) return;
    setPayingMidtrans(true);
    try {
      const res = await axios.post(
        `/api/payments/midtrans/order/${activeOrder.order_number}`
      );
      const { snap_token, redirect_url } = res.data?.data || {};
      openMidtransSnap(activeOrder.order_number, snap_token, redirect_url);
    } catch (err: any) {
      showToast(
        'error',
        err?.response?.data?.message ||
          'Pembayaran online gagal dibuka. Silakan hubungi kasir.'
      );
    } finally {
      setPayingMidtrans(false);
    }
  };

  const handleCancelPendingOrder = async () => {
    if (!activeOrder || !branch?.id || !table?.id) return;
    setCancellingOrder(true);
    try {
      await axios.post(`/api/qr-order/orders/${activeOrder.order_number}/cancel`, {
        branch_id: branch.id,
        table_id: table.id,
      });
      setIsBillSheetOpen(false);
      await refreshCatalogAndOrder();
      showToast('success', 'Pesanan yang belum dibayar berhasil dibatalkan.');
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal membatalkan pesanan.');
    } finally {
      setCancellingOrder(false);
    }
  };

  // =========================================================================
  // FILTER KATALOG
  // =========================================================================
  const filteredMenus = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return singleMenus.filter((m) => {
      if (activeTab === 'POPULAR' && !m.is_popular) return false;
      if (activeTab === 'PACKAGES') return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q)
      );
    });
  }, [singleMenus, activeTab, searchQuery]);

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

  // Fallback jika QR meja tidak valid
  if (!table) {
    return (
      <div className="max-w-md mx-auto min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center font-sans">
        <Head title="QR Meja Tidak Ditemukan" />
        <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
          <QrCode size={32} />
        </div>
        <h1 className="text-lg font-extrabold text-slate-900">QR Meja Tidak Valid</h1>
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

      <style>{`
        @media print {
          body * { visibility: hidden; }
          .qr-print-area, .qr-print-area * { visibility: visible; }
          .qr-print-area {
            position: fixed;
            left: 0;
            top: 0;
            width: 80mm;
            max-width: 100%;
            margin: 0;
            padding: 8px;
            background: #ffffff;
            box-shadow: none !important;
            border: none !important;
          }
        }
      `}</style>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${
            toastMessage.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          <AlertCircle size={15} className="shrink-0" />
          <span className="leading-snug">{toastMessage.text}</span>
        </div>
      )}

      {/* =====================================================================
          HEADER MOBILE QR
         ===================================================================== */}
      <div className="bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-5 pb-6 rounded-b-3xl shadow-lg relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex justify-between items-center mb-4 relative z-10 gap-2">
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

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={refreshCatalogAndOrder}
              title="Refresh Menu & Stok"
              className="p-1.5 bg-white/15 hover:bg-white/25 rounded-full text-white transition-colors"
            >
              <RefreshCw size={13} className={refreshingCatalog ? 'animate-spin' : ''} />
            </button>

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
        </div>

        <div className="relative z-10">
          <h1 className="text-xl font-extrabold tracking-tight">{branch.name}</h1>
          <p className="text-xs text-indigo-100 mt-0.5">
            Pesan & bayar langsung dari <strong>Meja {table.number}</strong>. Pesanan otomatis diproses dapur setelah lunas.
          </p>
        </div>

        {/* Search Input */}
        <div className="relative mt-4 z-10">
          <Search size={15} className="absolute left-3.5 top-2.5 text-indigo-200" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari makanan, minuman, atau paket..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-white/15 border border-white/20 text-xs text-white placeholder-indigo-200 focus:bg-white focus:text-slate-900 focus:placeholder-slate-400 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2.5 text-indigo-200 hover:text-slate-700"
              title="Hapus pencarian"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Notifikasi Sukses Bayar */}
      {(paidBannerOrder || flashSuccess) && (
        <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2.5 shadow-sm">
          <CheckCircle2 size={17} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Pembayaran Berhasil & Pesanan Diproses!</p>
            <p className="text-[11px] text-emerald-700 mt-0.5">
              {paidBannerOrder ? `${paidBannerOrder} — ` : ''}Tim dapur sedang menyiapkan hidangan untuk Meja {table.number}.
            </p>
          </div>
        </div>
      )}

      {/* Panel Khusus Karyawan / Cleaning */}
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

      {/* Banner Order / Tagihan Aktif Meja */}
      {activeOrder && (
        <div className="mx-4 mt-4">
          <button
            type="button"
            onClick={() => setIsBillSheetOpen(true)}
            className={`w-full p-3.5 rounded-2xl border flex items-center justify-between text-left transition-colors shadow-sm ${
              activeOrder.status === 'PAID'
                ? 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200'
                : 'bg-amber-50 hover:bg-amber-100/80 border-amber-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0 ${
                  activeOrder.status === 'PAID' ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
              >
                {activeOrder.status === 'PAID' ? <CheckCircle2 size={17} /> : <Receipt size={17} />}
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-extrabold text-slate-900">
                    {activeOrder.status === 'PENDING'
                      ? 'Menunggu Pembayaran'
                      : activeOrder.status === 'PAID'
                        ? 'Pesanan Lunas & Diproses'
                        : `Pesanan Meja ${table.number}`}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/5 text-slate-700">
                    {visibleActiveOrderItems.length} item
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {activeOrder.order_number} •{' '}
                  <strong className="font-mono">{formatRupiah(activeOrder.grand_total)}</strong>
                </p>
              </div>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </button>
        </div>
      )}

      {/* =====================================================================
          CATEGORY FILTER PILLS
         ===================================================================== */}
      <div className="px-4 pt-4 pb-2 flex gap-2 overflow-x-auto no-scrollbar">
        {[
          { key: 'ALL', label: `Semua (${singleMenus.length + packages.length})` },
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
          DAFTAR PAKET & MENU (SINKRON STOK RESEP)
         ===================================================================== */}
      <div className="flex-1 p-4 space-y-3.5 pb-28">
        {filteredPackages.map((pkg) => {
          const serverOut =
            pkg.is_in_stock === false ||
            (pkg.available_portions !== null &&
              pkg.available_portions !== undefined &&
              Number(pkg.available_portions) <= 0);
          const remaining = getRemainingAddable(pkg.menu_item_id);
          const cartBlocked = !serverOut && remaining !== null && remaining <= 0;
          const qtyInCart = cart
            .filter((c) => c.menu_item_id === pkg.menu_item_id)
            .reduce((s, c) => s + c.qty, 0);

          return (
            <div
              key={`pkg-${pkg.id}`}
              className={`bg-gradient-to-br from-indigo-50/70 to-white rounded-2xl p-4 border border-indigo-200 shadow-sm flex gap-3.5 items-center transition-opacity ${
                serverOut ? 'opacity-55' : ''
              }`}
            >
              <div className="w-16 h-16 bg-indigo-600 text-white rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-sm">
                <Sparkles size={18} />
                <span className="text-[9px] font-extrabold mt-0.5 tracking-wider">PAKET</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                  {serverOut ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                      Habis
                    </span>
                  ) : remaining !== null && remaining === 0 ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                      {qtyInCart > 0 ? 'Maks. di keranjang' : 'Stok terpakai'}
                    </span>
                  ) : (
                    remaining !== null && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          remaining > 5
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        Sisa {remaining}
                      </span>
                    )
                  )}
                </div>
                <h3 className="font-bold text-sm text-slate-900 truncate">{pkg.name}</h3>
                <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                  {pkg.items.map((i) => `${i.qty}x ${i.name}`).join(' • ')}
                </p>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="font-mono font-extrabold text-sm text-indigo-700">
                    {formatRupiah(pkg.price ?? pkg.package_price ?? 0)}
                  </span>
                  {serverOut ? (
                    <span className="px-3 py-1 bg-slate-100 text-slate-400 font-bold text-[11px] rounded-xl">
                      Stok Habis
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={cartBlocked}
                      onClick={() => addPackageToCart(pkg)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
                    >
                      <Plus size={14} />
                      <span>{qtyInCart > 0 ? `Tambah (${qtyInCart})` : 'Tambah'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filteredMenus.map((item) => {
          const serverOut =
            !item.is_in_stock ||
            (item.available_portions !== null && Number(item.available_portions) <= 0);
          const remaining = getRemainingAddable(item.id);
          const cartBlocked = !serverOut && remaining !== null && remaining <= 0;
          const qtyInCart = cart
            .filter((c) => c.menu_item_id === item.id)
            .reduce((s, c) => s + c.qty, 0);

          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex gap-3.5 items-center transition-opacity ${
                serverOut ? 'opacity-55' : ''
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
                  {serverOut ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                      Habis
                    </span>
                  ) : remaining !== null && remaining === 0 ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                      {qtyInCart > 0 ? 'Maks. di keranjang' : 'Stok terpakai'}
                    </span>
                  ) : (
                    remaining !== null && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          remaining > 5
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        Sisa {remaining} porsi
                      </span>
                    )
                  )}
                </div>

                <h3 className="font-bold text-sm text-slate-900 truncate">{item.name}</h3>
                <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                  {item.description}
                </p>

                <div className="mt-2.5 flex items-center justify-between">
                  <span className="font-mono font-extrabold text-sm text-indigo-600">
                    {formatRupiah(item.price ?? item.selling_price ?? 0)}
                  </span>

                  {serverOut ? (
                    <span className="px-3 py-1 bg-slate-100 text-slate-400 font-bold text-[11px] rounded-xl">
                      Stok Habis
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={cartBlocked}
                      onClick={() => handleSelectMenu(item)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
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
              <span>Lihat Keranjang & Bayar</span>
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
                  {formatRupiah(customizingMenu.price ?? customizingMenu.selling_price ?? 0)}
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
                    Number(customizingMenu.price ?? customizingMenu.selling_price ?? 0),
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
          BOTTOM SHEET 2: KERANJANG & BAYAR SEKARANG (PAY-FIRST)
         ===================================================================== */}
      {isCartSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
          <form
            onSubmit={handlePayNow}
            className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Konfirmasi & Bayar Pesanan</h3>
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
                  const { max } = getMaxAllowedForLine(item.menu_item_id, cart, item.uid);
                  const atMax = max !== null && item.qty >= max;

                  return (
                    <div key={item.uid} className="pt-3 first:pt-0">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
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
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-bold text-slate-900">
                            {formatRupiah(unitTotal * item.qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeCartItem(item.uid)}
                            title="Hapus item"
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatRupiah(unitTotal)} / porsi
                          {max !== null && max <= 5 && (
                            <span className="ml-1.5 text-amber-600 font-semibold">
                              (maks. {max})
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-2.5 bg-slate-100 rounded-xl px-2.5 py-1">
                          <button
                            type="button"
                            onClick={() => updateQty(item.uid, -1)}
                            className="text-slate-600 hover:text-slate-900"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="font-mono font-bold text-slate-900 w-5 text-center">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            disabled={atMax}
                            onClick={() => updateQty(item.uid, 1)}
                            className="text-slate-600 hover:text-slate-900 disabled:opacity-30"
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
                {estServiceCharge > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Service Charge ({branch.service_charge_rate}%)</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatRupiah(estServiceCharge)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>PB1 Resto ({branch.tax_rate}%)</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRupiah(estTax)}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold text-sm text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Bayar</span>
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
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Menyiapkan Pembayaran...</span>
                  </>
                ) : (
                  <>
                    <CreditCard size={15} />
                    <span>Bayar Sekarang • {formatRupiah(cartGrandTotal)}</span>
                  </>
                )}
              </button>
              <p className="text-[10px] text-center text-slate-400 mt-2">
                Bayar via QRIS / E-Wallet / Virtual Account. Pesanan otomatis masuk dapur setelah pembayaran lunas.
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
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-900">Status Pesanan & Tagihan</h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                      activeOrder.status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-700'
                        : activeOrder.status === 'PENDING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    {activeOrder.status === 'PAID'
                      ? 'LUNAS'
                      : activeOrder.status === 'PENDING'
                        ? 'BELUM BAYAR'
                        : activeOrder.status}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-indigo-600 font-bold mt-0.5">
                  {activeOrder.order_number} • Meja {table.number}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={refreshCatalogAndOrder}
                  className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800"
                  title="Refresh Status"
                >
                  <RefreshCw size={14} className={refreshingCatalog ? 'animate-spin' : ''} />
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
              {activeOrder.status === 'PENDING' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                  <Clock size={14} className="shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Stok pesanan Anda sedang ditahan sementara menunggu pembayaran selesai.
                    {activeOrder.hold_expires_at && (
                      <>
                        {' '}
                        Batas waktu:{' '}
                        <strong className="font-mono">
                          {new Date(activeOrder.hold_expires_at).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </strong>
                        .
                      </>
                    )}
                  </span>
                </div>
              )}

              {visibleActiveOrderItems.map((item) => (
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
                    {activeOrder.status !== 'PENDING' && (
                      <div className="mt-1.5">{renderKitchenBadge(item.kitchen_status)}</div>
                    )}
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
                {Number(activeOrder.discount_amount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Diskon</span>
                    <span className="font-mono font-semibold">
                      -{formatRupiah(activeOrder.discount_amount || 0)}
                    </span>
                  </div>
                )}
                {Number(activeOrder.service_charge_amount || 0) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Service Charge</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah(activeOrder.service_charge_amount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>PB1 Resto</span>
                  <span className="font-mono font-semibold">
                    {formatRupiah(activeOrder.tax_amount)}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold text-sm text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Tagihan</span>
                  <span className="font-mono text-indigo-600">
                    {formatRupiah(activeOrder.grand_total)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 shrink-0 space-y-2">
              {activeOrder.status === 'PAID' ? (
                <button
                  type="button"
                  disabled={loadingReceipt}
                  onClick={() => fetchReceipt(activeOrder.order_number)}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs rounded-2xl shadow flex items-center justify-center gap-2"
                >
                  {loadingReceipt ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Memuat E-Receipt...
                    </>
                  ) : (
                    <>
                      <Receipt size={15} /> Lihat E-Receipt
                    </>
                  )}
                </button>
              ) : (
                <>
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
                        <QrCode size={15} />{' '}
                        {activeOrder.status === 'PENDING'
                          ? 'Lanjutkan Pembayaran'
                          : 'Bayar Sekarang via QRIS / Midtrans'}
                      </>
                    )}
                  </button>

                  {activeOrder.status === 'PENDING' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={syncingPayment}
                        onClick={() => syncOrderPayment(activeOrder.order_number)}
                        className="py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px] rounded-xl flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw size={12} className={syncingPayment ? 'animate-spin' : ''} />
                        <span>Cek Status Bayar</span>
                      </button>
                      <button
                        type="button"
                        disabled={cancellingOrder}
                        onClick={handleCancelPendingOrder}
                        className="py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] rounded-xl"
                      >
                        {cancellingOrder ? 'Membatalkan...' : 'Batalkan Pesanan'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: E-RECEIPT PELANGGAN (SETELAH PAID)
         ===================================================================== */}
      {receiptData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="qr-print-area">
              <div className="p-5 bg-emerald-600 text-white text-center">
                <CheckCircle2 size={34} className="mx-auto mb-2" />
                <h3 className="font-bold text-base">E-Receipt Pembayaran</h3>
                <p className="text-xs opacity-90 font-mono mt-1">
                  {receiptData.transaction?.order_number}
                </p>
              </div>
              <div className="p-5 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cabang / Meja</span>
                  <span className="font-bold text-slate-800">
                    {branch.name} • Meja {table.number}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Metode Bayar</span>
                  <span className="font-bold text-slate-800">
                    {receiptData.payment?.method_label || 'LUNAS'}
                  </span>
                </div>
                {receiptData.payment?.reference_number && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Referensi</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {receiptData.payment.reference_number}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
                  <span className="font-bold text-slate-700">Grand Total</span>
                  <span className="font-mono font-extrabold text-emerald-600">
                    {formatRupiah(receiptData.totals?.grand_total || 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Dibayar</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {formatRupiah(
                      receiptData.payment?.amount_paid || receiptData.totals?.grand_total || 0
                    )}
                  </span>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5"
              >
                <Printer size={14} /> Simpan / Cetak
              </button>
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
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