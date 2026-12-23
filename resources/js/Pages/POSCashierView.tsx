import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  Utensils,
  ShoppingBag,
  Truck,
  Crown,
  Tag,
  Clock,
  CheckCircle2,
  X,
  LockOpen,
  Wallet,
  RefreshCw,
  AlertCircle,
  Printer,
  Edit3,
  ArrowRightLeft,
  Merge,
  Split,
  Lock,
  ShieldCheck,
} from 'lucide-react';

type OrderType =
  | 'DINE_IN'
  | 'TAKE_AWAY'
  | 'DELIVERY_AGGREGATOR'
  | 'DIRECT_DELIVERY'
  | 'KIOSK_PICKUP'
  | 'QR_TABLE';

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
  is_package?: boolean;
  extras: MenuExtra[];
  available_portions: number | null;
  is_in_stock: boolean;
}

interface MenuPackage {
  id: number;
  menu_item_id: number;
  name: string;
  package_price: number;
  available_portions?: number | null;
  is_in_stock?: boolean;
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
  order_type: OrderType;
  status: string;
  table_id: number | null;
  table_number?: string;
  sales_mode_id?: number | null;
  discount_id?: number | null;
  membership_type_id?: number | null;
  pax?: number | null;
  bill_print_count?: number;
  reprint_count?: number;
  subtotal: number;
  discount_amount: number;
  service_charge_amount: number;
  tax_amount: number;
  grand_total: number;
  paid_amount?: number;
  items?: any[];
}

const formatRupiah = (val: number | string) =>
  `Rp ${Math.round(Number(val || 0)).toLocaleString('id-ID')}`;

const formatSyncTime = (iso: string | null) => {
  if (!iso) return 'Menunggu sinkronisasi';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sinkronisasi aktif';
  return `Terakhir sinkron: ${date.toLocaleTimeString('id-ID')}`;
};

const generateIdempotencyKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const resolveOrderTypeFromSalesMode = (code: string): OrderType => {
  const normalized = code.toUpperCase();
  if (
    normalized === 'DINE_IN' ||
    normalized === 'TAKE_AWAY' ||
    normalized === 'DELIVERY_AGGREGATOR' ||
    normalized === 'DIRECT_DELIVERY' ||
    normalized === 'KIOSK_PICKUP' ||
    normalized === 'QR_TABLE'
  ) {
    return normalized;
  }
  return 'DELIVERY_AGGREGATOR';
};

const OPEN_BILL_STATUS_TABS = [
  { key: 'OPEN', label: 'Baru / Open', statuses: ['OPEN', 'PENDING'] },
  { key: 'IN_KITCHEN', label: 'Di Dapur', statuses: ['IN_KITCHEN'] },
  { key: 'READY', label: 'Siap Saji', statuses: ['READY', 'SERVED'] },
  { key: 'BILL_PRINTED', label: 'Cetak Bill', statuses: ['BILL_PRINTED', 'PARTIAL_PAID'] },
] as const;

const KNOWN_OPEN_BILL_STATUSES: string[] = OPEN_BILL_STATUS_TABS.flatMap((t) => [
  ...t.statuses,
]);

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
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Filter & Catalog States
  const [activeTab, setActiveTab] = useState<'ALL' | 'MENUS' | 'PACKAGES'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Order & Cart States
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedSalesModeCode, setSelectedSalesModeCode] = useState<string>('DINE_IN');
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [selectedDiscountId, setSelectedDiscountId] = useState<number | ''>('');
  const [selectedMemberId, setSelectedMemberId] = useState<number | ''>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [editingOrder, setEditingOrder] = useState<ActiveOrder | null>(null);
  const [checkoutKey, setCheckoutKey] = useState<string>(() => generateIdempotencyKey());

  // Payment States
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'QRIS' | 'DEBIT_CARD'>('CASH');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [paymentRef, setPaymentRef] = useState<string>('');

  // Modals & Notifications
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [startingCash, setStartingCash] = useState<string>('500000');
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [isOpenBillsModalOpen, setIsOpenBillsModalOpen] = useState(false);
  const [openBillStatusTab, setOpenBillStatusTab] = useState<string>('IN_KITCHEN');
  const [openBillChannelFilter, setOpenBillChannelFilter] = useState<string>('ALL');
  const [customizingMenu, setCustomizingMenu] = useState<MenuItem | null>(null);
  const [tempExtras, setTempExtras] = useState<MenuExtra[]>([]);
  const [tempNote, setTempNote] = useState('');
  const [receiptResult, setReceiptResult] = useState<any | null>(null);
  const [kitchenTicket, setKitchenTicket] = useState<any | null>(null);
  const [loadingPrint, setLoadingPrint] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Table Operations Modals (Transfer, Merge, Split Bill, Split Payment)
  const [transferSourceOrder, setTransferSourceOrder] = useState<ActiveOrder | null>(null);
  const [transferTargetTableId, setTransferTargetTableId] = useState<number | ''>('');
  const [mergeSourceOrder, setMergeSourceOrder] = useState<ActiveOrder | null>(null);
  const [mergeTargetOrderId, setMergeTargetOrderId] = useState<number | ''>('');
  const [splitOrder, setSplitOrder] = useState<ActiveOrder | null>(null);
  const [splitQtyMap, setSplitQtyMap] = useState<Record<number, number>>({});
  const [isSplitPaymentModalOpen, setIsSplitPaymentModalOpen] = useState(false);
  const [splitPayMethod, setSplitPayMethod] = useState<'CASH' | 'QRIS' | 'DEBIT_CARD'>('CASH');
  const [splitPayAmount, setSplitPayAmount] = useState<string>('');
  const [splitPayRef, setSplitPayRef] = useState<string>('');

  // Blind Closing Shift & Supervisor PIN Modals
  const [isBlindCloseModalOpen, setIsBlindCloseModalOpen] = useState(false);
  const [actualCashInput, setActualCashInput] = useState<string>('');
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [blindCloseSummary, setBlindCloseSummary] = useState<{
    starting_cash: number;
    cash_sales: number;
    petty_cash_in: number;
    petty_cash_out: number;
    ending_cash_expected: number;
    ending_cash_actual: number;
    variance: number;
  } | null>(null);

  const [pinModal, setPinModal] = useState<{
    open: boolean;
    action: string;
    onApproved?: (pin: string) => void;
  }>({ open: false, action: '' });
  const [pinInput, setPinInput] = useState('');

  // Refs untuk polling real-time & cegah race condition / stale closure
  const toastTimerRef = useRef<number | null>(null);
  const catalogVersionRef = useRef<string | null>(null);
  const isSyncingCatalogRef = useRef(false);
  const isRefreshingOpsRef = useRef(false);
  const loadSeqRef = useRef(0);
  const pollTickRef = useRef(0);
  const cartRef = useRef<CartItem[]>([]);
  const selectedTableRef = useRef<TableItem | null>(null);
  const editingOrderRef = useRef<ActiveOrder | null>(null);
  const isTableModalOpenRef = useRef(false);
  const isOpenBillsModalOpenRef = useRef(false);
  const handledMidtransReturnRef = useRef(false);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  useEffect(() => {
    selectedTableRef.current = selectedTable;
  }, [selectedTable]);

  useEffect(() => {
    editingOrderRef.current = editingOrder;
  }, [editingOrder]);

  useEffect(() => {
    isTableModalOpenRef.current = isTableModalOpen;
  }, [isTableModalOpen]);

  useEffect(() => {
    isOpenBillsModalOpenRef.current = isOpenBillsModalOpen;
  }, [isOpenBillsModalOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  // =========================================================================
  // FETCH & AUTO-SYNC DATA DARI API POS (STOK, MEJA, OPEN BILLS)
  // =========================================================================
  const refreshTablesAndOrders = useCallback(
    async (branchId: number) => {
      if (!branchId || isRefreshingOpsRef.current) return;
      const seq = loadSeqRef.current;
      isRefreshingOpsRef.current = true;

      try {
        const [tablesRes, ordersRes] = await Promise.all([
          axios.get('/api/pos/tables', { params: { branch_id: branchId } }),
          axios.get('/api/pos/orders', { params: { branch_id: branchId, active_only: 1 } }),
        ]);

        if (seq !== loadSeqRef.current) return;

        const nextFloors: FloorItem[] = tablesRes.data?.data || [];
        const nextOrders: ActiveOrder[] = ordersRes.data?.data?.data || [];

        setFloors(nextFloors);
        setActiveOrders(nextOrders);

        const currentSelected = selectedTableRef.current;
        if (currentSelected && !editingOrderRef.current) {
          const latestTable = nextFloors
            .flatMap((f) => f.tables)
            .find((t) => t.id === currentSelected.id);

          if (latestTable && latestTable.status !== 'AVAILABLE') {
            setSelectedTable(null);
            showToast(
              'error',
              `Meja ${latestTable.number} berubah menjadi ${latestTable.status}. Silakan pilih meja lain.`
            );
          }
        }
      } catch {
        // Abaikan error jaringan sesaat saat sinkronisasi latar belakang
      } finally {
        isRefreshingOpsRef.current = false;
      }
    },
    [showToast]
  );

  const syncCatalog = useCallback(
    async (branchId: number, force = false) => {
      if (!branchId || isSyncingCatalogRef.current) return;
      const seq = loadSeqRef.current;
      isSyncingCatalogRef.current = true;

      try {
        const params: Record<string, string | number> = { branch_id: branchId };
        if (!force && catalogVersionRef.current) {
          params.known_version = catalogVersionRef.current;
        }

        const res = await axios.get('/api/pos/menu-catalog', { params });
        if (seq !== loadSeqRef.current) return;

        const payload = res.data;
        if (!payload?.success) return;

        const nextVersion = payload.version || payload.data?.version || null;
        if (nextVersion) {
          catalogVersionRef.current = nextVersion;
        }

        if (!payload.unchanged && payload.data) {
          const nextMenus: MenuItem[] = payload.data.menus || [];
          const nextPackages: MenuPackage[] = payload.data.packages || [];

          setMenus(nextMenus);
          setPackages(nextPackages);
          setLastSyncedAt(payload.data.synced_at || new Date().toISOString());

          const currentCart = cartRef.current;
          if (!force && currentCart.length > 0) {
            const requiredByMenuId = new Map<number, { qty: number; label: string }>();
            const affectedNames: string[] = [];

            for (const line of currentCart) {
              const pkg = nextPackages.find((p) => p.menu_item_id === line.menu_item_id);
              if (pkg) {
                if (
                  pkg.is_in_stock === false ||
                  (pkg.available_portions !== null &&
                    pkg.available_portions !== undefined &&
                    Number(pkg.available_portions) < line.qty)
                ) {
                  affectedNames.push(pkg.name);
                }
                if (pkg.items?.length) {
                  for (const comp of pkg.items) {
                    const prev = requiredByMenuId.get(comp.menu_item_id);
                    requiredByMenuId.set(comp.menu_item_id, {
                      qty: (prev?.qty || 0) + line.qty * Number(comp.qty || 1),
                      label: prev?.label || comp.name,
                    });
                  }
                  continue;
                }
              }

              const prev = requiredByMenuId.get(line.menu_item_id);
              requiredByMenuId.set(line.menu_item_id, {
                qty: (prev?.qty || 0) + line.qty,
                label: prev?.label || line.name,
              });
            }

            requiredByMenuId.forEach(({ qty, label }, menuId) => {
              const menu = nextMenus.find((m) => m.id === menuId);
              if (
                menu &&
                (menu.is_in_stock === false ||
                  (menu.available_portions !== null &&
                    menu.available_portions !== undefined &&
                    Number(menu.available_portions) < qty))
              ) {
                affectedNames.push(menu.name || label);
              }
            });

            if (affectedNames.length > 0) {
              const summary = Array.from(new Set(affectedNames)).slice(0, 2).join(', ');
              showToast(
                'error',
                `Stok berubah dari order lain (QR Table/Kiosk/POS): periksa qty "${summary}".`
              );
            }
          }

          if (!force) {
            refreshTablesAndOrders(branchId);
          }
        }
      } catch {
        // Abaikan error jaringan sesaat saat polling agar tidak membanjiri toast kasir
      } finally {
        isSyncingCatalogRef.current = false;
      }
    },
    [refreshTablesAndOrders, showToast]
  );

  const loadPosData = useCallback(
    async (silent = false) => {
      const seq = ++loadSeqRef.current;

      try {
        if (!silent) {
          setLoading(true);
        }
        const branchParam = authUser?.branch_id ? { branch_id: authUser.branch_id } : {};

        const [bootRes, catalogRes] = await Promise.all([
          axios.get('/api/pos/bootstrap', { params: branchParam }),
          axios.get('/api/pos/menu-catalog', { params: branchParam }),
        ]);

        if (seq !== loadSeqRef.current) return;

        const bootData = bootRes.data?.data;
        const catPayload = catalogRes.data;
        const catData = catPayload?.data;

        setBranch(bootData.branch);
        setOpenShift(bootData.open_shift);
        setFloors(bootData.floors || []);
        setSalesModes(bootData.sales_modes || []);
        setDiscounts(bootData.discounts || []);
        setMembershipTypes(bootData.membership_types || []);
        setMenus(catData?.menus || []);
        setPackages(catData?.packages || []);

        catalogVersionRef.current =
          catPayload?.version || catData?.version || bootData?.catalog_version || null;
        setLastSyncedAt(catData?.synced_at || new Date().toISOString());

        if (!bootData.open_shift) {
          setIsShiftModalOpen(true);
        }

        if (bootData.branch?.id) {
          const ordersRes = await axios.get('/api/pos/orders', {
            params: { branch_id: bootData.branch.id, active_only: 1 },
          });
          if (seq === loadSeqRef.current) {
            setActiveOrders(ordersRes.data?.data?.data || []);
          }
        }
      } catch (err: any) {
        showToast('error', err?.response?.data?.message || 'Gagal memuat data POS dari server.');
      } finally {
        if (!silent && seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [authUser?.branch_id, showToast]
  );

  useEffect(() => {
    loadPosData(false);
  }, [loadPosData]);

  useEffect(() => {
    const activeBranchId = branch?.id;
    if (!activeBranchId) return;

    pollTickRef.current = 0;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;

      pollTickRef.current += 1;
      syncCatalog(activeBranchId, false);

      if (
        isTableModalOpenRef.current ||
        isOpenBillsModalOpenRef.current ||
        pollTickRef.current % 3 === 0
      ) {
        refreshTablesAndOrders(activeBranchId);
      }
    }, 4000);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        syncCatalog(activeBranchId, false);
        refreshTablesAndOrders(activeBranchId);
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [branch?.id, syncCatalog, refreshTablesAndOrders]);

  useEffect(() => {
    if (handledMidtransReturnRef.current || typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const returnedOrderId = params.get('order_id');
    const paymentStatus = (params.get('payment_status') || '').toUpperCase();

    if (!returnedOrderId) return;
    handledMidtransReturnRef.current = true;

    const cleanParams = new URLSearchParams(window.location.search);
    ['order_id', 'status_code', 'transaction_status', 'payment_status'].forEach((k) =>
      cleanParams.delete(k)
    );
    const cleanQuery = cleanParams.toString();
    window.history.replaceState(
      {},
      '',
      window.location.pathname + (cleanQuery ? `?${cleanQuery}` : '')
    );

    if (paymentStatus === 'PAID') {
      showToast('success', `Pembayaran Midtrans ${returnedOrderId} terkonfirmasi.`);
      loadPosData(true);
    } else {
      axios
        .post(`/api/payments/midtrans/${encodeURIComponent(returnedOrderId)}/sync`)
        .then((res) => {
          const status = String(res.data?.data?.status || '').toUpperCase();
          if (status === 'PAID') {
            showToast('success', `Pembayaran Midtrans ${returnedOrderId} lunas.`);
          } else {
            showToast('error', `Status pembayaran ${returnedOrderId}: ${status || 'PENDING'}.`);
          }
          loadPosData(true);
        })
        .catch(() => {
          showToast('error', `Gagal menyinkronkan pembayaran ${returnedOrderId}.`);
        });
    }
  }, [loadPosData, showToast]);

  // =========================================================================
  // KALKULASI HARGA (MARKUP, DISKON BERTINGKAT, SERVICE CHARGE, PB1)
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
    const existingSub = editingOrder ? Number(editingOrder.subtotal || 0) : 0;
    const cartSub = cart.reduce((acc, item) => acc + getEffectiveUnitPrice(item) * item.qty, 0);
    return existingSub + cartSub;
  }, [cart, editingOrder, getEffectiveUnitPrice]);

  const discountAmount = useMemo(() => {
    let promoDisc = 0;
    if (selectedDiscountId) {
      const found = discounts.find((d) => d.id === Number(selectedDiscountId));
      if (found) {
        promoDisc =
          found.type === 'PERCENTAGE'
            ? subtotal * (Number(found.value) / 100)
            : Number(found.value);
      }
    }
    const roundedPromo = Math.round(promoDisc);
    const afterPromo = Math.max(0, subtotal - roundedPromo);

    let memberDisc = 0;
    if (selectedMemberId) {
      const member = membershipTypes.find((m) => m.id === Number(selectedMemberId));
      if (member && Number(member.discount_percentage) > 0) {
        memberDisc = afterPromo * (Number(member.discount_percentage) / 100);
      }
    }

    return Math.min(subtotal, roundedPromo + Math.round(memberDisc));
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
  const alreadyPaidAmount = Number(editingOrder?.paid_amount || 0);
  const remainingTotal = Math.max(0, grandTotal - alreadyPaidAmount);

  const changeAmount = useMemo(() => {
    if (paymentMethod !== 'CASH') return 0;
    const paid = Number(cashTendered || 0);
    return Math.max(0, paid - remainingTotal);
  }, [paymentMethod, cashTendered, remainingTotal]);

  // =========================================================================
  // VALIDASI BATAS STOK KERANJANG (MENU SATUAN + PAKET COMBO)
  // =========================================================================
  const getUsedMenuQtyInCart = useCallback(
    (cartItems: CartItem[], targetMenuId: number, excludeUid?: string): number => {
      return cartItems.reduce((sum, line) => {
        if (excludeUid && line.uid === excludeUid) return sum;

        const pkg = packages.find((p) => p.menu_item_id === line.menu_item_id);
        if (pkg) {
          const comp = pkg.items?.find((c) => c.menu_item_id === targetMenuId);
          return comp ? sum + line.qty * Number(comp.qty) : sum;
        }

        if (line.menu_item_id === targetMenuId) {
          return sum + line.qty;
        }

        return sum;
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

      if (pkg) {
        if (pkg.is_in_stock === false) {
          return { max: 0, reason: pkg.name };
        }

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
          const compMenu = menus.find((m) => m.id === comp.menu_item_id);
          const compQty = Number(comp.qty || 1);
          if (!compMenu || compQty <= 0) continue;

          if (compMenu.is_in_stock === false) {
            return { max: 0, reason: `${compMenu.name} (komponen ${pkg.name})` };
          }

          if (compMenu.available_portions !== null && compMenu.available_portions !== undefined) {
            const usedOthers = getUsedMenuQtyInCart(currentCart, comp.menu_item_id, excludeUid);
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

      const menu = menus.find((m) => m.id === menuItemId);
      if (!menu) return { max: null };
      if (menu.is_in_stock === false) return { max: 0, reason: menu.name };
      if (menu.available_portions === null || menu.available_portions === undefined) {
        return { max: null };
      }

      const usedOthers = getUsedMenuQtyInCart(currentCart, menu.id, excludeUid);
      return {
        max: Math.max(0, Number(menu.available_portions) - usedOthers),
        reason: menu.name,
      };
    },
    [menus, packages, getUsedMenuQtyInCart]
  );

  // =========================================================================
  // AKSI SHIFT, MEJA, KERANJANG & PRINT
  // =========================================================================
  const resetTransactionState = () => {
    setCart([]);
    setEditingOrder(null);
    setSelectedTable(null);
    setSelectedDiscountId('');
    setSelectedMemberId('');
    setCashTendered('');
    setPaymentRef('');
    setCheckoutKey(generateIdempotencyKey());
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branch) return;
    try {
      setSubmitting(true);
      const res = await axios.post('/api/pos/shifts/open', {
        branch_id: branch.id,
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

    const { max } = getMaxAllowedForLine(menu.id, cart);
    if (max !== null && max <= 0) {
      showToast('error', `Stok "${menu.name}" sudah terpakai semua di keranjang.`);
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
      .sort((a, b) => a - b)
      .join('-');
    const uid = `${menu.id}_${extraKey}_${note.trim()}`;
    const existing = cart.find((i) => i.uid === uid);
    const nextQty = existing ? existing.qty + 1 : 1;

    const { max, reason } = getMaxAllowedForLine(menu.id, cart, uid);
    if (max !== null && nextQty > max) {
      showToast(
        'error',
        max === 0
          ? `Stok "${reason || menu.name}" habis / sudah terpakai semua di keranjang.`
          : `Stok "${reason || menu.name}" tidak cukup (maks. ${max} porsi untuk baris ini).`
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
    if (pkg.is_in_stock === false) {
      showToast('error', `Stok komponen untuk paket ${pkg.name} sedang habis.`);
      return;
    }

    const uid = `PKG_${pkg.id}`;
    const existing = cart.find((i) => i.uid === uid);
    const nextQty = existing ? existing.qty + 1 : 1;

    const { max, reason } = getMaxAllowedForLine(pkg.menu_item_id, cart, uid);
    if (max !== null && nextQty > max) {
      showToast(
        'error',
        max === 0
          ? `Stok "${reason || pkg.name}" habis / sudah terpakai semua di keranjang.`
          : `Stok "${reason || pkg.name}" tidak cukup (maks. ${max} paket untuk baris ini).`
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
    const target = cart.find((i) => i.uid === uid);
    if (!target) return;

    const rawNext = target.qty + delta;
    if (rawNext <= 0) {
      setCart((prev) => prev.filter((i) => i.uid !== uid));
      return;
    }

    if (delta > 0) {
      const { max, reason } = getMaxAllowedForLine(target.menu_item_id, cart, uid);
      if (max !== null && rawNext > max) {
        showToast(
          'error',
          `Stok "${reason || target.name}" tidak cukup (maks. ${max} porsi untuk baris ini).`
        );
        return;
      }
    }

    setCart((prev) => prev.map((i) => (i.uid === uid ? { ...i, qty: rawNext } : i)));
  };

  const setCartQty = (uid: string, rawQty: number) => {
    const target = cart.find((i) => i.uid === uid);
    if (!target) return;

    const safeNext = Math.max(1, Math.floor(Number.isFinite(rawQty) ? rawQty : 1));
    let finalQty = safeNext;

    if (safeNext > target.qty) {
      const { max, reason } = getMaxAllowedForLine(target.menu_item_id, cart, uid);
      if (max !== null && safeNext > max) {
        showToast(
          'error',
          `Stok "${reason || target.name}" tidak cukup (maks. ${max} porsi untuk baris ini).`
        );
        if (max <= 0) return;
        finalQty = max;
      }
    }

    setCart((prev) => prev.map((i) => (i.uid === uid ? { ...i, qty: finalQty } : i)));
  };

  const handleOpenTableModal = () => {
    setIsTableModalOpen(true);
    if (branch?.id) {
      refreshTablesAndOrders(branch.id);
    }
  };

  const handleLoadActiveOrder = async (orderId: number) => {
    try {
      const res = await axios.get(`/api/pos/orders/${orderId}`);
      const ord: ActiveOrder = res.data?.data;

      setEditingOrder(ord);
      setOrderType(ord.order_type);

      if (ord.table_id) {
        const allTables = floors.flatMap((f) => f.tables);
        setSelectedTable(allTables.find((t) => t.id === ord.table_id) || null);
      } else {
        setSelectedTable(null);
      }

      if (ord.sales_mode_id) {
        const mode = salesModes.find((m) => m.id === ord.sales_mode_id);
        if (mode) setSelectedSalesModeCode(mode.code);
      } else if (ord.order_type) {
        setSelectedSalesModeCode(ord.order_type);
      }

      setSelectedDiscountId(ord.discount_id ?? '');
      setSelectedMemberId(ord.membership_type_id ?? '');
      setCart([]);
      setCashTendered('');
      setPaymentRef('');
      setCheckoutKey(generateIdempotencyKey());
      setIsOpenBillsModalOpen(false);
      showToast('success', `Memuat tagihan ${ord.order_number}`);
    } catch {
      showToast('error', 'Gagal memuat detail order aktif.');
    }
  };

  // =========================================================================
  // AKSI TABLE OPERATIONS: TRANSFER, MERGE, SPLIT BILL & SPLIT PAYMENT
  // =========================================================================
  const handleConfirmTransferTable = async () => {
    if (!transferSourceOrder?.table_id || !transferTargetTableId) {
      showToast('error', 'Pilih meja tujuan terlebih dahulu.');
      return;
    }
    try {
      setSubmitting(true);
      await axios.post(`/api/pos/tables/${transferSourceOrder.table_id}/transfer`, {
        target_table_id: Number(transferTargetTableId),
        order_id: transferSourceOrder.id,
      });
      showToast('success', `Pesanan ${transferSourceOrder.order_number} berhasil dipindah meja.`);
      setTransferSourceOrder(null);
      setTransferTargetTableId('');
      await loadPosData(true);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memindahkan meja.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmMergeBill = async () => {
    if (!mergeSourceOrder || !mergeTargetOrderId) {
      showToast('error', 'Pilih tagihan tujuan untuk digabungkan.');
      return;
    }
    try {
      setSubmitting(true);
      await axios.post('/api/pos/orders/merge', {
        target_order_id: Number(mergeTargetOrderId),
        source_order_ids: [mergeSourceOrder.id],
      });
      showToast('success', `Tagihan ${mergeSourceOrder.order_number} berhasil digabungkan.`);
      setMergeSourceOrder(null);
      setMergeTargetOrderId('');
      await loadPosData(true);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal menggabungkan tagihan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSplitBillModal = async (ord: ActiveOrder) => {
    try {
      const res = await axios.get(`/api/pos/orders/${ord.id}`);
      const detail: ActiveOrder = res.data?.data;
      setSplitOrder(detail);
      setSplitQtyMap({});
    } catch {
      showToast('error', 'Gagal memuat item pesanan untuk split bill.');
    }
  };

  const handleConfirmSplitBill = async () => {
    if (!splitOrder) return;
    const items = Object.entries(splitQtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([order_item_id, qty]) => ({
        order_item_id: Number(order_item_id),
        qty: Number(qty),
      }));

    if (items.length === 0) {
      showToast('error', 'Pilih minimal 1 item untuk dipisahkan.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await axios.post(`/api/pos/orders/${splitOrder.id}/split-items`, {
        items,
      });
      showToast('success', res.data?.message || 'Nota berhasil dipecah.');
      setSplitOrder(null);
      setSplitQtyMap({});
      if (editingOrder?.id === splitOrder.id) {
        await handleLoadActiveOrder(splitOrder.id);
      }
      await loadPosData(true);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memecah tagihan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSplitPayment = async () => {
    if (!editingOrder) return;
    const amount = Number(splitPayAmount || 0);
    if (amount <= 0) {
      showToast('error', 'Masukkan nominal pembayaran sebagian.');
      return;
    }
    if (amount > remainingTotal) {
      showToast('error', `Nominal tidak boleh melebihi sisa tagihan (${formatRupiah(remainingTotal)}).`);
      return;
    }
    if (splitPayMethod === 'DEBIT_CARD' && !splitPayRef.trim()) {
      showToast('error', 'Masukkan Kode Approval / Ref dari struk EDC.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await axios.post(`/api/pos/orders/${editingOrder.id}/split-payment`, {
        payment_method: splitPayMethod,
        amount,
        reference_number: splitPayMethod === 'DEBIT_CARD' ? splitPayRef.trim() || null : null,
      });

      const data = res.data?.data;
      showToast('success', res.data?.message || 'Pembayaran sebagian berhasil dicatat.');
      setIsSplitPaymentModalOpen(false);
      setSplitPayAmount('');
      setSplitPayRef('');

      if (data?.status === 'PAID') {
        resetTransactionState();
      } else {
        await handleLoadActiveOrder(editingOrder.id);
      }
      await loadPosData(true);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memproses pembayaran sebagian.');
    } finally {
      setSubmitting(false);
    }
  };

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
      setReceiptResult(null);
      setKitchenTicket(res.data?.data || null);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memuat tiket dapur.');
    } finally {
      setLoadingPrint(false);
    }
  };

  const requestSupervisorPin = (action: string, onApproved: (pin: string) => void) => {
    setPinInput('');
    setPinModal({ open: true, action, onApproved });
  };

  const handleConfirmSupervisorPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branch || !pinInput.trim()) return;
    try {
      setSubmitting(true);
      const res = await axios.post('/api/pos/verify-supervisor', {
        branch_id: branch.id,
        supervisor_pin: pinInput.trim(),
        action: pinModal.action,
      });
      const approverName = res.data?.data?.name || 'Supervisor';
      showToast('success', `Otorisasi disetujui oleh ${approverName}.`);
      const approvedPin = pinInput.trim();
      const callback = pinModal.onApproved;
      setPinModal({ open: false, action: '' });
      setPinInput('');
      if (callback) callback(approvedPin);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'PIN Supervisor tidak valid.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReprintCustomerReceipt = async (orderId: number, supervisorPin?: string) => {
    try {
      setLoadingPrint(true);
      const res = await axios.post(
        `/api/pos/orders/${orderId}/reprint-receipt`,
        {
          supervisor_pin: supervisorPin || undefined,
        },
        {
          params: { paper: '80mm' },
        }
      );
      const r = res.data?.data;
      if (r) {
        setKitchenTicket(null);
        setReceiptResult({
          order: { order_number: r.transaction?.order_number },
          payment_method: r.payment?.method_label || 'LUNAS',
          reference_number: r.payment?.reference_number || null,
          grand_total: r.totals?.grand_total || 0,
          amount_paid: r.payment?.amount_paid || r.totals?.grand_total || 0,
          change_amount: r.payment?.change_given || 0,
          is_reprint: true,
          reprint_count: r.reprint_count || 1,
          watermark: r.watermark || `REPRINT #${r.reprint_count || 1} / COPY`,
        });
      }
    } catch (err: any) {
      if (err?.response?.status === 403 && !supervisorPin) {
        requestSupervisorPin('REPRINT_RECEIPT', (pin) =>
          handleReprintCustomerReceipt(orderId, pin)
        );
        return;
      }
      showToast('error', err?.response?.data?.message || 'Gagal memuat struk reprint.');
    } finally {
      setLoadingPrint(false);
    }
  };

  const handleConfirmBlindClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift) return;
    try {
      setSubmitting(true);
      const res = await axios.post(`/api/pos/shifts/${openShift.id}/close`, {
        ending_cash_actual: Number(actualCashInput || 0),
        notes: closingNotes.trim() || null,
      });
      const { shift, summary } = res.data?.data || {};
      setBlindCloseSummary({
        starting_cash: Number(shift?.starting_cash || 0),
        cash_sales: Number(summary?.cash_sales_net || 0),
        petty_cash_in: Number(summary?.petty_cash_in || 0),
        petty_cash_out: Number(summary?.petty_cash_out || 0),
        ending_cash_expected: Number(shift?.ending_cash_expected || summary?.expected_cash || 0),
        ending_cash_actual: Number(shift?.ending_cash_actual || 0),
        variance: Number(shift?.variance || 0),
      });
      setOpenShift(null);
      resetTransactionState();
      showToast('success', res.data?.message || 'Shift kasir berhasil ditutup.');
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal menutup shift.');
    } finally {
      setSubmitting(false);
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
      handleOpenTableModal();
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
          idempotency_key: checkoutKey,
          items: itemsPayload,
        });
        showToast('success', 'Pesanan berhasil dikirim ke dapur (KDS).');
      }

      resetTransactionState();
      await loadPosData(true);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal mengirim pesanan.');
      if (err?.response?.status === 422 && branch?.id) {
        syncCatalog(branch.id, true);
        refreshTablesAndOrders(branch.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // BAYAR & CETAK STRUK (ATOMIC VIA /api/pos/orders/checkout)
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
      handleOpenTableModal();
      showToast('error', 'Pilih meja untuk transaksi Dine-In.');
      return;
    }

    if (paymentMethod === 'CASH') {
      if (!cashTendered.trim() || Number(cashTendered) <= 0) {
        showToast('error', 'Masukkan nominal uang tunai diterima.');
        return;
      }
      if (Number(cashTendered) < remainingTotal) {
        showToast('error', 'Nominal uang tunai kurang dari Sisa Tagihan.');
        return;
      }
    }
    if (paymentMethod === 'DEBIT_CARD' && !paymentRef.trim()) {
      showToast('error', 'Masukkan Kode Approval / Trace dari struk mesin EDC.');
      return;
    }

    const paidAmount = paymentMethod === 'CASH' ? Number(cashTendered) : remainingTotal;

    try {
      setSubmitting(true);
      const payRes = await axios.post('/api/pos/orders/checkout', {
        order_id: editingOrder?.id ?? null,
        branch_id: branch.id,
        shift_id: openShift.id,
        table_id: orderType === 'DINE_IN' ? selectedTable?.id : null,
        order_type: orderType,
        sales_mode_code: selectedSalesModeCode,
        discount_id: selectedDiscountId || null,
        membership_type_id: selectedMemberId || null,
        idempotency_key: checkoutKey,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id,
          qty: c.qty,
          notes: c.note || null,
          extra_ids: c.selected_extras.map((e) => e.id),
        })),
        payment_method: paymentMethod,
        amount_paid: paidAmount,
        reference_number: paymentMethod === 'DEBIT_CARD' ? paymentRef.trim() || null : null,
      });

      setKitchenTicket(null);
      setReceiptResult({
        ...(payRes.data?.data || {}),
        reference_number: paymentMethod === 'DEBIT_CARD' ? paymentRef.trim() || null : null,
        is_reprint: false,
      });
      resetTransactionState();
      await loadPosData(true);
    } catch (err: any) {
      showToast('error', err?.response?.data?.message || 'Gagal memproses pembayaran.');
      if (err?.response?.status === 422 && branch?.id) {
        syncCatalog(branch.id, true);
        refreshTablesAndOrders(branch.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // FILTER KATALOG & OPEN BILLS
  // =========================================================================
  const singleMenus = useMemo(() => menus.filter((m) => !m.is_package), [menus]);

  const filteredMenus = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return singleMenus.filter(
      (m) => !q || m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q)
    );
  }, [singleMenus, searchQuery]);

  const filteredPackages = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return packages.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [packages, searchQuery]);

  const deliverySalesModes = useMemo(
    () =>
      salesModes.filter((sm) => {
        const type = resolveOrderTypeFromSalesMode(sm.code);
        return type === 'DELIVERY_AGGREGATOR' || type === 'DIRECT_DELIVERY';
      }),
    [salesModes]
  );

  const isDeliveryOrder =
    orderType === 'DELIVERY_AGGREGATOR' || orderType === 'DIRECT_DELIVERY';

  const getOrderChannelLabel = useCallback(
    (ord: ActiveOrder) => {
      if (ord.sales_mode_id) {
        const mode = salesModes.find((m) => m.id === ord.sales_mode_id);
        if (mode) return mode.name;
      }
      return ord.order_type.replaceAll('_', ' ');
    },
    [salesModes]
  );

  const ordersByChannel = useMemo(() => {
    if (openBillChannelFilter === 'ALL') return activeOrders;
    return activeOrders.filter((ord) => {
      if (openBillChannelFilter === 'DELIVERY') {
        return (
          ord.order_type === 'DELIVERY_AGGREGATOR' ||
          ord.order_type === 'DIRECT_DELIVERY'
        );
      }
      if (openBillChannelFilter.startsWith('MODE_')) {
        const modeId = Number(openBillChannelFilter.replace('MODE_', ''));
        return ord.sales_mode_id === modeId;
      }
      return ord.order_type === openBillChannelFilter;
    });
  }, [activeOrders, openBillChannelFilter]);

  const otherStatusCount = useMemo(
    () =>
      ordersByChannel.filter(
        (ord) => !KNOWN_OPEN_BILL_STATUSES.includes(ord.status)
      ).length,
    [ordersByChannel]
  );

  const filteredOpenBills = useMemo(() => {
    if (openBillStatusTab === 'OTHER') {
      return ordersByChannel.filter(
        (ord) => !KNOWN_OPEN_BILL_STATUSES.includes(ord.status)
      );
    }
    const activeGroup = OPEN_BILL_STATUS_TABS.find(
      (t) => t.key === openBillStatusTab
    );
    if (!activeGroup) return [];
    return ordersByChannel.filter((ord) =>
      (activeGroup.statuses as readonly string[]).includes(ord.status)
    );
  }, [ordersByChannel, openBillStatusTab]);

  const handleOpenBillsModal = () => {
    setOpenBillChannelFilter('ALL');
    const firstNonEmpty = OPEN_BILL_STATUS_TABS.find((tab) =>
      activeOrders.some((ord) =>
        (tab.statuses as readonly string[]).includes(ord.status)
      )
    );
    if (firstNonEmpty) {
      setOpenBillStatusTab(firstNonEmpty.key);
    } else if (
      activeOrders.some((ord) => !KNOWN_OPEN_BILL_STATUSES.includes(ord.status))
    ) {
      setOpenBillStatusTab('OTHER');
    } else {
      setOpenBillStatusTab('IN_KITCHEN');
    }
    setIsOpenBillsModalOpen(true);
    if (branch?.id) {
      refreshTablesAndOrders(branch.id);
    }
  };

  return (
    <div className="h-screen bg-slate-100 text-slate-900 flex overflow-hidden font-sans select-none">
      <Head title="Platform POS Kasir" />

      {/* Isolasi area cetak thermal agar window.print() tidak mencetak seluruh halaman */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .pos-print-area,
          .pos-print-area * {
            visibility: visible;
          }
          .pos-print-area {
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
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${toastMessage.type === 'success'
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
            <div className="truncate">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm text-slate-900 truncate">
                  {branch?.name || 'Platform Kasir POS'}
                </h2>
                {openShift ? (
                  <button
                    type="button"
                    onClick={() => {
                      setBlindCloseSummary(null);
                      setActualCashInput('');
                      setClosingNotes('');
                      setIsBlindCloseModalOpen(true);
                    }}
                    title="Klik untuk Tutup Shift (Blind Closing)"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                  >
                    <Lock size={10} />
                    SHIFT OPEN
                  </button>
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
                  <span className="text-slate-600 font-medium">{orderType.replaceAll('_', ' ')}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              title={formatSyncTime(lastSyncedAt)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              LIVE
            </span>

            <button
              onClick={handleOpenBillsModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold transition-colors"
            >
              <Clock size={14} />
              <span>Open Bills</span>
              {activeOrders.length > 0 && (
                <span className="px-1.5 py-0.5 bg-amber-600 text-white rounded-full text-[10px] font-bold leading-none">
                  {activeOrders.length}
                </span>
              )}
            </button>

            <button
              onClick={() => loadPosData(false)}
              title={`Sinkronisasi Ulang Data & Stok (${formatSyncTime(lastSyncedAt)})`}
              className="p-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-600 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Filter Tabs & Search Bar */}
        <div className="px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex gap-2">
            {[
              { key: 'ALL', label: `Semua (${singleMenus.length + packages.length})` },
              { key: 'MENUS', label: `Menu Satuan (${singleMenus.length})` },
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

          <div className="relative w-64">
            <Search size={14} className="absolute left-3 top-2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari menu / kode SKU..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                title="Hapus pencarian"
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
              >
                <X size={13} />
              </button>
            )}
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
                  const isOutOfStock = pkg.is_in_stock === false;
                  const displayPrice = Math.round(
                    Number(pkg.package_price) * (1 + currentMarkupPct / 100)
                  );
                  return (
                    <button
                      key={`pkg-${pkg.id}`}
                      onClick={() => addPackageToCart(pkg)}
                      disabled={isOutOfStock}
                      className={`bg-gradient-to-br from-indigo-50/70 to-white border border-indigo-200 rounded-2xl p-4 text-left flex flex-col justify-between transition-all group shadow-sm ${isOutOfStock
                        ? 'opacity-55 cursor-not-allowed'
                        : 'hover:border-indigo-500 active:scale-95'
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold uppercase">
                            PAKET COMBO
                          </span>
                          {isOutOfStock ? (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                              Habis
                            </span>
                          ) : (
                            pkg.available_portions !== null &&
                            pkg.available_portions !== undefined && (
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${pkg.available_portions > 5
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                                  }`}
                              >
                                Sisa {pkg.available_portions}
                              </span>
                            )
                          )}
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

          {/* Order Type / Channel Switcher */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl text-[11px] font-semibold">
            <button
              type="button"
              disabled={Boolean(editingOrder)}
              onClick={() => {
                setOrderType('DINE_IN');
                setSelectedSalesModeCode('DINE_IN');
              }}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${orderType === 'DINE_IN'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Utensils size={13} /> Dine In
            </button>
            <button
              type="button"
              disabled={Boolean(editingOrder)}
              onClick={() => {
                setOrderType('TAKE_AWAY');
                setSelectedSalesModeCode('TAKE_AWAY');
                setSelectedTable(null);
              }}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${orderType === 'TAKE_AWAY'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <ShoppingBag size={13} /> Take Away
            </button>
            <button
              type="button"
              disabled={Boolean(editingOrder)}
              onClick={() => {
                const firstDelivery = deliverySalesModes[0];
                const nextCode = firstDelivery
                  ? firstDelivery.code
                  : 'DELIVERY_AGGREGATOR';
                setSelectedSalesModeCode(nextCode);
                setOrderType(resolveOrderTypeFromSalesMode(nextCode));
                setSelectedTable(null);
              }}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${isDeliveryOrder
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Truck size={13} /> Delivery
            </button>
          </div>

          {isDeliveryOrder && deliverySalesModes.length > 0 && (
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                Platform / Kurir:
              </span>
              <select
                disabled={Boolean(editingOrder)}
                value={selectedSalesModeCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setSelectedSalesModeCode(code);
                  setOrderType(resolveOrderTypeFromSalesMode(code));
                }}
                className="flex-1 bg-transparent text-xs font-semibold text-slate-800 text-right focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {deliverySalesModes.map((sm) => (
                  <option key={sm.id} value={sm.code}>
                    {sm.name}{' '}
                    {Number(sm.markup_percentage) > 0
                      ? `(+${sm.markup_percentage}%)`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {editingOrder &&
            (orderType === 'QR_TABLE' || orderType === 'KIOSK_PICKUP') && (
              <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-700">
                Channel Order: {orderType.replaceAll('_', ' ')} (terkunci)
              </div>
            )}

          {orderType === 'DINE_IN' && !editingOrder && (
            <button
              type="button"
              onClick={handleOpenTableModal}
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
          {editingOrder?.items
            ?.filter((existing: any) => !existing.is_voided)
            .map((existing: any) => (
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
                    <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.uid, -1)}
                        className="text-slate-500 hover:text-slate-900"
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={item.qty}
                        onChange={(e) => setCartQty(item.uid, Number(e.target.value))}
                        className="font-mono font-bold text-xs text-slate-800 w-9 text-center bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button
                        type="button"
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
            {alreadyPaidAmount > 0 && (
              <>
                <div className="flex justify-between text-emerald-700 text-[11px] font-semibold">
                  <span>Sudah Dibayar (DP / Split)</span>
                  <span className="font-mono">-{formatRupiah(alreadyPaidAmount)}</span>
                </div>
                <div className="flex justify-between text-rose-600 text-xs font-bold">
                  <span>SISA TAGIHAN</span>
                  <span className="font-mono">{formatRupiah(remainingTotal)}</span>
                </div>
              </>
            )}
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

          {paymentMethod === 'CASH' && remainingTotal > 0 && (
            <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">Uang Diterima:</span>
                <input
                  type="number"
                  min="0"
                  placeholder="Masukkan nominal"
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                  className="w-36 px-2.5 py-1 text-right font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCashTendered(String(remainingTotal))}
                  className="flex-1 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[10px] font-bold"
                >
                  Uang Pas
                </button>
                {[50000, 100000].map((nom) => (
                  <button
                    key={nom}
                    type="button"
                    onClick={() => setCashTendered(String(nom))}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-[10px] font-bold font-mono"
                  >
                    {nom / 1000}rb
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-500">Kembalian:</span>
                <span className="font-mono font-bold text-emerald-600">
                  {formatRupiah(changeAmount)}
                </span>
              </div>
            </div>
          )}

          {paymentMethod === 'DEBIT_CARD' && remainingTotal > 0 && (
            <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500">Approval / Ref:</span>
              <input
                type="text"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="Kode dari struk EDC"
                className="w-40 px-2.5 py-1 font-mono text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}

          {/* Tombol Bayar Sebagian (Split Payment) jika editingOrder aktif */}
          {editingOrder && remainingTotal > 0 && (
            <button
              type="button"
              onClick={() => {
                setSplitPayAmount(String(Math.round(remainingTotal / 2)));
                setSplitPayMethod('CASH');
                setSplitPayRef('');
                setIsSplitPaymentModalOpen(true);
              }}
              className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5"
            >
              <Split size={13} /> Bayar Sebagian (Split Payment)
            </button>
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
          MODAL 4: DAFTAR OPEN BILLS (TAB STATUS + FILTER CHANNEL + OPERASI MEJA)
         ===================================================================== */}
      {isOpenBillsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  Tagihan Aktif (Open Bills)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Total {ordersByChannel.length} tagihan sesuai filter channel
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={openBillChannelFilter}
                  onChange={(e) => setOpenBillChannelFilter(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
                >
                  <option value="ALL">Semua Channel</option>
                  <option value="DINE_IN">Dine In</option>
                  <option value="TAKE_AWAY">Take Away</option>
                  <option value="QR_TABLE">QR Table</option>
                  <option value="KIOSK_PICKUP">Kiosk Pickup</option>
                  <option value="DELIVERY">Delivery (Semua)</option>
                  {deliverySalesModes.length > 0 && (
                    <optgroup label="Platform Delivery">
                      {deliverySalesModes.map((sm) => (
                        <option key={sm.id} value={`MODE_${sm.id}`}>
                          {sm.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  onClick={() => setIsOpenBillsModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
              {OPEN_BILL_STATUS_TABS.map((tab) => {
                const count = ordersByChannel.filter((ord) =>
                  (tab.statuses as readonly string[]).includes(ord.status)
                ).length;
                const active = openBillStatusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setOpenBillStatusTab(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${active
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${active
                        ? 'bg-white/25 text-white'
                        : count > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-200 text-slate-500'
                        }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              {otherStatusCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOpenBillStatusTab('OTHER')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${openBillStatusTab === 'OTHER'
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  <span>Lainnya</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${openBillStatusTab === 'OTHER'
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-200 text-slate-600'
                      }`}
                  >
                    {otherStatusCount}
                  </span>
                </button>
              )}
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              {filteredOpenBills.length === 0 ? (
                <div className="text-center text-slate-400 py-10 space-y-2">
                  <p>Tidak ada tagihan di tab status ini.</p>
                  {openBillChannelFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setOpenBillChannelFilter('ALL')}
                      className="text-indigo-600 font-semibold hover:underline"
                    >
                      Reset filter channel
                    </button>
                  )}
                </div>
              ) : (
                filteredOpenBills.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-3.5 rounded-xl border border-slate-200 hover:border-indigo-400 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-indigo-600">
                          {ord.order_number}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {getOrderChannelLabel(ord)}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-1">
                        {ord.table_number
                          ? `Meja ${ord.table_number}`
                          : ord.order_type.replaceAll('_', ' ')}{' '}
                        •{' '}
                        <span className="font-semibold text-amber-700">
                          {ord.status}
                        </span>
                      </div>
                    </div>
                    <div className="text-right flex flex-wrap items-center gap-1.5 shrink-0">
                      <span className="font-mono font-bold text-slate-900 mr-1">
                        {formatRupiah(ord.grand_total)}
                      </span>
                      {ord.table_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setTransferSourceOrder(ord);
                            setTransferTargetTableId('');
                          }}
                          title="Pindah Meja"
                          className="p-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-lg"
                        >
                          <ArrowRightLeft size={13} />
                        </button>
                      )}
                      {activeOrders.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setMergeSourceOrder(ord);
                            setMergeTargetOrderId('');
                          }}
                          title="Gabung Bill (Merge)"
                          className="p-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-lg"
                        >
                          <Merge size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenSplitBillModal(ord)}
                        title="Pecah Nota (Split Bill per Item)"
                        className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg"
                      >
                        <Split size={13} />
                      </button>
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
          MODAL 5: STRUK PEMBAYARAN SUKSES / SALINAN REPRINT
         ===================================================================== */}
      {receiptResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="pos-print-area">
              <div
                className={`p-5 text-white text-center ${receiptResult.is_reprint ? 'bg-amber-600' : 'bg-emerald-600'
                  }`}
              >
                {receiptResult.is_reprint ? (
                  <>
                    <Printer size={34} className="mx-auto mb-2" />
                    <h3 className="font-bold text-base">Salinan Struk (Reprint)</h3>
                    <span className="inline-block mt-1 px-2 py-0.5 rounded bg-black/20 text-[10px] font-mono font-bold">
                      {receiptResult.watermark || 'REPRINT / COPY'}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={36} className="mx-auto mb-2" />
                    <h3 className="font-bold text-base">Pembayaran Berhasil</h3>
                  </>
                )}
                <p className="text-xs opacity-90 font-mono mt-1">
                  {receiptResult.order?.order_number}
                </p>
              </div>
              <div className="p-5 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Metode Bayar</span>
                  <span className="font-bold text-slate-800">{receiptResult.payment_method}</span>
                </div>
                {receiptResult.reference_number && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Ref / Approval</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {receiptResult.reference_number}
                    </span>
                  </div>
                )}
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
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2 print:hidden">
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
                {receiptResult.is_reprint ? 'Tutup' : 'Transaksi Baru'}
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
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between print:hidden">
              <h3 className="font-bold text-sm text-slate-900">Tiket Dapur (Kitchen Checker)</h3>
              <button onClick={() => setKitchenTicket(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <div className="p-4 bg-slate-100">
              <div
                id="kitchen-checker-print"
                className="pos-print-area w-full max-w-[300px] mx-auto bg-white p-4 font-mono text-xs text-black space-y-2 border border-dashed border-slate-400 rounded-xl"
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

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex gap-2 print:hidden">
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

      {/* =====================================================================
          MODAL 7: PINDAH MEJA (TRANSFER TABLE)
         ===================================================================== */}
      {transferSourceOrder && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                Pindah Meja ({transferSourceOrder.order_number})
              </h3>
              <button onClick={() => setTransferSourceOrder(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Dari meja saat ini:{' '}
                <span className="font-bold text-slate-900">
                  {transferSourceOrder.table_number || `#${transferSourceOrder.table_id}`}
                </span>
              </p>
              <select
                value={transferTargetTableId}
                onChange={(e) => setTransferTargetTableId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="">-- Pilih Meja Tujuan (Kosong) --</option>
                {floors
                  .flatMap((f) => f.tables)
                  .filter((t) => t.status === 'AVAILABLE' && t.id !== transferSourceOrder.table_id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      Meja {t.number} (Kap. {t.capacity} org)
                    </option>
                  ))}
              </select>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setTransferSourceOrder(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                disabled={submitting || !transferTargetTableId}
                onClick={handleConfirmTransferTable}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                Pindahkan Meja
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 8: GABUNG BILL (MERGE BILL)
         ===================================================================== */}
      {mergeSourceOrder && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                Gabung Tagihan (Merge)
              </h3>
              <button onClick={() => setMergeSourceOrder(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Sumber:{' '}
                <span className="font-mono font-bold text-indigo-600">
                  {mergeSourceOrder.order_number}
                </span>{' '}
                ({formatRupiah(mergeSourceOrder.grand_total)})
              </p>
              <select
                value={mergeTargetOrderId}
                onChange={(e) => setMergeTargetOrderId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="">-- Pilih Tagihan Tujuan --</option>
                {activeOrders
                  .filter((o) => o.id !== mergeSourceOrder.id)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order_number} {o.table_number ? `(Meja ${o.table_number})` : ''} -{' '}
                      {formatRupiah(o.grand_total)}
                    </option>
                  ))}
              </select>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setMergeSourceOrder(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                disabled={submitting || !mergeTargetOrderId}
                onClick={handleConfirmMergeBill}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                Gabungkan Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 9: PECAH NOTA (SPLIT BILL PER ITEM)
         ===================================================================== */}
      {splitOrder && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                Split Bill ({splitOrder.order_number})
              </h3>
              <button onClick={() => setSplitOrder(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              <p className="text-slate-500">
                Atur jumlah (qty) item yang ingin dipisahkan ke nota baru.
              </p>
              {(splitOrder.items || [])
                .filter((it: any) => !it.is_voided)
                .map((it: any) => {
                  const chosen = splitQtyMap[it.id] || 0;
                  return (
                    <div
                      key={it.id}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 truncate">{it.menu_name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Tersedia: {it.qty}x @ {formatRupiah(it.unit_price)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSplitQtyMap((prev) => ({
                              ...prev,
                              [it.id]: Math.max(0, (prev[it.id] || 0) - 1),
                            }))
                          }
                          className="text-slate-500 hover:text-slate-900"
                        >
                          <Minus size={12} />
                        </button>
                        <span className="font-mono font-bold w-6 text-center">{chosen}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSplitQtyMap((prev) => ({
                              ...prev,
                              [it.id]: Math.min(Number(it.qty), (prev[it.id] || 0) + 1),
                            }))
                          }
                          className="text-slate-500 hover:text-slate-900"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setSplitOrder(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                disabled={submitting}
                onClick={handleConfirmSplitBill}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                Buat Nota Pecahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 10: SPLIT PAYMENT (BAYAR SEBAGIAN / MULTI-TENDER)
         ===================================================================== */}
      {isSplitPaymentModalOpen && editingOrder && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                Bayar Sebagian ({editingOrder.order_number})
              </h3>
              <button
                onClick={() => setIsSplitPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Sisa Tagihan</span>
                <span className="font-mono font-bold text-rose-600">
                  {formatRupiah(remainingTotal)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['CASH', 'QRIS', 'DEBIT_CARD'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSplitPayMethod(m)}
                    className={`py-2 rounded-xl border font-bold text-[11px] ${splitPayMethod === m
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-700'
                      : 'bg-white border-slate-200 text-slate-600'
                      }`}
                  >
                    {m === 'DEBIT_CARD' ? 'EDC' : m}
                  </button>
                ))}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nominal Bayar (Rp)</label>
                <input
                  type="number"
                  min="1"
                  value={splitPayAmount}
                  onChange={(e) => setSplitPayAmount(e.target.value)}
                  className="w-full px-3 py-2 font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                />
              </div>
              {splitPayMethod === 'DEBIT_CARD' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Approval / Ref EDC</label>
                  <input
                    type="text"
                    value={splitPayRef}
                    onChange={(e) => setSplitPayRef(e.target.value)}
                    placeholder="Kode dari struk EDC"
                    className="w-full px-3 py-2 font-mono bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setIsSplitPaymentModalOpen(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                disabled={submitting}
                onClick={handleConfirmSplitPayment}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                Catat Pembayaran
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 11: BLIND CLOSING SHIFT
         ===================================================================== */}
      {isBlindCloseModalOpen && (
        <div className="fixed inset-0 z-[58] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock size={16} className="text-rose-600" />
                <h3 className="font-bold text-sm text-slate-900">Tutup Shift (Blind Closing)</h3>
              </div>
              <button
                onClick={() => {
                  setIsBlindCloseModalOpen(false);
                  if (!openShift) setIsShiftModalOpen(true);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            {!blindCloseSummary ? (
              <form onSubmit={handleConfirmBlindClose} className="p-5 space-y-4 text-xs">
                <p className="text-slate-500">
                  Hitung fisik uang tunai di laci kasir. Sistem akan membandingkan secara otomatis
                  setelah shift ditutup.
                </p>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Total Uang Fisik di Laci (Rp) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(e.target.value)}
                    placeholder="Masukkan total uang fisik"
                    className="w-full px-3 py-2 font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Catatan Closing (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="Keterangan selisih / serah terima..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsBlindCloseModalOpen(false)}
                    className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
                  >
                    {submitting ? 'Menutup...' : 'Tutup Shift'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-5 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Modal Awal</span>
                  <span className="font-mono font-semibold">{formatRupiah(blindCloseSummary.starting_cash)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Penjualan Tunai (Net)</span>
                  <span className="font-mono font-semibold">{formatRupiah(blindCloseSummary.cash_sales)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kas Masuk / Keluar</span>
                  <span className="font-mono font-semibold">
                    +{formatRupiah(blindCloseSummary.petty_cash_in)} / -{formatRupiah(blindCloseSummary.petty_cash_out)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200">
                  <span className="text-slate-600 font-semibold">Seharusnya (Sistem)</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatRupiah(blindCloseSummary.ending_cash_expected)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 font-semibold">Fisik Kasir (Aktual)</span>
                  <span className="font-mono font-bold text-indigo-600">
                    {formatRupiah(blindCloseSummary.ending_cash_actual)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
                  <span className="font-bold text-slate-700">Selisih (Variance)</span>
                  <span
                    className={`font-mono font-extrabold ${blindCloseSummary.variance === 0
                      ? 'text-emerald-600'
                      : blindCloseSummary.variance < 0
                        ? 'text-rose-600'
                        : 'text-amber-600'
                      }`}
                  >
                    {formatRupiah(blindCloseSummary.variance)}
                  </span>
                </div>
                <div className="pt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setIsBlindCloseModalOpen(false);
                      setBlindCloseSummary(null);
                      setIsShiftModalOpen(true);
                    }}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
                  >
                    Selesai & Buka Shift Baru
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 12: OTORISASI PIN SUPERVISOR
         ===================================================================== */}
      {pinModal.open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmSupervisorPin}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xs overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-amber-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-amber-600" />
                <h3 className="font-bold text-sm text-slate-900">Otorisasi Supervisor</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPinModal({ open: false, action: '' });
                  setPinInput('');
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Aksi <span className="font-mono font-bold text-slate-800">{pinModal.action}</span>{' '}
                memerlukan persetujuan PIN Supervisor / Manager.
              </p>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan PIN Supervisor"
                className="w-full px-3 py-2 text-center tracking-widest font-mono font-bold text-base bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPinModal({ open: false, action: '' });
                  setPinInput('');
                }}
                className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || !pinInput.trim()}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                {submitting ? 'Memverifikasi...' : 'Verifikasi PIN'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}