<?php

namespace App\Services;

use App\Exceptions\TableUnavailableException;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

class OmnichannelPaymentService
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    /**
     * =========================================================================
     * 1. PEMBAYARAN LANGSUNG DI POS KASIR (CASH & EDC)
     *    - CASH: hitung kembalian, langsung PAID, potong stok FEFO, jurnal Kas.
     *    - EDC (DEBIT_CARD / CREDIT_CARD / QRIS STATIS): simpan approval_code
     *      ke payments.reference_number, catat AR, potong stok FEFO, jurnal.
     *    - Dilindungi lockForUpdate() + pengecekan tabel payments (anti double-pay).
     * =========================================================================
     */
    public function processPosDirectPayment(int $orderId, array $params): array
    {
        $method = strtoupper(trim((string) ($params['payment_method'] ?? '')));
        $allowedMethods = ['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'];
        if (!in_array($method, $allowedMethods, true)) {
            throw new RuntimeException("Metode pembayaran {$method} tidak didukung.");
        }

        $isEdc = in_array($method, ['DEBIT_CARD', 'CREDIT_CARD'], true);
        $cleanRef = !empty($params['reference_number'])
            ? strip_tags(trim((string) $params['reference_number']))
            : '';

        if ($isEdc && $cleanRef === '') {
            throw new RuntimeException('Nomor approval / trace EDC wajib diisi untuk pembayaran kartu.');
        }

        $amountPaid = (float) ($params['amount_paid'] ?? 0);

        return DB::transaction(function () use ($orderId, $params, $method, $amountPaid, $cleanRef) {
            // 1. Kunci baris order agar request paralel kedua menunggu hingga transaksi pertama selesai
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();

            if (!$order) {
                throw new RuntimeException('Order tidak ditemukan.');
            }
            if ($order->status === 'PAID') {
                throw new RuntimeException('Transaksi sudah dibayar sebelumnya (Double Submit dicegah).');
            }
            if (in_array($order->status, ['CANCELLED', 'EXPIRED'], true)) {
                throw new RuntimeException('Order yang sudah dibatalkan atau kedaluwarsa tidak bisa dibayar.');
            }

            // 2. Double-guard pada tabel payments
            if (DB::table('payments')->where('order_id', $order->id)->exists()) {
                throw new RuntimeException('Pembayaran untuk order ini sudah tercatat.');
            }

            $userId = $params['user_id'] ?? $order->user_id;

            if (!empty($params['discount_id']) || !empty($params['membership_type_id'])) {
                $this->orderService->recalculateOrderTotals(
                    $order->id,
                    !empty($params['discount_id']) ? (int) $params['discount_id'] : null,
                    !empty($params['membership_type_id']) ? (int) $params['membership_type_id'] : null
                );
                $order = DB::table('orders')->where('id', $order->id)->first();
            }

            $grandTotal = (float) $order->grand_total;
            if ($grandTotal <= 0) {
                throw new RuntimeException('Grand total order tidak valid.');
            }
            if ($amountPaid < $grandTotal) {
                throw new RuntimeException('Nominal pembayaran kurang dari Grand Total.');
            }

            // Non-tunai (EDC / QRIS / Aggregator) wajib pas sesuai grand_total server
            $effectivePaid = $method === 'CASH' ? $amountPaid : $grandTotal;
            $changeGiven = $method === 'CASH' ? max(0, round($amountPaid - $grandTotal, 2)) : 0.0;
            $refNumber = $cleanRef !== '' ? $cleanRef : 'POS-' . $order->order_number;

            $this->finalizeOrderSettlement(
                order: $order,
                previousStatus: (string) $order->status,
                paymentMethod: $method,
                amountPaid: $effectivePaid,
                changeGiven: $changeGiven,
                referenceNumber: $refNumber,
                userId: $userId,
                channel: 'POS',
                releaseTable: true,
                isGateway: false
            );

            $this->forgetSnapCache($order->order_number);

            return [
                'order'            => $this->orderService->getOrderDetail($order->id),
                'payment_method'   => $method,
                'reference_number' => $refNumber,
                'grand_total'      => $grandTotal,
                'amount_paid'      => $effectivePaid,
                'change_amount'    => $changeGiven,
            ];
        });
    }

    /**
     * =========================================================================
     * 2. INISIASI PEMBAYARAN MIDTRANS SNAP (QR TABLE, KIOSK, & POS)
     *    - Mendukung idempotency_key (cegah dobel order di jaringan lambat).
     *    - Validasi kepemilikan meja (table_id) pada cabang terkait.
     *    - Membuat order PENDING (belum potong stok sebelum dibayar).
     *    - Menyimpan callbacks.finish ke 1 URL Return terpusat + expiry.
     * =========================================================================
     */
    public function initiateMidtransCheckout(array $params): array
    {
        $channel = strtoupper(trim((string) ($params['channel'] ?? 'QR_TABLE'))); // QR_TABLE | KIOSK | POS
        if (!in_array($channel, ['QR_TABLE', 'KIOSK', 'POS'], true)) {
            $channel = 'QR_TABLE';
        }

        $branchId = (int) $params['branch_id'];
        $orderType = (string) ($params['order_type'] ?? 'DINE_IN');
        $tableId = !empty($params['table_id']) ? (int) $params['table_id'] : null;
        $items = $params['items'] ?? [];
        $idempotencyKey = !empty($params['idempotency_key'])
            ? substr(trim((string) $params['idempotency_key']), 0, 100)
            : null;
        $holdMinutes = $this->pendingHoldMinutes();

        if ($orderType === 'DINE_IN' && !$tableId) {
            throw new RuntimeException('Order DINE_IN wajib memilih nomor meja.');
        }

        // Cek idempotency agar tap ganda / retry jaringan tidak membuat 2 order
        $idemCacheKey = $idempotencyKey
            ? $this->idempotencyCacheKey($branchId, $channel, $idempotencyKey)
            : null;

        if ($idemCacheKey && ($cached = Cache::get($idemCacheKey))) {
            $existingOrder = DB::table('orders')->where('id', $cached['order_id'] ?? 0)->first();
            if ($existingOrder && $existingOrder->status === 'PENDING') {
                return [
                    'order'        => $this->orderService->getOrderDetail((int) $existingOrder->id),
                    'queue_code'   => substr($existingOrder->order_number, -4),
                    'snap_token'   => $cached['snap_token'] ?? null,
                    'redirect_url' => $cached['redirect_url'] ?? null,
                    'client_key'   => config('services.midtrans.client_key'),
                ];
            }
        }

        $hasIdempotencyCol = Schema::hasColumn('orders', 'idempotency_key');
        if ($idempotencyKey && $hasIdempotencyCol) {
            $existingOrder = DB::table('orders')
                ->where('branch_id', $branchId)
                ->where('idempotency_key', $idempotencyKey)
                ->orderByDesc('id')
                ->first();

            if ($existingOrder && $existingOrder->status === 'PENDING') {
                $snapCached = Cache::get($this->snapCacheKey($existingOrder->order_number));
                return [
                    'order'        => $this->orderService->getOrderDetail((int) $existingOrder->id),
                    'queue_code'   => substr($existingOrder->order_number, -4),
                    'snap_token'   => $snapCached['token'] ?? null,
                    'redirect_url' => $snapCached['redirect_url'] ?? null,
                    'client_key'   => config('services.midtrans.client_key'),
                ];
            }
        }

        // Pastikan meja benar-benar milik cabang tersebut (mencegah manipulasi ID lintas cabang)
        if ($tableId) {
            $validTable = DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->where('tables.id', $tableId)
                ->where('floors.branch_id', $branchId)
                ->exists();

            if (!$validTable) {
                throw new RuntimeException('Nomor meja tidak terdaftar pada cabang ini.');
            }
        }

        $shift = DB::table('shifts')
            ->where('branch_id', $branchId)
            ->where('status', 'OPEN')
            ->orderByDesc('id')
            ->first();

        if (!$shift) {
            throw new RuntimeException('Terminal kasir cabang sedang tutup. Silakan hubungi staf kami.');
        }

        $userId = !empty($params['user_id'])
            ? (int) $params['user_id']
            : ($shift->user_id ?? DB::table('users')->value('id'));

        $cleanCustomerName = !empty($params['customer_name'])
            ? strip_tags(trim((string) $params['customer_name']))
            : '';

        $hasChannelCol = Schema::hasColumn('orders', 'channel');

        // 1. Buat Order PENDING + Validasi ketersediaan stok bahan baku dengan row lock
        $order = DB::transaction(function () use (
            $channel,
            $branchId,
            $shift,
            $tableId,
            $orderType,
            $items,
            $params,
            $userId,
            $cleanCustomerName,
            $idempotencyKey,
            $hasChannelCol,
            $hasIdempotencyCol
        ) {
            $this->orderService->validateItemsStockAvailability($branchId, $items);

            // Validasi ketersediaan meja secara atomik khusus untuk KIOSK DINE_IN
            if ($channel === 'KIOSK' && $orderType === 'DINE_IN' && $tableId) {
                $lockedTable = DB::table('tables')
                    ->join('floors', 'tables.floor_id', '=', 'floors.id')
                    ->where('tables.id', $tableId)
                    ->where('floors.branch_id', $branchId)
                    ->select('tables.id', 'tables.number', 'tables.status')
                    ->lockForUpdate()
                    ->first();

                if (!$lockedTable) {
                    throw new RuntimeException('Nomor meja tidak terdaftar pada cabang ini.');
                }

                if ($lockedTable->status !== 'AVAILABLE') {
                    throw new TableUnavailableException(
                        tableId: (int) $lockedTable->id,
                        tableNumber: (string) $lockedTable->number,
                        message: "Meja {$lockedTable->number} baru saja ditempati pelanggan lain. Silakan pilih meja lain — keranjang Anda tetap tersimpan."
                    );
                }
            }

            $now = Carbon::now();
            $prefix = match ($channel) {
                'KIOSK' => 'KSK',
                'POS'   => 'POS',
                default => 'QR',
            };
            $orderNumber = $prefix . '-' . $now->format('ymd') . '-' . strtoupper(Str::random(5));

            $orderInsert = [
                'branch_id'             => $branchId,
                'shift_id'              => $shift->id,
                'table_id'              => $orderType === 'DINE_IN' ? $tableId : null,
                'order_number'          => $orderNumber,
                'order_type'            => $orderType,
                'status'                => 'PENDING', // Menunggu settlement Midtrans
                'subtotal'              => 0,
                'discount_amount'       => 0,
                'service_charge_amount' => 0,
                'tax_amount'            => 0,
                'grand_total'           => 0,
                'user_id'               => $userId,
                'created_at'            => $now,
                'updated_at'            => $now,
            ];

            if ($hasChannelCol) {
                $orderInsert['channel'] = $channel;
            }
            if ($hasIdempotencyCol && $idempotencyKey) {
                $orderInsert['idempotency_key'] = $idempotencyKey;
            }

            $orderId = DB::table('orders')->insertGetId($orderInsert);

            $customerPrefix = $cleanCustomerName !== ''
                ? "[{$channel}: {$cleanCustomerName}] "
                : "[{$channel}] ";

            $this->orderService->insertOrderItemsRows(
                $orderId,
                $items,
                (string) ($params['sales_mode_code'] ?? $orderType),
                $customerPrefix
            );

            $this->orderService->recalculateOrderTotals(
                $orderId,
                !empty($params['discount_id']) ? (int) $params['discount_id'] : null,
                !empty($params['membership_type_id']) ? (int) $params['membership_type_id'] : null
            );

            return $this->orderService->getOrderDetail($orderId);
        });

        if ((float) $order->grand_total <= 0) {
            $this->handleMidtransFailure($order->order_number, 'invalid_total');
            throw new RuntimeException('Total tagihan order tidak valid untuk diproses ke payment gateway.');
        }

        // 2. Request Snap Token ke Midtrans (jika gagal/timeout, batalkan order PENDING agar tidak menggantung)
        try {
            $snapResponse = $this->requestMidtransSnapToken(
                $order,
                $cleanCustomerName !== '' ? $cleanCustomerName : null,
                $channel,
                $holdMinutes
            );
        } catch (Throwable $e) {
            $this->handleMidtransFailure($order->order_number, 'snap_error');
            if ($e instanceof RuntimeException) {
                throw $e;
            }
            throw new RuntimeException('Gagal terhubung ke Midtrans Snap: ' . $e->getMessage(), 0, $e);
        }

        // Simpan token sementara agar "Lanjutkan Pembayaran" bisa membuka ulang token yang sama
        $expiresAt = Carbon::now()->addMinutes($holdMinutes);
        Cache::put($this->snapCacheKey($order->order_number), [
            'token'        => $snapResponse['token'],
            'redirect_url' => $snapResponse['redirect_url'],
        ], $expiresAt);

        if ($idemCacheKey) {
            Cache::put($idemCacheKey, [
                'order_id'     => $order->id,
                'snap_token'   => $snapResponse['token'],
                'redirect_url' => $snapResponse['redirect_url'],
            ], $expiresAt);
        }

        return [
            'order'        => $order,
            'queue_code'   => substr($order->order_number, -4),
            'snap_token'   => $snapResponse['token'],
            'redirect_url' => $snapResponse['redirect_url'],
            'client_key'   => config('services.midtrans.client_key'),
        ];
    }

    /**
     * =========================================================================
     * 2B. LANJUTKAN PEMBAYARAN MIDTRANS (ORDER PENDING / OPEN BILL)
     *     Dipanggil oleh POST /api/payments/midtrans/order/{orderNumber}
     * =========================================================================
     */
    public function resumeMidtransCheckout(string $orderNumber): array
    {
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        if (!$order) {
            throw new RuntimeException('Order tidak ditemukan.');
        }

        if ($order->status === 'PAID') {
            return [
                'already_paid' => true,
                'status'       => 'PAID',
                'order'        => $this->orderService->getOrderDetail((int) $order->id),
                'client_key'   => config('services.midtrans.client_key'),
            ];
        }

        $resumableStatuses = ['PENDING', 'OPEN', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED'];
        if (!in_array($order->status, $resumableStatuses, true)) {
            throw new RuntimeException("Order berstatus {$order->status} dan tidak dapat dilanjutkan ke pembayaran online.");
        }

        $holdMinutes = $this->pendingHoldMinutes();

        // Untuk order PENDING, cek dulu status asli di Midtrans barangkali baru saja lunas
        if ($order->status === 'PENDING') {
            try {
                $sync = $this->syncMidtransTransactionStatus($orderNumber);
                if (($sync['status'] ?? '') === 'PAID') {
                    return [
                        'already_paid' => true,
                        'status'       => 'PAID',
                        'order'        => $sync['order'],
                        'client_key'   => config('services.midtrans.client_key'),
                    ];
                }
            } catch (Throwable) {
                // Abaikan gagal koneksi status check, lanjut cek token cache
            }

            $fresh = DB::table('orders')->where('id', $order->id)->first();
            if (!$fresh || $fresh->status !== 'PENDING') {
                throw new RuntimeException('Status pesanan telah berubah. Silakan muat ulang halaman.');
            }

            if (Carbon::parse($fresh->created_at)->addMinutes($holdMinutes)->isPast()) {
                $this->handleMidtransFailure($orderNumber, 'expire');
                throw new RuntimeException('Batas waktu pembayaran telah berakhir. Silakan buat pesanan baru.');
            }
            $order = $fresh;
        }

        // Gunakan kembali token Snap yang masih aktif (Midtrans melarang order_id duplikat)
        $cached = Cache::get($this->snapCacheKey($order->order_number));
        if (!empty($cached['token'])) {
            return [
                'already_paid' => false,
                'status'       => $order->status,
                'order'        => $this->orderService->getOrderDetail((int) $order->id),
                'snap_token'   => $cached['token'],
                'redirect_url' => $cached['redirect_url'] ?? null,
                'client_key'   => config('services.midtrans.client_key'),
            ];
        }

        if ((float) $order->grand_total <= 0) {
            throw new RuntimeException('Total tagihan order tidak valid.');
        }

        $channel = $this->resolveOrderChannel($order);
        $detail = $this->orderService->getOrderDetail((int) $order->id);

        try {
            $snapResponse = $this->requestMidtransSnapToken($detail, null, $channel, $holdMinutes);
        } catch (Throwable $e) {
            $msg = $e->getMessage();
            if (str_contains(strtolower($msg), 'already been taken') || str_contains(strtolower($msg), 'sudah digunakan')) {
                throw new RuntimeException(
                    'Sesi pembayaran sebelumnya untuk pesanan ini sudah aktif/berakhir di Midtrans. Silakan batalkan dan buat pesanan baru atau bayar di kasir.'
                );
            }
            throw $e instanceof RuntimeException
                ? $e
                : new RuntimeException('Gagal membuka ulang pembayaran Midtrans: ' . $msg, 0, $e);
        }

        Cache::put($this->snapCacheKey($order->order_number), [
            'token'        => $snapResponse['token'],
            'redirect_url' => $snapResponse['redirect_url'],
        ], Carbon::now()->addMinutes($holdMinutes));

        return [
            'already_paid' => false,
            'status'       => $order->status,
            'order'        => $detail,
            'snap_token'   => $snapResponse['token'],
            'redirect_url' => $snapResponse['redirect_url'],
            'client_key'   => config('services.midtrans.client_key'),
        ];
    }

    /**
     * =========================================================================
     * 3. WEBHOOK NOTIFICATION HANDLER MIDTRANS (SERVER-TO-SERVER)
     *    - Validasi SHA512 Signature Key dari Midtrans.
     *    - Validasi kecocokan gross_amount dengan grand_total database.
     *    - Idempotent & locked: webhook ganda tidak memotong stok 2x.
     * =========================================================================
     */
    public function handleMidtransWebhook(array $payload): array
    {
        return $this->applyMidtransStatus($payload, verifySignature: true);
    }

    /**
     * =========================================================================
     * 4. CEK STATUS TRANSAKSI LANGSUNG KE MIDTRANS API (FALLBACK / RETURN URL)
     *    Memverifikasi server-to-server via Basic Auth ke endpoint /status.
     * =========================================================================
     */
    public function syncMidtransTransactionStatus(string $orderNumber): array
    {
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        if (!$order) {
            throw new RuntimeException('Order tidak ditemukan.');
        }

        if (in_array($order->status, ['PAID', 'CANCELLED', 'EXPIRED'], true)) {
            return [
                'order'  => $this->orderService->getOrderDetail((int) $order->id),
                'status' => $order->status,
            ];
        }

        $serverKey = (string) config('services.midtrans.server_key');
        $apiUrl = rtrim((string) config('services.midtrans.api_url'), '/');

        if ($serverKey === '' || $apiUrl === '') {
            throw new RuntimeException('Konfigurasi Midtrans (server_key / api_url) belum lengkap.');
        }

        $response = Http::withBasicAuth($serverKey, '')
            ->acceptJson()
            ->timeout(15)
            ->get("{$apiUrl}/{$orderNumber}/status");

        if ($response->successful()) {
            $data = $response->json();
            if (!empty($data['transaction_status'])) {
                $this->applyMidtransStatus($data, verifySignature: false);
            }
        }

        $freshOrder = $this->orderService->getOrderDetail((int) $order->id);

        return [
            'order'  => $freshOrder,
            'status' => $freshOrder->status,
        ];
    }

    /**
     * Proses pembaruan status dari webhook publik maupun status API Midtrans.
     */
    private function applyMidtransStatus(array $payload, bool $verifySignature): array
    {
        $orderNumber = (string) ($payload['order_id'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $grossAmount = (string) ($payload['gross_amount'] ?? '');
        $signatureKey = (string) ($payload['signature_key'] ?? '');
        $transactionStatus = strtolower((string) ($payload['transaction_status'] ?? ''));
        $fraudStatus = strtolower((string) ($payload['fraud_status'] ?? 'accept'));
        $paymentType = (string) ($payload['payment_type'] ?? 'qris');
        $midtransTrxId = strip_tags(trim((string) ($payload['transaction_id'] ?? $orderNumber)));

        if ($orderNumber === '') {
            throw new RuntimeException('Payload notifikasi Midtrans tidak lengkap (order_id kosong).');
        }

        if ($verifySignature) {
            $serverKey = (string) config('services.midtrans.server_key');
            if ($serverKey === '') {
                throw new RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi di .env.');
            }
            if ($signatureKey === '') {
                throw new RuntimeException('Payload notifikasi Midtrans tidak lengkap (signature_key kosong).');
            }

            $expectedSignature = hash('sha512', $orderNumber . $statusCode . $grossAmount . $serverKey);
            if (!hash_equals($expectedSignature, $signatureKey)) {
                throw new RuntimeException('Signature Midtrans tidak valid.');
            }
        }

        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        if (!$order) {
            throw new RuntimeException("Order {$orderNumber} tidak ditemukan.");
        }

        // Idempotency guard: abaikan jika order sudah final
        if (in_array($order->status, ['PAID', 'CANCELLED', 'EXPIRED'], true)) {
            return [
                'order_number' => $order->order_number,
                'status'       => $order->status,
                'message'      => 'Notifikasi sudah diproses sebelumnya.',
            ];
        }

        $isSettled = ($transactionStatus === 'capture' && $fraudStatus === 'accept')
            || $transactionStatus === 'settlement';

        $isFailed = in_array($transactionStatus, ['deny', 'cancel', 'expire', 'failure'], true);

        if ($isSettled) {
            $settledStatus = DB::transaction(function () use ($order, $grossAmount, $paymentType, $midtransTrxId) {
                $lockedOrder = DB::table('orders')->where('id', $order->id)->lockForUpdate()->first();
                if (!$lockedOrder || in_array($lockedOrder->status, ['PAID', 'CANCELLED', 'EXPIRED'], true)) {
                    return $lockedOrder->status ?? 'CANCELLED';
                }

                if (DB::table('payments')->where('order_id', $lockedOrder->id)->exists()) {
                    return 'PAID';
                }

                if (!is_numeric($grossAmount) || abs((float) $grossAmount - (float) $lockedOrder->grand_total) > 1.0) {
                    throw new RuntimeException('Nominal gross_amount Midtrans tidak sesuai dengan tagihan order.');
                }

                $previousStatus = (string) $lockedOrder->status;
                $mappedMethod = $this->mapMidtransPaymentTypeToEnum($paymentType);
                $channel = $this->resolveOrderChannel($lockedOrder);

                if ($lockedOrder->order_type === 'DINE_IN' && !empty($lockedOrder->table_id)) {
                    DB::table('tables')->where('id', $lockedOrder->table_id)->update([
                        'status'     => 'OCCUPIED',
                        'updated_at' => Carbon::now(),
                    ]);
                }

                $this->finalizeOrderSettlement(
                    order: $lockedOrder,
                    previousStatus: $previousStatus,
                    paymentMethod: $mappedMethod,
                    amountPaid: (float) $lockedOrder->grand_total,
                    changeGiven: 0.0,
                    referenceNumber: $midtransTrxId,
                    userId: $lockedOrder->user_id,
                    channel: $channel,
                    releaseTable: false, // Meja baru ditempati pelanggan untuk makan
                    isGateway: true
                );

                return 'PAID';
            });

            $this->forgetSnapCache($order->order_number);

            return [
                'order_number' => $order->order_number,
                'status'       => $settledStatus,
                'message'      => $settledStatus === 'PAID'
                    ? 'Pembayaran Midtrans terkonfirmasi, order masuk KDS & stok FEFO terpotong.'
                    : "Order berada pada status {$settledStatus} dan tidak diubah.",
            ];
        }

        if ($isFailed) {
            $result = $this->handleMidtransFailure($order->order_number, $transactionStatus);

            return [
                'order_number' => $order->order_number,
                'status'       => $result['status'] ?? $order->status,
                'message'      => "Transaksi Midtrans dibatalkan/kedaluwarsa ({$transactionStatus}).",
            ];
        }

        return [
            'order_number' => $order->order_number,
            'status'       => $order->status,
            'message'      => "Status Midtrans diterima: {$transactionStatus}.",
        ];
    }

    /**
     * =========================================================================
     * 5. INTI SETTLEMENT TERPUSAT (POS CASH, POS EDC, MIDTRANS QR/KIOSK/POS)
     *    - Update status orders -> PAID
     *    - Insert ke payments (amount_paid, change_given, reference_number, paid_at)
     *    - Potong stok bahan baku FEFO (OmnichannelOrderService::deductInventoryFefoForOrder)
     *    - Catat Piutang AR untuk non-tunai (EDC & Midtrans)
     *    - Auto-Jurnal Akuntansi
     * =========================================================================
     */
    private function finalizeOrderSettlement(
        object $order,
        string $previousStatus,
        string $paymentMethod,
        float $amountPaid,
        float $changeGiven,
        string $referenceNumber,
        ?int $userId,
        string $channel,
        bool $releaseTable,
        bool $isGateway = false
    ): void {
        $now = Carbon::now();
        $grandTotal = (float) $order->grand_total;

        // 1. Update status Order menjadi PAID + catat paid_at
        DB::table('orders')->where('id', $order->id)->update([
            'status'     => 'PAID',
            'paid_at'    => $now,
            'updated_at' => $now,
        ]);

        // Pastikan item soft-void tidak ikut diubah status dapurnya
        if ($channel === 'POS' && $releaseTable) {
            // Untuk POS pay-first (langsung bayar), item PENDING tetap dibiarkan agar muncul di KDS;
            // hanya item yang sudah diproses (COOKING/READY/SERVED) yang ditandai SERVED.
            DB::table('order_items')
                ->where('order_id', $order->id)
                ->where('is_voided', false)
                ->where('kitchen_status', '!=', 'VOID')
                ->whereIn('kitchen_status', ['COOKING', 'READY', 'SERVED'])
                ->update([
                    'kitchen_status' => 'SERVED',
                    'updated_at'     => $now,
                ]);
        } elseif ($previousStatus === 'PENDING') {
            // Order pay-first (QR_TABLE, KIOSK, atau POS Midtrans baru): pastikan siap masak di KDS
            DB::table('order_items')
                ->where('order_id', $order->id)
                ->where('is_voided', false)
                ->where('kitchen_status', '!=', 'VOID')
                ->update([
                    'kitchen_status' => 'PENDING',
                    'updated_at'     => $now,
                ]);
        }

        if ($releaseTable && !empty($order->table_id)) {
            DB::table('tables')->where('id', $order->table_id)->update([
                'status'     => 'CLEANING',
                'updated_at' => $now,
            ]);
        }

        // 2. Insert ke tabel payments (sesuai enum & kolom migration)
        DB::table('payments')->insert([
            'order_id'         => $order->id,
            'payment_method'   => $paymentMethod,
            'amount_paid'      => $amountPaid,
            'change_given'     => $changeGiven,
            'reference_number' => $referenceNumber,
            'paid_at'          => $now->format('Y-m-d H:i:s'),
            'created_at'       => $now,
            'updated_at'       => $now,
        ]);

        // 3. Potong Stok Bahan Baku FEFO & catat stock_movements
        $totalHppCost = $this->orderService->deductInventoryFefoForOrder($order, $userId);

        // 4. Catat Piutang (accounts_receivables) untuk EDC, Midtrans, & Aggregator
        $nonCashMethods = ['DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'];
        if (in_array($paymentMethod, $nonCashMethods, true)) {
            $partnerLabel = $isGateway
                ? match ($channel) {
                    'QR_TABLE' => "MIDTRANS {$paymentMethod} (QR TABLE)",
                    'KIOSK'    => "MIDTRANS {$paymentMethod} (KIOSK)",
                    'POS'      => "MIDTRANS {$paymentMethod} (POS)",
                    default    => "MIDTRANS {$paymentMethod}",
                }
                : ($channel === 'POS' ? "EDC {$paymentMethod}" : $paymentMethod);

            DB::table('accounts_receivables')->insert([
                'branch_id'       => $order->branch_id,
                'partner_name'    => $partnerLabel,
                'total_amount'    => $grandTotal,
                'received_amount' => 0,
                'due_date'        => $now->copy()->addDays(1)->format('Y-m-d'),
                'status'          => 'UNPAID',
                'created_at'      => $now,
                'updated_at'      => $now,
            ]);
        }

        // 5. Auto-Jurnal Akuntansi
        $this->recordPaymentJournal($order, $paymentMethod, $totalHppCost, $userId, $channel);
    }

    /**
     * Request Snap Token ke Midtrans Snap API
     * - Mengarahkan semua redirect (finish) ke 1 URL Return terpusat
     * - Menyamakan masa kedaluwarsa Snap dengan pending_stock_hold_minutes
     */
    private function requestMidtransSnapToken(
        object $order,
        ?string $customerName,
        string $channel,
        int $holdMinutes
    ): array {
        $serverKey = (string) config('services.midtrans.server_key');
        $snapUrl = (string) config('services.midtrans.snap_url');

        if ($serverKey === '') {
            throw new RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi di .env.');
        }
        if ($snapUrl === '') {
            throw new RuntimeException('MIDTRANS_SNAP_URL belum dikonfigurasi di config/services.php.');
        }

        $grossAmount = (int) round((float) $order->grand_total);
        $safeCustomerName = $customerName ? strip_tags(trim($customerName)) : "Pelanggan {$channel}";

        $payload = [
            'transaction_details' => [
                'order_id'     => $order->order_number,
                'gross_amount' => $grossAmount,
            ],
            'customer_details' => [
                'first_name' => $safeCustomerName,
            ],
            'callbacks' => [
                'finish' => route('payments.midtrans.return'),
            ],
            'expiry' => [
                'unit'     => 'minute',
                'duration' => max(1, $holdMinutes),
            ],
            'custom_field1' => $channel,
            'custom_field2' => "BRANCH-{$order->branch_id}",
        ];

        $response = Http::withBasicAuth($serverKey, '')
            ->acceptJson()
            ->timeout(15)
            ->post($snapUrl, $payload);

        if (!$response->successful()) {
            $errorMsg = $response->json('error_messages.0') ?? 'Gagal terhubung ke Midtrans Snap.';
            throw new RuntimeException("Midtrans Error: {$errorMsg}");
        }

        $token = (string) $response->json('token', '');
        if ($token === '') {
            throw new RuntimeException('Midtrans tidak mengembalikan Snap Token.');
        }

        return [
            'token'        => $token,
            'redirect_url' => $response->json('redirect_url'),
        ];
    }

    /**
     * Petakan payment_type dari webhook Midtrans ke enum kolom `payments.payment_method`
     */
    private function mapMidtransPaymentTypeToEnum(string $midtransPaymentType): string
    {
        return match (strtolower($midtransPaymentType)) {
            'credit_card'                                                   => 'CREDIT_CARD',
            'bank_transfer', 'echannel', 'permata', 'bca_klikbca', 'cstore' => 'DEBIT_CARD',
            default                                                         => 'QRIS', // qris, gopay, shopeepay, dana, ovo
        };
    }

    private function recordPaymentJournal(
        object $order,
        string $paymentMethod,
        float $totalHppCost,
        ?int $userId,
        string $channel
    ): void {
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
            'journal_number'   => 'JRN-' . $order->order_number,
            'transaction_date' => $now->format('Y-m-d'),
            'description'      => "Penjualan {$channel} {$order->order_number} ({$paymentMethod})",
            'reference_type'   => 'orders',
            'reference_id'     => $order->id,
            'created_by'       => $userId,
            'created_at'       => $now,
            'updated_at'       => $now,
        ]);

        $entries = [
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
        ];

        if ($totalHppCost > 0) {
            $cogsCoaId = DB::table('chart_of_accounts')->where('code', '5101')->value('id');
            $inventoryCoaId = DB::table('chart_of_accounts')->where('code', '1301')->value('id');

            if ($cogsCoaId && $inventoryCoaId) {
                $entries[] = [
                    'journal_id'          => $journalId,
                    'chart_of_account_id' => $cogsCoaId,
                    'debit'               => $totalHppCost,
                    'credit'              => 0,
                    'created_at'          => $now,
                    'updated_at'          => $now,
                ];
                $entries[] = [
                    'journal_id'          => $journalId,
                    'chart_of_account_id' => $inventoryCoaId,
                    'debit'               => 0,
                    'credit'              => $totalHppCost,
                    'created_at'          => $now,
                    'updated_at'          => $now,
                ];
            }
        }

        DB::table('journal_entries')->insert($entries);
    }

    /**
     * Tangani webhook/sync/cancel saat pembayaran gagal, dibatalkan, atau kedaluwarsa.
     * - Tidak menyentuh stok (stok memang baru dipotong saat PAID).
     * - Mengubah status order PENDING menjadi CANCELLED & item menjadi VOID.
     * - Melepas meja ke AVAILABLE hanya jika meja berstatus OCCUPIED dan tidak
     *   memiliki order aktif / PENDING belum kedaluwarsa / PAID 15 menit terakhir.
     */
    public function handleMidtransFailure(string $orderNumber, string $midtransStatus, ?string $rawPayload = null): array
    {
        $now = now();
        $pendingCutoff = Carbon::now()->subMinutes($this->pendingHoldMinutes());

        $result = DB::transaction(function () use ($orderNumber, $midtransStatus, $now, $pendingCutoff) {
            $order = DB::table('orders')
                ->where('order_number', $orderNumber)
                ->lockForUpdate()
                ->first();

            if (!$order) {
                return ['handled' => false, 'reason' => 'Order tidak ditemukan.'];
            }

            // Idempotent: jika sudah PAID atau sudah pernah dibatalkan, jangan timpa
            if (in_array($order->status, ['PAID', 'CANCELLED', 'EXPIRED'], true)) {
                return [
                    'handled' => true,
                    'status'  => $order->status,
                    'skipped' => true,
                ];
            }

            // Hanya order PENDING yang boleh otomatis dibatalkan oleh webhook expire/cancel/deny
            if ($order->status !== 'PENDING') {
                return [
                    'handled' => false,
                    'reason'  => "Order berada pada status {$order->status}, tidak diubah otomatis.",
                ];
            }

            $targetStatus = 'CANCELLED';

            DB::table('orders')
                ->where('id', $order->id)
                ->update([
                    'status'     => $targetStatus,
                    'updated_at' => $now,
                ]);

            // Tandai seluruh item sebagai VOID agar bersih dari KDS & laporan penjualan
            DB::table('order_items')
                ->where('order_id', $order->id)
                ->where('kitchen_status', '!=', 'VOID')
                ->update([
                    'kitchen_status' => 'VOID',
                    'updated_at'     => $now,
                ]);

            // Guard hasColumn agar tidak error Unknown column 'status' pada skema payments tanpa kolom status
            if (Schema::hasTable('payments') && Schema::hasColumn('payments', 'status')) {
                DB::table('payments')
                    ->where('order_id', $order->id)
                    ->whereIn('status', ['PENDING', 'UNPAID'])
                    ->update([
                        'status'     => strtoupper($midtransStatus), // EXPIRE / CANCEL / DENY
                        'updated_at' => $now,
                    ]);
            }

            // Lepas kunci meja hanya jika status saat ini OCCUPIED & tidak ada order lain yang masih aktif
            if (!empty($order->table_id)) {
                $hasOtherActiveOrder = DB::table('orders')
                    ->where('table_id', $order->table_id)
                    ->where('id', '!=', $order->id)
                    ->where(function ($q) use ($pendingCutoff, $now) {
                        $q->whereIn('status', ['OPEN', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'PARTIAL_PAID'])
                            ->orWhere(function ($qPending) use ($pendingCutoff) {
                                $qPending->where('status', 'PENDING')
                                    ->where('created_at', '>=', $pendingCutoff);
                            })
                            ->orWhere(function ($qPaid) use ($now) {
                                $qPaid->where('status', 'PAID')
                                    ->where('updated_at', '>=', $now->copy()->subMinutes(15));
                            });
                    })
                    ->exists();

                if (!$hasOtherActiveOrder) {
                    DB::table('tables')
                        ->where('id', $order->table_id)
                        ->where('status', 'OCCUPIED')
                        ->update([
                            'status'     => 'AVAILABLE',
                            'updated_at' => $now,
                        ]);
                }
            }

            return [
                'handled'         => true,
                'order_number'    => $order->order_number,
                'status'          => $targetStatus,
                'midtrans_status' => $midtransStatus,
            ];
        });

        $this->forgetSnapCache($orderNumber);

        return $result;
    }

    // =========================================================================
    // INTERNAL HELPERS
    // =========================================================================
    private function resolveOrderChannel(object $order): string
    {
        $channel = strtoupper(trim((string) ($order->channel ?? '')));
        if ($channel !== '') {
            return $channel;
        }

        $orderNumber = (string) ($order->order_number ?? '');
        return match (true) {
            str_starts_with($orderNumber, 'KSK-') => 'KIOSK',
            str_starts_with($orderNumber, 'QR-')  => 'QR_TABLE',
            default                               => 'POS',
        };
    }

    private function pendingHoldMinutes(): int
    {
        return max(1, (int) config('pos.pending_stock_hold_minutes', 15));
    }

    private function snapCacheKey(string $orderNumber): string
    {
        return "midtrans_snap:{$orderNumber}";
    }

    private function idempotencyCacheKey(int $branchId, string $channel, string $key): string
    {
        return "midtrans_idem:{$branchId}:{$channel}:" . hash('sha256', $key);
    }

    private function forgetSnapCache(string $orderNumber): void
    {
        Cache::forget($this->snapCacheKey($orderNumber));
    }
}