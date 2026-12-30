<?php

use App\Http\Controllers\Api\KdsController;
use App\Http\Controllers\Api\KioskController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\QrOrderController;
use App\Http\Controllers\Api\QueueDisplayController;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AggregatorWebhookController;

Route::prefix('webhooks/aggregators')->group(function () {
    Route::post('/gofood', [AggregatorWebhookController::class, 'handleGoFood']);
    Route::post('/grabfood', [AggregatorWebhookController::class, 'handleGrabFood']);
    Route::post('/shopeefood', [AggregatorWebhookController::class, 'handleShopeeFood']);
});


// =========================================================================
// 0. QR TABLE SELF-ORDERING (Publik untuk tamu)
// =========================================================================
Route::prefix('qr-order')->group(function () {
    Route::get('/tables/{tableIdentifier}/catalog', [QrOrderController::class, 'catalog']);
    Route::get('/tables/{tableIdentifier}/active-order', [QrOrderController::class, 'activeOrder']);
    Route::post('/submit', [QrOrderController::class, 'submitOrder']);
    Route::post('/orders/{orderNumber}/cancel', [QrOrderController::class, 'cancelPendingOrder']);
    Route::get('/orders/{orderNumber}/receipt', [QrOrderController::class, 'receipt']);
});

// Quick-action scan QR khusus karyawan login
Route::middleware(['auth:sanctum', 'role:table_staff'])
    ->post('/qr-order/tables/{tableIdentifier}/status', [QrOrderController::class, 'updateTableStatus']);

// =========================================================================
// 1. PLATFORM KASIR POS (Terproteksi Session Web / Sanctum Token + Role POS)
// =========================================================================
Route::post('/pos/pin-login', [PosController::class, 'pinLogin']);

Route::middleware(['auth:sanctum', 'role:pos'])->prefix('pos')->group(function () {
    Route::post('/verify-supervisor', [PosController::class, 'verifySupervisor']);
    Route::get('/bootstrap', [PosController::class, 'bootstrap']);
    Route::get('/menu-catalog', [PosController::class, 'menuCatalog']);

    Route::get('/shifts/current', [PosController::class, 'currentShift']);
    Route::post('/shifts/open', [PosController::class, 'openShift']);
    Route::post('/shifts/{shiftId}/close', [PosController::class, 'closeShift']);
    Route::get('/shifts/{shiftId}/summary', [PosController::class, 'shiftSummary']);

    Route::get('/tables', [PosController::class, 'tables']);
    Route::patch('/tables/{tableId}/status', [PosController::class, 'updateTableStatus']);
    Route::post('/tables/{tableId}/transfer', [PosController::class, 'transferTable']);

    Route::get('/orders', [PosController::class, 'orders']);
    Route::get('/orders/{orderId}', [PosController::class, 'showOrder']);
    Route::post('/orders/merge', [PosController::class, 'mergeBills']);
    Route::post('/orders/{orderId}/split-items', [PosController::class, 'splitOrderItems']);
    Route::post('/orders/{orderId}/split-payment', [PosController::class, 'addSplitPayment']);
    Route::post('/orders', [PosController::class, 'storeOrder']);
    Route::post('/orders/checkout', [PosController::class, 'checkoutOrder']); // ATOMIC!
    Route::post('/orders/{orderId}/items', [PosController::class, 'addOrderItems']);
    Route::post('/orders/{orderId}/print-bill', [PosController::class, 'printTemporaryBill']);
    Route::post('/orders/{orderId}/cancel', [PosController::class, 'cancelOrder']);
    Route::post('/orders/{orderId}/pay', [PosController::class, 'payOrder']);
    Route::get('/orders/{orderId}/receipt', [PosController::class, 'receiptData']);
    Route::get('/orders/{order}/reprint-receipt', [PosController::class, 'reprintReceipt']);
    Route::post('/orders/{order}/reprint-receipt', [PosController::class, 'reprintReceipt']); // untuk kirim supervisor_pin

    Route::post('/order-items/{orderItemId}/void', [PosController::class, 'voidOrderItem']);
    Route::post('/open-drawer', [PosController::class, 'openDrawer']);
    Route::post('/petty-cash', [PosController::class, 'storePettyCash']);
    Route::get('/member-lookup', [PosController::class, 'lookupMember']);
});

// =========================================================================
// 2. PLATFORM KIOSK SELF-ORDERING (Publik - Layar Sentuh Mandiri)
// =========================================================================
Route::prefix('kiosk')->group(function () {
    Route::get('/bootstrap', [KioskController::class, 'bootstrap']);
    Route::get('/menu-catalog', [KioskController::class, 'menuCatalog']);
    Route::post('/orders', [KioskController::class, 'submitOrder']);
    Route::get('/orders/{orderNumber}/status', [KioskController::class, 'orderStatus']);
});
Route::get('/kiosk/orders/{orderNumber}/receipt', [KioskController::class, 'receipt'])
    ->middleware('throttle:60,1');

// =========================================================================
// 3. PLATFORM KITCHEN DISPLAY SYSTEM / KDS DAPUR (Monitor Dapur & Bar)
// =========================================================================
Route::post('/kds/login', [KdsController::class, 'login'])->middleware('throttle:10,1');

Route::middleware(['auth:sanctum', 'kds'])->prefix('kds')->group(function () {
    Route::get('/bootstrap', [KdsController::class, 'bootstrap']);
    Route::get('/orders', [KdsController::class, 'orders']);
    Route::patch('/order-items/{orderItem}/status', [KdsController::class, 'updateItemStatus']);
    Route::post('/orders/{order}/bump', [KdsController::class, 'bumpOrder']);
    Route::post('/order-items/{orderItem}/recall', [KdsController::class, 'recallItem']);
    Route::get('/orders/{order}/ticket', [KdsController::class, 'kitchenTicket']);
});

// =========================================================================
// 4. PLATFORM MONITOR ANTREAN / QUEUE DISPLAY (TV Area Tunggu & Counter)
// =========================================================================
Route::prefix('queue')->group(function () {
    Route::get('/bootstrap', [QueueDisplayController::class, 'bootstrap']);
    Route::get('/active', [QueueDisplayController::class, 'active']);
    Route::post('/orders/{order}/collected', [QueueDisplayController::class, 'markCollected']);
    Route::post('/orders/{order}/recall', [QueueDisplayController::class, 'recall']);
});

// =========================================================================
// 5. MIDTRANS PAYMENTS & E-RECEIPT
// =========================================================================
Route::post('/payments/midtrans/webhook', function (Request $request, OmnichannelPaymentService $paymentService) {
    try {
        $result = $paymentService->handleMidtransWebhook($request->all());
        return response()->json(['success' => true, 'data' => $result]);
    } catch (\RuntimeException $e) {
        return response()->json(['success' => false, 'message' => $e->getMessage()], 400);
    }
});

Route::post('/payments/midtrans/{orderNumber}/sync', function (string $orderNumber, OmnichannelPaymentService $paymentService) {
    try {
        $result = $paymentService->syncMidtransTransactionStatus($orderNumber);
        return response()->json(['success' => true, 'data' => $result]);
    } catch (\RuntimeException $e) {
        return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
    }
});

Route::post('/payments/midtrans/order/{orderNumber}', function (string $orderNumber, OmnichannelPaymentService $paymentService) {
    try {
        $result = $paymentService->resumeMidtransCheckout($orderNumber);
        return response()->json(['success' => true, 'data' => $result]);
    } catch (\RuntimeException $e) {
        return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
    }
});

Route::get('/payments/receipt/{orderNumber}', function (string $orderNumber, ReceiptService $receiptService) {
    $order = DB::table('orders')->where('order_number', $orderNumber)->first();
    if (!$order || $order->status !== 'PAID') {
        return response()->json([
            'success' => false,
            'message' => 'E-Receipt hanya tersedia untuk pesanan yang sudah lunas.',
        ], 404);
    }

    return response()->json([
        'success' => true,
        'data'    => $receiptService->buildCustomerReceipt((int) $order->id, '80mm'),
    ]);
});
