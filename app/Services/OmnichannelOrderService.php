<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

use App\Exceptions\OutOfStockException;
use Illuminate\Support\Facades\Schema;

class OmnichannelOrderService
{
    /**
     * =========================================================================
     * 1. KATALOG MENU & PAKET COMBO SERAGAM (POS, QR TABLE, KIOSK)
     *    - Zero Schema::hasTable/hasColumn overhead
     *    - Mendukung konversi satuan (unit_conversions) & paket combo
     * =========================================================================
     */
    public function getCatalogForBranch(int $branchId): array
    {
        $version = $this->getCatalogVersion($branchId);
        $menus = DB::table('menu_items')
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        // Pivot extras: menu_item_extras -> menu_extras
        $extrasByMenu = DB::table('menu_extras')
            ->join('menu_item_extras', 'menu_extras.id', '=', 'menu_item_extras.menu_extra_id')
            ->where('menu_extras.is_active', true)
            ->select(
                'menu_item_extras.menu_item_id',
                'menu_extras.id',
                'menu_extras.name',
                'menu_extras.price'
            )
            ->get()
            ->groupBy('menu_item_id');

        // Resep aktif & komposisi bahan baku
        $recipesByMenu = DB::table('recipes')
            ->where('is_active', true)
            ->get()
            ->keyBy('menu_item_id');

        $recipeItemsByRecipe = DB::table('recipe_items')
            ->get()
            ->groupBy('recipe_id');

        // Peta konversi satuan (from_unit_id:to_unit_id => conversion_factor)
        $conversionMap = $this->loadUnitConversionMap();

        // Stok batch aktif cabang per (item_id, unit_id) agar konversi satuan akurat
        $stockByItemUnit = DB::table('stock_batches')
            ->where('branch_id', $branchId)
            ->where('current_qty', '>', 0)
            ->select('item_id', 'unit_id', DB::raw('SUM(current_qty) as total_qty'))
            ->groupBy('item_id', 'unit_id')
            ->get()
            ->groupBy('item_id');

        // Data paket combo (menu_packages & menu_package_items)
        $rawPackages = DB::table('menu_packages')
            ->where('is_active', true)
            ->get();

        $packagesByParentMenuId = $rawPackages->keyBy('menu_item_id');

        $pkgItemsByPackage = DB::table('menu_package_items')
            ->join('menu_items', 'menu_package_items.menu_item_id', '=', 'menu_items.id')
            ->select(
                'menu_package_items.menu_package_id',
                'menu_package_items.menu_item_id',
                'menu_items.code',
                'menu_items.name',
                'menu_package_items.qty'
            )
            ->get()
            ->groupBy('menu_package_id');

        // Hitung porsi tersedia untuk semua menu reguler terlebih dahulu
        $portionsMap = [];
        foreach ($menus as $m) {
            $portionsMap[$m->id] = $this->computeSingleMenuPortions(
                (int) $m->id,
                $recipesByMenu,
                $recipeItemsByRecipe,
                $stockByItemUnit,
                $conversionMap
            );
        }

        // Jika suatu menu_item adalah induk paket combo, hitung batas stok dari item-item isi paketnya
        foreach ($rawPackages as $pkg) {
            $pkgComponents = $pkgItemsByPackage->get($pkg->id, collect());
            $pkgMinPortions = null;

            foreach ($pkgComponents as $comp) {
                $compPortions = $portionsMap[$comp->menu_item_id] ?? null;
                if ($compPortions !== null) {
                    $possible = (int) floor($compPortions / max(1, (int) $comp->qty));
                    $pkgMinPortions = $pkgMinPortions === null ? $possible : min($pkgMinPortions, $possible);
                }
            }

            if ($pkgMinPortions !== null) {
                $existing = $portionsMap[$pkg->menu_item_id] ?? null;
                $portionsMap[$pkg->menu_item_id] = $existing === null
                    ? $pkgMinPortions
                    : min($existing, $pkgMinPortions);
            }
        }

        $catalogMenus = $menus->map(function ($m, $idx) use ($extrasByMenu, $portionsMap, $packagesByParentMenuId) {
            $availablePortions = $portionsMap[$m->id] ?? null;
            $price = (float) $m->selling_price;

            return [
                'id'                 => $m->id,
                'code'               => $m->code,
                'name'               => $m->name,
                'description'        => $m->description ?? 'Menu favorit pilihan chef kami.',
                'price'              => $price,
                'selling_price'      => $price,
                'is_package'         => $packagesByParentMenuId->has($m->id),
                'is_popular'         => $idx < 3,
                'is_recommended'     => $idx < 4,
                'available_portions' => $availablePortions,
                'is_in_stock'        => $availablePortions === null || $availablePortions > 0,
                'extras'             => ($extrasByMenu->get($m->id, collect()))->map(fn($e) => [
                    'id'    => $e->id,
                    'name'  => $e->name,
                    'price' => (float) $e->price,
                ])->values(),
            ];
        })->values();

        $packages = $rawPackages->map(function ($p) use ($pkgItemsByPackage, $portionsMap) {
            $items = $pkgItemsByPackage->get($p->id, collect());
            $pkgAvailable = $portionsMap[$p->menu_item_id] ?? null;
            $pkgPrice = (float) $p->package_price;

            return [
                'id'                 => $p->id,
                'menu_item_id'       => $p->menu_item_id,
                'name'               => $p->name,
                'price'              => $pkgPrice,
                'package_price'      => $pkgPrice,
                'available_portions' => $pkgAvailable,
                'is_in_stock'        => $pkgAvailable === null || $pkgAvailable > 0,
                'items'              => $items->map(fn($i) => [
                    'menu_item_id' => $i->menu_item_id,
                    'code'         => $i->code,
                    'name'         => $i->name,
                    'qty'          => (int) $i->qty,
                ])->values(),
            ];
        })->values();

        return [
            'menus'     => $catalogMenus,
            'packages'  => $packages,
            'version'   => $version,
            'synced_at' => Carbon::now()->toIso8601String(),
        ];
    }

    /**
     * =========================================================================
     * 2. VALIDASI KECUKUPAN STOK REAL-TIME (TANPA SOFT-LOCK)
     *    - Menggunakan lockForUpdate() agar bebas race condition saat klik bayar
     *      bersamaan antara POS, QR Table, dan Kiosk.
     *    - Mensimulasikan pemakaian stok per item agar bisa melaporkan menu mana
     *      yang kurang beserta sisa porsi aktualnya.
     * =========================================================================
     */
    public function validateItemsStockAvailability(int $branchId, array $items): void
    {
        if (empty($items)) {
            return;
        }

        $conversionMap = $this->loadUnitConversionMap();

        // 1. Kumpulkan semua kebutuhan bahan baku untuk seluruh item di request
        $allNeeded = $this->expandItemsToIngredientNeeds($items);
        if (empty($allNeeded)) {
            return;
        }

        $ingredientItemIds = array_keys($allNeeded);

        // 2. Kunci & ambil seluruh batch stok aktif untuk bahan-bahan tersebut di cabang ini
        $batchesByItem = DB::table('stock_batches')
            ->where('branch_id', $branchId)
            ->whereIn('item_id', $ingredientItemIds)
            ->where('current_qty', '>', 0)
            ->lockForUpdate()
            ->get()
            ->groupBy('item_id');

        // Simulasikan stok tersisa per (item_id => [unit_id => float qty])
        $remainingPool = [];
        foreach ($batchesByItem as $itemId => $batches) {
            foreach ($batches as $batch) {
                $uId = (int) $batch->unit_id;
                $remainingPool[(int) $itemId][$uId] = ($remainingPool[(int) $itemId][$uId] ?? 0.0) + (float) $batch->current_qty;
            }
        }

        // 3. Ambil nama menu untuk pesan error yang jelas
        $menuIds = collect($items)->pluck('menu_item_id')->map(fn($id) => (int) $id)->unique()->all();
        $menuNames = DB::table('menu_items')
            ->whereIn('id', $menuIds)
            ->pluck('name', 'id')
            ->toArray();

        // 4. Simulasikan pemakaian stok per menu item di keranjang
        $shortages = [];

        foreach ($items as $row) {
            $menuId = (int) $row['menu_item_id'];
            $reqQty = max(1, (int) $row['qty']);

            $needsPerPortion = $this->expandItemsToIngredientNeeds([
                ['menu_item_id' => $menuId, 'qty' => 1],
            ]);

            if (empty($needsPerPortion)) {
                continue; // Menu tanpa resep (tidak melacak stok)
            }

            $maxAvailable = PHP_INT_MAX;

            foreach ($needsPerPortion as $ingItemId => $needsByUnit) {
                $itemStockByUnit = $remainingPool[$ingItemId] ?? [];

                foreach ($needsByUnit as $recipeUnitId => $neededPerPortion) {
                    if ($neededPerPortion <= 0) {
                        continue;
                    }

                    $totalAvailInRecipeUnit = 0.0;
                    foreach ($itemStockByUnit as $stockUnitId => $availQty) {
                        $totalAvailInRecipeUnit += $this->convertQty(
                            $availQty,
                            (int) $stockUnitId,
                            (int) $recipeUnitId,
                            $conversionMap
                        );
                    }

                    $possible = (int) floor(($totalAvailInRecipeUnit / $neededPerPortion) + 1e-6);
                    $maxAvailable = min($maxAvailable, $possible);
                }
            }

            $maxAvailable = $maxAvailable === PHP_INT_MAX ? $reqQty : max(0, $maxAvailable);

            if ($maxAvailable < $reqQty) {
                $shortages[] = [
                    'menu_item_id'  => $menuId,
                    'menu_name'     => $menuNames[$menuId] ?? "Menu #{$menuId}",
                    'requested_qty' => $reqQty,
                    'available_qty' => $maxAvailable,
                    'message'       => $maxAvailable <= 0
                        ? 'Produk sudah habis dibeli pelanggan lain.'
                        : "Tersisa {$maxAvailable} porsi (Anda memesan {$reqQty}).",
                ];
                continue;
            }

            // Kurangi simulasi agar item lain yang memakai bahan yang sama ikut terhitung akurat
            foreach ($needsPerPortion as $ingItemId => $needsByUnit) {
                foreach ($needsByUnit as $recipeUnitId => $neededPerPortion) {
                    $toDeductInRecipeUnit = $neededPerPortion * $reqQty;

                    foreach ($remainingPool[$ingItemId] as $stockUnitId => &$availInStockUnit) {
                        if ($toDeductInRecipeUnit <= 0.00001) {
                            break;
                        }
                        $neededInStockUnit = $this->convertQty(
                            $toDeductInRecipeUnit,
                            (int) $recipeUnitId,
                            (int) $stockUnitId,
                            $conversionMap
                        );
                        $taken = min($availInStockUnit, $neededInStockUnit);
                        $availInStockUnit -= $taken;
                        $toDeductInRecipeUnit -= $this->convertQty(
                            $taken,
                            (int) $stockUnitId,
                            (int) $recipeUnitId,
                            $conversionMap
                        );
                    }
                    unset($availInStockUnit);
                }
            }
        }

        if (!empty($shortages)) {
            throw new OutOfStockException($shortages);
        }
    }

    /**
     * =========================================================================
     * 3. PEMBUATAN ORDER TERPADU (POS, QR_TABLE, KIOSK)
     *    - Validasi kepemilikan meja (table_id) pada cabang terkait.
     *    - Sanitasi input teks (anti-XSS) & harga murni dari DB (anti-tampering).
     *    - Jika $autoPayMethod diisi, otomatis PAID, potong stok FEFO, catat
     *      payments, piutang AR, dan auto-jurnal.
     * =========================================================================
     */
    public function createOrder(array $params): array
    {
        $channel = strtoupper((string) ($params['channel'] ?? 'POS')); // POS | QR_TABLE | KIOSK
        $branchId = (int) $params['branch_id'];
        $orderType = (string) ($params['order_type'] ?? 'DINE_IN');
        $tableId = !empty($params['table_id']) ? (int) $params['table_id'] : null;
        $items = $params['items'] ?? [];
        $autoPayMethod = !empty($params['payment_method']) ? strtoupper((string) $params['payment_method']) : null;

        if ($orderType === 'DINE_IN' && !$tableId) {
            throw new RuntimeException('Order DINE_IN wajib memilih nomor meja.');
        }

        // Pastikan meja benar-benar milik cabang tersebut (mencegah manipulasi ID lintas cabang)
        if ($tableId) {
            $validTable = DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->where('tables.id', $tableId)
                ->where('floors.branch_id', $branchId)
                ->exists();

            if (!$validTable) {
                throw new RuntimeException('Nomor meja tidak terdaftar pada cabang ini.');
            }
        }

        $shift = !empty($params['shift_id'])
            ? DB::table('shifts')->where('id', (int) $params['shift_id'])->where('branch_id', $branchId)->first()
            : DB::table('shifts')
            ->where('branch_id', $branchId)
            ->where('status', 'OPEN')
            ->orderByDesc('id')
            ->first();

        if (!$shift || $shift->status !== 'OPEN') {
            throw new RuntimeException('Terminal kasir cabang belum dibuka (tidak ada shift OPEN).');
        }

        $userId = $params['user_id'] ?? $shift->user_id ?? DB::table('users')->value('id');

        return DB::transaction(function () use (
            $channel,
            $branchId,
            $shift,
            $tableId,
            $orderType,
            $items,
            $params,
            $autoPayMethod,
            $userId
        ) {
            $this->validateItemsStockAvailability($branchId, $items);

            $now = Carbon::now();
            $prefix = match ($channel) {
                'QR_TABLE' => 'QR',
                'KIOSK'    => 'KSK',
                default    => 'ORD',
            };

            $orderNumber = $prefix . '-' . $now->format('ymd') . '-' . strtoupper(Str::random(4));
            $initialStatus = $autoPayMethod ? 'PAID' : 'IN_KITCHEN';

            $orderId = DB::table('orders')->insertGetId([
                'branch_id'             => $branchId,
                'shift_id'              => $shift->id,
                'table_id'              => $orderType === 'DINE_IN' ? $tableId : null,
                'order_number'          => $orderNumber,
                'order_type'            => $orderType,
                'status'                => $initialStatus,
                'subtotal'              => 0,
                'discount_amount'       => 0,
                'service_charge_amount' => 0,
                'tax_amount'            => 0,
                'grand_total'           => 0,
                'user_id'               => $userId,
                'created_at'            => $now,
                'updated_at'            => $now,
            ]);

            if ($orderType === 'DINE_IN' && $tableId) {
                DB::table('tables')->where('id', $tableId)->update([
                    'status'     => 'OCCUPIED',
                    'updated_at' => $now,
                ]);
            }

            // Sanitasi nama pelanggan untuk mencegah XSS pada layar KDS / Kasir
            $customerPrefix = '';
            $cleanName = !empty($params['customer_name'])
                ? strip_tags(trim((string) $params['customer_name']))
                : '';

            if ($cleanName !== '') {
                $customerPrefix = $channel === 'KIOSK'
                    ? "[KIOSK: {$cleanName}] "
                    : "[{$cleanName}] ";
            } elseif ($channel === 'KIOSK') {
                $customerPrefix = '[KIOSK] ';
            }

            $salesModeCode = (string) ($params['sales_mode_code'] ?? $orderType);
            $this->insertOrderItemsRows($orderId, $items, $salesModeCode, $customerPrefix);

            $this->recalculateOrderTotals(
                $orderId,
                !empty($params['discount_id']) ? (int) $params['discount_id'] : null,
                !empty($params['membership_type_id']) ? (int) $params['membership_type_id'] : null
            );

            $order = DB::table('orders')->where('id', $orderId)->first();
            $cogsDeducted = 0.0;

            if ($autoPayMethod) {
                $settlement = $this->settlePaidOrderEffects(
                    $order,
                    $autoPayMethod,
                    (float) $order->grand_total,
                    $userId,
                    $channel,
                    false // Meja tetap OCCUPIED karena pelanggan baru memesan & menunggu sajian
                );
                $cogsDeducted = $settlement['cogs_deducted'];
            }

            return [
                'order'         => $this->getOrderDetail($orderId),
                'queue_code'    => substr($orderNumber, -4),
                'cogs_deducted' => $cogsDeducted,
            ];
        });
    }

    /**
     * =========================================================================
     * 4. TAMBAH ITEM KE ORDER AKTIF (OPEN BILL POS)
     *    - Menggunakan lockForUpdate() agar tidak bentrok dengan proses bayar.
     * =========================================================================
     */
    public function addItemsToOrder(int $orderId, array $params): object
    {
        return DB::transaction(function () use ($orderId, $params) {
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) {
                throw new RuntimeException('Order tidak ditemukan.');
            }

            if (in_array($order->status, ['PAID', 'CANCELLED'], true)) {
                throw new RuntimeException('Order sudah ditutup, tidak dapat menambah item.');
            }

            $this->validateItemsStockAvailability((int) $order->branch_id, $params['items']);

            $this->insertOrderItemsRows(
                $order->id,
                $params['items'],
                (string) ($params['sales_mode_code'] ?? $order->order_type)
            );

            DB::table('orders')->where('id', $order->id)->update([
                'status'     => 'IN_KITCHEN',
                'updated_at' => Carbon::now(),
            ]);

            $this->recalculateOrderTotals(
                $order->id,
                !empty($params['discount_id']) ? (int) $params['discount_id'] : null,
                !empty($params['membership_type_id']) ? (int) $params['membership_type_id'] : null
            );

            return $this->getOrderDetail($order->id);
        });
    }

    /**
     * =========================================================================
     * 5. SETTLEMENT PEMBAYARAN ORDER (POS KASIR PAYORDER)
     *    - Menggunakan lockForUpdate() + pengecekan tabel payments untuk mencegah
     *      double payment / race condition saat tombol bayar diklik ganda.
     * =========================================================================
     */
    public function settleOrderPayment(int $orderId, array $params): array
    {
        $paymentMethod = strtoupper((string) $params['payment_method']);
        $amountPaid = (float) $params['amount_paid'];

        return DB::transaction(function () use ($orderId, $params, $paymentMethod, $amountPaid) {
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) {
                throw new RuntimeException('Order tidak ditemukan.');
            }

            if ($order->status === 'PAID') {
                throw new RuntimeException('Order ini sudah dibayar (PAID).');
            }

            if ($order->status === 'CANCELLED') {
                throw new RuntimeException('Order yang sudah dibatalkan tidak bisa dibayar.');
            }

            if (DB::table('payments')->where('order_id', $order->id)->exists()) {
                throw new RuntimeException('Pembayaran untuk order ini sudah tercatat.');
            }

            $userId = $params['user_id'] ?? $order->user_id;
            $now = Carbon::now();

            if (!empty($params['discount_id']) || !empty($params['membership_type_id'])) {
                $this->recalculateOrderTotals(
                    $order->id,
                    !empty($params['discount_id']) ? (int) $params['discount_id'] : null,
                    !empty($params['membership_type_id']) ? (int) $params['membership_type_id'] : null
                );
                $order = DB::table('orders')->where('id', $order->id)->first();
            }

            $grandTotal = (float) $order->grand_total;
            if ($amountPaid < $grandTotal) {
                throw new RuntimeException('Nominal pembayaran kurang dari Grand Total.');
            }

            DB::table('orders')->where('id', $order->id)->update([
                'status'     => 'PAID',
                'updated_at' => $now,
            ]);

            DB::table('order_items')
                ->where('order_id', $order->id)
                ->where('is_voided', false)
                ->whereNotIn('kitchen_status', ['VOID', 'VOIDED'])
                ->update([
                    'kitchen_status' => 'SERVED',
                    'updated_at'     => $now,
                ]);

            $settlement = $this->settlePaidOrderEffects(
                $order,
                $paymentMethod,
                $amountPaid,
                $userId,
                'POS',
                true // Bebaskan meja menjadi AVAILABLE saat kasir melunasi order
            );

            return [
                'order'          => $this->getOrderDetail($order->id),
                'payment_method' => $paymentMethod,
                'grand_total'    => $grandTotal,
                'amount_paid'    => $amountPaid,
                'change_amount'  => max(0, round($amountPaid - $grandTotal, 2)),
                'cogs_deducted'  => $settlement['cogs_deducted'],
            ];
        });
    }

    /**
     * =========================================================================
     * 6. EFEK PEMBAYARAN LUNAS TERPUSAT (HARD-MAPPED KE MIGRATION ASLI):
     *    - payments (amount_paid, change_given, reference_number, paid_at)
     *    - stock_batches & stock_movements (OUT_SALE + unit_conversions)
     *    - accounts_receivables (branch_id, partner_name, total_amount, received_amount)
     *    - journals & journal_entries
     * =========================================================================
     */
    private function settlePaidOrderEffects(
        object $order,
        string $paymentMethod,
        float $amountPaid,
        ?int $userId,
        string $channel,
        bool $releaseTable
    ): array {
        $now = Carbon::now();
        $grandTotal = (float) $order->grand_total;
        $changeGiven = max(0, round($amountPaid - $grandTotal, 2));

        if ($releaseTable && !empty($order->table_id)) {
            DB::table('tables')->where('id', $order->table_id)->update([
                'status'     => 'CLEANING', // Jangan langsung AVAILABLE agar Kiosk Dine-In tidak mengarahkan tamu ke meja kotor
                'updated_at' => $now,
            ]);
        }

        // A. Catat ke tabel payments
        DB::table('payments')->insert([
            'order_id'         => $order->id,
            'payment_method'   => $paymentMethod,
            'amount_paid'      => $amountPaid,
            'change_given'     => $changeGiven,
            'reference_number' => 'PAY-' . $order->order_number,
            'paid_at'          => $now->format('Y-m-d H:i:s'),
            'created_at'       => $now,
            'updated_at'       => $now,
        ]);

        // B. Potong Stok Bahan Baku FEFO & catat stock_movements
        $totalHppCost = $this->deductInventoryFefoForOrder($order, $userId);

        // C. Catat Piutang (accounts_receivables) untuk Non-Tunai / Aggregator
        $nonCashPartners = ['DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'];
        if (in_array($paymentMethod, $nonCashPartners, true)) {
            $partnerName = $channel === 'POS' ? $paymentMethod : "{$paymentMethod} ({$channel})";

            DB::table('accounts_receivables')->insert([
                'branch_id'       => $order->branch_id,
                'partner_name'    => $partnerName,
                'total_amount'    => $grandTotal,
                'received_amount' => 0,
                'due_date'        => $now->copy()->addDays(1)->format('Y-m-d'),
                'status'          => 'UNPAID',
                'created_at'      => $now,
                'updated_at'      => $now,
            ]);
        }

        // D. Auto-Jurnal Akuntansi
        $this->recordSaleJournal($order, $paymentMethod, $totalHppCost, $userId, $channel);

        return [
            'cogs_deducted' => $totalHppCost,
        ];
    }

    /**
     * =========================================================================
     * 7. PEMOTONGAN STOK FEFO + KONVERSI SATUAN + KARTU STOK (stock_movements)
     * =========================================================================
     */
    public function deductInventoryFefoForOrder(object $order, ?int $userId): float
    {
        $now = Carbon::now();
        $totalHpp = 0.0;
        $conversionMap = $this->loadUnitConversionMap();

        $orderItems = DB::table('order_items')
            ->where('order_id', $order->id)
            ->where('is_voided', false)
            ->whereNotIn('kitchen_status', ['VOID', 'VOIDED'])
            ->get()
            ->map(fn($row) => [
                'menu_item_id' => $row->menu_item_id,
                'qty'          => $row->qty,
            ])
            ->all();

        $neededIngredients = $this->expandItemsToIngredientNeeds($orderItems);

        foreach ($neededIngredients as $ingredientItemId => $needsByUnit) {
            foreach ($needsByUnit as $recipeUnitId => $neededInRecipeUnit) {
                if ($neededInRecipeUnit <= 0) {
                    continue;
                }

                // Ambil batch stok urut exp_date terdekat (FEFO) dengan row lock
                $batches = DB::table('stock_batches')
                    ->where('branch_id', $order->branch_id)
                    ->where('item_id', $ingredientItemId)
                    ->where('current_qty', '>', 0)
                    ->orderByRaw('CASE WHEN exp_date IS NULL THEN 1 ELSE 0 END, exp_date ASC')
                    ->lockForUpdate()
                    ->get();

                $remainingInRecipeUnit = $neededInRecipeUnit;

                foreach ($batches as $batch) {
                    if ($remainingInRecipeUnit <= 0.00001) {
                        break;
                    }

                    // Konversi kebutuhan dari satuan resep -> satuan batch gudang
                    $neededInBatchUnit = $this->convertQty(
                        $remainingInRecipeUnit,
                        (int) $recipeUnitId,
                        (int) $batch->unit_id,
                        $conversionMap
                    );

                    $deductInBatchUnit = min((float) $batch->current_qty, $neededInBatchUnit);
                    $newBatchQty = max(0, round((float) $batch->current_qty - $deductInBatchUnit, 4));

                    DB::table('stock_batches')->where('id', $batch->id)->update([
                        'current_qty' => $newBatchQty,
                        'updated_at'  => $now,
                    ]);

                    $totalHpp += $deductInBatchUnit * (float) ($batch->unit_cost ?? 0);

                    // Kurangi sisa kebutuhan dalam satuan resep
                    $deductedInRecipeUnit = $this->convertQty(
                        $deductInBatchUnit,
                        (int) $batch->unit_id,
                        (int) $recipeUnitId,
                        $conversionMap
                    );
                    $remainingInRecipeUnit = round($remainingInRecipeUnit - $deductedInRecipeUnit, 4);

                    // Catat mutasi keluar ke stock_movements sesuai schema migration
                    DB::table('stock_movements')->insert([
                        'branch_id'        => $order->branch_id,
                        'item_id'          => $ingredientItemId,
                        'stock_batch_id'   => $batch->id,
                        'from_location_id' => $batch->storage_location_id ?? null,
                        'to_location_id'   => null,
                        'movement_type'    => 'OUT_SALE',
                        'qty'              => -$deductInBatchUnit,
                        'unit_id'          => $batch->unit_id,
                        'reference_type'   => 'orders',
                        'reference_id'     => $order->id,
                        'created_by'       => $userId,
                        'created_at'       => $now,
                        'updated_at'       => $now,
                    ]);
                }
            }
        }

        return round($totalHpp, 2);
    }

    /**
     * =========================================================================
     * 8. INSERT ORDER ITEMS & RECALCULATE TOTALS (ANTI PRICE-TAMPERING & XSS)
     *    - Harga menu & extra 100% dibaca dari DB (mengabaikan input harga FE).
     *    - Extra divalidasi berelasi dengan menu_item_id di menu_item_extras.
     *    - Catatan item disanitasi dengan strip_tags().
     * =========================================================================
     */
    public function insertOrderItemsRows(
        int $orderId,
        array $items,
        string $salesModeCode,
        string $notePrefix = ''
    ): void {
        $now = Carbon::now();
        $markupPct = (float) (DB::table('sales_modes')
            ->where('code', $salesModeCode)
            ->where('is_active', true)
            ->value('markup_percentage') ?? 0);

        foreach ($items as $row) {
            $menu = DB::table('menu_items')
                ->where('id', (int) $row['menu_item_id'])
                ->where('is_active', true)
                ->first();

            if (!$menu) {
                throw new RuntimeException("Menu ID #{$row['menu_item_id']} tidak ditemukan atau nonaktif.");
            }

            $basePrice = (float) $menu->selling_price;
            $markedUpPrice = round($basePrice * (1 + ($markupPct / 100)), 2);

            $extrasTotal = 0.0;
            $extras = collect();
            if (!empty($row['extra_ids'])) {
                $extras = DB::table('menu_extras')
                    ->join('menu_item_extras', 'menu_extras.id', '=', 'menu_item_extras.menu_extra_id')
                    ->where('menu_item_extras.menu_item_id', $menu->id)
                    ->where('menu_extras.is_active', true)
                    ->whereIn('menu_extras.id', array_map('intval', $row['extra_ids']))
                    ->select('menu_extras.id', 'menu_extras.name', 'menu_extras.price')
                    ->get();

                $extrasTotal = (float) $extras->sum('price');
            }

            $unitPrice = $markedUpPrice + $extrasTotal;
            $qty = max(1, (int) $row['qty']);
            $subtotal = round($unitPrice * $qty, 2);

            $extraNames = $extras->pluck('name')->implode(', ');
            $cleanItemNote = !empty($row['notes']) ? strip_tags(trim((string) $row['notes'])) : '';

            $combinedNote = trim(
                $notePrefix
                    . ($extraNames !== '' ? "+ {$extraNames}. " : '')
                    . $cleanItemNote
            );

            DB::table('order_items')->insert([
                'order_id'       => $orderId,
                'menu_item_id'   => $menu->id,
                'unit_price'     => $unitPrice,
                'qty'            => $qty,
                'subtotal'       => $subtotal,
                'notes'          => $combinedNote !== '' ? mb_substr($combinedNote, 0, 255) : null,
                'kitchen_status' => 'PENDING',
                'created_at'     => $now,
                'updated_at'     => $now,
            ]);
        }
    }

    public function recalculateOrderTotals(
        int $orderId,
        ?int $discountId = null,
        ?int $membershipTypeId = null
    ): void {
        $order = DB::table('orders')->where('id', $orderId)->first();
        if (!$order) {
            return;
        }

        $subtotal = (float) DB::table('order_items')
            ->where('order_id', $orderId)
            ->where('is_voided', false)
            ->sum('subtotal');

        $discountAmount = 0.0;
        if ($discountId) {
            $disc = DB::table('discounts')->where('id', $discountId)->where('is_active', true)->first();
            if ($disc) {
                $discountAmount += $disc->type === 'PERCENTAGE'
                    ? ($subtotal * ((float) $disc->value / 100))
                    : (float) $disc->value;
            }
        }

        if ($membershipTypeId) {
            $memberTier = DB::table('membership_types')->where('id', $membershipTypeId)->where('is_active', true)->first();
            if ($memberTier && (float) $memberTier->discount_percentage > 0) {
                $discountAmount += ($subtotal * ((float) $memberTier->discount_percentage / 100));
            }
        }

        $discountAmount = min($subtotal, round($discountAmount, 2));
        $netSubtotal = max(0, $subtotal - $discountAmount);

        $hasScCol = Schema::hasColumn('branches', 'service_charge_rate');
        $hasTaxCol = Schema::hasColumn('branches', 'tax_rate');

        $branch = ($hasScCol || $hasTaxCol)
            ? DB::table('branches')->where('id', $order->branch_id)->first()
            : null;

        $scRate = $order->order_type === 'DINE_IN'
            ? (float) ($hasScCol && $branch && $branch->service_charge_rate !== null
                ? $branch->service_charge_rate
                : config('pos.service_charge_rate', 5))
            : 0.0;

        $taxRate = (float) ($hasTaxCol && $branch && $branch->tax_rate !== null
            ? $branch->tax_rate
            : config('pos.tax_rate', 10));

        $serviceCharge = round($netSubtotal * ($scRate / 100), 2);
        $taxAmount = round(($netSubtotal + $serviceCharge) * ($taxRate / 100), 2);
        $grandTotal = round($netSubtotal + $serviceCharge + $taxAmount, 2);

        DB::table('orders')->where('id', $orderId)->update([
            'subtotal'              => $subtotal,
            'discount_amount'       => $discountAmount,
            'service_charge_amount' => $serviceCharge,
            'tax_amount'            => $taxAmount,
            'grand_total'           => $grandTotal,
            'updated_at'            => Carbon::now(),
        ]);
    }

    public function getOrderDetail(int $orderId): ?object
    {
        $order = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id')
            ->where('orders.id', $orderId)
            ->select('orders.*', 'tables.number as table_number', 'users.name as cashier_name')
            ->first();

        if (!$order) {
            return null;
        }

        $order->items = DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->where('order_items.order_id', $orderId)
            ->select(
                'order_items.*',
                'menu_items.code as menu_code',
                'menu_items.name as menu_name'
            )
            ->get();

        return $order;
    }

    /**
     * =========================================================================
     * 9. AUTO-JURNAL AKUNTANSI DOUBLE-ENTRY (journals & journal_entries)
     * =========================================================================
     */
    private function recordSaleJournal(
        object $order,
        string $paymentMethod,
        float $totalHppCost,
        ?int $userId,
        string $channel
    ): void {
        $cashCoaId = DB::table('chart_of_accounts')->where('code', $paymentMethod === 'CASH' ? '1101' : '1201')->value('id')
            ?? DB::table('chart_of_accounts')->where('type', 'ASSET')->value('id');
        $revenueCoaId = DB::table('chart_of_accounts')->where('code', '4101')->value('id')
            ?? DB::table('chart_of_accounts')->where('type', 'REVENUE')->value('id');

        if (!$cashCoaId || !$revenueCoaId) {
            return;
        }

        $now = Carbon::now();
        $journalId = DB::table('journals')->insertGetId([
            'branch_id'        => $order->branch_id,
            'journal_number'   => 'JRN-' . $order->order_number,
            'transaction_date' => $now->format('Y-m-d'),
            'description'      => "Penjualan {$channel} {$order->order_number} ({$paymentMethod})",
            'reference_type'   => 'orders',
            'reference_id'     => $order->id,
            'created_by'       => $userId,
            'created_at'       => $now,
            'updated_at'       => $now,
        ]);

        $entries = [
            [
                'journal_id'          => $journalId,
                'chart_of_account_id' => $cashCoaId,
                'debit'               => (float) $order->grand_total,
                'credit'              => 0,
                'created_at'          => $now,
                'updated_at'          => $now,
            ],
            [
                'journal_id'          => $journalId,
                'chart_of_account_id' => $revenueCoaId,
                'debit'               => 0,
                'credit'              => (float) $order->grand_total,
                'created_at'          => $now,
                'updated_at'          => $now,
            ],
        ];

        // Jurnal HPP (COGS) & Persediaan jika akun HPP (5101) & Persediaan (1301) tersedia
        if ($totalHppCost > 0) {
            $cogsCoaId = DB::table('chart_of_accounts')->where('code', '5101')->value('id');
            $inventoryCoaId = DB::table('chart_of_accounts')->where('code', '1301')->value('id');

            if ($cogsCoaId && $inventoryCoaId) {
                $entries[] = [
                    'journal_id'          => $journalId,
                    'chart_of_account_id' => $cogsCoaId,
                    'debit'               => $totalHppCost,
                    'credit'              => 0,
                    'created_at'          => $now,
                    'updated_at'          => $now,
                ];
                $entries[] = [
                    'journal_id'          => $journalId,
                    'chart_of_account_id' => $inventoryCoaId,
                    'debit'               => 0,
                    'credit'              => $totalHppCost,
                    'created_at'          => $now,
                    'updated_at'          => $now,
                ];
            }
        }

        DB::table('journal_entries')->insert($entries);
    }

    /**
     * =========================================================================
     * 10. INTERNAL HELPERS: PAKET COMBO & KONVERSI SATUAN (unit_conversions)
     * =========================================================================
     */
    private function expandItemsToIngredientNeeds(array $items): array
    {
        // Urai menu_item_id yang merupakan paket combo menjadi item-item penyusunnya
        $expandedMenuQtys = [];

        foreach ($items as $row) {
            $menuId = (int) $row['menu_item_id'];
            $qty = (int) $row['qty'];

            $package = DB::table('menu_packages')
                ->where('menu_item_id', $menuId)
                ->where('is_active', true)
                ->first();

            if ($package) {
                $pkgComponents = DB::table('menu_package_items')
                    ->where('menu_package_id', $package->id)
                    ->get();

                if ($pkgComponents->isNotEmpty()) {
                    foreach ($pkgComponents as $comp) {
                        $expandedMenuQtys[$comp->menu_item_id] = ($expandedMenuQtys[$comp->menu_item_id] ?? 0)
                            + ($qty * (int) $comp->qty);
                    }
                    continue;
                }
            }

            $expandedMenuQtys[$menuId] = ($expandedMenuQtys[$menuId] ?? 0) + $qty;
        }

        // Hitung total bahan baku per (item_id => [unit_id => total_qty])
        $neededIngredients = [];

        foreach ($expandedMenuQtys as $menuId => $totalPortions) {
            $recipe = DB::table('recipes')
                ->where('menu_item_id', $menuId)
                ->where('is_active', true)
                ->first();

            if (!$recipe) {
                continue;
            }

            $yieldQty = max(1, (float) $recipe->yield_qty);
            $ingredients = DB::table('recipe_items')->where('recipe_id', $recipe->id)->get();

            foreach ($ingredients as $ing) {
                $wasteFactor = 1 + ((float) $ing->waste_percentage / 100);
                $needed = (((float) $ing->quantity * $wasteFactor) / $yieldQty) * $totalPortions;

                if ($needed > 0) {
                    $neededIngredients[$ing->item_id][$ing->unit_id] =
                        ($neededIngredients[$ing->item_id][$ing->unit_id] ?? 0) + $needed;
                }
            }
        }

        return $neededIngredients;
    }

    private function computeSingleMenuPortions(
        int $menuItemId,
        Collection $recipesByMenu,
        Collection $recipeItemsByRecipe,
        Collection $stockByItemUnit,
        array $conversionMap
    ): ?int {
        $recipe = $recipesByMenu->get($menuItemId);
        if (!$recipe) {
            return null;
        }

        $ingredients = $recipeItemsByRecipe->get($recipe->id, collect());
        if ($ingredients->isEmpty()) {
            return null;
        }

        $minPortions = PHP_INT_MAX;
        $yieldQty = max(1, (float) $recipe->yield_qty);

        foreach ($ingredients as $ing) {
            $wasteFactor = 1 + ((float) $ing->waste_percentage / 100);
            $neededInRecipeUnit = ((float) $ing->quantity * $wasteFactor) / $yieldQty;

            if ($neededInRecipeUnit <= 0) {
                continue;
            }

            $stockRows = $stockByItemUnit->get($ing->item_id, collect());
            $totalAvailInRecipeUnit = 0.0;

            foreach ($stockRows as $st) {
                $totalAvailInRecipeUnit += $this->convertQty(
                    (float) $st->total_qty,
                    (int) $st->unit_id,
                    (int) $ing->unit_id,
                    $conversionMap
                );
            }

            $minPortions = min($minPortions, (int) floor(($totalAvailInRecipeUnit / $neededInRecipeUnit) + 1e-6));
        }

        return $minPortions === PHP_INT_MAX ? null : max(0, $minPortions);
    }

    private function loadUnitConversionMap(): array
    {
        $map = [];
        $rows = DB::table('unit_conversions')->get();

        foreach ($rows as $r) {
            $factor = (float) $r->conversion_factor;
            if ($factor > 0) {
                $map["{$r->from_unit_id}:{$r->to_unit_id}"] = $factor;
                $map["{$r->to_unit_id}:{$r->from_unit_id}"] = 1 / $factor;
            }
        }

        return $map;
    }

    private function convertQty(float $qty, int $fromUnitId, int $toUnitId, array $conversionMap): float
    {
        if ($fromUnitId === $toUnitId || $qty == 0.0) {
            return $qty;
        }

        $factor = $conversionMap["{$fromUnitId}:{$toUnitId}"] ?? 1.0;
        return $qty * $factor;
    }

    // 1) Tambahkan method baru ini (mis. tepat di atas getCatalogForBranch)
    public function getCatalogVersion(int $branchId): string
    {
        $stockAgg = DB::table('stock_batches')
            ->where('branch_id', $branchId)
            ->selectRaw('COUNT(*) as cnt, COALESCE(SUM(current_qty), 0) as qty_sum, MAX(updated_at) as last_upd')
            ->first();

        $movementAgg = DB::table('stock_movements')
            ->where('branch_id', $branchId)
            ->selectRaw('COUNT(*) as cnt, COALESCE(MAX(id), 0) as max_id')
            ->first();

        $menuAgg = DB::table('menu_items')
            ->where('is_active', true)
            ->selectRaw('COUNT(*) as cnt, COALESCE(SUM(selling_price), 0) as price_sum, MAX(updated_at) as last_upd')
            ->first();

        $recipeAgg = DB::table('recipes')
            ->where('is_active', true)
            ->selectRaw('COUNT(*) as cnt, MAX(updated_at) as last_upd')
            ->first();

        $packageAgg = DB::table('menu_packages')
            ->where('is_active', true)
            ->selectRaw('COUNT(*) as cnt, COALESCE(SUM(package_price), 0) as price_sum, MAX(updated_at) as last_upd')
            ->first();

        $signature = [
            $branchId,
            $stockAgg->cnt ?? 0,
            number_format((float) ($stockAgg->qty_sum ?? 0), 4, '.', ''),
            (string) ($stockAgg->last_upd ?? ''),
            $movementAgg->cnt ?? 0,
            $movementAgg->max_id ?? 0,
            $menuAgg->cnt ?? 0,
            number_format((float) ($menuAgg->price_sum ?? 0), 2, '.', ''),
            (string) ($menuAgg->last_upd ?? ''),
            $recipeAgg->cnt ?? 0,
            (string) ($recipeAgg->last_upd ?? ''),
            $packageAgg->cnt ?? 0,
            number_format((float) ($packageAgg->price_sum ?? 0), 2, '.', ''),
            (string) ($packageAgg->last_upd ?? ''),
        ];

        return sha1(implode('|', $signature));
    }
}
