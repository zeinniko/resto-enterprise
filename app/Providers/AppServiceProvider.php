<?php

namespace App\Providers;

use Illuminate\Support\Facades\Vite;
use Illuminate\Support\ServiceProvider;
use Illuminate\Database\Eloquent\Relations\Relation;
class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Vite::prefetch(concurrency: 3);
        Relation::morphMap([
            'goods_receipts'    => \App\Models\GoodsReceipt::class,
            'purchase_orders'   => \App\Models\PurchaseOrder::class,
            'transfer_orders'   => \App\Models\TransferOrder::class,
            'production_orders' => \App\Models\ProductionOrder::class,
            'waste_logs'        => \App\Models\WasteLog::class,
            'stock_counts'      => \App\Models\StockCount::class,
            'orders'            => \App\Models\Order::class,
            'accounts_payable'  => \App\Models\AccountsPayable::class,
            'accounts_receivable' => \App\Models\AccountsReceivable::class,
            'payroll'           => \App\Models\Payroll::class,
        ]);
    }
}
