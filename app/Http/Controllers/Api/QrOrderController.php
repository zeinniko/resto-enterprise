<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\OutOfStockException;
use App\Http\Controllers\Controller;
use App\Models\MenuItem;
use App\Models\PosAuditLog;
use App\Models\User;
use App\Services\OmnichannelOrderService;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

class QrOrderController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    /**
     * Katalog menu, paket combo, recipe_needs & stok bahan baku real-time untuk QR Table.
     */
    public function catalog(Request $request, string $tableIdentifier): JsonResponse
    {
        $branchIdParam = $request->filled('branch_id') ? (int) $request->input('branch_id') : null;
        $table = $this->resolveTable($tableIdentifier, $branchIdParam);

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Meja tidak ditemukan.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data'    => MenuItem::attachCatalogThumbnails(
                $this->orderService->getCatalogForBranch((int) $table->branch_id)
            ),
        ]);
    }

    /**
     * Ambil status pesanan & tagihan aktif meja secara real-time (JSON)
     * - Jika meja sudah AVAILABLE, sesi dianggap bersih (return null).
     * - Order PENDING dibatasi masa hold pembayaran (pending_stock_hold_minutes).
     * - Order PAID tampil selama 15 menit terakhir jika meja masih OCCUPIED.
     */
    public function activeOrder(Request $request, string $tableIdentifier): JsonResponse
    {
        $branchIdParam = $request->filled('branch_id') ? (int) $request->input('branch_id') : null;
        $table = $this->resolveTable($tableIdentifier, $branchIdParam);

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Meja tidak ditemukan.',
            ], 404);
        }

        // Begitu meja di-reset ke AVAILABLE oleh kasir/cleaning, layar QR otomatis bersih untuk tamu baru
        if ($table->status === 'AVAILABLE') {
            return response()->json([
                'success' => true,
                'data'    => null,
            ]);
        }

        $branchId = (int) $table->branch_id;
        $holdMinutes = max(1, (int) config('pos.pending_stock_hold_minutes', 15));
        $pendingCutoff = Carbon::now()->subMinutes($holdMinutes);

        $orderRow = DB::table('orders')
            ->where('branch_id', $branchId)
            ->where('table_id', $table->id)
            ->where(function ($q) use ($table, $pendingCutoff) {
                $q->where(function ($qPending) use ($pendingCutoff) {
                    $qPending->where('status', 'PENDING')
                        ->where('created_at', '>=', $pendingCutoff);
                })
                ->orWhereIn('status', ['OPEN', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'PARTIAL_PAID']);

                if ($table->status === 'OCCUPIED') {
                    $q->orWhere(function ($qPaid) {
                        $qPaid->where('status', 'PAID')
                            ->where('updated_at', '>=', now()->subMinutes(15));
                    });
                }
            })
            ->orderByDesc('id')
            ->first();

        if (!$orderRow) {
            return response()->json([
                'success' => true,
                'data'    => null,
            ]);
        }

        $detail = $this->orderService->getOrderDetail((int) $orderRow->id);

        // Sembunyikan item soft-void dari tampilan pelanggan
        $activeItems = collect($detail->items ?? [])
            ->filter(fn ($item) => empty($item->is_voided) && !in_array($item->kitchen_status ?? '', ['VOID', 'VOIDED'], true))
            ->values();

        $paymentMethod = null;
        if ($detail->status === 'PAID' && Schema::hasTable('payments')) {
            $paymentMethod = DB::table('payments')
                ->where('order_id', $detail->id)
                ->latest('id')
                ->value('payment_method');
        }

        $holdExpiresAt = $detail->status === 'PENDING' && !empty($detail->created_at)
            ? Carbon::parse($detail->created_at)->addMinutes($holdMinutes)->toIso8601String()
            : null;

        return response()->json([
            'success' => true,
            'data'    => [
                'id'                    => $detail->id,
                'order_number'          => $detail->order_number,
                'queue_code'            => substr($detail->order_number, -4),
                'status'                => $detail->status,
                'payment_method'        => $paymentMethod,
                'hold_expires_at'       => $holdExpiresAt,
                'subtotal'              => (float) $detail->subtotal,
                'discount_amount'       => (float) ($detail->discount_amount ?? 0),
                'service_charge_amount' => (float) $detail->service_charge_amount,
                'tax_amount'            => (float) $detail->tax_amount,
                'grand_total'           => (float) $detail->grand_total,
                'items'                 => $activeItems,
            ],
        ]);
    }

    /**
     * Quick-Action Scan QR oleh Karyawan / Cleaning Staff
     * Mengubah status meja menjadi CLEANING atau AVAILABLE (reset sesi tamu)
     */
    public function updateTableStatus(Request $request, string $tableIdentifier): JsonResponse
    {
        $user = Auth::user();
        if (!$user instanceof User) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya karyawan yang sedang login yang dapat mengubah status meja.',
            ], 403);
        }

        $validated = $request->validate([
            'status'    => 'required|in:CLEANING,AVAILABLE',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $table = $this->resolveTable($tableIdentifier, $validated['branch_id'] ?? null);

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Meja tidak ditemukan.',
            ], 404);
        }

        $branchId = (int) $table->branch_id;
        if (!$this->userCanAccessBranch($user, $branchId)) {
            return response()->json([
                'success' => false,
                'message' => 'Akun ini tidak memiliki akses pada cabang meja tersebut.',
            ], 403);
        }

        if ($validated['status'] === 'AVAILABLE') {
            $hasUnsettledActiveOrder = DB::table('orders')
                ->where('branch_id', $branchId)
                ->where('table_id', $table->id)
                ->whereIn('status', ['OPEN', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'PARTIAL_PAID'])
                ->exists();

            if ($hasUnsettledActiveOrder) {
                return response()->json([
                    'success' => false,
                    'message' => 'Meja masih memiliki order aktif yang belum lunas dan tidak dapat diset AVAILABLE.',
                ], 422);
            }
        }

        DB::table('tables')
            ->where('id', $table->id)
            ->update([
                'status'     => $validated['status'],
                'updated_at' => now(),
            ]);

        PosAuditLog::record([
            'branch_id'   => $branchId,
            'event_type'  => 'TABLE_STATUS_UPDATED',
            'actor_id'    => $user->id,
            'description' => "QR quick-action meja {$table->number} diubah ke {$validated['status']}",
            'metadata'    => [
                'table_id'    => (int) $table->id,
                'from_status' => $table->status,
                'to_status'   => $validated['status'],
            ],
        ]);

        return response()->json([
            'success' => true,
            'message' => $validated['status'] === 'AVAILABLE'
                ? "Meja {$table->number} selesai dibersihkan & siap digunakan (AVAILABLE)."
                : "Meja {$table->number} ditandai sedang dibersihkan (CLEANING).",
            'data'    => [
                'table_id' => $table->id,
                'status'   => $validated['status'],
            ],
        ]);
    }

    /**
     * Submit pesanan QR Table dengan pembayaran langsung via Midtrans Snap (PAY-FIRST)
     */
    public function submitOrder(Request $request, OmnichannelPaymentService $paymentService): JsonResponse
    {
        $validated = $request->validate([
            'branch_id'            => 'required|integer|exists:branches,id',
            'table_id'             => 'required|integer|exists:tables,id',
            'customer_name'        => 'nullable|string|max:100',
            'idempotency_key'      => 'nullable|string|max:100',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1|max:99',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        try {
            $checkout = $paymentService->initiateMidtransCheckout([
                ...$validated,
                'channel'         => 'QR_TABLE',
                'order_type'      => 'DINE_IN',
                'sales_mode_code' => 'DINE_IN',
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Silakan selesaikan pembayaran melalui Midtrans.',
                'data'    => $checkout,
            ], 201);
        } catch (OutOfStockException $e) {
            return response()->json([
                'success'            => false,
                'error_code'         => 'OUT_OF_STOCK',
                'message'            => $e->getMessage(),
                'out_of_stock_items' => $e->shortages,
            ], 422);
        } catch (RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Batalkan order QR Table yang masih PENDING agar soft-hold stok langsung dilepas.
     */
    public function cancelPendingOrder(
        Request $request,
        string $orderNumber,
        OmnichannelPaymentService $paymentService
    ): JsonResponse {
        $validated = $request->validate([
            'branch_id' => 'required|integer|exists:branches,id',
            'table_id'  => 'required|integer|exists:tables,id',
        ]);

        $order = DB::table('orders')
            ->where('order_number', $orderNumber)
            ->where('branch_id', (int) $validated['branch_id'])
            ->where('table_id', (int) $validated['table_id'])
            ->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => 'Order tidak ditemukan untuk meja ini.',
            ], 404);
        }

        if ($order->status !== 'PENDING') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya pesanan yang belum dibayar (PENDING) yang dapat dibatalkan.',
            ], 422);
        }

        $result = $paymentService->handleMidtransFailure($orderNumber, 'user_cancel');

        return response()->json([
            'success' => true,
            'message' => 'Pesanan dibatalkan. Stok bahan baku telah dilepas kembali.',
            'data'    => $result,
        ]);
    }

    /**
     * Endpoint Open Bill dinonaktifkan — QR Table wajib bayar terlebih dahulu.
     * Dipertahankan sementara agar route lama tidak error 500.
     */
    public function submitOpenBillOrder(Request $request): JsonResponse
    {
        return response()->json([
            'success'    => false,
            'error_code' => 'PAYMENT_REQUIRED',
            'message'    => 'Pemesanan QR Table wajib diselesaikan dengan pembayaran terlebih dahulu.',
        ], 403);
    }

    /**
     * E-Receipt pelanggan QR Table setelah pembayaran lunas (PAID)
     */
    public function receipt(Request $request, string $orderNumber, ReceiptService $receiptService): JsonResponse
    {
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();

        if (!$order || $order->status !== 'PAID') {
            return response()->json([
                'success' => false,
                'message' => 'E-Receipt hanya tersedia setelah pembayaran lunas.',
            ], 422);
        }

        $paperWidth = (string) $request->query('paper', '80mm');
        if (!in_array($paperWidth, ['58mm', '80mm'], true)) {
            $paperWidth = '80mm';
        }

        return response()->json([
            'success' => true,
            'data'    => $receiptService->buildCustomerReceipt((int) $order->id, $paperWidth),
        ]);
    }

    // =========================================================================
    // INTERNAL HELPERS
    // =========================================================================
    private function resolveTable(string $tableIdentifier, ?int $branchId = null): ?object
    {
        $baseQuery = fn () => DB::table('tables')
            ->join('floors', 'tables.floor_id', '=', 'floors.id')
            ->select('tables.*', 'floors.branch_id')
            ->when($branchId, fn ($q) => $q->where('floors.branch_id', $branchId));

        $byBarcode = $baseQuery()->where('tables.barcode_code', $tableIdentifier)->first();
        if ($byBarcode) {
            return $byBarcode;
        }

        if (ctype_digit($tableIdentifier)) {
            $byId = $baseQuery()->where('tables.id', (int) $tableIdentifier)->first();
            if ($byId) {
                return $byId;
            }
        }

        return $baseQuery()->where('tables.number', $tableIdentifier)->first();
    }

    private function userCanAccessBranch(User $user, int $branchId): bool
    {
        $role = strtoupper((string) $user->role);
        if (in_array($role, ['OWNER', 'SUPER_ADMIN', 'ADMIN'], true)) {
            return true;
        }

        return DB::table('branch_users')
            ->where('user_id', $user->id)
            ->where('branch_id', $branchId)
            ->exists();
    }
}