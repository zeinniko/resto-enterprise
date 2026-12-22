import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import axios from 'axios';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Touchpad,
  Trash2,
  Utensils,
  X,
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

interface KioskMenu {
  id: number;
  code: string;
  name: string;
  category_name: string;
  description: string;
  selling_price: number;
  is_recommended: boolean;
  available_portions: number | null;
  is_in_stock: boolean;
  extras: MenuExtra[];
}

interface KioskPackage {
  id: number;
  menu_item_id: number;
  name: string;
  package_price: number;
  items: { name: string; qty: number }[];
}

interface FloorArea {
  id: number;
  name: string;
  layout_image_url?: string | null;
}

type TableShape = 'ROUNDED' | 'CIRCLE' | 'RECTANGLE';

interface FloorTable {
  id: number;
  floor_id?: number;
  number: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING' | string;
  floor_name: string;
  pos_x?: number | null;
  pos_y?: number | null;
  shape?: TableShape;
}

interface BranchInfo {
  id: number;
  code: string;
  name: string;
  address: string;
  tax_rate: number;
  service_charge_rate: number;
}

interface CartItem {
  key: string;
  menu_item_id: number;
  name: string;
  unit_price: number;
  qty: number;
  notes: string;
  extra_ids: number[];
  extra_names: string[];
  is_package?: boolean;
}

interface PendingGatewayCheckout {
  order_number: string;
  queue_code: string;
  grand_total: number;
  snap_token: string;
  redirect_url: string;
  order_type: 'DINE_IN' | 'TAKE_AWAY';
  table_number?: string | null;
}

interface KioskThermalReceipt {
  paper_width: '58mm' | '80mm';
  is_paid: boolean;
  is_kiosk: boolean;
  receipt_title: string;
  store: {
    brand_name: string;
    branch_name: string;
    branch_code: string;
    branch_address: string;
    branch_phone: string;
  };
  transaction: {
    order_id: number;
    order_number: string;
    queue_code: string;
    channel: string;
    order_type: 'DINE_IN' | 'TAKE_AWAY';
    order_type_label: string;
    table_number?: string | null;
    cashier_name: string;
    status: string;
    created_at: string;
    paid_at?: string | null;
    printed_at: string;
  };
  items: {
    id: number;
    menu_code: string;
    menu_name: string;
    qty: number;
    unit_price: number;
    subtotal: number;
    notes?: string | null;
  }[];
  totals: {
    total_qty: number;
    subtotal: number;
    discount_amount: number;
    service_charge_amount: number;
    tax_amount: number;
    grand_total: number;
  };
  payment: {
    is_paid: boolean;
    primary_method?: string | null;
    method_label: string;
    reference_number?: string | null;
    amount_paid: number;
    change_given: number;
  };
  footer: {
    pickup_instruction?: string | null;
    thank_you_note: string;
    tax_note: string;
  };
  raw_escpos_text: string;
}

const PROMO_IMAGES = [
  {
    id: 1,
    imageUrl:
      'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1920&q=85',
    alt: 'Signature Grill Platter',
  },
  {
    id: 2,
    imageUrl:
      'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1920&q=85',
    alt: 'Double Beef Burger & Fries',
  },
  {
    id: 3,
    imageUrl:
      'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1920&q=85',
    alt: 'Fresh Healthy Bowl',
  },
  {
    id: 4,
    imageUrl:
      'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=1920&q=85',
    alt: 'Artisan Iced Beverages',
  },
];

function getAutoCoords(index: number): { x: number; y: number } {
  const col = index % 5;
  const row = Math.floor(index / 5);
  return {
    x: Number(Math.min(90, 15 + col * 17).toFixed(2)),
    y: Number(Math.min(88, 20 + row * 18).toFixed(2)),
  };
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ksk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function SelfOrderingKioskView() {
  const urlBranchId = useMemo(() => {
    if (typeof window === 'undefined') return undefined;
    const raw = new URLSearchParams(window.location.search).get('branch_id');
    return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
  }, []);

  const [showPromoScreen, setShowPromoScreen] = useState<boolean>(true);
  const [showTablePickerScreen, setShowTablePickerScreen] = useState<boolean>(false);
  const [selectedFloorId, setSelectedFloorId] = useState<number | 'ALL'>('ALL');
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [branch, setBranch] = useState<BranchInfo | null>(null);
  const [isStoreOpen, setIsStoreOpen] = useState(true);
  const [floors, setFloors] = useState<FloorArea[]>([]);
  const [tables, setTables] = useState<FloorTable[]>([]);
  const [menus, setMenus] = useState<KioskMenu[]>([]);
  const [packages, setPackages] = useState<KioskPackage[]>([]);

  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<'TAKE_AWAY' | 'DINE_IN'>('TAKE_AWAY');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState<string>('');

  const [customizingMenu, setCustomizingMenu] = useState<KioskMenu | null>(null);
  const [modalQty, setModalQty] = useState<number>(1);
  const [modalExtraIds, setModalExtraIds] = useState<number[]>([]);
  const [modalNotes, setModalNotes] = useState<string>('');

  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // State Midtrans Payment Pending & Struk Pengambilan Lunas
  const [pendingCheckout, setPendingCheckout] = useState<PendingGatewayCheckout | null>(null);
  const [checkingPayment, setCheckingPayment] = useState<boolean>(false);
  const [completedReceipt, setCompletedReceipt] = useState<KioskThermalReceipt | null>(null);

  const [tableWarning, setTableWarning] = useState<string | null>(null);
  const [stockWarnings, setStockWarnings] = useState<
    { menu_item_id: number; menu_name: string; available_qty: number; message: string }[]
  >([]);

  const catalogVersionRef = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const finalizingRef = useRef<boolean>(false);
  const hasInitializedFloorRef = useRef<boolean>(false);
  const selectedTableIdRef = useRef<number | null>(null);

  useEffect(() => {
    selectedTableIdRef.current = selectedTableId;
  }, [selectedTableId]);

  const validateSelectedTable = useCallback((loadedTables: FloorTable[]) => {
    const activeId = selectedTableIdRef.current;
    if (!activeId) return;
    const found = loadedTables.find((t) => t.id === activeId);
    if (!found || found.status !== 'AVAILABLE') {
      setSelectedTableId(null);
      idempotencyKeyRef.current = null;
      setTableWarning(
        `Meja ${found?.number ?? activeId} baru saja berubah status (${
          found?.status ?? 'tidak tersedia'
        }). Silakan pilih meja lain.`
      );
    }
  }, []);

  const loadKioskData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setErrorMsg(null);
      }
      try {
        const bootRes = await axios.get('/api/kiosk/bootstrap', {
          params: urlBranchId ? { branch_id: urlBranchId } : undefined,
        });
        const bootData = bootRes.data?.data;
        if (!bootData) return;

        setBranch(bootData.branch);
        setIsStoreOpen(Boolean(bootData.is_store_open));
        const loadedFloors: FloorArea[] = bootData.floors || [];
        const loadedTables: FloorTable[] = bootData.tables || [];
        setFloors(loadedFloors);
        setTables(loadedTables);

        validateSelectedTable(loadedTables);

        if (loadedFloors.length > 0 && !hasInitializedFloorRef.current) {
          setSelectedFloorId(loadedFloors[0].id);
          hasInitializedFloorRef.current = true;
        } else if (loadedFloors.length > 0) {
          setSelectedFloorId((prev) => {
            if (prev === 'ALL') return prev;
            return loadedFloors.some((f) => f.id === prev) ? prev : loadedFloors[0].id;
          });
        }

        const catRes = await axios.get('/api/kiosk/menu-catalog', {
          params: { branch_id: bootData.branch.id },
        });
        if (catRes.data?.version) {
          catalogVersionRef.current = catRes.data.version;
        }
        const catData = catRes.data?.data;
        if (catData) {
          setMenus(catData.menus || []);
          setPackages(catData.packages || []);
        }
      } catch (err: any) {
        if (!silent) {
          setErrorMsg(
            err?.response?.data?.message || 'Gagal memuat katalog Kiosk. Periksa koneksi server.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [urlBranchId, validateSelectedTable]
  );

  const refreshCatalogIfChanged = useCallback(async () => {
    if (!branch?.id || (typeof document !== 'undefined' && document.hidden)) return;
    try {
      const res = await axios.get('/api/kiosk/menu-catalog', {
        params: {
          branch_id: branch.id,
          known_version: catalogVersionRef.current || undefined,
        },
      });
      if (res.data?.version) {
        catalogVersionRef.current = res.data.version;
      }
      if (!res.data?.unchanged && res.data?.data) {
        setMenus(res.data.data.menus || []);
        setPackages(res.data.data.packages || []);
      }
    } catch {
      // Abaikan gangguan jaringan sementara saat background sync
    }
  }, [branch?.id]);

  const refreshTablesSilently = useCallback(async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      const params = urlBranchId
        ? { branch_id: urlBranchId }
        : branch?.id
          ? { branch_id: branch.id }
          : undefined;
      const res = await axios.get('/api/kiosk/bootstrap', { params });
      const bootData = res.data?.data;
      if (!bootData) return;

      setIsStoreOpen(Boolean(bootData.is_store_open));
      const loadedTables: FloorTable[] = bootData.tables || [];
      setFloors(bootData.floors || []);
      setTables(loadedTables);

      validateSelectedTable(loadedTables);
    } catch {
      // Abaikan gangguan jaringan sementara
    }
  }, [urlBranchId, branch?.id, validateSelectedTable]);

  const resetKioskSession = useCallback(() => {
    setCompletedReceipt(null);
    setPendingCheckout(null);
    setCart([]);
    setCustomerName('');
    setSelectedTableId(null);
    setOrderType('TAKE_AWAY');
    setSearchQuery('');
    setSelectedCategory('Semua');
    setStockWarnings([]);
    setTableWarning(null);
    setIsCartOpen(false);
    setCustomizingMenu(null);
    idempotencyKeyRef.current = null;
    setShowTablePickerScreen(false);
    setShowPromoScreen(true);
    loadKioskData(true);
  }, [loadKioskData]);

  const finalizePaidKioskReceipt = useCallback(
    async (orderNumber: string) => {
      if (finalizingRef.current) return;
      finalizingRef.current = true;
      try {
        const receiptRes = await axios.get(`/api/kiosk/orders/${orderNumber}/receipt`, {
          params: { paper: '80mm' },
        });
        if (receiptRes.data?.success && receiptRes.data?.data) {
          setCompletedReceipt(receiptRes.data.data);
          setPendingCheckout(null);
          setCart([]);
          setCustomerName('');
          setSelectedTableId(null);
          setStockWarnings([]);
          setTableWarning(null);
          idempotencyKeyRef.current = null;
          loadKioskData(true);
        }
      } catch (err: any) {
        alert(err?.response?.data?.message || 'Gagal memuat struk pengambilan pesanan.');
      } finally {
        finalizingRef.current = false;
      }
    },
    [loadKioskData]
  );

  // Load awal
  useEffect(() => {
    loadKioskData(false);
  }, [loadKioskData]);

  // Carousel layar promo
  useEffect(() => {
    if (!showPromoScreen) return;
    const interval = setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % PROMO_IMAGES.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [showPromoScreen]);

  // Sinkronisasi stok otomatis tiap 6 detik saat di layar menu (View 3)
  useEffect(() => {
    if (
      showPromoScreen ||
      showTablePickerScreen ||
      pendingCheckout ||
      completedReceipt ||
      submitting ||
      !branch?.id
    ) {
      return;
    }
    const timer = setInterval(refreshCatalogIfChanged, 6000);
    return () => clearInterval(timer);
  }, [
    showPromoScreen,
    showTablePickerScreen,
    pendingCheckout,
    completedReceipt,
    submitting,
    branch?.id,
    refreshCatalogIfChanged,
  ]);

  // Sinkronisasi status meja & shift tiap 5 detik saat layar Pilih Meja (View 2) terbuka
  useEffect(() => {
    if (!showTablePickerScreen) return;
    refreshTablesSilently();
    const timer = setInterval(refreshTablesSilently, 5000);
    return () => clearInterval(timer);
  }, [showTablePickerScreen, refreshTablesSilently]);

  // Auto-reset 60 detik setelah struk lunas muncul
  useEffect(() => {
    if (!completedReceipt) return;
    const timeout = setTimeout(resetKioskSession, 60000);
    return () => clearTimeout(timeout);
  }, [completedReceipt, resetKioskSession]);

  // Polling otomatis status Midtrans tanpa overlap (recursive setTimeout)
  useEffect(() => {
    if (!pendingCheckout) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const res = await axios.post(
          `/api/payments/midtrans/${pendingCheckout.order_number}/sync`
        );
        const status = res.data?.data?.status;
        if (cancelled) return;

        if (status === 'PAID') {
          await finalizePaidKioskReceipt(pendingCheckout.order_number);
          return;
        }
        if (['CANCELLED', 'EXPIRED', 'DENY', 'EXPIRE', 'VOIDED', 'FAILED'].includes(status)) {
          setPendingCheckout(null);
          idempotencyKeyRef.current = null;
          alert(
            'Waktu pembayaran habis atau pesanan dibatalkan. Silakan ulangi checkout — keranjang Anda tetap tersimpan.'
          );
          return;
        }
      } catch {
        // Abaikan error jaringan sesaat saat polling
      }

      if (!cancelled) {
        timeoutId = setTimeout(poll, 4000);
      }
    };

    timeoutId = setTimeout(poll, 4000);
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [pendingCheckout, finalizePaidKioskReceipt]);

  const loadMidtransSnapScript = (clientKey?: string): Promise<void> => {
    return new Promise((resolve) => {
      if (window.snap || !clientKey) {
        resolve();
        return;
      }

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const timeout = setTimeout(done, 10000);
      const existing = document.getElementById('midtrans-snap-script') as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener(
          'load',
          () => {
            clearTimeout(timeout);
            done();
          },
          { once: true }
        );
        existing.addEventListener(
          'error',
          () => {
            clearTimeout(timeout);
            existing.remove();
            done();
          },
          { once: true }
        );
        return;
      }

      const isProd = !clientKey.startsWith('SB-');
      const script = document.createElement('script');
      script.id = 'midtrans-snap-script';
      script.src = isProd
        ? 'https://app.midtrans.com/snap/snap.js'
        : 'https://app.sandbox.midtrans.com/snap/snap.js';
      script.setAttribute('data-client-key', clientKey);
      script.onload = () => {
        clearTimeout(timeout);
        done();
      };
      script.onerror = () => {
        clearTimeout(timeout);
        script.remove();
        done();
      };
      document.body.appendChild(script);
    });
  };

  const handleManualSyncPayment = async () => {
    if (!pendingCheckout) return;
    setCheckingPayment(true);
    try {
      const res = await axios.post(
        `/api/payments/midtrans/${pendingCheckout.order_number}/sync`
      );
      const status = res.data?.data?.status;
      if (status === 'PAID') {
        await finalizePaidKioskReceipt(pendingCheckout.order_number);
      } else if (['CANCELLED', 'EXPIRED', 'DENY', 'EXPIRE', 'VOIDED', 'FAILED'].includes(status)) {
        setPendingCheckout(null);
        idempotencyKeyRef.current = null;
        alert('Waktu pembayaran habis atau pesanan dibatalkan. Silakan ulangi checkout.');
      } else {
        alert(
          'Pembayaran belum terdeteksi lunas di Midtrans. Silakan selesaikan pembayaran terlebih dahulu.'
        );
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Gagal memeriksa status pembayaran Midtrans.');
    } finally {
      setCheckingPayment(false);
    }
  };

  const handlePrintThermalReceipt = () => {
    window.print();
  };

  const handleStartOrdering = (chosenType: 'DINE_IN' | 'TAKE_AWAY') => {
    setOrderType(chosenType);
    setShowPromoScreen(false);
    idempotencyKeyRef.current = null;
    loadKioskData(true);

    if (chosenType === 'DINE_IN') {
      if (floors.length > 0 && selectedFloorId === 'ALL') {
        setSelectedFloorId(floors[0].id);
      }
      setShowTablePickerScreen(true);
    } else {
      setShowTablePickerScreen(false);
      setSelectedTableId(null);
      setTableWarning(null);
    }
  };

  const getCartQtyForMenu = useCallback(
    (menuItemId: number, excludeKey?: string) =>
      cart.reduce(
        (sum, item) =>
          item.menu_item_id === menuItemId && item.key !== excludeKey ? sum + item.qty : sum,
        0
      ),
    [cart]
  );

  const activeFloor = useMemo(() => {
    if (selectedFloorId === 'ALL') {
      return floors.length > 0 ? floors[0] : null;
    }
    return floors.find((f) => f.id === selectedFloorId) || null;
  }, [floors, selectedFloorId]);

  const filteredTablesForPicker = useMemo(() => {
    const list =
      selectedFloorId === 'ALL'
        ? tables
        : tables.filter((t) => Number(t.floor_id) === Number(selectedFloorId));

    return list.map((t, idx) => {
      const auto = getAutoCoords(idx);
      return {
        ...t,
        pos_x: t.pos_x !== null && t.pos_x !== undefined ? Number(t.pos_x) : auto.x,
        pos_y: t.pos_y !== null && t.pos_y !== undefined ? Number(t.pos_y) : auto.y,
        shape: t.shape || ('ROUNDED' as TableShape),
      };
    });
  }, [tables, selectedFloorId]);

  const selectedTableObj = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId]
  );

  const getPinShapeClasses = (shape: TableShape = 'ROUNDED') => {
    if (shape === 'CIRCLE') return 'w-14 h-14 rounded-full justify-center';
    if (shape === 'RECTANGLE') return 'px-4 py-2 rounded-xl min-w-[82px] justify-center';
    return 'px-3.5 py-2 rounded-2xl justify-center';
  };

  const categories = useMemo(() => {
    const cats = new Set<string>(['Semua']);
    if (packages.length > 0) {
      cats.add('Paket Combo');
    }
    menus.forEach((m) => {
      if (m.category_name) cats.add(m.category_name);
    });
    return Array.from(cats);
  }, [menus, packages]);

  const filteredMenus = useMemo(() => {
    return menus.filter((m) => {
      const matchCat =
        selectedCategory === 'Semua' || m.category_name === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        (m.description && m.description.toLowerCase().includes(q));
      return matchCat && matchSearch;
    });
  }, [menus, selectedCategory, searchQuery]);

  const filteredPackages = useMemo(() => {
    if (selectedCategory !== 'Semua' && selectedCategory !== 'Paket Combo') {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return packages.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [packages, selectedCategory, searchQuery]);

  const modalRemainingPortions = useMemo(() => {
    if (!customizingMenu) return 99;
    if (customizingMenu.available_portions === null) return 99;
    return Math.max(
      0,
      Math.min(99, customizingMenu.available_portions - getCartQtyForMenu(customizingMenu.id))
    );
  }, [customizingMenu, getCartQtyForMenu]);

  const openMenuCustomizer = (menu: KioskMenu) => {
    if (!menu.is_in_stock) return;
    if (
      menu.available_portions !== null &&
      menu.available_portions - getCartQtyForMenu(menu.id) <= 0
    ) {
      alert(`Stok ${menu.name} yang tersedia (${menu.available_portions} porsi) sudah seluruhnya ada di keranjang.`);
      return;
    }
    setCustomizingMenu(menu);
    setModalQty(1);
    setModalExtraIds([]);
    setModalNotes('');
  };

  const handleConfirmCustomize = () => {
    if (!customizingMenu) return;
    if (modalRemainingPortions <= 0) {
      setCustomizingMenu(null);
      return;
    }

    const safeQty = Math.min(modalQty, modalRemainingPortions);
    const chosenExtras = customizingMenu.extras.filter((e) =>
      modalExtraIds.includes(e.id)
    );
    const extrasPrice = chosenExtras.reduce((sum, e) => sum + e.price, 0);
    const unitPrice = customizingMenu.selling_price + extrasPrice;
    const sortedExtraIds = [...modalExtraIds].sort((a, b) => a - b);
    const trimmedNotes = modalNotes.trim();
    const key = `menu-${customizingMenu.id}-ext-[${sortedExtraIds.join(',')}]-note-${trimmedNotes}`;

    idempotencyKeyRef.current = null;
    setStockWarnings([]);

    setCart((prev) => {
      const existingIdx = prev.findIndex((c) => c.key === key);
      if (existingIdx > -1) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, qty: item.qty + safeQty } : item
        );
      }
      return [
        ...prev,
        {
          key,
          menu_item_id: customizingMenu.id,
          name: customizingMenu.name,
          unit_price: unitPrice,
          qty: safeQty,
          notes: trimmedNotes,
          extra_ids: sortedExtraIds,
          extra_names: chosenExtras.map((e) => e.name),
        },
      ];
    });

    setCustomizingMenu(null);
  };

  const handleAddPackage = (pkg: KioskPackage) => {
    const pkgMenu = menus.find((m) => m.id === pkg.menu_item_id);
    if (pkgMenu && !pkgMenu.is_in_stock) return;
    if (
      pkgMenu &&
      pkgMenu.available_portions !== null &&
      pkgMenu.available_portions - getCartQtyForMenu(pkg.menu_item_id) <= 0
    ) {
      alert(`Stok ${pkg.name} yang tersedia sudah seluruhnya ada di keranjang.`);
      return;
    }

    const key = `pkg-${pkg.id}`;
    idempotencyKeyRef.current = null;
    setStockWarnings([]);

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx > -1) {
        return prev.map((item, i) =>
          i === idx ? { ...item, qty: Math.min(99, item.qty + 1) } : item
        );
      }
      return [
        ...prev,
        {
          key,
          menu_item_id: pkg.menu_item_id,
          name: pkg.name,
          unit_price: pkg.package_price,
          qty: 1,
          notes: 'Paket Combo Kiosk',
          extra_ids: [],
          extra_names: pkg.items.map((i) => `${i.qty}x ${i.name}`),
          is_package: true,
        },
      ];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    const target = cart.find((i) => i.key === key);
    if (!target) return;

    if (delta > 0) {
      const menuInfo = menus.find((m) => m.id === target.menu_item_id);
      const maxAllowed =
        menuInfo && menuInfo.available_portions !== null
          ? Math.min(99, menuInfo.available_portions)
          : 99;
      const otherQty = getCartQtyForMenu(target.menu_item_id, key);
      if (otherQty + target.qty + delta > maxAllowed) {
        alert(
          `Jumlah maksimal untuk ${target.name} adalah ${maxAllowed} porsi sesuai stok tersedia.`
        );
        return;
      }
    }

    idempotencyKeyRef.current = null;
    setStockWarnings([]);

    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, qty: item.qty + delta } : item
        )
        .filter((item) => item.qty > 0)
    );
  };

  const totals = useMemo(() => {
    const itemCount = cart.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = cart.reduce((sum, item) => sum + item.unit_price * item.qty, 0);
    const scRate = orderType === 'DINE_IN' ? branch?.service_charge_rate ?? 5 : 0;
    const taxRate = branch?.tax_rate ?? 10;

    const serviceCharge = Math.round(subtotal * (scRate / 100));
    const taxAmount = Math.round((subtotal + serviceCharge) * (taxRate / 100));
    const grandTotal = subtotal + serviceCharge + taxAmount;

    return { itemCount, subtotal, serviceCharge, taxAmount, grandTotal, scRate, taxRate };
  }, [cart, orderType, branch]);

  const handleSubmitOrder = async () => {
    if (!branch || cart.length === 0 || !isStoreOpen) return;
    if (orderType === 'DINE_IN' && !selectedTableId) {
      setIsCartOpen(false);
      setShowTablePickerScreen(true);
      return;
    }

    setSubmitting(true);
    setStockWarnings([]);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }

    try {
      // Server menghitung harga & total murni dari database
      const payload = {
        branch_id: branch.id,
        order_type: orderType,
        table_id: orderType === 'DINE_IN' ? selectedTableId : null,
        customer_name: customerName.trim() || null,
        idempotency_key: idempotencyKeyRef.current,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id,
          qty: c.qty,
          notes: c.notes || null,
          extra_ids: c.extra_ids,
        })),
      };

      const res = await axios.post('/api/kiosk/orders', payload);
      const data = res.data?.data;
      const orderData = data?.order;
      const snapToken = data?.snap_token;
      const redirectUrl = data?.redirect_url;
      const clientKey = data?.client_key;
      const tableObj = tables.find((t) => t.id === selectedTableId);

      const checkoutInfo: PendingGatewayCheckout = {
        order_number: orderData.order_number,
        queue_code: data.queue_code,
        grand_total: Number(orderData.grand_total),
        snap_token: snapToken,
        redirect_url: redirectUrl,
        order_type: orderType,
        table_number: tableObj?.number || null,
      };

      setIsCartOpen(false);
      setPendingCheckout(checkoutInfo);

      await loadMidtransSnapScript(clientKey);
      if (window.snap && snapToken) {
        window.snap.pay(snapToken, {
          onSuccess: async () => {
            try {
              const syncRes = await axios.post(
                `/api/payments/midtrans/${orderData.order_number}/sync`
              );
              if (syncRes.data?.data?.status === 'PAID') {
                await finalizePaidKioskReceipt(orderData.order_number);
              }
            } catch {
              // Biarkan polling latar belakang melanjutkan
            }
          },
          onPending: () => {
            // Tetap di layar pendingCheckout untuk menunggu pembayaran
          },
          onError: () => {
            alert('Pembayaran Midtrans gagal diproses. Silakan coba lagi.');
          },
        });
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const errData = err?.response?.data;

      if (errData?.error_code === 'DUPLICATE_ORDER' && errData?.data?.order_number) {
        if (errData.data.status === 'PAID') {
          await finalizePaidKioskReceipt(errData.data.order_number);
        } else {
          setIsCartOpen(false);
          alert(`${errData.message} (Order: ${errData.data.order_number})`);
        }
        return;
      }

      if (errData?.error_code === 'ORDER_IN_PROGRESS') {
        alert(errData.message || 'Pesanan sedang diproses. Mohon tunggu sebentar.');
        return;
      }

      if (errData?.error_code === 'TABLE_UNAVAILABLE') {
        idempotencyKeyRef.current = null;
        setTableWarning(errData.message);
        setSelectedTableId(null);
        setIsCartOpen(false);
        await loadKioskData(true);
        setShowTablePickerScreen(true);
        return;
      }

      if (errData?.error_code === 'OUT_OF_STOCK') {
        idempotencyKeyRef.current = null;
        setStockWarnings(errData.out_of_stock_items || []);
        if (branch) {
          axios
            .get('/api/kiosk/menu-catalog', { params: { branch_id: branch.id } })
            .then((catRes) => {
              if (catRes.data?.version) {
                catalogVersionRef.current = catRes.data.version;
              }
              const catData = catRes.data?.data;
              if (catData) {
                setMenus(catData.menus || []);
                setPackages(catData.packages || []);
              }
            })
            .catch(() => {});
        }
        return;
      }

      if (status && status >= 400 && status < 500) {
        idempotencyKeyRef.current = null;
      }

      alert(errData?.message || 'Gagal memproses pesanan.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // VIEW 1: FULL-SCREEN IMAGE CAROUSEL + DINE-IN / TAKE AWAY DOCK
  // =========================================================================
  if (showPromoScreen) {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-black font-sans select-none">
        <Head title="Self-Ordering Kiosk" />

        {PROMO_IMAGES.map((slide, idx) => (
          <img
            key={slide.id}
            src={slide.imageUrl}
            alt={slide.alt}
            className={`absolute inset-0 h-full w-full object-cover transition-all duration-1000 ease-out ${
              idx === activeSlideIdx
                ? 'opacity-100 scale-105'
                : 'opacity-0 scale-100 pointer-events-none'
            }`}
          />
        ))}

        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/55 to-transparent pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between px-6 lg:px-10 pt-6">
          <Link
            href="/dashboard"
            className="p-3 rounded-2xl bg-black/40 hover:bg-black/65 backdrop-blur-md text-white border border-white/15 transition-colors"
            title="Kembali ke Backoffice"
          >
            <ArrowLeft size={20} />
          </Link>

          <div className="px-4 py-2 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white text-xs font-extrabold tracking-wider uppercase">
            {branch ? branch.name : 'KIOSK #01'}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            setActiveSlideIdx(
              (prev) => (prev - 1 + PROMO_IMAGES.length) % PROMO_IMAGES.length
            )
          }
          className="absolute left-5 top-1/2 -translate-y-1/2 z-10 p-3.5 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-md text-white border border-white/15 transition-all"
          aria-label="Slide Sebelumnya"
        >
          <ChevronLeft size={26} />
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveSlideIdx((prev) => (prev + 1) % PROMO_IMAGES.length)
          }
          className="absolute right-5 top-1/2 -translate-y-1/2 z-10 p-3.5 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-md text-white border border-white/15 transition-all"
          aria-label="Slide Berikutnya"
        >
          <ChevronRight size={26} />
        </button>

        <div className="absolute inset-x-0 bottom-0 z-10 px-6 lg:px-12 pb-8 pt-4 flex flex-col items-center gap-6">
          <div className="flex items-center gap-2.5">
            {PROMO_IMAGES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSlideIdx(idx)}
                className={`h-2.5 rounded-full transition-all ${
                  idx === activeSlideIdx
                    ? 'w-10 bg-white shadow'
                    : 'w-2.5 bg-white/45 hover:bg-white/75'
                }`}
                aria-label={`Slide ${idx + 1}`}
              />
            ))}
          </div>

          <div className="w-full max-w-3xl grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => handleStartOrdering('DINE_IN')}
              className="group relative overflow-hidden rounded-3xl bg-white hover:bg-indigo-50 text-slate-900 p-5 sm:p-6 shadow-2xl border border-white/40 flex items-center justify-between transition-all duration-200 hover:-translate-y-0.5 active:scale-95"
            >
              <div className="flex items-center gap-4 text-left">
                <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/30 group-hover:scale-105 transition-transform">
                  <Utensils size={28} />
                </div>
                <div>
                  <span className="block text-lg sm:text-xl font-black tracking-tight text-slate-900">
                    DINE IN
                  </span>
                  <span className="block text-xs font-semibold text-slate-500 mt-0.5">
                    Pilih Meja & Makan di Tempat
                  </span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-slate-100 group-hover:bg-indigo-600 group-hover:text-white text-slate-700 flex items-center justify-center transition-colors">
                <ChevronRight size={22} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleStartOrdering('TAKE_AWAY')}
              className="group relative overflow-hidden rounded-3xl bg-amber-400 hover:bg-amber-300 text-slate-950 p-5 sm:p-6 shadow-2xl border border-amber-300 flex items-center justify-between transition-all duration-200 hover:-translate-y-0.5 active:scale-95"
            >
              <div className="flex items-center gap-4 text-left">
                <div className="w-14 h-14 rounded-2xl bg-slate-950 text-amber-400 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                  <ShoppingBag size={28} />
                </div>
                <div>
                  <span className="block text-lg sm:text-xl font-black tracking-tight text-slate-950">
                    TAKE AWAY
                  </span>
                  <span className="block text-xs font-bold text-slate-800 mt-0.5">
                    Bawa Pulang
                  </span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-full bg-slate-950/10 group-hover:bg-slate-950 group-hover:text-amber-400 text-slate-950 flex items-center justify-center transition-colors">
                <ChevronRight size={22} />
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PILIH MEJA DINE-IN (DENAH VISUAL + FALLBACK GRID)
  // =========================================================================
  if (showTablePickerScreen) {
    const availableCount = tables.filter((t) => t.status === 'AVAILABLE').length;
    const activeFloorImage = activeFloor?.layout_image_url || null;
    const showVisualMap = Boolean(activeFloorImage && selectedFloorId !== 'ALL');

    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans select-none">
        <Head title="Pilih Meja Dine-In • Self-Ordering Kiosk" />

        <div className="h-20 bg-white px-6 lg:px-10 flex items-center justify-between border-b border-slate-200 shadow-sm shrink-0">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setShowTablePickerScreen(false);
                if (cart.length === 0) {
                  setShowPromoScreen(true);
                }
              }}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft size={18} /> Kembali
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  LANGKAH 1 • DINE IN
                </span>
                <h1 className="text-lg font-extrabold text-slate-900">
                  Pilih Posisi Meja Anda
                </h1>
              </div>
              <p className="text-xs text-slate-500">
                {branch ? branch.name : 'Restoran'} • Tersedia{' '}
                <span className="font-bold text-emerald-600">{availableCount} meja kosong</span>{' '}
                siap ditempati
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadKioskData(false)}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-600 transition-colors"
              title="Refresh Status Meja"
            >
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </button>

            <button
              type="button"
              onClick={() => {
                setOrderType('TAKE_AWAY');
                setSelectedTableId(null);
                setTableWarning(null);
                idempotencyKeyRef.current = null;
                setShowTablePickerScreen(false);
              }}
              className="px-4 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 font-extrabold text-xs flex items-center gap-1.5 transition-colors"
            >
              <ShoppingBag size={15} /> Ubah ke Take Away
            </button>
          </div>
        </div>

        <div className="bg-white px-6 lg:px-10 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {floors.map((fl) => {
              const count = tables.filter((t) => Number(t.floor_id) === Number(fl.id)).length;
              const isTabActive = Number(selectedFloorId) === Number(fl.id);
              return (
                <button
                  key={fl.id}
                  type="button"
                  onClick={() => setSelectedFloorId(fl.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 ${
                    isTabActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Layers size={14} />
                  {fl.name} ({count})
                </button>
              );
            })}

            {floors.length > 1 && (
              <button
                type="button"
                onClick={() => setSelectedFloorId('ALL')}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all ${
                  selectedFloorId === 'ALL'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Semua Lantai ({tables.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-500" /> Tersedia
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-indigo-600" /> Dipilih
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-500" /> Terisi
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 lg:px-10 py-6 max-w-6xl w-full mx-auto space-y-6">
          {tableWarning && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2.5">
                <AlertCircle size={18} className="text-amber-600 shrink-0" />
                <span>{tableWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => setTableWarning(null)}
                className="p-1 rounded-lg hover:bg-amber-200/60 text-amber-700"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-3">
              <Loader2 size={34} className="animate-spin text-indigo-600" />
              <p className="text-sm font-semibold">Memuat denah & posisi meja restoran...</p>
            </div>
          ) : filteredTablesForPicker.length === 0 ? (
            <div className="py-20 bg-white rounded-3xl border border-slate-200 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Utensils size={32} className="text-slate-300" />
              <p className="text-sm font-bold text-slate-700">Belum ada meja pada area ini</p>
              <p className="text-xs">Pilih lantai lain atau ubah pesanan ke Take Away.</p>
            </div>
          ) : showVisualMap ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <MapPin size={15} className="text-indigo-600" /> Denah Visual{' '}
                  {activeFloor?.name}
                </span>
                <span className="text-slate-500">
                  Ketuk pin meja berwarna hijau sesuai posisi di denah untuk memilih
                </span>
              </div>

              <div className="w-full rounded-2xl bg-slate-100/90 border border-slate-200 p-2 sm:p-4 flex justify-center items-center overflow-hidden">
                <div className="relative inline-block max-w-full rounded-xl overflow-hidden shadow-md select-none ring-1 ring-slate-300">
                  <img
                    src={activeFloorImage!}
                    alt={`Denah ${activeFloor?.name || 'Lantai'}`}
                    className="block w-auto h-auto max-w-full max-h-[540px] pointer-events-none"
                  />

                  {filteredTablesForPicker.map((t) => {
                    const isAvail = t.status === 'AVAILABLE';
                    const isPicked = selectedTableId === t.id;
                    const isOccupied = t.status === 'OCCUPIED';

                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!isAvail}
                        onClick={() => {
                          setSelectedTableId(t.id);
                          setTableWarning(null);
                          idempotencyKeyRef.current = null;
                        }}
                        style={{ left: `${t.pos_x}%`, top: `${t.pos_y}%` }}
                        title={
                          isAvail
                            ? `Pilih Meja ${t.number} (${t.capacity} Orang)`
                            : `Meja ${t.number} (${t.status})`
                        }
                        className={`-translate-x-1/2 -translate-y-1/2 absolute border-2 shadow-lg text-[clamp(9px,0.8vw,11px)] font-extrabold flex flex-col items-center leading-tight transition-all ${getPinShapeClasses(
                          t.shape
                        )} ${
                          isPicked
                            ? 'bg-indigo-600 border-white text-white scale-110 ring-4 ring-amber-400 z-20'
                            : isAvail
                              ? 'bg-emerald-600 hover:bg-emerald-500 border-white text-white hover:scale-110 z-10 cursor-pointer'
                              : isOccupied
                                ? 'bg-rose-600/85 border-white/80 text-white cursor-not-allowed opacity-85'
                                : 'bg-slate-400/85 border-white/80 text-white cursor-not-allowed opacity-80'
                        }`}
                      >
                        <span>M-{t.number}</span>
                        <span className="text-[clamp(8px,0.65vw,9px)] opacity-90 font-semibold">
                          {t.capacity}p
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Layers size={15} className="text-indigo-600" />{' '}
                  {selectedFloorId === 'ALL'
                    ? 'Daftar Semua Meja'
                    : `Daftar Meja ${activeFloor?.name || ''}`}
                </span>
                <span className="text-slate-500">
                  Ketuk kartu meja yang tersedia untuk memilih
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {filteredTablesForPicker.map((t) => {
                  const isAvail = t.status === 'AVAILABLE';
                  const isPicked = selectedTableId === t.id;
                  const isOccupied = t.status === 'OCCUPIED';

                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!isAvail}
                      onClick={() => {
                        setSelectedTableId(t.id);
                        setTableWarning(null);
                        idempotencyKeyRef.current = null;
                      }}
                      className={`p-4 rounded-2xl border-2 text-left transition-all ${
                        isPicked
                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-amber-400 shadow-md'
                          : isAvail
                            ? 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-500 cursor-pointer'
                            : 'border-slate-200 bg-slate-100 opacity-65 cursor-not-allowed'
                      }`}
                    >
                      <p className="text-base font-black text-slate-900">Meja {t.number}</p>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {t.floor_name} • {t.capacity} Org
                      </p>
                      <span
                        className={`inline-block mt-2.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          isPicked
                            ? 'bg-indigo-600 text-white'
                            : isAvail
                              ? 'bg-emerald-600 text-white'
                              : isOccupied
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-400 text-white'
                        }`}
                      >
                        {isPicked ? 'DIPILIH' : t.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="h-22 bg-white px-6 lg:px-10 py-3 border-t border-slate-200 flex items-center justify-between shadow-lg shrink-0">
          <div>
            <p className="text-xs text-slate-500 font-semibold">Meja Dine-In Terpilih</p>
            {selectedTableObj ? (
              <p className="text-lg font-black text-indigo-600">
                Meja {selectedTableObj.number}{' '}
                <span className="text-xs font-bold text-slate-500">
                  ({selectedTableObj.floor_name} • {selectedTableObj.capacity} Orang)
                </span>
              </p>
            ) : (
              <p className="text-sm font-bold text-slate-400">
                {showVisualMap
                  ? 'Ketuk salah satu meja hijau pada denah di atas'
                  : 'Ketuk salah satu kartu meja yang tersedia di atas'}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!selectedTableId}
            onClick={() => setShowTablePickerScreen(false)}
            className="px-8 py-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-extrabold text-sm rounded-2xl shadow-md flex items-center gap-2 transition-all active:scale-95"
          >
            <span>LANJUT PILIH MENU</span>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: KATALOG MENU & PEMESANAN KIOSK
  // =========================================================================
  const printWidth = completedReceipt?.paper_width === '58mm' ? '58mm' : '80mm';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans select-none">
      <Head title="Self-Ordering Kiosk Touchscreen" />

      {/* CSS Khusus Cetak Struk Thermal Kiosk (80mm / 58mm) */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #kiosk-printable-receipt,
          #kiosk-printable-receipt * {
            visibility: visible !important;
          }
          #kiosk-printable-receipt {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: ${printWidth} !important;
            padding: 4mm !important;
            margin: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="h-20 bg-white px-6 lg:px-8 flex items-center justify-between border-b border-slate-200 shadow-sm shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowPromoScreen(true)}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors"
            title="Kembali ke Layar Promo"
          >
            <ArrowLeft size={18} /> Awal
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold text-slate-900 tracking-wide">
                {branch ? branch.name.toUpperCase() : 'MESIN KIOSK MANDIRI #01'}
              </h1>
              <span
                className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                  isStoreOpen
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {isStoreOpen ? 'ONLINE • SIAP TERIMA PESANAN' : 'SHIFT KASIR TUTUP'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Pilih menu favorit Anda • Pembayaran instan via Midtrans QRIS / E-Wallet / VA
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {orderType === 'DINE_IN' && (
            <button
              type="button"
              onClick={() => setShowTablePickerScreen(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-extrabold flex items-center gap-1.5 transition-colors"
              title="Klik untuk ganti nomor meja"
            >
              <MapPin size={15} className="text-emerald-600" />
              {selectedTableObj ? `Meja ${selectedTableObj.number}` : 'Pilih Meja'}
              <span className="text-[10px] underline ml-1 text-emerald-700">Ganti</span>
            </button>
          )}

          <div className="hidden md:flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setOrderType('TAKE_AWAY');
                setSelectedTableId(null);
                setTableWarning(null);
                idempotencyKeyRef.current = null;
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                orderType === 'TAKE_AWAY'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag size={14} /> Take Away
            </button>
            <button
              type="button"
              onClick={() => {
                setOrderType('DINE_IN');
                idempotencyKeyRef.current = null;
                if (!selectedTableId) {
                  setShowTablePickerScreen(true);
                }
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                orderType === 'DINE_IN'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Utensils size={14} /> Dine-In
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadKioskData(false)}
            className="p-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-600 transition-colors"
            title="Refresh Katalog & Stok"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>

          <div className="hidden sm:flex items-center gap-2 bg-indigo-50 text-indigo-700 px-4 py-2 rounded-xl font-bold text-xs border border-indigo-200">
            <Touchpad size={18} /> KIOSK #01
          </div>
        </div>
      </div>

      {!loading && !isStoreOpen && (
        <div className="bg-amber-50 border-b border-amber-200 px-8 py-3 flex items-center gap-3 text-amber-800 text-xs font-semibold">
          <AlertCircle size={18} className="text-amber-600 shrink-0" />
          <span>
            Perhatian: Kasir cabang belum membuka shift (`OPEN`). Pesanan Kiosk baru dapat dikirim
            setelah kasir membuka shift di layar POS.
          </span>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        <div className="w-56 lg:w-64 bg-white border-r border-slate-200 p-4 flex flex-col justify-between overflow-y-auto shrink-0">
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 px-2 mb-2">
              Kategori Menu
            </p>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`w-full text-left px-4 py-3.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between ${
                  selectedCategory === cat
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{cat}</span>
                {selectedCategory === cat && <ChevronRight size={16} />}
              </button>
            ))}
          </div>

          <div className="mt-6 p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900">
            <p className="font-extrabold flex items-center gap-1.5">
              <Sparkles size={15} className="text-indigo-600" /> Cara Pesan Cepat
            </p>
            <ol className="mt-2 space-y-1 text-[11px] text-indigo-700 list-decimal list-inside">
              <li>Pilih menu & topping favorit</li>
              <li>Bayar instan via Midtrans</li>
              <li>Ambil struk & tunggu nomor antrean</li>
            </ol>
          </div>
        </div>

        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search
                size={18}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari menu favorit Anda..."
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="text-xs text-slate-500 font-semibold">
              Menampilkan{' '}
              <span className="text-slate-900 font-bold">
                {filteredPackages.length + filteredMenus.length}
              </span>{' '}
              pilihan menu
            </div>
          </div>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-3">
              <Loader2 size={32} className="animate-spin text-indigo-600" />
              <p className="text-sm font-semibold">
                Memuat katalog menu & ketersediaan stok...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="flex-1 flex flex-col items-center justify-center text-rose-600 gap-3 p-6">
              <AlertCircle size={36} />
              <p className="text-sm font-bold">{errorMsg}</p>
              <button
                type="button"
                onClick={() => loadKioskData(false)}
                className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold"
              >
                Coba Lagi
              </button>
            </div>
          ) : (
            <div className="flex-1 px-6 pb-8 pt-2 overflow-y-auto space-y-6">
              {filteredPackages.length > 0 && (
                <div>
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 mb-3 flex items-center gap-1.5">
                    <Layers size={15} /> Paket Hemat & Combo Kiosk
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredPackages.map((pkg) => {
                      const pkgMenu = menus.find((m) => m.id === pkg.menu_item_id);
                      const pkgOutOfStock = Boolean(pkgMenu && !pkgMenu.is_in_stock);
                      const pkgMaxed = Boolean(
                        pkgMenu &&
                          pkgMenu.available_portions !== null &&
                          pkgMenu.available_portions - getCartQtyForMenu(pkg.menu_item_id) <= 0
                      );
                      const pkgDisabled = pkgOutOfStock || pkgMaxed;

                      return (
                        <div
                          key={pkg.id}
                          className={`bg-gradient-to-br from-indigo-600 to-violet-700 text-white rounded-2xl p-5 shadow-md flex flex-col justify-between ${
                            pkgOutOfStock ? 'opacity-60' : ''
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-extrabold uppercase bg-white/20 px-2.5 py-0.5 rounded-full">
                                PAKET COMBO
                              </span>
                              {pkgOutOfStock ? (
                                <span className="text-[10px] font-extrabold bg-rose-500 px-2 py-0.5 rounded">
                                  STOK HABIS
                                </span>
                              ) : pkgMaxed ? (
                                <span className="text-[10px] font-extrabold bg-amber-400 text-slate-900 px-2 py-0.5 rounded">
                                  MAKS. DI KERANJANG
                                </span>
                              ) : null}
                            </div>
                            <h3 className="font-extrabold text-base mt-2">{pkg.name}</h3>
                            <ul className="mt-2 space-y-0.5 text-xs text-indigo-100">
                              {pkg.items.map((pi, i) => (
                                <li key={i}>
                                  • {pi.qty}x {pi.name}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="mt-5 flex items-center justify-between pt-3 border-t border-white/15">
                            <span className="font-mono font-extrabold text-lg">
                              Rp {pkg.package_price.toLocaleString('id-ID')}
                            </span>
                            <button
                              type="button"
                              disabled={pkgDisabled}
                              onClick={() => handleAddPackage(pkg)}
                              className="px-4 py-2.5 bg-white text-indigo-700 hover:bg-indigo-50 disabled:bg-white/40 disabled:text-indigo-900/60 disabled:cursor-not-allowed font-extrabold text-xs rounded-xl flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
                            >
                              <Plus size={16} /> Pilih Paket
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredMenus.map((item) => {
                  const inCart = getCartQtyForMenu(item.id);
                  const remaining =
                    item.available_portions !== null
                      ? Math.max(0, item.available_portions - inCart)
                      : null;
                  const isMaxedInCart = item.is_in_stock && remaining !== null && remaining <= 0;

                  return (
                    <div
                      key={item.id}
                      onClick={() => openMenuCustomizer(item)}
                      className={`bg-white rounded-2xl p-5 border transition-all flex flex-col justify-between ${
                        item.is_in_stock && !isMaxedInCart
                          ? 'border-slate-200 shadow-sm hover:border-indigo-500 hover:shadow-md cursor-pointer active:scale-[0.99]'
                          : 'border-slate-200 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-md">
                            {item.category_name}
                          </span>
                          {!item.is_in_stock ? (
                            <span className="text-[10px] font-extrabold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                              STOK HABIS
                            </span>
                          ) : isMaxedInCart ? (
                            <span className="text-[10px] font-extrabold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                              MAKS. DI KERANJANG
                            </span>
                          ) : remaining !== null && remaining <= 10 ? (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                              Sisa {remaining} porsi
                            </span>
                          ) : item.is_recommended ? (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                              Favorit
                            </span>
                          ) : null}
                        </div>

                        <h3 className="font-bold text-base text-slate-900 mt-2.5">
                          {item.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {item.description}
                        </p>

                        {item.extras.length > 0 && (
                          <p className="text-[11px] text-indigo-600 font-semibold mt-2">
                            + {item.extras.length} pilihan topping / modifier tersedia
                          </p>
                        )}
                      </div>

                      <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                        <span className="font-mono font-extrabold text-lg text-indigo-600">
                          Rp {item.selling_price.toLocaleString('id-ID')}
                        </span>
                        <button
                          type="button"
                          disabled={!item.is_in_stock || isMaxedInCart}
                          onClick={(e) => {
                            e.stopPropagation();
                            openMenuCustomizer(item);
                          }}
                          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm"
                        >
                          <Plus size={16} /> Tambah
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer Bar Kiosk Checkout */}
      <div className="h-22 bg-white px-6 lg:px-8 py-3 border-t border-slate-200 flex items-center justify-between shadow-lg shrink-0">
        <button
          type="button"
          onClick={() => cart.length > 0 && setIsCartOpen(true)}
          className="flex items-center gap-4 text-left group"
        >
          <div className="relative p-3.5 bg-indigo-50 text-indigo-600 rounded-2xl group-hover:bg-indigo-100 transition-colors">
            <ShoppingCart size={24} />
            {totals.itemCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white text-xs font-extrabold flex items-center justify-center shadow">
                {totals.itemCount}
              </span>
            )}
          </div>
          <div>
            <p className="text-xs text-slate-500 font-semibold">
              Total Tagihan ({totals.itemCount} Item •{' '}
              {orderType === 'DINE_IN'
                ? `Dine-In${selectedTableObj ? ` • Meja ${selectedTableObj.number}` : ''}`
                : 'Take Away'}
              )
            </p>
            <p className="font-mono text-2xl font-extrabold text-indigo-600">
              Rp {totals.grandTotal.toLocaleString('id-ID')}
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={cart.length === 0}
          onClick={() => setIsCartOpen(true)}
          className="px-8 py-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-extrabold text-sm rounded-2xl shadow-md flex items-center gap-2 transition-all active:scale-95"
        >
          <span>LANJUT KE PEMBAYARAN</span>
          <ChevronRight size={20} />
        </button>
      </div>

      {/* MODAL 1: Kustomisasi Item */}
      {customizingMenu && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-6 border-b border-slate-100 flex items-start justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded">
                  {customizingMenu.category_name}
                </span>
                <h3 className="text-xl font-extrabold text-slate-900 mt-1.5">
                  {customizingMenu.name}
                </h3>
                <p className="font-mono text-sm font-bold text-indigo-600 mt-0.5">
                  Rp {customizingMenu.selling_price.toLocaleString('id-ID')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingMenu(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[60vh] overflow-y-auto">
              {customizingMenu.extras.length > 0 && (
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
                    Pilih Tambahan / Topping (Opsional)
                  </label>
                  <div className="space-y-2">
                    {customizingMenu.extras.map((ext) => {
                      const checked = modalExtraIds.includes(ext.id);
                      return (
                        <button
                          key={ext.id}
                          type="button"
                          onClick={() =>
                            setModalExtraIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== ext.id)
                                : [...prev, ext.id]
                            )
                          }
                          className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between transition-all ${
                            checked
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-bold'
                              : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className="text-sm">{ext.name}</span>
                          <span className="font-mono text-xs font-bold text-indigo-600">
                            + Rp {ext.price.toLocaleString('id-ID')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                  Catatan Khusus untuk Dapur (Opsional)
                </label>
                <input
                  type="text"
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  placeholder="Contoh: Tidak pedas, saus dipisah, es sedikit..."
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <div>
                  <span className="text-sm font-bold text-slate-700">Jumlah Porsi</span>
                  {customizingMenu.available_portions !== null && (
                    <p className="text-[11px] text-amber-700 font-semibold">
                      Maks. dapat ditambah: {modalRemainingPortions} porsi
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                    className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center font-bold"
                  >
                    <Minus size={18} />
                  </button>
                  <span className="font-mono text-lg font-extrabold w-8 text-center">
                    {modalQty}
                  </span>
                  <button
                    type="button"
                    disabled={modalQty >= modalRemainingPortions}
                    onClick={() =>
                      setModalQty((q) => Math.min(modalRemainingPortions, q + 1))
                    }
                    className="w-10 h-10 rounded-xl bg-indigo-100 hover:bg-indigo-200 disabled:bg-slate-100 disabled:text-slate-400 text-indigo-700 flex items-center justify-center font-bold"
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                disabled={modalRemainingPortions <= 0}
                onClick={handleConfirmCustomize}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-extrabold text-sm rounded-2xl shadow-md"
              >
                Tambahkan ke Pesanan • Rp{' '}
                {(
                  (customizingMenu.selling_price +
                    customizingMenu.extras
                      .filter((e) => modalExtraIds.includes(e.id))
                      .reduce((s, e) => s + e.price, 0)) *
                  modalQty
                ).toLocaleString('id-ID')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Drawer Review Keranjang & Checkout Midtrans */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex justify-end">
          <div className="bg-white w-full max-w-xl h-full flex flex-col shadow-2xl">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900">
                  Konfirmasi Pesanan & Pembayaran Midtrans
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih metode QRIS, E-Wallet, atau Virtual Account di jendela Midtrans
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {stockWarnings.length > 0 && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs space-y-1.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="font-extrabold flex items-center gap-1.5 text-rose-700">
                      <AlertCircle size={16} /> Stok Berubah — Keranjang Tetap Tersimpan
                    </p>
                    <button
                      type="button"
                      onClick={() => setStockWarnings([])}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                    {stockWarnings.map((w) => (
                      <li key={w.menu_item_id}>
                        <strong>{w.menu_name}</strong>: {w.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                  1. Tipe Pesanan
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setOrderType('TAKE_AWAY');
                      setSelectedTableId(null);
                      setTableWarning(null);
                      idempotencyKeyRef.current = null;
                    }}
                    className={`p-3.5 rounded-2xl border-2 text-left flex items-center gap-3 transition-all ${
                      orderType === 'TAKE_AWAY'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <ShoppingBag size={20} className="text-indigo-600" />
                    <div>
                      <p className="text-xs font-extrabold">Take Away</p>
                      <p className="text-[11px] opacity-75">Ambil di counter</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderType('DINE_IN');
                      idempotencyKeyRef.current = null;
                    }}
                    className={`p-3.5 rounded-2xl border-2 text-left flex items-center gap-3 transition-all ${
                      orderType === 'DINE_IN'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Utensils size={20} className="text-indigo-600" />
                    <div>
                      <p className="text-xs font-extrabold">Dine-In</p>
                      <p className="text-[11px] opacity-75">
                        {selectedTableObj ? `Meja ${selectedTableObj.number}` : 'Makan di meja'}
                      </p>
                    </div>
                  </button>
                </div>

                {orderType === 'DINE_IN' && (
                  <div className="mt-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold text-emerald-700">
                        Meja Dine-In Terpilih
                      </p>
                      <p className="text-sm font-black text-emerald-950">
                        {selectedTableObj
                          ? `Meja ${selectedTableObj.number} (${selectedTableObj.floor_name})`
                          : 'Belum ada meja dipilih'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        setShowTablePickerScreen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-xs font-extrabold"
                    >
                      Ganti Meja
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                  2. Rincian Pesanan ({totals.itemCount} Item)
                </label>
                <div className="space-y-2.5">
                  {cart.map((item) => (
                    <div
                      key={item.key}
                      className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {item.name}
                        </p>
                        {item.extra_names.length > 0 && (
                          <p className="text-[11px] text-indigo-600 truncate">
                            + {item.extra_names.join(', ')}
                          </p>
                        )}
                        {item.notes && !item.is_package && (
                          <p className="text-[11px] text-slate-500 italic truncate">
                            Catatan: {item.notes}
                          </p>
                        )}
                        <p className="font-mono text-xs font-bold text-slate-700 mt-1">
                          Rp {(item.unit_price * item.qty).toLocaleString('id-ID')}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.key, -1)}
                          className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-rose-50 hover:text-rose-600"
                        >
                          {item.qty === 1 ? <Trash2 size={14} /> : <Minus size={14} />}
                        </button>
                        <span className="font-mono text-sm font-extrabold w-6 text-center">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.key, 1)}
                          className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                    Nama Panggilan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Contoh: Budi"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider bg-indigo-600 text-white px-2 py-0.5 rounded">
                      MIDTRANS PAYMENT GATEWAY
                    </span>
                    <p className="text-xs font-bold text-slate-800 mt-1.5">
                      QRIS • GoPay • ShopeePay • OVO • Virtual Account
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Struk nomor antrean pengambilan otomatis muncul setelah pembayaran lunas.
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 shrink-0 shadow-sm">
                    <QrCode size={42} />
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-200 space-y-3">
              <div className="space-y-1 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold">
                    Rp {totals.subtotal.toLocaleString('id-ID')}
                  </span>
                </div>
                {totals.serviceCharge > 0 && (
                  <div className="flex justify-between">
                    <span>Service Charge ({totals.scRate}%)</span>
                    <span className="font-mono font-semibold">
                      Rp {totals.serviceCharge.toLocaleString('id-ID')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Pajak Restoran PB1 ({totals.taxRate}%)</span>
                  <span className="font-mono font-semibold">
                    Rp {totals.taxAmount.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Dibayar</span>
                  <span className="font-mono text-indigo-600">
                    Rp {totals.grandTotal.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting || !isStoreOpen}
                onClick={handleSubmitOrder}
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-extrabold text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> Menghubungkan Midtrans...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} /> BAYAR SEKARANG VIA MIDTRANS
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Menunggu Pembayaran Midtrans Snap */}
      {pendingCheckout && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-7 text-center shadow-2xl border border-slate-200 space-y-5">
            <div className="w-16 h-16 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
              <QrCode size={34} />
            </div>

            <div>
              <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-extrabold uppercase">
                MENUNGGU PEMBAYARAN MIDTRANS
              </span>
              <h2 className="text-xl font-extrabold text-slate-900 mt-2">
                Selesaikan Pembayaran Anda
              </h2>
              <p className="font-mono text-xs text-slate-500 mt-1">
                Order: {pendingCheckout.order_number}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500">Total Tagihan</p>
              <p className="font-mono text-3xl font-black text-indigo-600 mt-0.5">
                Rp {pendingCheckout.grand_total.toLocaleString('id-ID')}
              </p>
            </div>

            <div className="space-y-2.5">
              {window.snap && pendingCheckout.snap_token && (
                <button
                  type="button"
                  onClick={() =>
                    window.snap?.pay(pendingCheckout.snap_token, {
                      onSuccess: async () => {
                        try {
                          const res = await axios.post(
                            `/api/payments/midtrans/${pendingCheckout.order_number}/sync`
                          );
                          if (res.data?.data?.status === 'PAID') {
                            await finalizePaidKioskReceipt(pendingCheckout.order_number);
                          }
                        } catch {
                          // Biarkan polling latar belakang melanjutkan
                        }
                      },
                    })
                  }
                  className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-2xl shadow"
                >
                  Buka Ulang Layar Pembayaran Midtrans
                </button>
              )}

              {pendingCheckout.redirect_url && (
                <a
                  href={pendingCheckout.redirect_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-2xl flex items-center justify-center gap-1.5"
                >
                  <ExternalLink size={15} /> Buka Halaman Bayar Midtrans
                </a>
              )}

              <button
                type="button"
                disabled={checkingPayment}
                onClick={handleManualSyncPayment}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-extrabold text-xs rounded-2xl flex items-center justify-center gap-2"
              >
                {checkingPayment ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Memeriksa ke Midtrans...
                  </>
                ) : (
                  <>
                    <RefreshCw size={16} /> Saya Sudah Bayar • Cek Status & Cetak Struk
                  </>
                )}
              </button>
            </div>

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setPendingCheckout(null)}
                className="text-xs font-bold text-slate-400 hover:text-slate-600"
              >
                Tutup & Ubah Pesanan
              </button>
              <p className="text-[10px] text-slate-400">
                Order sebelumnya akan tetap berstatus menunggu hingga batas waktu Midtrans berakhir.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Struk Pengambilan Pesanan Kiosk (Thermal 80mm / 58mm Printable) */}
      {completedReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 bg-emerald-600 text-white text-center no-print">
              <CheckCircle2 size={32} className="mx-auto" />
              <h2 className="text-lg font-extrabold mt-1">
                Pembayaran Lunas! Silakan Ambil Struk Anda
              </h2>
              <p className="text-xs text-emerald-100">
                Tunjukkan struk & nomor antrean di konter pengambilan saat dipanggil
              </p>
            </div>

            {/* Area Struk Thermal yang Tercetak saat window.print() */}
            <div className="flex-1 overflow-y-auto p-5 bg-slate-100">
              <div
                id="kiosk-printable-receipt"
                className="bg-white mx-auto w-full max-w-[320px] p-5 rounded-2xl shadow-sm border border-slate-200 font-mono text-xs text-slate-900 space-y-3"
              >
                <div className="text-center border-b border-dashed border-slate-300 pb-3">
                  <p className="font-black text-sm uppercase">
                    {completedReceipt.store.brand_name}
                  </p>
                  {completedReceipt.store.branch_name && (
                    <p className="text-[11px]">{completedReceipt.store.branch_name}</p>
                  )}
                  {completedReceipt.store.branch_address && (
                    <p className="text-[10px] text-slate-500">
                      {completedReceipt.store.branch_address}
                    </p>
                  )}
                </div>

                {/* Kotak Nomor Antrean Pengambilan */}
                <div className="text-center py-3 px-2 bg-slate-50 border-2 border-dashed border-slate-800 rounded-xl">
                  <p className="text-[10px] font-bold uppercase tracking-widest">
                    NOMOR ANTREAN PENGAMBILAN
                  </p>
                  <p className="text-4xl font-black tracking-wider my-1">
                    #{completedReceipt.transaction.queue_code}
                  </p>
                  <p className="text-[11px] font-extrabold uppercase">
                    {completedReceipt.transaction.order_type_label}
                    {completedReceipt.transaction.table_number
                      ? ` • MEJA ${completedReceipt.transaction.table_number}`
                      : ''}
                  </p>
                </div>

                <div className="text-[11px] space-y-0.5 border-b border-dashed border-slate-300 pb-2.5">
                  <div className="flex justify-between">
                    <span>No. Order</span>
                    <span className="font-bold">
                      {completedReceipt.transaction.order_number}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Waktu</span>
                    <span>{completedReceipt.transaction.created_at}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Channel</span>
                    <span>{completedReceipt.transaction.channel}</span>
                  </div>
                </div>

                <div className="space-y-2 border-b border-dashed border-slate-300 pb-2.5">
                  {completedReceipt.items.map((item) => (
                    <div key={item.id}>
                      <p className="font-bold">{item.menu_name}</p>
                      <div className="flex justify-between text-[11px]">
                        <span>
                          {item.qty}x Rp {item.unit_price.toLocaleString('id-ID')}
                        </span>
                        <span className="font-bold">
                          Rp {item.subtotal.toLocaleString('id-ID')}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="text-[10px] text-slate-500">* {item.notes}</p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-2.5">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>Rp {completedReceipt.totals.subtotal.toLocaleString('id-ID')}</span>
                  </div>
                  {completedReceipt.totals.service_charge_amount > 0 && (
                    <div className="flex justify-between">
                      <span>Service Charge</span>
                      <span>
                        Rp{' '}
                        {completedReceipt.totals.service_charge_amount.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  {completedReceipt.totals.tax_amount > 0 && (
                    <div className="flex justify-between">
                      <span>Pajak Restoran</span>
                      <span>
                        Rp {completedReceipt.totals.tax_amount.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-sm pt-1 border-t border-slate-300">
                    <span>TOTAL LUNAS</span>
                    <span>
                      Rp {completedReceipt.totals.grand_total.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                <div className="text-[10px] space-y-0.5 text-slate-600">
                  <div className="flex justify-between">
                    <span>Metode</span>
                    <span className="font-bold text-slate-900">
                      {completedReceipt.payment.method_label}
                    </span>
                  </div>
                  {completedReceipt.payment.reference_number && (
                    <div className="flex justify-between">
                      <span>Ref Midtrans</span>
                      <span className="truncate max-w-[160px]">
                        {completedReceipt.payment.reference_number}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Status</span>
                    <span className="font-black text-emerald-700">LUNAS (PAID)</span>
                  </div>
                </div>

                <div className="text-center pt-2 border-t border-dashed border-slate-300 space-y-1">
                  <p className="text-[10px] font-bold">
                    {completedReceipt.footer.pickup_instruction}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {completedReceipt.footer.thank_you_note}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5 bg-white border-t border-slate-200 space-y-2.5 no-print">
              <button
                type="button"
                onClick={handlePrintThermalReceipt}
                className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm rounded-2xl shadow flex items-center justify-center gap-2"
              >
                <Printer size={18} /> Cetak Struk Ambil Pesanan
              </button>

              <button
                type="button"
                onClick={resetKioskSession}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-2xl"
              >
                Selesai & Kembali ke Layar Awal
              </button>

              <p className="text-center text-[10px] text-slate-400">
                Layar akan otomatis kembali ke awal dalam 60 detik.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}