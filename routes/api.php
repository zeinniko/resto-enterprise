<?php

use App\Http\Controllers\Api\PosController;
use Illuminate\Support\Facades\Route;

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