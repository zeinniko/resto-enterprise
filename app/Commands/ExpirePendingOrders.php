<?php

namespace App\Console\Commands;

use App\Services\OmnichannelPaymentService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ExpirePendingOrders extends Command
{
    protected $signature = 'orders:expire-pending {--minutes=30 : Batas menit order PENDING sebelum otomatis kadaluarsa}';
    protected $description = 'Membatalkan order Midtrans yang menggantung PENDING melewati batas waktu';

    public function handle(OmnichannelPaymentService $paymentService): int
    {
        $minutes = (int) $this->option('minutes');
        $cutoff  = now()->subMinutes($minutes);

        $staleOrders = DB::table('orders')
            ->where('status', 'PENDING')
            ->where('created_at', '<=', $cutoff)
            ->pluck('order_number');

        if ($staleOrders->isEmpty()) {
            $this->info('Tidak ada order PENDING yang kadaluarsa.');
            return self::SUCCESS;
        }

        $count = 0;
        foreach ($staleOrders as $orderNumber) {
            $result = $paymentService->handleMidtransFailure($orderNumber, 'expire');
            if (!empty($result['handled']) && empty($result['skipped'])) {
                $count++;
            }
        }

        $this->info("Berhasil membatalkan {$count} order PENDING yang kadaluarsa.");
        return self::SUCCESS;
    }
}