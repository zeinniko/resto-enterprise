<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\OmnichannelOrderService;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use RuntimeException;
use Illuminate\Http\JsonResponse;

class PosController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    // =========================================================================
    // 0. AUTENTIKASI CEPAT KASIR (PIN 6 DIGIT)
    // =========================================================================
    public function pinLogin(Request $request)
    {
        $validated = $request->validate([
            'login'     => 'required|string',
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
    // 1. BOOTSTRAP & KATALOG MENU POS (TERHUBUNG KE OMNICHANNEL SERVICE)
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

        return response()->json([
            'success' => true,
            'data'    => $this->orderService->getCatalogForBranch($branchId),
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

        return response()->json([
            'success' => true,
            'message' => 'Shift kasir berhasil dibuka.',
            'data'    => DB::table('shifts')->where('id', $shiftId)->first(),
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
    // 4. SIKLUS HIDUP ORDER POS (DELEGASI KE OMNICHANNEL SERVICE)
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
        $order = $this->orderService->getOrderDetail($orderId);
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
            'branch_id'            => 'required|integer|exists:branches,id',
            'shift_id'             => 'required|integer|exists:shifts,id',
            'table_id'             => 'nullable|integer|exists:tables,id',
            'order_type'           => ['required', Rule::in(['DINE_IN', 'TAKE_AWAY', 'DELIVERY_AGGREGATOR'])],
            'sales_mode_code'      => 'nullable|string|exists:sales_modes,code',
            'discount_id'          => 'nullable|integer|exists:discounts,id',
            'membership_type_id'   => 'nullable|integer|exists:membership_types,id',
            'user_id'              => 'nullable|integer|exists:users,id',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        try {
            $result = $this->orderService->createOrder([
                ...$validated,
                'channel' => 'POS',
                'user_id' => $this->resolveUserId($request),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Order berhasil dibuat dan dikirim ke dapur.',
                'data'    => $result['order'],
            ], 201);
        } catch (RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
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

        try {
            $order = $this->orderService->addItemsToOrder($orderId, $validated);

            return response()->json([
                'success' => true,
                'message' => 'Item tambahan berhasil dimasukkan ke order.',
                'data'    => $order,
            ]);
        } catch (RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    public function voidOrderItem(Request $request, int $orderItemId)
    {
        $request->validate([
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
                $this->orderService->recalculateOrderTotals($order->id);
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Item berhasil di-void dari order.',
            'data'    => $this->orderService->getOrderDetail($order->id),
        ]);
    }

    public function cancelOrder(Request $request, int $orderId)
    {
        $request->validate([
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
            'data'    => $this->orderService->getOrderDetail($orderId),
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

    public function receiptData(Request $request, int $orderId, ReceiptService $receiptService)
    {
        $paperWidth = $request->query('paper', '80mm'); // '58mm' atau '80mm'

        try {
            $receipt = $receiptService->buildCustomerReceipt($orderId, $paperWidth);

            return response()->json([
                'success' => true,
                'data'    => $receipt,
            ]);
        } catch (\RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 404);
        }
    }

    public function kitchenTicket(int $orderId, ReceiptService $receiptService)
    {
        try {
            $ticket = $receiptService->buildKitchenTicket($orderId);

            return response()->json([
                'success' => true,
                'data'    => $ticket,
            ]);
        } catch (\RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 404);
        }
    }

    // =========================================================================
    // 6. PEMBAYARAN & SETTLEMENT (DELEGASI KE OMNICHANNEL SERVICE)
    // =========================================================================
    public function payOrder(Request $request, int $orderId, OmnichannelPaymentService $paymentService)
    {
        $validated = $request->validate([
            'payment_method'     => ['required', Rule::in(['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])],
            'amount_paid'        => 'required|numeric|min:0',
            'reference_number'   => 'nullable|string|max:100', // Approval code dari mesin EDC
            'discount_id'        => 'nullable|integer|exists:discounts,id',
            'membership_type_id' => 'nullable|integer|exists:membership_types,id',
            'user_id'            => 'nullable|integer|exists:users,id',
        ]);

        try {
            $result = $paymentService->processPosDirectPayment($orderId, [
                ...$validated,
                'user_id' => $this->resolveUserId($request),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Pembayaran berhasil diproses.',
                'data'    => $result,
            ]);
        } catch (RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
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
            $matchedTier = $tiers->last();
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
    // INTERNAL HELPERS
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
    public function reprintReceipt(Request $request, int $order, \App\Services\ReceiptService $receiptService): JsonResponse
    {
        $orderRow = DB::table('orders')->where('id', $order)->first();
        if (!$orderRow) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $paperWidth = (string) $request->query('paper', '80mm');

        // Jika order berasal dari Kiosk (KSK-), pakai format struk antrean pengambilan Kiosk
        $receipt = str_starts_with($orderRow->order_number, 'KSK-')
            ? $receiptService->buildKioskPickupReceipt($orderRow->order_number, $paperWidth)
            : $receiptService->buildCustomerReceipt((int) $orderRow->id, $paperWidth);

        $receipt['is_reprint'] = true;

        return response()->json([
            'success' => true,
            'data'    => $receipt,
        ]);
    }
}
