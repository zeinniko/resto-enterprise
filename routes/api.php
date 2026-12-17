<?php

use App\Http\Controllers\Api\KdsController;
use App\Http\Controllers\Api\KioskController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\QueueDisplayController;
use App\Services\OmnichannelPaymentService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Services\ReceiptService;
use Illuminate\Support\Facades\DB;
use App\Http\Controllers\Api\QrOrderController;

Route::prefix('qr-order')->middleware('throttle:40,1')->group(function () {
    Route::get('/table/{tableIdentifier}/active-order', [QrOrderController::class, 'activeOrder']);
    Route::post('/submit', [QrOrderController::class, 'submitOrder']);
    Route::post('/submit-open-bill', [QrOrderController::class, 'submitOpenBillOrder']);
    Route::get('/orders/{orderNumber}/receipt', [QrOrderController::class, 'receipt']);
    Route::post('/tables/{tableIdentifier}/status', [QrOrderController::class, 'updateTableStatus'])
        ->middleware('auth');
});

// =========================================================================
// 1. PLATFORM KASIR POS (Terproteksi Session Web / Sanctum Token)
// =========================================================================
Route::prefix('pos')->group(function () {
    // Autentikasi cepat POS (PIN 6 digit)
    Route::post('/auth/pin-login', [PosController::class, 'pinLogin']);

    Route::middleware(['web', 'auth:web,sanctum'])->group(function () {
        // Tahap 1: Bootstrap & Katalog Menu
        Route::get('/bootstrap', [PosController::class, 'bootstrap']);
        Route::get('/menu-catalog', [PosController::class, 'menuCatalog']);

        // Tahap 1: Shift Kasir
        Route::get('/shifts/current', [PosController::class, 'currentShift']);
        Route::post('/shifts/open', [PosController::class, 'openShift']);
        Route::post('/shifts/{shift}/close', [PosController::class, 'closeShift']);
        Route::get('/shifts/{shift}/summary', [PosController::class, 'shiftSummary']);

        // Tahap 2: Manajemen Lantai & Meja
        Route::get('/tables', [PosController::class, 'tables']);
        Route::patch('/tables/{table}/status', [PosController::class, 'updateTableStatus']);
        Route::post('/tables/{table}/transfer', [PosController::class, 'transferTable']);

        // Tahap 1 & 2: Order, Add-on Item, Void & Cancel
        Route::get('/orders', [PosController::class, 'orders']);
        Route::get('/orders/{order}', [PosController::class, 'showOrder']);
        Route::post('/orders', [PosController::class, 'storeOrder']);
        Route::post('/orders/{order}/items', [PosController::class, 'addOrderItems']);
        Route::patch('/order-items/{orderItem}/void', [PosController::class, 'voidOrderItem']);
        Route::post('/orders/{order}/cancel', [PosController::class, 'cancelOrder']);

        // Tahap 2: Kitchen Display System (KDS) & Struk
        Route::get('/kds/items', [PosController::class, 'kdsItems']);
        Route::patch('/order-items/{orderItem}/kitchen-status', [PosController::class, 'updateKitchenStatus']);
        Route::get('/orders/{order}/receipt-data', [PosController::class, 'receiptData']);

        // Tahap 1 & 3: Pembayaran, Pemotongan Stok FEFO, Piutang Aggregator & Auto-Journal
        Route::post('/orders/{order}/pay', [PosController::class, 'payOrder']);

        // Tahap 3: Petty Cash Kasir & Lookup Member
        Route::post('/petty-cash', [PosController::class, 'storePettyCash']);
        Route::get('/members/lookup', [PosController::class, 'lookupMember']);
    });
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
Route::prefix('kds')->group(function () {
    Route::get('/bootstrap', [KdsController::class, 'bootstrap']);
    Route::get('/orders', [KdsController::class, 'orders']);
    Route::patch('/order-items/{orderItem}/status', [KdsController::class, 'updateItemStatus']);
    Route::post('/orders/{order}/bump', [KdsController::class, 'bumpOrder']);
    Route::post('/order-items/{orderItem}/recall', [KdsController::class, 'recallItem']);
    Route::get('/orders/{order}/ticket', [KdsController::class, 'kitchenTicket']);

});
Route::get('/pos/orders/{order}/reprint-receipt', [PosController::class, 'reprintReceipt']);

// =========================================================================
// 4. PLATFORM MONITOR ANTREAN / QUEUE DISPLAY (TV Area Tunggu & Counter)
// =========================================================================
Route::prefix('queue')->group(function () {
    Route::get('/bootstrap', [QueueDisplayController::class, 'bootstrap']);
    Route::get('/active', [QueueDisplayController::class, 'active']);
    Route::post('/orders/{order}/collected', [QueueDisplayController::class, 'markCollected']);
    Route::post('/orders/{order}/recall', [QueueDisplayController::class, 'recall']);
});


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
