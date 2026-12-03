<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class PosController extends Controller
{
    // =========================================================================
    // 0. AUTENTIKASI CEPAT KASIR (PIN 6 DIGIT)
    // =========================================================================
    public function pinLogin(Request $request)
    {
        $validated = $request->validate([
            'login'     => 'required|string', // username atau email
            'pin'       => 'required|string|min:4|max:6',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $user = User::where('is_active', true)
            ->where(function ($q) use ($validated) {
                $q->where('username', $validated['login'])
                  ->orWhere('email', $validated['login']);
            })
            ->first();

        if (!$user || !$user->pin || !Hash::check($validated['pin'], $user->pin)) {
            return response()->json([
                'success' => false,
                'message' => 'Username/Email atau PIN POS tidak valid.',
            ], 401);
        }

        $branches = DB::table('branches')
            ->join('branch_users', 'branches.id', '=', 'branch_users.branch_id')
            ->where('branch_users.user_id', $user->id)
            ->where('branches.is_active', true)
            ->select('branches.id', 'branches.code', 'branches.name', 'branches.type')
            ->get()
            ->map(function ($b) {
                $b->tax_rate = (float) config('pos.tax_rate', 10);
                $b->service_charge_rate = (float) config('pos.service_charge_rate', 5);
                return $b;
            });

        if ($branches->isEmpty()) {
            $branches = DB::table('branches')
                ->where('is_active', true)
                ->select('id', 'code', 'name', 'type')
                ->get()
                ->map(function ($b) {
                    $b->tax_rate = (float) config('pos.tax_rate', 10);
                    $b->service_charge_rate = (float) config('pos.service_charge_rate', 5);
                    return $b;
                });
        }

        $token = method_exists($user, 'createToken')
            ? $user->createToken('pos-terminal')->plainTextToken
            : null;

        return response()->json([
            'success' => true,
            'message' => 'Login POS berhasil.',
            'data'    => [
                'token'    => $token,
                'user'     => [
                    'id'       => $user->id,
                    'name'     => $user->name,
                    'username' => $user->username,
                    'email'    => $user->email,
                    'role'     => $user->role,
                ],
                'branches' => $branches,
            ],
        ]);
    }

    // =========================================================================
    // 1. BOOTSTRAP & MASTER DATA POS
    // =========================================================================
    public function bootstrap(Request $request)
    {
        $branchId = $this->resolveBranchId($request);

        $branch = DB::table('branches')->where('id', $branchId)->first();
        if (!$branch) {
            return response()->json(['success' => false, 'message' => 'Cabang tidak ditemukan.'], 404);
        }

        $branch->tax_rate = (float) config('pos.tax_rate', 10);
        $branch->service_charge_rate = (float) config('pos.service_charge_rate', 5);

        $floors = DB::table('floors')
            ->where('branch_id', $branchId)
            ->get()
            ->map(function ($floor) {
                $floor->tables = DB::table('tables')
                    ->where('floor_id', $floor->id)
                    ->orderBy('number')
                    ->get();
                return $floor;
            });

        $salesModes = Schema::hasTable('sales_modes')
            ? DB::table('sales_modes')->where('is_active', true)->get()
            : collect();

        $discounts = Schema::hasTable('discounts')
            ? DB::table('discounts')->where('is_active', true)->get()
            : collect();

        $cancelReasons = Schema::hasTable('cancel_reasons')
            ? DB::table('cancel_reasons')->where('is_active', true)->get()
            : collect();

        $membershipTypes = Schema::hasTable('membership_types')
            ? DB::table('membership_types')->where('is_active', true)->orderBy('min_points')->get()
            : collect();

        $stations = Schema::hasTable('stations')
            ? DB::table('stations')->where('branch_id', $branchId)->where('is_active', true)->get()
            : collect();

        $openShift = DB::table('shifts')
            ->where('branch_id', $branchId)
            ->where('status', 'OPEN')
            ->latest('opened_at')
            ->first();

        return response()->json([
            'success' => true,
            'data'    => [
                'branch'           => $branch,
                'open_shift'       => $openShift,
                'floors'           => $floors,
                'sales_modes'      => $salesModes,
                'discounts'        => $discounts,
                'cancel_reasons'   => $cancelReasons,
                'membership_types' => $membershipTypes,
                'stations'         => $stations,
            ],
        ]);
    }

    public function menuCatalog(Request $request)
    {
        $branchId = $this->resolveBranchId($request);

        $menus = DB::table('menu_items')
            ->where('is_active', true)
            ->orderBy('name')
            ->get()
            ->map(function ($menu) use ($branchId) {
                // Ambil extras per menu
                $menu->extras = Schema::hasTable('menu_item_extras') && Schema::hasTable('menu_extras')
                    ? DB::table('menu_extras')
                        ->join('menu_item_extras', 'menu_extras.id', '=', 'menu_item_extras.menu_extra_id')
                        ->where('menu_item_extras.menu_item_id', $menu->id)
                        ->where('menu_extras.is_active', true)
                        ->select('menu_extras.id', 'menu_extras.name', 'menu_extras.price')
                        ->get()
                    : collect();

                // Hitung ketersediaan porsi berdasarkan resep & stock_batches FEFO cabang
                $menu->available_portions = $this->calculateAvailablePortions($menu->id, $branchId);
                $menu->is_in_stock = $menu->available_portions === null || $menu->available_portions > 0;

                return $menu;
            });

        $packages = Schema::hasTable('menu_packages')
            ? DB::table('menu_packages')
                ->where('is_active', true)
                ->get()
                ->map(function ($pkg) {
                    $pkg->items = Schema::hasTable('menu_package_items')
                        ? DB::table('menu_package_items')
                            ->join('menu_items', 'menu_package_items.menu_item_id', '=', 'menu_items.id')
                            ->where('menu_package_items.menu_package_id', $pkg->id)
                            ->select(
                                'menu_package_items.menu_item_id',
                                'menu_items.code',
                                'menu_items.name',
                                'menu_package_items.qty'
                            )
                            ->get()
                        : collect();
                    return $pkg;
                })
            : collect();

        return response()->json([
            'success' => true,
            'data'    => [
                'menus'    => $menus,
                'packages' => $packages,
            ],
        ]);
    }

    // =========================================================================
    // 2. MANAJEMEN SHIFT KASIR
    // =========================================================================
    public function currentShift(Request $request)
    {
        $branchId = $this->resolveBranchId($request);
        $userId = $this->resolveUserId($request);

        $shift = DB::table('shifts')
            ->where('branch_id', $branchId)
            ->when($userId, fn($q) => $q->where('user_id', $userId))
            ->where('status', 'OPEN')
            ->latest('opened_at')
            ->first();

        return response()->json([
            'success' => true,
            'data'    => $shift,
        ]);
    }

    public function openShift(Request $request)
    {
        $validated = $request->validate([
            'branch_id'     => 'required|integer|exists:branches,id',
            'starting_cash' => 'required|numeric|min:0',
            'notes'         => 'nullable|string|max:500',
            'user_id'       => 'nullable|integer|exists:users,id',
        ]);

        $userId = $this->resolveUserId($request);
        if (!$userId) {
            return response()->json(['success' => false, 'message' => 'User kasir wajib teridentifikasi.'], 422);
        }

        $existingOpen = DB::table('shifts')
            ->where('branch_id', $validated['branch_id'])
            ->where('user_id', $userId)
            ->where('status', 'OPEN')
            ->first();

        if ($existingOpen) {
            return response()->json([
                'success' => false,
                'message' => 'Kasir masih memiliki shift OPEN yang belum ditutup.',
                'data'    => $existingOpen,
            ], 422);
        }

        $now = Carbon::now();
        $shiftId = DB::table('shifts')->insertGetId([
            'branch_id'     => $validated['branch_id'],
            'user_id'       => $userId,
            'opened_at'     => $now->format('Y-m-d H:i:s'),
            'starting_cash' => $validated['starting_cash'],
            'status'        => 'OPEN',
            'notes'         => $validated['notes'] ?? null,
            'created_at'    => $now,
            'updated_at'    => $now,
        ]);

        $shift = DB::table('shifts')->where('id', $shiftId)->first();

        return response()->json([
            'success' => true,
            'message' => 'Shift kasir berhasil dibuka.',
            'data'    => $shift,
        ], 201);
    }

    public function closeShift(Request $request, int $shiftId)
    {
        $validated = $request->validate([
            'ending_cash_actual' => 'required|numeric|min:0',
            'notes'              => 'nullable|string|max:500',
        ]);

        $shift = DB::table('shifts')->where('id', $shiftId)->first();
        if (!$shift) {
            return response()->json(['success' => false, 'message' => 'Shift tidak ditemukan.'], 404);
        }

        if ($shift->status === 'CLOSED') {
            return response()->json(['success' => false, 'message' => 'Shift ini sudah ditutup sebelumnya.'], 422);
        }

        // Cek apakah masih ada order yang belum dibayar / dibatalkan
        $unsettledOrders = DB::table('orders')
            ->where('shift_id', $shiftId)
            ->whereNotIn('status', ['PAID', 'CANCELLED'])
            ->count();

        if ($unsettledOrders > 0) {
            return response()->json([
                'success' => false,
                'message' => "Masih ada {$unsettledOrders} transaksi aktif yang belum dibayar atau dibatalkan.",
            ], 422);
        }

        $summary = $this->buildShiftSummaryData($shift);
        $expectedCash = $summary['expected_cash'];
        $actualCash = (float) $validated['ending_cash_actual'];
        $variance = $actualCash - $expectedCash;

        $now = Carbon::now();
        DB::table('shifts')->where('id', $shiftId)->update([
            'closed_at'            => $now->format('Y-m-d H:i:s'),
            'ending_cash_actual'   => $actualCash,
            'ending_cash_expected' => $expectedCash,
            'variance'             => $variance,
            'status'               => 'CLOSED',
            'notes'                => $validated['notes'] ?? $shift->notes,
            'updated_at'           => $now,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Shift kasir berhasil ditutup.',
            'data'    => [
                'shift'   => DB::table('shifts')->where('id', $shiftId)->first(),
                'summary' => $summary,
            ],
        ]);
    }

    public function shiftSummary(int $shiftId)
    {
        $shift = DB::table('shifts')->where('id', $shiftId)->first();
        if (!$shift) {
            return response()->json(['success' => false, 'message' => 'Shift tidak ditemukan.'], 404);
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'shift'   => $shift,
                'summary' => $this->buildShiftSummaryData($shift),
            ],
        ]);
    }

    // =========================================================================
    // 3. MANAJEMEN LANTAI & MEJA
    // =========================================================================
    public function tables(Request $request)
    {
        $branchId = $this->resolveBranchId($request);

        $floors = DB::table('floors')
            ->where('branch_id', $branchId)
            ->get()
            ->map(function ($floor) {
                $floor->tables = DB::table('tables')
                    ->where('floor_id', $floor->id)
                    ->orderBy('number')
                    ->get()
                    ->map(function ($table) {
                        $table->active_order = DB::table('orders')
                            ->where('table_id', $table->id)
                            ->whereNotIn('status', ['PAID', 'CANCELLED'])
                            ->select('id', 'order_number', 'status', 'grand_total', 'created_at')
                            ->latest()
                            ->first();
                        return $table;
                    });
                return $floor;
            });

        return response()->json([
            'success' => true,
            'data'    => $floors,
        ]);
    }

    public function updateTableStatus(Request $request, int $tableId)
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING'])],
        ]);

        $table = DB::table('tables')->where('id', $tableId)->first();
        if (!$table) {
            return response()->json(['success' => false, 'message' => 'Meja tidak ditemukan.'], 404);
        }

        DB::table('tables')->where('id', $tableId)->update([
            'status'     => $validated['status'],
            'updated_at' => Carbon::now(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Status meja diperbarui.',
            'data'    => DB::table('tables')->where('id', $tableId)->first(),
        ]);
    }

    public function transferTable(Request $request, int $tableId)
    {
        $validated = $request->validate([
            'target_table_id' => 'required|integer|exists:tables,id|different:' . $tableId,
            'order_id'        => 'required|integer|exists:orders,id',
        ]);

        $order = DB::table('orders')->where('id', $validated['order_id'])->first();
        if (!$order || in_array($order->status, ['PAID', 'CANCELLED'])) {
            return response()->json(['success' => false, 'message' => 'Order tidak valid untuk pindah meja.'], 422);
        }

        $targetTable = DB::table('tables')->where('id', $validated['target_table_id'])->first();
        if ($targetTable->status !== 'AVAILABLE') {
            return response()->json(['success' => false, 'message' => 'Meja tujuan sedang tidak tersedia.'], 422);
        }

        DB::transaction(function () use ($tableId, $validated, $order) {
            $now = Carbon::now();
            DB::table('orders')->where('id', $order->id)->update([
                'table_id'   => $validated['target_table_id'],
                'updated_at' => $now,
            ]);

            DB::table('tables')->where('id', $tableId)->update([
                'status'     => 'AVAILABLE',
                'updated_at' => $now,
            ]);

            DB::table('tables')->where('id', $validated['target_table_id'])->update([
                'status'     => 'OCCUPIED',
                'updated_at' => $now,
            ]);
        });

        return response()->json([
            'success' => true,
            'message' => 'Berhasil memindahkan meja.',
        ]);
    }

    // =========================================================================
    // 4. SIKLUS HIDUP ORDER POS (CREATE, ADD ITEMS, VOID ITEM, CANCEL ORDER)
    // =========================================================================
    public function orders(Request $request)
    {
        $branchId = $this->resolveBranchId($request);

        $orders = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id')
            ->where('orders.branch_id', $branchId)
            ->when($request->shift_id, fn($q, $s) => $q->where('orders.shift_id', $s))
            ->when($request->status, fn($q, $st) => $q->where('orders.status', $st))
            ->when($request->active_only, fn($q) => $q->whereNotIn('orders.status', ['PAID', 'CANCELLED']))
            ->select(
                'orders.*',
                'tables.number as table_number',
                'users.name as cashier_name'
            )
            ->orderByDesc('orders.id')
            ->paginate($request->integer('per_page', 20));

        return response()->json([
            'success' => true,
            'data'    => $orders,
        ]);
    }

    public function showOrder(int $orderId)
    {
        $order = $this->getOrderDetail($orderId);
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        return response()->json([
            'success' => true,
            'data'    => $order,
        ]);
    }

    public function storeOrder(Request $request)
    {
        $validated = $request->validate([
            'branch_id'           => 'required|integer|exists:branches,id',
            'shift_id'            => 'required|integer|exists:shifts,id',
            'table_id'            => 'nullable|integer|exists:tables,id',
            'order_type'          => ['required', Rule::in(['DINE_IN', 'TAKE_AWAY', 'DELIVERY_AGGREGATOR'])],
            'sales_mode_code'     => 'nullable|string|exists:sales_modes,code',
            'discount_id'         => 'nullable|integer|exists:discounts,id',
            'membership_type_id'  => 'nullable|integer|exists:membership_types,id',
            'user_id'             => 'nullable|integer|exists:users,id',
            'items'               => 'required|array|min:1',
            'items.*.menu_item_id'=> 'required|integer|exists:menu_items,id',
            'items.*.qty'         => 'required|integer|min:1',
            'items.*.notes'       => 'nullable|string|max:255',
            'items.*.extra_ids'   => 'nullable|array',
            'items.*.extra_ids.*' => 'integer|exists:menu_extras,id',
        ]);

        $shift = DB::table('shifts')->where('id', $validated['shift_id'])->first();
        if (!$shift || $shift->status !== 'OPEN') {
            return response()->json(['success' => false, 'message' => 'Shift kasir harus berstatus OPEN.'], 422);
        }

        if ($validated['order_type'] === 'DINE_IN' && empty($validated['table_id'])) {
            return response()->json(['success' => false, 'message' => 'Order DINE_IN wajib memilih meja.'], 422);
        }

        $userId = $this->resolveUserId($request) ?? $shift->user_id;

        $orderId = DB::transaction(function () use ($validated, $userId) {
            $now = Carbon::now();
            $orderNumber = 'ORD-' . $now->format('Ymd') . '-' . str_pad((string) random_int(1, 9999), 4, '0', STR_PAD_LEFT);

            $orderId = DB::table('orders')->insertGetId([
                'branch_id'             => $validated['branch_id'],
                'shift_id'              => $validated['shift_id'],
                'table_id'              => $validated['table_id'] ?? null,
                'order_number'          => $orderNumber,
                'order_type'            => $validated['order_type'],
                'status'                => 'IN_KITCHEN',
                'subtotal'              => 0,
                'discount_amount'       => 0,
                'tax_amount'            => 0,
                'service_charge_amount' => 0,
                'grand_total'           => 0,
                'user_id'               => $userId,
                'created_at'            => $now,
                'updated_at'            => $now,
            ]);

            $this->insertOrderItemsRows(
                $orderId,
                $validated['items'],
                $validated['sales_mode_code'] ?? $validated['order_type']
            );

            $this->recalculateOrderTotals(
                $orderId,
                $validated['discount_id'] ?? null,
                $validated['membership_type_id'] ?? null
            );

            if (!empty($validated['table_id'])) {
                DB::table('tables')->where('id', $validated['table_id'])->update([
                    'status'     => 'OCCUPIED',
                    'updated_at' => $now,
                ]);
            }

            return $orderId;
        });

        return response()->json([
            'success' => true,
            'message' => 'Order berhasil dibuat dan dikirim ke dapur.',
            'data'    => $this->getOrderDetail($orderId),
        ], 201);
    }

    public function addOrderItems(Request $request, int $orderId)
    {
        $validated = $request->validate([
            'sales_mode_code'      => 'nullable|string|exists:sales_modes,code',
            'discount_id'          => 'nullable|integer|exists:discounts,id',
            'membership_type_id'   => 'nullable|integer|exists:membership_types,id',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        $order = DB::table('orders')->where('id', $orderId)->first();
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        if (in_array($order->status, ['PAID', 'CANCELLED'])) {
            return response()->json(['success' => false, 'message' => 'Order sudah ditutup, tidak dapat menambah item.'], 422);
        }

        DB::transaction(function () use ($order, $validated) {
            $this->insertOrderItemsRows(
                $order->id,
                $validated['items'],
                $validated['sales_mode_code'] ?? $order->order_type
            );

            DB::table('orders')->where('id', $order->id)->update([
                'status'     => 'IN_KITCHEN',
                'updated_at' => Carbon::now(),
            ]);

            $this->recalculateOrderTotals(
                $order->id,
                $validated['discount_id'] ?? null,
                $validated['membership_type_id'] ?? null
            );
        });

        return response()->json([
            'success' => true,
            'message' => 'Item tambahan berhasil dimasukkan ke order.',
            'data'    => $this->getOrderDetail($orderId),
        ]);
    }

    public function voidOrderItem(Request $request, int $orderItemId)
    {
        $validated = $request->validate([
            'cancel_reason_id' => 'nullable|integer|exists:cancel_reasons,id',
            'reason_note'      => 'nullable|string|max:255',
        ]);

        $item = DB::table('order_items')->where('id', $orderItemId)->first();
        if (!$item) {
            return response()->json(['success' => false, 'message' => 'Item order tidak ditemukan.'], 404);
        }

        $order = DB::table('orders')->where('id', $item->order_id)->first();
        if (!$order || in_array($order->status, ['PAID', 'CANCELLED'])) {
            return response()->json(['success' => false, 'message' => 'Order tidak dapat diubah.'], 422);
        }

        DB::transaction(function () use ($item, $order) {
            DB::table('order_items')->where('id', $item->id)->delete();

            $remainingItems = DB::table('order_items')->where('order_id', $order->id)->count();
            if ($remainingItems === 0) {
                DB::table('orders')->where('id', $order->id)->update([
                    'status'                => 'CANCELLED',
                    'subtotal'              => 0,
                    'discount_amount'       => 0,
                    'tax_amount'            => 0,
                    'service_charge_amount' => 0,
                    'grand_total'           => 0,
                    'updated_at'            => Carbon::now(),
                ]);

                if ($order->table_id) {
                    DB::table('tables')->where('id', $order->table_id)->update([
                        'status'     => 'AVAILABLE',
                        'updated_at' => Carbon::now(),
                    ]);
                }
            } else {
                $this->recalculateOrderTotals($order->id);
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Item berhasil di-void dari order.',
            'data'    => $this->getOrderDetail($order->id),
        ]);
    }

    public function cancelOrder(Request $request, int $orderId)
    {
        $validated = $request->validate([
            'cancel_reason_id' => 'nullable|integer|exists:cancel_reasons,id',
            'reason_note'      => 'nullable|string|max:255',
        ]);

        $order = DB::table('orders')->where('id', $orderId)->first();
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        if ($order->status === 'PAID') {
            return response()->json(['success' => false, 'message' => 'Order yang sudah PAID tidak dapat dibatalkan.'], 422);
        }

        DB::transaction(function () use ($order) {
            $now = Carbon::now();
            DB::table('orders')->where('id', $order->id)->update([
                'status'     => 'CANCELLED',
                'updated_at' => $now,
            ]);

            if ($order->table_id) {
                DB::table('tables')->where('id', $order->table_id)->update([
                    'status'     => 'AVAILABLE',
                    'updated_at' => $now,
                ]);
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Order berhasil dibatalkan.',
            'data'    => $this->getOrderDetail($orderId),
        ]);
    }

    // =========================================================================
    // 5. KITCHEN DISPLAY SYSTEM (KDS) & DATA STRUK
    // =========================================================================
    public function kdsItems(Request $request)
    {
        $branchId = $this->resolveBranchId($request);

        $items = DB::table('order_items')
            ->join('orders', 'order_items.order_id', '=', 'orders.id')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.branch_id', $branchId)
            ->whereNotIn('orders.status', ['PAID', 'CANCELLED'])
            ->whereIn('order_items.kitchen_status', ['PENDING', 'COOKING', 'READY'])
            ->select(
                'order_items.id',
                'order_items.order_id',
                'orders.order_number',
                'orders.order_type',
                'tables.number as table_number',
                'menu_items.code as menu_code',
                'menu_items.name as menu_name',
                'order_items.qty',
                'order_items.notes',
                'order_items.kitchen_status',
                'order_items.created_at'
            )
            ->orderBy('order_items.created_at')
            ->get();

        return response()->json([
            'success' => true,
            'data'    => $items,
        ]);
    }

    public function updateKitchenStatus(Request $request, int $orderItemId)
    {
        $validated = $request->validate([
            'kitchen_status' => ['required', Rule::in(['PENDING', 'COOKING', 'READY', 'SERVED'])],
        ]);

        $item = DB::table('order_items')->where('id', $orderItemId)->first();
        if (!$item) {
            return response()->json(['success' => false, 'message' => 'Item order tidak ditemukan.'], 404);
        }

        $now = Carbon::now();
        DB::table('order_items')->where('id', $orderItemId)->update([
            'kitchen_status' => $validated['kitchen_status'],
            'updated_at'     => $now,
        ]);

        // Jika seluruh item pada order sudah SERVED, otomatis set status order ke SERVED
        $unservedCount = DB::table('order_items')
            ->where('order_id', $item->order_id)
            ->where('kitchen_status', '!=', 'SERVED')
            ->count();

        $order = DB::table('orders')->where('id', $item->order_id)->first();
        if ($order && !in_array($order->status, ['PAID', 'CANCELLED'])) {
            DB::table('orders')->where('id', $order->id)->update([
                'status'     => $unservedCount === 0 ? 'SERVED' : 'IN_KITCHEN',
                'updated_at' => $now,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Status dapur diperbarui.',
            'data'    => DB::table('order_items')->where('id', $orderItemId)->first(),
        ]);
    }

    public function receiptData(int $orderId)
    {
        $order = $this->getOrderDetail($orderId);
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $branch = DB::table('branches')->where('id', $order->branch_id)->first();

        return response()->json([
            'success' => true,
            'data'    => [
                'header' => [
                    'store_name' => $branch->name ?? 'Resto Enterprise',
                    'address'    => $branch->address ?? '',
                    'phone'      => $branch->phone ?? '',
                ],
                'order'  => $order,
                'printed_at' => Carbon::now()->format('Y-m-d H:i:s'),
            ],
        ]);
    }

    // =========================================================================
    // 6. PEMBAYARAN & SETTLEMENT (POTONG STOK FEFO, PIUTANG AGGREGATOR, AUTO-JURNAL)
    // =========================================================================
    public function payOrder(Request $request, int $orderId)
    {
        $validated = $request->validate([
            'payment_method' => ['required', Rule::in(['CASH', 'QRIS', 'DEBIT_CARD', 'CREDIT_CARD', 'TRANSFER', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])],
            'amount_paid'    => 'required|numeric|min:0',
            'discount_id'    => 'nullable|integer|exists:discounts,id',
            'membership_type_id' => 'nullable|integer|exists:membership_types,id',
            'user_id'        => 'nullable|integer|exists:users,id',
        ]);

        $order = DB::table('orders')->where('id', $orderId)->first();
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        if ($order->status === 'PAID') {
            return response()->json(['success' => false, 'message' => 'Order ini sudah dibayar (PAID).'], 422);
        }

        if ($order->status === 'CANCELLED') {
            return response()->json(['success' => false, 'message' => 'Order yang sudah dibatalkan tidak bisa dibayar.'], 422);
        }

        $userId = $this->resolveUserId($request) ?? $order->user_id;

        $result = DB::transaction(function () use ($order, $validated, $userId) {
            $now = Carbon::now();

            if (!empty($validated['discount_id']) || !empty($validated['membership_type_id'])) {
                $this->recalculateOrderTotals(
                    $order->id,
                    $validated['discount_id'] ?? null,
                    $validated['membership_type_id'] ?? null
                );
                $order = DB::table('orders')->where('id', $order->id)->first();
            }

            $grandTotal = (float) $order->grand_total;
            $amountPaid = (float) $validated['amount_paid'];

            if ($amountPaid < $grandTotal) {
                abort(422, 'Nominal pembayaran kurang dari Grand Total.');
            }

            // 1. Update status Order menjadi PAID & tandai seluruh item SERVED
            DB::table('orders')->where('id', $order->id)->update([
                'status'     => 'PAID',
                'updated_at' => $now,
            ]);

            DB::table('order_items')->where('order_id', $order->id)->update([
                'kitchen_status' => 'SERVED',
                'updated_at'     => $now,
            ]);

            // 2. Bebaskan meja jika Dine-In
            if ($order->table_id) {
                DB::table('tables')->where('id', $order->table_id)->update([
                    'status'     => 'AVAILABLE',
                    'updated_at' => $now,
                ]);
            }

            // 3. Potong Stok Bahan Baku FEFO (stock_batches & stock_movements)
            $totalHppCost = $this->deductInventoryFefoForOrder($order, $userId);

            // 4. Catat Piutang (accounts_receivables) jika Aggregator / EDC
            $aggregatorPartners = ['GOFOOD', 'GRABFOOD', 'SHOPEEFOOD', 'QRIS', 'DEBIT_CARD', 'CREDIT_CARD'];
            if (in_array($validated['payment_method'], $aggregatorPartners) && Schema::hasTable('accounts_receivables')) {
                DB::table('accounts_receivables')->insert([
                    'branch_id'       => $order->branch_id,
                    'partner_name'    => $validated['payment_method'],
                    'total_amount'    => $grandTotal,
                    'received_amount' => 0,
                    'due_date'        => $now->copy()->addDays(1)->format('Y-m-d'),
                    'status'          => 'UNPAID',
                    'created_at'      => $now,
                    'updated_at'      => $now,
                ]);
            }

            // 5. Auto-Jurnal Akuntansi (Pendapatan Penjualan & HPP/COGS)
            $this->recordPosSaleJournal($order, $validated['payment_method'], $totalHppCost, $userId);

            return [
                'order'          => $this->getOrderDetail($order->id),
                'payment_method' => $validated['payment_method'],
                'grand_total'    => $grandTotal,
                'amount_paid'    => $amountPaid,
                'change_amount'  => max(0, $amountPaid - $grandTotal),
                'cogs_deducted'  => $totalHppCost,
            ];
        });

        return response()->json([
            'success' => true,
            'message' => 'Pembayaran berhasil diproses.',
            'data'    => $result,
        ]);
    }

    // =========================================================================
    // 7. KAS KECIL KASIR (PETTY CASH) & LOOKUP TIER MEMBER
    // =========================================================================
    public function storePettyCash(Request $request)
    {
        $validated = $request->validate([
            'branch_id'   => 'required|integer|exists:branches,id',
            'shift_id'    => 'nullable|integer|exists:shifts,id',
            'type'        => ['required', Rule::in(['IN', 'OUT'])],
            'amount'      => 'required|numeric|gt:0',
            'category'    => 'required|string|max:100',
            'description' => 'nullable|string|max:500',
            'user_id'     => 'nullable|integer|exists:users,id',
        ]);

        $now = Carbon::now();
        $id = DB::table('petty_cashes')->insertGetId([
            'branch_id'   => $validated['branch_id'],
            'shift_id'    => $validated['shift_id'] ?? null,
            'type'        => $validated['type'],
            'amount'      => $validated['amount'],
            'category'    => $validated['category'],
            'description' => $validated['description'] ?? null,
            'created_by'  => $this->resolveUserId($request),
            'created_at'  => $now,
            'updated_at'  => $now,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Transaksi kas kecil berhasil dicatat.',
            'data'    => DB::table('petty_cashes')->where('id', $id)->first(),
        ], 201);
    }

    public function lookupMember(Request $request)
    {
        $validated = $request->validate([
            'points' => 'nullable|integer|min:0',
            'code'   => 'nullable|string',
        ]);

        $tiers = DB::table('membership_types')
            ->where('is_active', true)
            ->orderByDesc('min_points')
            ->get();

        $matchedTier = null;
        if (!empty($validated['code'])) {
            $matchedTier = $tiers->firstWhere('code', strtoupper($validated['code']));
        } elseif (isset($validated['points'])) {
            $matchedTier = $tiers->first(fn($t) => (int) $validated['points'] >= (int) $t->min_points);
        } else {
            $matchedTier = $tiers->last(); // Tier terendah (Bronze) sebagai default
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'matched_tier' => $matchedTier,
                'all_tiers'    => $tiers->values(),
            ],
        ]);
    }

    // =========================================================================
    // INTERNAL HELPERS (KALKULASI, FEFO STOCK DEDUCTION, & AUTO JOURNAL)
    // =========================================================================
    private function resolveBranchId(Request $request): int
    {
        if ($request->filled('branch_id')) {
            return (int) $request->input('branch_id');
        }

        $firstBranch = DB::table('branches')->where('is_active', true)->value('id');
        return (int) ($firstBranch ?? 1);
    }

    private function resolveUserId(Request $request): ?int
    {
        return $request->user()?->id ?? ($request->filled('user_id') ? (int) $request->input('user_id') : null);
    }

    private function insertOrderItemsRows(int $orderId, array $items, string $salesModeCode): void
    {
        $now = Carbon::now();
        $markupPct = (float) (DB::table('sales_modes')
            ->where('code', $salesModeCode)
            ->where('is_active', true)
            ->value('markup_percentage') ?? 0);

        foreach ($items as $row) {
            $menu = DB::table('menu_items')->where('id', $row['menu_item_id'])->first();
            if (!$menu) {
                continue;
            }

            $basePrice = (float) $menu->selling_price;
            $markedUpPrice = round($basePrice * (1 + ($markupPct / 100)), 2);

            $extrasTotal = 0;
            $extraNames = [];
            if (!empty($row['extra_ids']) && Schema::hasTable('menu_extras')) {
                $extras = DB::table('menu_extras')->whereIn('id', $row['extra_ids'])->get();
                foreach ($extras as $ext) {
                    $extrasTotal += (float) $ext->price;
                    $extraNames[] = $ext->name;
                }
            }

            $unitPrice = $markedUpPrice + $extrasTotal;
            $qty = (int) $row['qty'];
            $subtotal = $unitPrice * $qty;

            $noteParts = array_filter([
                !empty($extraNames) ? 'Extra: ' . implode(', ', $extraNames) : null,
                $row['notes'] ?? null,
            ]);

            DB::table('order_items')->insert([
                'order_id'       => $orderId,
                'menu_item_id'   => $menu->id,
                'unit_price'     => $unitPrice,
                'qty'            => $qty,
                'subtotal'       => $subtotal,
                'notes'          => !empty($noteParts) ? implode(' | ', $noteParts) : null,
                'kitchen_status' => 'PENDING',
                'created_at'     => $now,
                'updated_at'     => $now,
            ]);
        }
    }

    private function recalculateOrderTotals(int $orderId, ?int $discountId = null, ?int $membershipTypeId = null): void
    {
        $order = DB::table('orders')->where('id', $orderId)->first();
        if (!$order) {
            return;
        }

        $branch = DB::table('branches')->where('id', $order->branch_id)->first();
        $subtotal = (float) DB::table('order_items')->where('order_id', $orderId)->sum('subtotal');

        $discountAmount = 0;
        if ($discountId && Schema::hasTable('discounts')) {
            $disc = DB::table('discounts')->where('id', $discountId)->where('is_active', true)->first();
            if ($disc) {
                $discountAmount += $disc->type === 'PERCENTAGE'
                    ? ($subtotal * ((float) $disc->value / 100))
                    : (float) $disc->value;
            }
        }

        if ($membershipTypeId && Schema::hasTable('membership_types')) {
            $memberTier = DB::table('membership_types')->where('id', $membershipTypeId)->where('is_active', true)->first();
            if ($memberTier && (float) $memberTier->discount_percentage > 0) {
                $discountAmount += ($subtotal * ((float) $memberTier->discount_percentage / 100));
            }
        }

        $discountAmount = min($subtotal, round($discountAmount, 2));
        $netSubtotal = max(0, $subtotal - $discountAmount);

        $scRate = $order->order_type === 'DINE_IN'
            ? (float) config('pos.service_charge_rate', 5)
            : 0;
        $taxRate = (float) config('pos.tax_rate', 10);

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

    private function getOrderDetail(int $orderId): ?object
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

    private function calculateAvailablePortions(int $menuItemId, int $branchId): ?int
    {
        if (!Schema::hasTable('recipes') || !Schema::hasTable('recipe_items') || !Schema::hasTable('stock_batches')) {
            return null;
        }

        $recipe = DB::table('recipes')
            ->where('menu_item_id', $menuItemId)
            ->where('is_active', true)
            ->first();

        if (!$recipe) {
            return null; // Menu tanpa resep BOM dianggap selalu tersedia
        }

        $ingredients = DB::table('recipe_items')->where('recipe_id', $recipe->id)->get();
        if ($ingredients->isEmpty()) {
            return null;
        }

        $minPortions = null;
        foreach ($ingredients as $ing) {
            $wasteFactor = 1 + ((float) $ing->waste_percentage / 100);
            $requiredPerPortion = ((float) $ing->quantity * $wasteFactor) / max(1, (float) $recipe->yield_qty);

            if ($requiredPerPortion <= 0) {
                continue;
            }

            $totalStock = (float) DB::table('stock_batches')
                ->where('branch_id', $branchId)
                ->where('item_id', $ing->item_id)
                ->where('current_qty', '>', 0)
                ->sum('current_qty');

            $portionsForIng = (int) floor($totalStock / $requiredPerPortion);
            $minPortions = $minPortions === null ? $portionsForIng : min($minPortions, $portionsForIng);
        }

        return $minPortions;
    }

    private function deductInventoryFefoForOrder(object $order, ?int $userId): float
    {
        if (!Schema::hasTable('recipes') || !Schema::hasTable('recipe_items') || !Schema::hasTable('stock_batches')) {
            return 0;
        }

        $now = Carbon::now();
        $totalHpp = 0;
        $orderItems = DB::table('order_items')->where('order_id', $order->id)->get();

        foreach ($orderItems as $oItem) {
            $recipe = DB::table('recipes')
                ->where('menu_item_id', $oItem->menu_item_id)
                ->where('is_active', true)
                ->first();

            if (!$recipe) {
                continue;
            }

            $ingredients = DB::table('recipe_items')->where('recipe_id', $recipe->id)->get();
            foreach ($ingredients as $ing) {
                $wasteFactor = 1 + ((float) $ing->waste_percentage / 100);
                $neededQty = (((float) $ing->quantity * $wasteFactor) / max(1, (float) $recipe->yield_qty)) * (int) $oItem->qty;

                // Ambil batch stok berdasarkan FEFO (exp_date paling dekat lebih dulu)
                $batches = DB::table('stock_batches')
                    ->where('branch_id', $order->branch_id)
                    ->where('item_id', $ing->item_id)
                    ->where('current_qty', '>', 0)
                    ->orderByRaw('CASE WHEN exp_date IS NULL THEN 1 ELSE 0 END, exp_date ASC')
                    ->get();

                $remainingToDeduct = $neededQty;
                foreach ($batches as $batch) {
                    if ($remainingToDeduct <= 0) {
                        break;
                    }

                    $deductFromBatch = min((float) $batch->current_qty, $remainingToDeduct);
                    DB::table('stock_batches')->where('id', $batch->id)->update([
                        'current_qty' => (float) $batch->current_qty - $deductFromBatch,
                        'updated_at'  => $now,
                    ]);

                    $totalHpp += $deductFromBatch * (float) $batch->unit_cost;
                    $remainingToDeduct -= $deductFromBatch;

                    if (Schema::hasTable('stock_movements')) {
                        DB::table('stock_movements')->insert([
                            'branch_id'        => $order->branch_id,
                            'item_id'          => $ing->item_id,
                            'stock_batch_id'   => $batch->id,
                            'from_location_id' => $batch->storage_location_id,
                            'to_location_id'   => null,
                            'movement_type'    => 'OUT_SALE',
                            'qty'              => -$deductFromBatch,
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
        }

        return round($totalHpp, 2);
    }

    private function recordPosSaleJournal(object $order, string $paymentMethod, float $totalHppCost, ?int $userId): void
    {
        if (!Schema::hasTable('journals') || !Schema::hasTable('journal_entries') || !Schema::hasTable('chart_of_accounts')) {
            return;
        }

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
            'journal_number'   => 'JRN-POS-' . $order->order_number,
            'transaction_date' => $now->format('Y-m-d'),
            'description'      => "Penjualan POS {$order->order_number} ({$paymentMethod})",
            'reference_type'   => 'orders',
            'reference_id'     => $order->id,
            'created_by'       => $userId,
            'created_at'       => $now,
            'updated_at'       => $now,
        ]);

        DB::table('journal_entries')->insert([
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
        ]);
    }

    private function buildShiftSummaryData(object $shift): array
    {
        $orders = DB::table('orders')->where('shift_id', $shift->id)->get();
        $paidOrders = $orders->where('status', 'PAID');
        $cancelledOrders = $orders->where('status', 'CANCELLED');

        $pettyIn = Schema::hasTable('petty_cashes')
            ? (float) DB::table('petty_cashes')->where('shift_id', $shift->id)->where('type', 'IN')->sum('amount')
            : 0;
        $pettyOut = Schema::hasTable('petty_cashes')
            ? (float) DB::table('petty_cashes')->where('shift_id', $shift->id)->where('type', 'OUT')->sum('amount')
            : 0;

        $totalSales = (float) $paidOrders->sum('grand_total');
        $expectedCash = (float) $shift->starting_cash + $totalSales + $pettyIn - $pettyOut;

        return [
            'total_orders'      => $orders->count(),
            'paid_orders_count' => $paidOrders->count(),
            'cancelled_count'   => $cancelledOrders->count(),
            'gross_sales'       => $totalSales,
            'total_discount'    => (float) $paidOrders->sum('discount_amount'),
            'total_tax'         => (float) $paidOrders->sum('tax_amount'),
            'total_service'     => (float) $paidOrders->sum('service_charge_amount'),
            'petty_cash_in'     => $pettyIn,
            'petty_cash_out'    => $pettyOut,
            'expected_cash'     => round($expectedCash, 2),
        ];
    }
}