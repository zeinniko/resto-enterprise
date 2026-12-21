<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;
use App\Exceptions\TableUnavailableException;
use Illuminate\Support\Facades\Schema;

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
            if ($order->status === 'CANCELLED') {
                throw new RuntimeException('Order yang sudah dibatalkan tidak bisa dibayar.');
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
                paymentMethod: $method,
                amountPaid: $effectivePaid,
                changeGiven: $changeGiven,
                referenceNumber: $refNumber,
                userId: $userId,
                channel: 'POS',
                releaseTable: true
            );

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
     * 2. INISIASI PEMBAYARAN MIDTRANS SNAP (QR TABLE & KIOSK)
     *    - Validasi kepemilikan meja (table_id) pada cabang terkait.
     *    - Membuat order berstatus PENDING (belum potong stok sebelum dibayar).
     *    - Menghitung seluruh harga murni di server (anti price-tampering).
     *    - Meminta Snap Token & Redirect URL dari Midtrans API.
     * =========================================================================
     */
    public function initiateMidtransCheckout(array $params): array
    {
        $channel = strtoupper(trim((string) ($params['channel'] ?? 'QR_TABLE'))); // QR_TABLE | KIOSK
        $branchId = (int) $params['branch_id'];
        $orderType = (string) ($params['order_type'] ?? 'DINE_IN');
        $tableId = !empty($params['table_id']) ? (int) $params['table_id'] : null;
        $items = $params['items'] ?? [];

        if ($orderType === 'DINE_IN' && !$tableId) {
            throw new RuntimeException('Order DINE_IN wajib memilih nomor meja.');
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

        $userId = $shift->user_id ?? DB::table('users')->value('id');
        $cleanCustomerName = !empty($params['customer_name'])
            ? strip_tags(trim((string) $params['customer_name']))
            : '';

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
            $cleanCustomerName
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
            $prefix = $channel === 'KIOSK' ? 'KSK' : 'QR';
            $orderNumber = $prefix . '-' . $now->format('ymd') . '-' . strtoupper(Str::random(5));

            $orderId = DB::table('orders')->insertGetId([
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
            ]);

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
            throw new RuntimeException('Total tagihan order tidak valid untuk diproses ke payment gateway.');
        }

        // 2. Request Snap Token ke Midtrans (jika gagal, batalkan order PENDING agar tidak menggantung)
        try {
            $snapResponse = $this->requestMidtransSnapToken(
                $order,
                $cleanCustomerName !== '' ? $cleanCustomerName : null,
                $channel
            );
        } catch (RuntimeException $e) {
            $this->handleMidtransFailure($order->order_number, 'snap_error');
            throw $e;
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
     * 3. WEBHOOK NOTIFICATION HANDLER MIDTRANS (SERVER-TO-SERVER)
     *    - Validasi SHA512 Signature Key dari Midtrans.
     *    - Validasi kecocokan gross_amount dengan grand_total database.
     *    - Idempotent & locked: webhook ganda tidak memotong stok 2x.
     * =========================================================================
     */
    public function handleMidtransWebhook(array $payload): array
    {
        $orderNumber = (string) ($payload['order_id'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $grossAmount = (string) ($payload['gross_amount'] ?? '');
        $signatureKey = (string) ($payload['signature_key'] ?? '');
        $transactionStatus = (string) ($payload['transaction_status'] ?? '');
        $fraudStatus = (string) ($payload['fraud_status'] ?? 'accept');
        $paymentType = (string) ($payload['payment_type'] ?? 'qris');
        $midtransTrxId = strip_tags(trim((string) ($payload['transaction_id'] ?? $orderNumber)));

        if ($orderNumber === '' || $signatureKey === '') {
            throw new RuntimeException('Payload notifikasi Midtrans tidak lengkap.');
        }

        // Verifikasi keaslian signature SHA-512 Midtrans
        $serverKey = (string) config('services.midtrans.server_key');
        $expectedSignature = hash('sha512', $orderNumber . $statusCode . $grossAmount . $serverKey);

        if (!hash_equals($expectedSignature, $signatureKey)) {
            throw new RuntimeException('Signature Midtrans tidak valid.');
        }

        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        if (!$order) {
            throw new RuntimeException("Order {$orderNumber} tidak ditemukan.");
        }

        // Idempotency guard: abaikan jika order sudah PAID atau CANCELLED
        if (in_array($order->status, ['PAID', 'CANCELLED'], true)) {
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
            DB::transaction(function () use ($order, $grossAmount, $paymentType, $midtransTrxId) {
                $lockedOrder = DB::table('orders')->where('id', $order->id)->lockForUpdate()->first();
                if (!$lockedOrder || $lockedOrder->status === 'PAID') {
                    return;
                }

                if (DB::table('payments')->where('order_id', $lockedOrder->id)->exists()) {
                    return;
                }

                // Pastikan nominal yang dibayar di Midtrans sama persis dengan grand_total order
                if (abs((float) $grossAmount - (float) $lockedOrder->grand_total) > 1.0) {
                    throw new RuntimeException('Nominal gross_amount Midtrans tidak sesuai dengan tagihan order.');
                }

                $mappedMethod = $this->mapMidtransPaymentTypeToEnum($paymentType);
                $channel = str_starts_with($lockedOrder->order_number, 'KSK-') ? 'KIOSK' : 'QR_TABLE';

                if ($lockedOrder->order_type === 'DINE_IN' && !empty($lockedOrder->table_id)) {
                    DB::table('tables')->where('id', $lockedOrder->table_id)->update([
                        'status'     => 'OCCUPIED',
                        'updated_at' => Carbon::now(),
                    ]);
                }

                $this->finalizeOrderSettlement(
                    order: $lockedOrder,
                    paymentMethod: $mappedMethod,
                    amountPaid: (float) $lockedOrder->grand_total,
                    changeGiven: 0.0,
                    referenceNumber: $midtransTrxId,
                    userId: $lockedOrder->user_id,
                    channel: $channel,
                    releaseTable: false // Meja baru ditempati pelanggan untuk makan
                );
            });

            return [
                'order_number' => $order->order_number,
                'status'       => 'PAID',
                'message'      => 'Pembayaran Midtrans terkonfirmasi, order masuk KDS & stok FEFO terpotong.',
            ];
        }

        if ($isFailed) {
            $result = $this->handleMidtransFailure($order->order_number, $transactionStatus);
        
            return [
                'order_number' => $order->order_number,
                'status'       => $result['status'] ?? 'CANCELLED',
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
     * 4. CEK STATUS TRANSAKSI LANGSUNG KE MIDTRANS API (FALLBACK POLLING KIOSK/QR)
     *    Berguna saat testing di localhost atau tombol "Cek Status Bayar".
     * =========================================================================
     */
    public function syncMidtransTransactionStatus(string $orderNumber): array
    {
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        if (!$order) {
            throw new RuntimeException('Order tidak ditemukan.');
        }

        if ($order->status === 'PAID') {
            return [
                'order'  => $this->orderService->getOrderDetail($order->id),
                'status' => 'PAID',
            ];
        }

        $serverKey = (string) config('services.midtrans.server_key');
        $apiUrl = rtrim((string) config('services.midtrans.api_url'), '/');

        $response = Http::withBasicAuth($serverKey, '')
            ->acceptJson()
            ->timeout(15)
            ->get("{$apiUrl}/{$orderNumber}/status");

        if ($response->successful()) {
            $data = $response->json();
            if (!empty($data['transaction_status'])) {
                $this->handleMidtransWebhook($data);
            }
        }

        $freshOrder = $this->orderService->getOrderDetail($order->id);

        return [
            'order'  => $freshOrder,
            'status' => $freshOrder->status,
        ];
    }

    /**
     * =========================================================================
     * 5. INTI SETTLEMENT TERPUSAT (POS CASH, POS EDC, MIDTRANS QR/KIOSK)
     *    - Update status orders -> PAID
     *    - Insert ke payments (amount_paid, change_given, reference_number, paid_at)
     *    - Potong stok bahan baku FEFO (OmnichannelOrderService::deductInventoryFefoForOrder)
     *    - Catat Piutang AR untuk non-tunai (EDC & Midtrans)
     *    - Auto-Jurnal Akuntansi
     * =========================================================================
     */
    private function finalizeOrderSettlement(
        object $order,
        string $paymentMethod,
        float $amountPaid,
        float $changeGiven,
        string $referenceNumber,
        ?int $userId,
        string $channel,
        bool $releaseTable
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
        } else {
            // QR_TABLE & KIOSK: pastikan item aktif siap masak di KDS begitu status PAID masuk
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
            $partnerLabel = match ($channel) {
                'POS'      => "EDC {$paymentMethod}",
                'QR_TABLE' => "MIDTRANS {$paymentMethod} (QR TABLE)",
                'KIOSK'    => "MIDTRANS {$paymentMethod} (KIOSK)",
                default    => $paymentMethod,
            };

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
     */
    private function requestMidtransSnapToken(object $order, ?string $customerName, string $channel): array
    {
        $serverKey = (string) config('services.midtrans.server_key');
        $snapUrl = (string) config('services.midtrans.snap_url');

        if ($serverKey === '') {
            throw new RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi di .env.');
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

        return [
            'token'        => $response->json('token'),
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
 * Tangani webhook/sync Midtrans saat pembayaran gagal, dibatalkan, atau kadaluarsa.
 * - Tidak menyentuh stok (karena stok memang baru dipotong saat PAID).
 * - Mengubah status order menjadi CANCELLED (atau EXPIRED jika enum mendukung)
 *   dan order_items menjadi VOID agar tidak muncul di KDS maupun laporan omzet.
 * - Melepas meja ke AVAILABLE hanya jika order ini bukan bagian dari meja yang
 *   sedang ditempati order aktif lain.
 */
public function handleMidtransFailure(string $orderNumber, string $midtransStatus, ?string $rawPayload = null): array
{
    $now = now();

    return DB::transaction(function () use ($orderNumber, $midtransStatus, $rawPayload, $now) {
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

        // Gunakan CANCELLED agar aman dengan enum status orders standar
        // (ganti ke 'EXPIRED' jika kolom orders.status kamu sudah memiliki nilai EXPIRED)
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

        // Jika ada catatan transaksi pembayaran pending di tabel payments, perbarui statusnya
        if (Schema::hasTable('payments')) {
            DB::table('payments')
                ->where('order_id', $order->id)
                ->whereIn('status', ['PENDING', 'UNPAID'])
                ->update([
                    'status'     => strtoupper($midtransStatus), // EXPIRE / CANCEL / DENY
                    'updated_at' => $now,
                ]);
        }

        // Lepas kunci meja jika tidak ada order aktif lain di meja tersebut
        if (!empty($order->table_id)) {
            $hasOtherActiveOrder = DB::table('orders')
                ->where('table_id', $order->table_id)
                ->where('id', '!=', $order->id)
                ->whereIn('status', ['IN_KITCHEN', 'SERVED', 'PENDING'])
                ->exists();

            if (!$hasOtherActiveOrder) {
                DB::table('tables')
                    ->where('id', $order->table_id)
                    ->where('status', '!=', 'AVAILABLE')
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
}
}
