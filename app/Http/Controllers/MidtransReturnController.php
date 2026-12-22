<?php

namespace App\Http\Controllers;

use App\Services\OmnichannelPaymentService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class MidtransReturnController extends Controller
{
    public function __invoke(
        Request $request,
        OmnichannelPaymentService $paymentService
    ): RedirectResponse {
        $orderNumber = trim((string) $request->query('order_id', ''));
        $statusCode  = (string) $request->query('status_code', '');
        $txStatus    = strtolower(trim((string) $request->query('transaction_status', '')));

        if ($orderNumber === '') {
            return redirect()->route('qr-order.index');
        }

        $order = DB::table('orders')
            ->where('order_number', $orderNumber)
            ->first();

        if (!$order) {
            return redirect()->route('qr-order.index', [
                'order_id'           => $orderNumber,
                'payment_not_found'  => 1,
            ]);
        }

        // Jangan percaya query string transaction_status mentah-mentah.
        // Verifikasi langsung ke Midtrans jika webhook belum masuk / status masih PENDING.
        $effectiveStatus = strtoupper((string) $order->status);
        if ($effectiveStatus === 'PENDING') {
            try {
                $syncResult = $paymentService->syncMidtransTransactionStatus($orderNumber);
                if (!empty($syncResult['status'])) {
                    $effectiveStatus = strtoupper((string) $syncResult['status']);
                }
            } catch (Throwable $e) {
                Log::warning('Midtrans return sync failed', [
                    'order_number' => $orderNumber,
                    'error'        => $e->getMessage(),
                ]);
            }
        }

        $queryParams = array_filter([
            'order_id'           => $orderNumber,
            'status_code'        => $statusCode !== '' ? $statusCode : null,
            'transaction_status' => $txStatus !== '' ? $txStatus : null,
            'payment_status'     => $effectiveStatus,
        ], fn ($v) => $v !== null);

        $channel = strtoupper((string) ($order->channel ?? ''));

        // Fallback baca prefix order_number jika kolom channel kosong
        if ($channel === '') {
            $channel = match (true) {
                str_starts_with($orderNumber, 'QR-')  => 'QR_TABLE',
                str_starts_with($orderNumber, 'KSK-') => 'KIOSK',
                default                               => 'POS',
            };
        }

        return match ($channel) {
            'QR_TABLE' => $this->redirectToQrTable($order, $queryParams),
            'KIOSK'    => redirect()->route('platforms.kiosk-order', [
                'branch_id' => $order->branch_id,
                ...$queryParams,
            ]),
            'POS'      => redirect()->route('platforms.pos-app', $queryParams),
            default    => $this->redirectToQrTable($order, $queryParams),
        };
    }

    private function redirectToQrTable(object $order, array $queryParams): RedirectResponse
    {
        if (!empty($order->table_id)) {
            $table = DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->where('tables.id', $order->table_id)
                ->select('tables.id', 'tables.barcode_code', 'floors.branch_id')
                ->first();

            if ($table) {
                $identifier = !empty($table->barcode_code)
                    ? $table->barcode_code
                    : (string) $table->id;

                return redirect()->route('qr-order.barcode', [
                    'tableIdentifier' => $identifier,
                    ...$queryParams,
                ]);
            }
        }

        return redirect()->route('qr-order.index', $queryParams);
    }
}