<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\OutOfStockException;
use App\Http\Controllers\Controller;
use App\Services\OmnichannelOrderService;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class QrOrderController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

/**
     * Ambil status pesanan & tagihan aktif meja secara real-time (JSON)
     * - Jika meja sudah AVAILABLE, sesi dianggap bersih (return null).
     * - Order PAID hanya tampil 15 menit terakhir jika meja masih OCCUPIED.
     */
    public function activeOrder(string $tableIdentifier): JsonResponse
    {
        $table = DB::table('tables')
            ->where('barcode_code', $tableIdentifier)
            ->orWhere('id', $tableIdentifier)
            ->orWhere('number', $tableIdentifier)
            ->first();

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

        $floor = DB::table('floors')->where('id', $table->floor_id)->first();
        $branchId = (int) ($floor->branch_id ?? 0);

        $orderRow = DB::table('orders')
            ->where('branch_id', $branchId)
            ->where('table_id', $table->id)
            ->where(function ($q) use ($table) {
                $q->whereIn('status', ['PENDING', 'IN_KITCHEN', 'SERVED']);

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

        $detail = $this->orderService->getOrderDetail($orderRow->id);

        return response()->json([
            'success' => true,
            'data'    => [
                'id'                    => $detail->id,
                'order_number'          => $detail->order_number,
                'queue_code'            => substr($detail->order_number, -4),
                'status'                => $detail->status,
                'subtotal'              => (float) $detail->subtotal,
                'service_charge_amount' => (float) $detail->service_charge_amount,
                'tax_amount'            => (float) $detail->tax_amount,
                'grand_total'           => (float) $detail->grand_total,
                'items'                 => $detail->items,
            ],
        ]);
    }

    /**
     * Quick-Action Scan QR oleh Karyawan / Cleaning Staff
     * Mengubah status meja menjadi CLEANING atau AVAILABLE (reset sesi tamu)
     */
    public function updateTableStatus(Request $request, string $tableIdentifier): JsonResponse
    {
        if (!Auth::check()) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya karyawan yang sedang login yang dapat mengubah status meja.',
            ], 403);
        }

        $validated = $request->validate([
            'status' => 'required|in:CLEANING,AVAILABLE',
        ]);

        $table = DB::table('tables')
            ->where('barcode_code', $tableIdentifier)
            ->orWhere('id', $tableIdentifier)
            ->orWhere('number', $tableIdentifier)
            ->first();

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Meja tidak ditemukan.',
            ], 404);
        }

        DB::table('tables')
            ->where('id', $table->id)
            ->update([
                'status'     => $validated['status'],
                'updated_at' => now(),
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
     * Submit pesanan QR Table dengan pembayaran langsung via Midtrans Snap
     */
    public function submitOrder(Request $request, OmnichannelPaymentService $paymentService): JsonResponse
    {
        $validated = $request->validate([
            'branch_id'            => 'required|integer|exists:branches,id',
            'table_id'             => 'required|integer|exists:tables,id',
            'customer_name'        => 'nullable|string|max:100',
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
     * Submit pesanan QR Table langsung ke dapur (Open Bill / Bayar di Kasir)
     */
    public function submitOpenBillOrder(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'branch_id'            => 'required|integer|exists:branches,id',
            'table_id'             => 'required|integer|exists:tables,id',
            'customer_name'        => 'nullable|string|max:100',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1|max:99',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        try {
            $existingOpenOrder = DB::table('orders')
                ->where('branch_id', (int) $validated['branch_id'])
                ->where('table_id', (int) $validated['table_id'])
                ->whereIn('status', ['IN_KITCHEN', 'SERVED'])
                ->orderByDesc('id')
                ->first();

            if ($existingOpenOrder) {
                $updatedOrder = $this->orderService->addItemsToOrder((int) $existingOpenOrder->id, [
                    'items'           => $validated['items'],
                    'sales_mode_code' => 'DINE_IN',
                ]);

                return response()->json([
                    'success' => true,
                    'message' => 'Pesanan tambahan berhasil dikirim ke dapur.',
                    'data'    => [
                        'order'      => $updatedOrder,
                        'queue_code' => substr($updatedOrder->order_number, -4),
                    ],
                ], 201);
            }

            $result = $this->orderService->createOrder([
                ...$validated,
                'channel'         => 'QR_TABLE',
                'order_type'      => 'DINE_IN',
                'sales_mode_code' => 'DINE_IN',
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Pesanan berhasil dikirim ke dapur. Pembayaran dapat dilakukan di kasir.',
                'data'    => $result,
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

        $paperWidth = $request->query('paper', '80mm');

        return response()->json([
            'success' => true,
            'data'    => $receiptService->buildCustomerReceipt((int) $order->id, $paperWidth),
        ]);
    }
}