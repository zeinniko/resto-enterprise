import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import axios from 'axios';
import {
  ChevronRight,
  Plus,
  Minus,
  Flame,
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
  Check,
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
  thumbnail_url?: string | null;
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
  thumbnail_url?: string | null;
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
  thumbnail_url?: string | null;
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

const STOCK_LIMIT_MESSAGE = 'Jumlah pesanan sudah mencapai batas ketersediaan saat ini.';

/**
 * Thumbnail reusable untuk menu, paket, dan extra.
 * Fallback otomatis ke placeholder obsidian-gold bila URL kosong / gagal dimuat.
 */
function ThumbnailTile({
  src,
  alt,
  variant,
  dimmed = false,
}: {
  src?: string | null;
  alt: string;
  variant: 'menu' | 'package' | 'extra';
  dimmed?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  const showImage = Boolean(src && src.trim()) && !failed;
  const size =
    variant === 'extra' ? 'w-10 h-10 rounded-xl' : 'w-20 h-20 rounded-2xl';
  const border =
    variant === 'package' ? 'border-[#D4AF37]/35' : variant === 'menu' ? 'border-white/10' : 'border-white/10';

  return (
    <div
      className={`relative ${size} shrink-0 overflow-hidden border ${border} ${
        variant === 'package' ? 'bg-gradient-to-br from-[#2a2414] to-[#13131A]' : 'bg-[#1A1A24]'
      } ${dimmed ? 'grayscale opacity-70' : ''}`}
    >
      {showImage ? (
        <img
          src={src as string}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-[#E8C975]" aria-hidden="true">
          {variant === 'package' ? (
            <>
              <Sparkles size={18} />
              <span className="text-[8px] font-bold mt-1 tracking-[0.18em]">PAKET</span>
            </>
          ) : variant === 'menu' ? (
            <Utensils size={22} />
          ) : (
            <Plus size={14} className="text-zinc-500" />
          )}
        </div>
      )}
      {variant === 'package' && showImage && (
        <span className="absolute bottom-1 left-1 px-1.5 py-px rounded bg-[#070709]/80 border border-[#D4AF37]/40 text-[8px] font-bold tracking-[0.16em] text-[#E8C975]">
          COMBO
        </span>
      )}
    </div>
  );
}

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
  const [wantKitchenNote, setWantKitchenNote] = useState(false);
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

  // Filter kategori sekunder (state UI lokal) & konfirmasi 2-tap batal pesanan
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  // Simpan timeout toast agar toast beruntun tidak saling memotong lebih cepat
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage({ type, text });
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 4500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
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
          ? `Stok "${reason || name}" sedang tidak tersedia untuk ditambahkan.`
          : STOCK_LIMIT_MESSAGE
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
      const { max } = getMaxAllowedForLine(target.menu_item_id, cart, uid);
      if (max !== null && rawNext > max) {
        showToast('error', STOCK_LIMIT_MESSAGE);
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

        const affectedNames = Array.from(new Set(shortages.map((s) => s.menu_name).filter(Boolean)));
        const neutral = 'Stok beberapa menu baru saja berubah. Keranjang telah disesuaikan otomatis.';
        showToast(
          'error',
          affectedNames.length > 0 ? `${neutral} (${affectedNames.join(', ')})` : neutral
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
      if (activeTab === 'ALL' && categoryFilter !== 'ALL' && (m.category_name || '') !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q)
      );
    });
  }, [singleMenus, activeTab, searchQuery, categoryFilter]);

  const filteredPackages = useMemo(() => {
    if (activeTab === 'POPULAR') return [];
    const q = searchQuery.toLowerCase().trim();
    return packages.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [packages, activeTab, searchQuery]);


  // Kategori unik untuk chip filter sekunder (hanya tampil bila > 1 kategori)
  const menuCategories = useMemo(() => {
    const set = new Set<string>();
    for (const m of singleMenus) {
      const c = (m.category_name || '').trim();
      if (c) set.add(c);
    }
    return Array.from(set);
  }, [singleMenus]);

  useEffect(() => {
    if (categoryFilter !== 'ALL' && !menuCategories.includes(categoryFilter)) {
      setCategoryFilter('ALL');
    }
  }, [menuCategories, categoryFilter]);

  // Reset konfirmasi batal setiap kali sheet tagihan ditutup
  useEffect(() => {
    if (!isBillSheetOpen) setConfirmingCancel(false);
  }, [isBillSheetOpen]);

  // Reset toggle & catatan dapur setiap kali sheet customize dibuka/ditutup
  useEffect(() => {
    setWantKitchenNote(false);
    setTempNote('');
  }, [customizingMenu]);

  const anyOverlayOpen =
    Boolean(customizingMenu) || isCartSheetOpen || (isBillSheetOpen && Boolean(activeOrder)) || Boolean(receiptData);

  // Kunci scroll background saat sheet/modal terbuka
  useEffect(() => {
    if (!anyOverlayOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [anyOverlayOpen]);

  // Tutup overlay teratas dengan tombol Escape
  useEffect(() => {
    if (!anyOverlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (receiptData) setReceiptData(null);
      else if (customizingMenu) setCustomizingMenu(null);
      else if (isCartSheetOpen) setIsCartSheetOpen(false);
      else if (isBillSheetOpen) setIsBillSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyOverlayOpen, receiptData, customizingMenu, isCartSheetOpen, isBillSheetOpen]);

  // =========================================================================
  // DESIGN TOKENS (Obsidian Dark Luxury — sinkron dengan LaunchLandingView)
  // =========================================================================
  const FOCUS =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]';
  const GOLD_CTA = `bg-gradient-to-b from-[#E8C975] to-[#C9A227] text-[#070709] font-extrabold shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_10px_30px_-12px_rgba(212,175,55,0.55)] hover:brightness-110 active:scale-[0.99] transition duration-300 motion-reduce:transition-none disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;
  const ICON_BTN = `inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 text-zinc-300 hover:text-[#F5F2EB] hover:border-[#D4AF37]/40 transition-colors duration-300 ${FOCUS}`;
  const BADGE = 'inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] px-2 py-0.5 rounded-md border';
  const B_OK = 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300';
  const B_WARN = 'bg-amber-500/15 border-amber-400/30 text-amber-300';
  const B_BAD = 'bg-rose-500/15 border-rose-400/30 text-rose-300';
  const B_GOLD = 'bg-[#D4AF37]/15 border-[#D4AF37]/30 text-[#E8C975]';
  const INPUT = `w-full rounded-xl bg-[#1A1A24] border border-white/10 text-sm text-[#F5F2EB] placeholder-zinc-500 focus:outline-none focus:border-[#D4AF37]/60 focus:ring-2 focus:ring-[#D4AF37]/20 transition-colors duration-300`;

  const renderKitchenBadge = (status: string) => {
    switch (status) {
      case 'READY':
      case 'SERVED':
        return <span className={`${BADGE} ${B_OK}`}>Siap Saji</span>;
      case 'COOKING':
      case 'PREPARING':
        return <span className={`${BADGE} ${B_WARN}`}>Sedang Dimasak</span>;
      default:
        return <span className={`${BADGE} ${B_GOLD}`}>Antrean Dapur</span>;
    }
  };

  // Badge stok non-numerik: angka sisa porsi tidak pernah ditampilkan ke pelanggan
  const renderStockBadge = (serverOut: boolean, remaining: number | null, qtyInCart: number) => {
    if (serverOut) return <span className={`${BADGE} ${B_BAD}`}>Habis</span>;
    if (remaining !== null && remaining <= 0) {
      return (
        <span className={`${BADGE} ${B_WARN}`}>{qtyInCart > 0 ? 'Maks. di keranjang' : 'Tidak tersedia'}</span>
      );
    }
    if (remaining !== null && remaining <= 5) {
      return <span className={`${BADGE} ${B_WARN}`}>Stok Terbatas</span>;
    }
    return null;
  };

  const SheetShell = ({
    labelId,
    onClose,
    children,
    maxH = 'max-h-[90vh]',
  }: {
    labelId: string;
    onClose: () => void;
    children: React.ReactNode;
    maxH?: string;
  }) => (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="qr-fade absolute inset-0 bg-black/75 backdrop-blur-sm motion-reduce:animate-none"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        className={`qr-sheet relative w-full max-w-md ${maxH} flex flex-col bg-[#13131A] border-t border-white/10 rounded-t-3xl shadow-[0_-30px_80px_-20px_rgba(0,0,0,0.9)] overflow-hidden motion-reduce:animate-none`}
      >
        <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>
        {children}
      </div>
    </div>
  );

  const scopedStyles = (
    <style>{`
      @keyframes qr-slide-up { from { transform: translateY(100%); } to { transform: translateY(0); } }
      @keyframes qr-fade-in { from { opacity: 0; } to { opacity: 1; } }
      @keyframes qr-pop { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }
      .qr-sheet { animation: qr-slide-up 0.32s cubic-bezier(0.22, 1, 0.36, 1) both; }
      .qr-fade { animation: qr-fade-in 0.25s ease-out both; }
      .qr-pop { animation: qr-pop 0.28s ease-out both; }
      .qr-no-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
      .qr-no-scrollbar::-webkit-scrollbar { display: none; }
      @media (prefers-reduced-motion: reduce) {
        .qr-sheet, .qr-fade, .qr-pop { animation: none !important; }
      }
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
          background: #ffffff !important;
          color: #000000 !important;
          box-shadow: none !important;
          border: none !important;
        }
        .qr-print-area * {
          color: #000000 !important;
          background: transparent !important;
          border-color: #cbd5e1 !important;
          box-shadow: none !important;
          text-shadow: none !important;
        }
      }
    `}</style>
  );

  // Fallback jika QR meja tidak valid
  if (!table) {
    return (
      <div className="min-h-screen bg-[#050507] bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.08),transparent_60%)] font-sans">
        <Head title="QR Meja Tidak Ditemukan" />
        <div className="max-w-md mx-auto min-h-screen bg-[#070709] sm:border-x sm:border-white/[0.06] flex flex-col items-center justify-center p-6 text-center">
          <div className="relative w-20 h-20 rounded-3xl p-px bg-gradient-to-br from-rose-300/50 via-[#D4AF37]/30 to-transparent mb-6">
            <div className="w-full h-full rounded-[calc(1.5rem-1px)] bg-[#13131A] flex items-center justify-center text-rose-200">
              <QrCode size={34} aria-hidden="true" />
            </div>
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E8C975]">Dine-In Self Order</p>
          <h1 className="mt-2 text-xl font-extrabold tracking-tight text-[#F5F2EB]">QR Meja Tidak Valid</h1>
          <p className="text-sm text-zinc-400 mt-2 max-w-xs leading-relaxed">
            Silakan scan ulang stiker QR Code yang tersedia di meja Anda atau hubungi staf restoran kami.
          </p>
          {availableTables.length > 0 && (
            <div className="mt-8 w-full max-w-xs text-left">
              <label htmlFor="qr-manual-table" className="block text-[11px] font-semibold text-zinc-300 mb-2">
                Atau pilih meja Anda secara manual:
              </label>
              <select
                id="qr-manual-table"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) router.visit(`/qr-order/table/${e.target.value}`);
                }}
                className={`${INPUT} px-4 py-3 font-semibold ${FOCUS}`}
              >
                <option value="" disabled className="bg-[#13131A]">
                  -- Pilih Nomor Meja --
                </option>
                {availableTables.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#13131A]">
                    Meja {t.number} ({t.floor_name})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isPaid = activeOrder?.status === 'PAID';

  return (
    <div className="min-h-screen bg-[#050507] bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.07),transparent_55%)] font-sans">
      <Head title={`QR Order - Meja ${table.number} (${branch.name})`} />
      {scopedStyles}

      <div className="max-w-md mx-auto min-h-screen bg-[#070709] text-[#F5F2EB] flex flex-col relative sm:border-x sm:border-white/[0.06] sm:shadow-[0_0_80px_-20px_rgba(0,0,0,0.9)] overflow-x-hidden selection:bg-[#D4AF37]/30">
        {/* Toast Notification */}
        {toastMessage && (
          <div
            role={toastMessage.type === 'error' ? 'alert' : 'status'}
            className={`qr-pop fixed top-[max(1rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-sm pl-4 pr-1.5 py-2 rounded-2xl border bg-[#13131A]/95 backdrop-blur-md shadow-[0_20px_50px_-15px_rgba(0,0,0,0.9)] flex items-start gap-2.5 ${
              toastMessage.type === 'success' ? 'border-emerald-400/30' : 'border-rose-400/30'
            }`}
          >
            {toastMessage.type === 'success' ? (
              <CheckCircle2 size={16} className="shrink-0 mt-1.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-1.5 text-rose-300" aria-hidden="true" />
            )}
            <span className="flex-1 text-xs font-medium leading-snug text-zinc-200 py-1.5 break-words">
              {toastMessage.text}
            </span>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Tutup notifikasi"
              className={`shrink-0 w-8 h-8 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-[#F5F2EB] ${FOCUS}`}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* =====================================================================
            HEADER MOBILE QR
           ===================================================================== */}
        <header className="relative overflow-hidden bg-gradient-to-b from-[#0D0D12] to-[#070709] px-5 pt-5 pb-6 border-b border-white/[0.06]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[radial-gradient(closest-side,rgba(212,175,55,0.16),transparent)]"
          />

          <div className="relative flex justify-between items-center mb-5 gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#E8C975]">
              <Utensils size={12} aria-hidden="true" /> Dine-In Self Order
            </span>

            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={refreshCatalogAndOrder}
                aria-label="Refresh menu dan stok"
                title="Refresh Menu & Stok"
                className={ICON_BTN}
              >
                <RefreshCw
                  size={14}
                  aria-hidden="true"
                  className={refreshingCatalog ? 'animate-spin motion-reduce:animate-none' : ''}
                />
              </button>

              <div className="flex items-center gap-1.5 min-w-0 rounded-full p-px bg-gradient-to-r from-[#E8C975]/60 via-[#D4AF37]/25 to-[#B89335]/50">
                <div className="flex items-center gap-1.5 min-w-0 rounded-full bg-[#13131A] px-3 py-1.5">
                  <QrCode size={13} className="text-[#E8C975] shrink-0" aria-hidden="true" />
                  {!isQrLocked && availableTables.length > 1 ? (
                    <select
                      value={table.id}
                      onChange={(e) => router.visit(`/qr-order/table/${e.target.value}`)}
                      aria-label="Pilih meja"
                      className={`bg-transparent border-0 p-0 pr-5 text-[11px] font-bold tracking-[0.08em] text-[#F5F2EB] focus:ring-0 cursor-pointer max-w-[160px] truncate rounded ${FOCUS}`}
                    >
                      {availableTables.map((t) => (
                        <option key={t.id} value={t.id} className="bg-[#13131A] text-[#F5F2EB]">
                          MEJA {t.number} • {t.floor_name.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] font-bold tracking-[0.08em] flex items-center gap-1 truncate">
                      MEJA <span className="font-mono tabular-nums">{table.number}</span> •{' '}
                      {table.floor_name.toUpperCase()}
                      {isQrLocked && <Lock size={10} className="text-[#E8C975] shrink-0" aria-label="Meja terkunci" />}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="relative">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#F5F2EB] break-words">{branch.name}</h1>
            <p className="text-[13px] text-zinc-400 mt-1 leading-relaxed">
              Pesan & bayar langsung dari <strong className="text-zinc-200">Meja {table.number}</strong>. Pesanan
              otomatis masuk dapur setelah lunas.
            </p>
          </div>

          {/* Search Input */}
          <div className="relative mt-5">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari makanan, minuman, atau paket..."
              aria-label="Cari menu"
              className={`${INPUT} pl-10 pr-11 py-3 [&::-webkit-search-cancel-button]:hidden`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-[#F5F2EB] ${FOCUS}`}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Notifikasi Sukses Bayar */}
        {(paidBannerOrder || flashSuccess) && (
          <div className="mx-4 mt-4 p-3.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-400/25 flex items-start gap-3">
            <CheckCircle2 size={18} className="text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-emerald-200">Pembayaran Berhasil & Pesanan Diproses!</p>
              <p className="text-xs text-zinc-300 mt-0.5">
                {paidBannerOrder && <span className="font-mono tabular-nums text-emerald-300">{paidBannerOrder} — </span>}
                Tim dapur sedang menyiapkan hidangan untuk Meja {table.number}.
              </p>
            </div>
          </div>
        )}

        {/* Panel Khusus Karyawan / Cleaning */}
        {isStaff && (
          <div className="mx-4 mt-4 p-3 rounded-2xl bg-[#0D0D12] border border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E8C975]">
                Mode Staff • Meja <span className="font-mono tabular-nums">{table.number}</span>
              </span>
              <span
                className={`${BADGE} ${
                  table.status === 'AVAILABLE' ? B_OK : table.status === 'CLEANING' ? B_WARN : B_BAD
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
                className={`min-h-[40px] px-3 rounded-xl border ${B_WARN} hover:bg-amber-500/25 disabled:opacity-40 font-bold text-[11px] transition-colors ${FOCUS}`}
              >
                Perlu Bersihkan
              </button>
              <button
                type="button"
                disabled={updatingTableStatus || table.status === 'AVAILABLE'}
                onClick={() => handleStaffTableStatus('AVAILABLE')}
                className={`min-h-[40px] px-3 rounded-xl border ${B_OK} hover:bg-emerald-500/25 disabled:opacity-40 font-bold text-[11px] transition-colors ${FOCUS}`}
              >
                Meja Bersih (Reset)
              </button>
            </div>
          </div>
        )}

        {serverErrors.order && (
          <div role="alert" className="mx-4 mt-4 p-3.5 rounded-2xl bg-rose-500/[0.08] border border-rose-400/30 text-sm text-rose-200 flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-300" aria-hidden="true" />
            <span>{serverErrors.order}</span>
          </div>
        )}

        {/* Banner Order / Tagihan Aktif Meja */}
        {activeOrder && (
          <div className="mx-4 mt-4">
            <button
              type="button"
              onClick={() => setIsBillSheetOpen(true)}
              className={`w-full p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors duration-300 ${FOCUS} ${
                isPaid
                  ? 'bg-emerald-500/[0.07] hover:bg-emerald-500/[0.12] border-emerald-400/25'
                  : 'bg-[#D4AF37]/[0.07] hover:bg-[#D4AF37]/[0.12] border-[#D4AF37]/35'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    isPaid ? B_OK : B_GOLD
                  }`}
                >
                  {isPaid ? <CheckCircle2 size={18} aria-hidden="true" /> : <Receipt size={18} aria-hidden="true" />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-bold text-[#F5F2EB]">
                      {activeOrder.status === 'PENDING'
                        ? 'Menunggu Pembayaran'
                        : isPaid
                          ? 'Pesanan Lunas & Diproses'
                          : `Pesanan Meja ${table.number}`}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                      {visibleActiveOrderItems.length} item
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5 truncate">
                    <span className="font-mono tabular-nums">{activeOrder.order_number}</span> •{' '}
                    <strong className={`font-mono tabular-nums ${isPaid ? 'text-emerald-300' : 'text-[#E8C975]'}`}>
                      {formatRupiah(activeOrder.grand_total)}
                    </strong>
                  </p>
                </div>
              </div>
              <ChevronRight size={18} className="text-zinc-400 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* =====================================================================
            STICKY FILTER BAR
           ===================================================================== */}
        <div className="sticky top-0 z-20 mt-4 bg-[#070709]/90 backdrop-blur-md border-b border-white/[0.06]">
          <div className="px-4 py-3 flex gap-2 overflow-x-auto qr-no-scrollbar" role="group" aria-label="Filter menu">
            {(
              [
                { key: 'ALL', label: 'Semua', count: singleMenus.length + packages.length },
                { key: 'POPULAR', label: 'Favorit', count: null },
                { key: 'PACKAGES', label: 'Paket Hemat', count: packages.length },
              ] as { key: 'ALL' | 'POPULAR' | 'PACKAGES'; label: string; count: number | null }[]
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={`min-h-[36px] px-4 rounded-full text-xs font-bold whitespace-nowrap transition-colors duration-300 ${FOCUS} ${
                    active
                      ? 'bg-gradient-to-b from-[#E8C975] to-[#C9A227] text-[#070709]'
                      : 'bg-[#1A1A24] text-zinc-300 border border-white/[0.08] hover:text-[#F5F2EB]'
                  }`}
                >
                  {tab.label}
                  {tab.count !== null && (
                    <span className={`ml-1 font-mono tabular-nums ${active ? 'text-[#070709]/70' : 'text-zinc-500'}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === 'ALL' && menuCategories.length > 1 && (
            <div className="px-4 pb-2.5 -mt-0.5 flex gap-1.5 overflow-x-auto qr-no-scrollbar" role="group" aria-label="Filter kategori">
              {['ALL', ...menuCategories].map((c) => {
                const active = categoryFilter === c;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(c)}
                    className={`min-h-[30px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap border transition-colors duration-300 ${FOCUS} ${
                      active
                        ? 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#E8C975]'
                        : 'border-white/[0.06] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {c === 'ALL' ? 'Semua Kategori' : c}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* =====================================================================
            DAFTAR PAKET & MENU (SINKRON STOK RESEP)
           ===================================================================== */}
        <main className={`flex-1 p-4 space-y-3 ${cartCount > 0 ? 'pb-36' : 'pb-10'}`}>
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
              <article
                key={`pkg-${pkg.id}`}
                className={`relative overflow-hidden rounded-2xl p-4 bg-[#0D0D12] border border-[#D4AF37]/30 shadow-[inset_0_1px_0_rgba(232,201,117,0.12)] transition-opacity ${
                  serverOut ? 'opacity-60 grayscale-[60%]' : ''
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-16 -right-16 w-40 h-40 rounded-full bg-[radial-gradient(closest-side,rgba(212,175,55,0.14),transparent)]"
                />
                <div className="relative flex gap-3.5">
                  <ThumbnailTile src={pkg.thumbnail_url} alt={pkg.name} variant="package" dimmed={serverOut} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className={`${BADGE} ${B_GOLD}`}>Combo Package</span>
                      {renderStockBadge(serverOut, remaining, qtyInCart)}
                    </div>
                    <h3 className="font-bold text-[15px] leading-snug text-[#F5F2EB] line-clamp-2 break-words">{pkg.name}</h3>
                    <ul className="mt-1.5 space-y-0.5">
                      {pkg.items.map((i, idx) => (
                        <li key={`${pkg.id}-${idx}`} className="flex items-start gap-1.5 text-xs text-zinc-300">
                          <span className="mt-1.5 w-1 h-1 rounded-full bg-[#D4AF37] shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-words">
                            <span className="font-mono tabular-nums text-zinc-400">{i.qty}x</span> {i.name}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="relative mt-3.5 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <span className="font-mono tabular-nums font-extrabold text-base text-[#E8C975]">
                    {formatRupiah(pkg.price ?? pkg.package_price ?? 0)}
                  </span>
                  {serverOut ? (
                    <span className="min-h-[38px] inline-flex items-center px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-zinc-500 font-bold text-xs">
                      Stok Habis
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={cartBlocked}
                      onClick={() => addPackageToCart(pkg)}
                      className={`min-h-[38px] px-4 rounded-xl text-xs inline-flex items-center gap-1.5 ${GOLD_CTA} disabled:!bg-none disabled:bg-[#1A1A24] disabled:text-zinc-500 disabled:shadow-none`}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>
                        {qtyInCart > 0 ? (
                          <>
                            Tambah (<span className="font-mono tabular-nums">{qtyInCart}</span>)
                          </>
                        ) : (
                          'Tambah'
                        )}
                      </span>
                    </button>
                  )}
                </div>
              </article>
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
              <article
                key={item.id}
                className={`rounded-2xl p-4 bg-[#0D0D12] border border-white/[0.08] hover:border-[#D4AF37]/25 transition-colors duration-300 flex gap-3.5 ${
                  serverOut ? 'opacity-60' : ''
                }`}
              >
                <ThumbnailTile src={item.thumbnail_url} alt={item.name} variant="menu" dimmed={serverOut} />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                    {item.is_popular && (
                      <span className={`${BADGE} ${B_GOLD}`}>
                        <Flame size={11} aria-hidden="true" /> Rekomendasi
                      </span>
                    )}
                    {renderStockBadge(serverOut, remaining, qtyInCart)}
                  </div>

                  <h3 className="font-bold text-[15px] leading-snug text-[#F5F2EB] line-clamp-2 break-words">{item.name}</h3>
                  {item.description && (
                    <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5 leading-relaxed">{item.description}</p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="font-mono tabular-nums font-extrabold text-[15px] text-[#F5F2EB]">
                      {formatRupiah(item.price ?? item.selling_price ?? 0)}
                    </span>

                    {serverOut ? (
                      <span className="min-h-[38px] inline-flex items-center px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-zinc-500 font-bold text-xs">
                        Stok Habis
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={cartBlocked}
                        onClick={() => handleSelectMenu(item)}
                        className={`min-h-[38px] px-4 rounded-xl text-xs inline-flex items-center gap-1.5 ${GOLD_CTA} disabled:!bg-none disabled:bg-[#1A1A24] disabled:text-zinc-500 disabled:shadow-none`}
                      >
                        <Plus size={14} aria-hidden="true" />
                        <span>
                          {qtyInCart > 0 ? (
                            <>
                              Tambah (<span className="font-mono tabular-nums">{qtyInCart}</span>)
                            </>
                          ) : (
                            'Pesan'
                          )}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {filteredMenus.length === 0 && filteredPackages.length === 0 && (
            <div className="rounded-2xl bg-[#0D0D12] border border-white/[0.08] text-center px-6 py-12">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1A1A24] border border-white/10 flex items-center justify-center text-zinc-500 mb-4">
                <ShoppingBag size={24} aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-[#F5F2EB]">Menu tidak ditemukan</p>
              <p className="text-xs text-zinc-400 mt-1">Coba kata kunci atau filter lain.</p>
              {(searchQuery || categoryFilter !== 'ALL' || activeTab !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('ALL');
                    setActiveTab('ALL');
                  }}
                  className={`mt-5 min-h-[38px] px-4 rounded-xl border border-[#D4AF37]/40 text-[#E8C975] text-xs font-bold hover:bg-[#D4AF37]/10 transition-colors ${FOCUS}`}
                >
                  Reset Pencarian
                </button>
              )}
            </div>
          )}
        </main>

        {/* =====================================================================
            FLOATING ORDER BAR (BAWAH)
           ===================================================================== */}
        {cartCount > 0 && (
          <div className="fixed bottom-0 left-0 right-0 z-30 max-w-md mx-auto px-4 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#070709] via-[#070709]/95 to-transparent pointer-events-none">
            <button
              type="button"
              onClick={() => setIsCartSheetOpen(true)}
              className={`pointer-events-auto w-full min-h-[56px] px-3.5 rounded-2xl text-sm flex items-center justify-between gap-3 ${GOLD_CTA}`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="min-w-[28px] h-7 px-1.5 rounded-full bg-[#070709] text-[#E8C975] flex items-center justify-center font-mono tabular-nums text-xs font-extrabold">
                  {cartCount}
                </span>
                <span className="truncate">Lihat Keranjang & Bayar</span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                <span className="font-mono tabular-nums font-extrabold">{formatRupiah(cartGrandTotal)}</span>
                <ChevronRight size={18} aria-hidden="true" />
              </span>
            </button>
          </div>
        )}

        {/* =====================================================================
            BOTTOM SHEET 1: CUSTOMIZE EXTRAS & CATATAN MENU
           ===================================================================== */}
        {customizingMenu &&
          SheetShell({
            labelId: 'qr-sheet-customize',
            onClose: () => setCustomizingMenu(null),
            children: (
              <>
                <div className="px-5 pb-4 pt-1 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <h3 id="qr-sheet-customize" className="font-bold text-base text-[#F5F2EB] break-words">
                      {customizingMenu.name}
                    </h3>
                    <p className="text-sm font-mono tabular-nums font-bold text-[#E8C975] mt-0.5">
                      {formatRupiah(customizingMenu.price ?? customizingMenu.selling_price ?? 0)}
                    </p>
                  </div>
                  <button type="button" onClick={() => setCustomizingMenu(null)} aria-label="Tutup" className={ICON_BTN}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                <div className="p-5 space-y-5 overflow-y-auto overscroll-contain flex-1">
                  <fieldset>
                    <legend className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400 mb-2.5">
                      Tambahan / Topping (Opsional)
                    </legend>
                    <div className="space-y-2">
                      {customizingMenu.extras.map((ext) => {
                        const checked = tempExtras.some((e) => e.id === ext.id);
                        return (
                          <label
                            key={ext.id}
                            className={`flex items-center justify-between gap-3 min-h-[52px] px-3.5 rounded-xl border cursor-pointer transition-colors duration-300 focus-within:ring-2 focus-within:ring-[#D4AF37]/60 ${
                              checked
                                ? 'bg-[#D4AF37]/10 border-[#D4AF37]/50'
                                : 'bg-[#1A1A24] border-white/[0.08] hover:border-white/20'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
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
                                className="sr-only"
                              />
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                  checked ? 'bg-[#E8C975] border-[#E8C975] text-[#070709]' : 'border-white/25'
                                }`}
                              >
                                {checked && <Check size={13} strokeWidth={3} />}
                              </span>
                              {ext.thumbnail_url && (
                                <ThumbnailTile src={ext.thumbnail_url} alt={ext.name} variant="extra" />
                              )}
                              <span className="text-sm font-semibold text-zinc-200 break-words">{ext.name}</span>
                            </span>
                            <span className="font-mono tabular-nums text-sm font-bold text-[#E8C975] shrink-0">
                              +{formatRupiah(ext.price)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="space-y-2.5">
                    <label
                      className={`flex items-center gap-3 min-h-[52px] px-3.5 rounded-xl border cursor-pointer transition-colors duration-300 focus-within:ring-2 focus-within:ring-[#D4AF37]/60 ${
                        wantKitchenNote
                          ? 'bg-[#D4AF37]/10 border-[#D4AF37]/50'
                          : 'bg-[#1A1A24] border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={wantKitchenNote}
                        onChange={(e) => {
                          setWantKitchenNote(e.target.checked);
                          if (!e.target.checked) setTempNote('');
                        }}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          wantKitchenNote ? 'bg-[#E8C975] border-[#E8C975] text-[#070709]' : 'border-white/25'
                        }`}
                      >
                        {wantKitchenNote && <Check size={13} strokeWidth={3} />}
                      </span>
                      <span className="text-sm font-semibold text-zinc-200">
                        Tambahkan catatan khusus untuk dapur (opsional)
                      </span>
                    </label>

                    {wantKitchenNote && (
                      <div className="qr-pop">
                        <label htmlFor="qr-temp-note" className="sr-only">
                          Catatan Khusus untuk Dapur
                        </label>
                        <input
                          id="qr-temp-note"
                          type="text"
                          value={tempNote}
                          maxLength={150}
                          onChange={(e) => setTempNote(e.target.value)}
                          placeholder="Contoh: tidak pedas, es sedikit, tanpa bawang"
                          className={`${INPUT} px-3.5 py-3`}
                        />
                        <p className="mt-1.5 text-right text-[11px] text-zinc-500 font-mono tabular-nums">
                          {tempNote.length}/150
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#13131A] border-t border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(
                        customizingMenu.id,
                        customizingMenu.name,
                        Number(customizingMenu.price ?? customizingMenu.selling_price ?? 0),
                        tempExtras,
                        wantKitchenNote ? tempNote : ''
                      );
                      setCustomizingMenu(null);
                    }}
                    className={`w-full min-h-[52px] rounded-2xl text-sm ${GOLD_CTA}`}
                  >
                    Tambahkan ke Keranjang
                  </button>
                </div>
              </>
            ),
          })}

        {/* =====================================================================
            BOTTOM SHEET 2: KERANJANG & BAYAR SEKARANG (PAY-FIRST)
           ===================================================================== */}
        {isCartSheetOpen &&
          SheetShell({
            labelId: 'qr-sheet-cart',
            onClose: () => setIsCartSheetOpen(false),
            children: (
              <form onSubmit={handlePayNow} className="flex flex-col min-h-0 flex-1">
                <div className="px-5 pb-4 pt-1 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
                  <div>
                    <h3 id="qr-sheet-cart" className="font-bold text-base text-[#F5F2EB]">
                      Konfirmasi & Bayar Pesanan
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Meja {table.number} ({table.floor_name})
                    </p>
                  </div>
                  <button type="button" onClick={() => setIsCartSheetOpen(false)} aria-label="Tutup keranjang" className={ICON_BTN}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto overscroll-contain space-y-5 flex-1">
                  <div>
                    <label htmlFor="qr-customer-name" className="block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400 mb-2">
                      Nama Pemesan (Opsional)
                    </label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" aria-hidden="true" />
                      <input
                        id="qr-customer-name"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={`Contoh: Budi / Meja ${table.number}`}
                        className={`${INPUT} pl-10 pr-3.5 py-3`}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.08]">
                    {cart.map((item) => {
                      const unitTotal = getItemUnitTotal(item);
                      const { max } = getMaxAllowedForLine(item.menu_item_id, cart, item.uid);
                      const atMax = max !== null && item.qty >= max;

                      return (
                        <div key={item.uid} className="py-3.5 first:pt-0 last:pb-0">
                          <div className="flex justify-between items-start gap-3">
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-[#F5F2EB] break-words">{item.name}</h4>
                              {item.extras.length > 0 && (
                                <p className="text-xs text-zinc-400 mt-0.5 break-words">
                                  + {item.extras.map((e) => e.name).join(', ')}
                                </p>
                              )}
                              {item.note && (
                                <p className="text-xs text-[#E8C975]/90 italic mt-0.5 break-words">"{item.note}"</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="font-mono tabular-nums text-sm font-bold text-[#F5F2EB]">
                                {formatRupiah(unitTotal * item.qty)}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeCartItem(item.uid)}
                                aria-label={`Hapus ${item.name}`}
                                className={`w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-rose-300 hover:bg-rose-500/10 transition-colors ${FOCUS}`}
                              >
                                <Trash2 size={15} aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-2.5">
                            <span className="text-xs text-zinc-400">
                              <span className="font-mono tabular-nums">{formatRupiah(unitTotal)}</span> / porsi
                            </span>
                            <div className="flex items-center rounded-xl bg-[#1A1A24] border border-white/[0.08]">
                              <button
                                type="button"
                                onClick={() => updateQty(item.uid, -1)}
                                aria-label={`Kurangi ${item.name}`}
                                className={`w-10 h-10 rounded-l-xl inline-flex items-center justify-center text-zinc-300 hover:text-[#F5F2EB] ${FOCUS}`}
                              >
                                <Minus size={15} aria-hidden="true" />
                              </button>
                              <span className="font-mono tabular-nums text-sm font-bold text-[#F5F2EB] w-8 text-center" aria-live="polite">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                disabled={atMax}
                                onClick={() => updateQty(item.uid, 1)}
                                aria-label={`Tambah ${item.name}`}
                                className={`w-10 h-10 rounded-r-xl inline-flex items-center justify-center text-[#E8C975] hover:text-[#F5F2EB] disabled:opacity-30 disabled:cursor-not-allowed ${FOCUS}`}
                              >
                                <Plus size={15} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="p-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] space-y-2 text-sm">
                    <div className="flex justify-between gap-3 text-zinc-400">
                      <span>Subtotal Menu</span>
                      <span className="font-mono tabular-nums font-semibold text-zinc-200">{formatRupiah(cartSubtotal)}</span>
                    </div>
                    {estServiceCharge > 0 && (
                      <div className="flex justify-between gap-3 text-zinc-400">
                        <span>Service Charge ({branch.service_charge_rate}%)</span>
                        <span className="font-mono tabular-nums font-semibold text-zinc-200">{formatRupiah(estServiceCharge)}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 text-zinc-400">
                      <span>PB1 Resto ({branch.tax_rate}%)</span>
                      <span className="font-mono tabular-nums font-semibold text-zinc-200">{formatRupiah(estTax)}</span>
                    </div>
                    <div className="flex justify-between gap-3 font-extrabold text-base text-[#F5F2EB] pt-2.5 mt-1 border-t border-white/[0.08]">
                      <span>Total Bayar</span>
                      <span className="font-mono tabular-nums text-[#E8C975]">{formatRupiah(cartGrandTotal)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#13131A] border-t border-white/[0.08] shrink-0">
                  <button
                    type="submit"
                    disabled={submitting || cart.length === 0}
                    className={`w-full min-h-[54px] rounded-2xl text-sm flex items-center justify-center gap-2 ${GOLD_CTA}`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        <span>Menyiapkan Pembayaran...</span>
                      </>
                    ) : (
                      <>
                        <CreditCard size={16} aria-hidden="true" />
                        <span>
                          Bayar Sekarang • <span className="font-mono tabular-nums">{formatRupiah(cartGrandTotal)}</span>
                        </span>
                      </>
                    )}
                  </button>
                  <p className="text-[11px] text-center text-zinc-400 mt-2.5 leading-relaxed">
                    Bayar via QRIS / E-Wallet / Virtual Account. Pesanan otomatis masuk dapur setelah pembayaran lunas.
                  </p>
                </div>
              </form>
            ),
          })}

        {/* =====================================================================
            BOTTOM SHEET 3: STATUS PESANAN & TAGIHAN MEJA AKTIF
           ===================================================================== */}
        {isBillSheetOpen &&
          activeOrder &&
          SheetShell({
            labelId: 'qr-sheet-bill',
            onClose: () => setIsBillSheetOpen(false),
            maxH: 'max-h-[88vh]',
            children: (
              <>
                <div className="px-5 pb-4 pt-1 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 id="qr-sheet-bill" className="font-bold text-base text-[#F5F2EB]">
                        Status Pesanan & Tagihan
                      </h3>
                      <span
                        className={`${BADGE} ${
                          isPaid ? B_OK : activeOrder.status === 'PENDING' ? B_WARN : ['CANCELLED', 'CANCELED', 'VOID', 'EXPIRED', 'FAILED'].includes(activeOrder.status) ? B_BAD : B_GOLD
                        }`}
                      >
                        {isPaid ? 'LUNAS' : activeOrder.status === 'PENDING' ? 'BELUM BAYAR' : activeOrder.status}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">
                      <span className="font-mono tabular-nums text-[#E8C975] font-bold">{activeOrder.order_number}</span> • Meja{' '}
                      {table.number}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={refreshCatalogAndOrder} aria-label="Refresh status pesanan" title="Refresh Status" className={ICON_BTN}>
                      <RefreshCw size={14} aria-hidden="true" className={refreshingCatalog ? 'animate-spin motion-reduce:animate-none' : ''} />
                    </button>
                    <button type="button" onClick={() => setIsBillSheetOpen(false)} aria-label="Tutup tagihan" className={ICON_BTN}>
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="p-5 overflow-y-auto overscroll-contain space-y-2.5 flex-1">
                  {activeOrder.status === 'PENDING' && (
                    <div className="p-3.5 rounded-xl bg-amber-500/[0.08] border border-amber-400/30 text-amber-100 text-xs flex items-start gap-2.5 leading-relaxed">
                      <Clock size={15} className="shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
                      <span>
                        Stok pesanan Anda sedang ditahan sementara menunggu pembayaran selesai.
                        {activeOrder.hold_expires_at && (
                          <>
                            {' '}
                            Batas waktu:{' '}
                            <strong className="font-mono tabular-nums text-amber-300">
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
                      className="p-3.5 rounded-xl bg-[#0D0D12] border border-white/[0.08] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#F5F2EB] break-words">
                          <span className="font-mono tabular-nums text-[#E8C975]">{item.qty}x</span> {item.menu_name}
                        </div>
                        {item.notes && <p className="text-xs text-zinc-400 italic mt-0.5 break-words">{item.notes}</p>}
                        {activeOrder.status !== 'PENDING' && (
                          <div className="mt-2">{renderKitchenBadge(item.kitchen_status)}</div>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-sm font-bold text-zinc-200 shrink-0">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </div>
                  ))}

                  <div className="p-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] space-y-2 mt-4 text-sm">
                    <div className="flex justify-between gap-3 text-zinc-400">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums font-semibold text-zinc-200">{formatRupiah(activeOrder.subtotal)}</span>
                    </div>
                    {Number(activeOrder.discount_amount || 0) > 0 && (
                      <div className="flex justify-between gap-3 text-emerald-300">
                        <span>Diskon</span>
                        <span className="font-mono tabular-nums font-semibold">-{formatRupiah(activeOrder.discount_amount || 0)}</span>
                      </div>
                    )}
                    {Number(activeOrder.service_charge_amount || 0) > 0 && (
                      <div className="flex justify-between gap-3 text-zinc-400">
                        <span>Service Charge</span>
                        <span className="font-mono tabular-nums font-semibold text-zinc-200">
                          {formatRupiah(activeOrder.service_charge_amount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 text-zinc-400">
                      <span>PB1 Resto</span>
                      <span className="font-mono tabular-nums font-semibold text-zinc-200">{formatRupiah(activeOrder.tax_amount)}</span>
                    </div>
                    <div className="flex justify-between gap-3 font-extrabold text-base text-[#F5F2EB] pt-2.5 mt-1 border-t border-white/[0.08]">
                      <span>Total Tagihan</span>
                      <span className={`font-mono tabular-nums ${isPaid ? 'text-emerald-300' : 'text-[#E8C975]'}`}>
                        {formatRupiah(activeOrder.grand_total)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#13131A] border-t border-white/[0.08] shrink-0 space-y-2">
                  {isPaid ? (
                    <button
                      type="button"
                      disabled={loadingReceipt}
                      onClick={() => fetchReceipt(activeOrder.order_number)}
                      className={`w-full min-h-[52px] rounded-2xl text-sm flex items-center justify-center gap-2 ${GOLD_CTA}`}
                    >
                      {loadingReceipt ? (
                        <>
                          <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Memuat E-Receipt...
                        </>
                      ) : (
                        <>
                          <Receipt size={16} aria-hidden="true" /> Lihat E-Receipt
                        </>
                      )}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={payingMidtrans}
                        onClick={handlePayActiveBillMidtrans}
                        className={`w-full min-h-[52px] rounded-2xl text-sm flex items-center justify-center gap-2 ${GOLD_CTA}`}
                      >
                        {payingMidtrans ? (
                          <>
                            <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Menghubungkan Midtrans...
                          </>
                        ) : (
                          <>
                            <QrCode size={16} aria-hidden="true" />{' '}
                            {activeOrder.status === 'PENDING' ? 'Lanjutkan Pembayaran' : 'Bayar Sekarang via QRIS / Midtrans'}
                          </>
                        )}
                      </button>

                      {activeOrder.status === 'PENDING' &&
                        (confirmingCancel ? (
                          <div className="rounded-xl border border-rose-400/30 bg-rose-500/[0.08] p-3 space-y-2.5">
                            <p className="text-xs font-semibold text-rose-200 text-center">Yakin batalkan pesanan ini?</p>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={cancellingOrder}
                                onClick={() => setConfirmingCancel(false)}
                                className={`min-h-[42px] rounded-xl bg-[#1A1A24] border border-white/10 text-zinc-200 font-bold text-xs hover:border-white/25 transition-colors ${FOCUS}`}
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={cancellingOrder}
                                onClick={handleCancelPendingOrder}
                                className={`min-h-[42px] rounded-xl border ${B_BAD} hover:bg-rose-500/25 font-bold text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors ${FOCUS}`}
                              >
                                {cancellingOrder ? (
                                  <>
                                    <Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Membatalkan...
                                  </>
                                ) : (
                                  'Ya, Batalkan'
                                )}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={syncingPayment}
                              onClick={() => syncOrderPayment(activeOrder.order_number)}
                              className={`min-h-[42px] rounded-xl bg-[#1A1A24] border border-white/10 text-zinc-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 hover:border-[#D4AF37]/40 disabled:opacity-50 transition-colors ${FOCUS}`}
                            >
                              <RefreshCw size={13} aria-hidden="true" className={syncingPayment ? 'animate-spin motion-reduce:animate-none' : ''} />
                              <span>Cek Status Bayar</span>
                            </button>
                            <button
                              type="button"
                              disabled={cancellingOrder}
                              onClick={() => setConfirmingCancel(true)}
                              className={`min-h-[42px] rounded-xl border ${B_BAD} hover:bg-rose-500/25 font-bold text-xs disabled:opacity-50 transition-colors ${FOCUS}`}
                            >
                              Batalkan Pesanan
                            </button>
                          </div>
                        ))}
                    </>
                  )}
                </div>
              </>
            ),
          })}

        {/* =====================================================================
            MODAL 4: E-RECEIPT PELANGGAN (SETELAH PAID)
           ===================================================================== */}
        {receiptData && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="qr-fade absolute inset-0 bg-black/75 backdrop-blur-sm print:hidden" onClick={() => setReceiptData(null)} aria-hidden="true" />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="qr-receipt-title"
              className="qr-pop relative w-full max-w-sm rounded-3xl bg-[#13131A] border border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.95)] overflow-hidden"
            >
              <div className="qr-print-area">
                <div className="relative px-5 pt-6 pb-5 text-center border-b border-white/[0.08] bg-gradient-to-b from-emerald-500/[0.10] to-transparent">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center mb-3">
                    <CheckCircle2 size={24} aria-hidden="true" />
                  </div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E8C975]">{branch.name}</p>
                  <h3 id="qr-receipt-title" className="font-bold text-lg text-[#F5F2EB] mt-1">
                    E-Receipt Pembayaran
                  </h3>
                  <p className="text-xs font-mono tabular-nums text-zinc-400 mt-1">{receiptData.transaction?.order_number}</p>
                </div>
                <div className="p-5 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-zinc-400">Cabang / Meja</span>
                    <span className="font-semibold text-zinc-200 text-right">
                      {branch.name} • Meja {table.number}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-zinc-400">Metode Bayar</span>
                    <span className="font-semibold text-zinc-200 text-right">{receiptData.payment?.method_label || 'LUNAS'}</span>
                  </div>
                  {receiptData.payment?.reference_number && (
                    <div className="flex justify-between gap-3">
                      <span className="text-zinc-400">Referensi</span>
                      <span className="font-mono tabular-nums font-semibold text-zinc-200 text-right break-all">
                        {receiptData.payment.reference_number}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 pt-3 mt-1 border-t border-dashed border-white/15 text-base">
                    <span className="font-bold text-[#F5F2EB]">Grand Total</span>
                    <span className="font-mono tabular-nums font-extrabold text-[#E8C975]">
                      {formatRupiah(receiptData.totals?.grand_total || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-zinc-400">Dibayar</span>
                    <span className="font-mono tabular-nums font-semibold text-zinc-200">
                      {formatRupiah(receiptData.payment?.amount_paid || receiptData.totals?.grand_total || 0)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="px-5 py-4 bg-[#0D0D12] border-t border-white/[0.08] flex gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={`flex-1 min-h-[46px] rounded-xl border border-white/15 bg-white/[0.04] hover:border-[#D4AF37]/40 text-sm font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors ${FOCUS}`}
                >
                  <Printer size={15} aria-hidden="true" /> Simpan / Cetak
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptData(null)}
                  className={`flex-1 min-h-[46px] rounded-xl text-sm ${GOLD_CTA}`}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
