<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

class ReceiptService
{
    /**
     * =========================================================================
     * 1. DATA STRUK PELANGGAN & PROFORMA BILL (POS, QR TABLE, KIOSK)
     *    - Menyembunyikan item hasil soft-void (is_voided = true / VOID).
     *    - Mendukung watermark REPRINT & COPY TAGIHAN SEMENTARA.
     * =========================================================================
     */
    public function buildCustomerReceipt(
        int $orderId,
        string $paperWidth = '80mm',
        bool $isReprint = false,
        ?int $reprintCountOverride = null
    ): array {
        $hasBrandLink = Schema::hasTable('brands') && Schema::hasColumn('branches', 'brand_id');

        $orderQuery = DB::table('orders')
            ->join('branches', 'orders.branch_id', '=', 'branches.id')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id')
            ->where('orders.id', $orderId);

        $selects = [
            'orders.*',
            'branches.name as branch_name',
            'branches.code as branch_code',
            'branches.address as branch_address',
            'branches.phone as branch_phone',
            'tables.number as table_number',
            'users.name as cashier_name',
        ];

        if ($hasBrandLink) {
            $orderQuery->leftJoin('brands', 'branches.brand_id', '=', 'brands.id');
            $selects[] = 'brands.name as brand_name';
        } else {
            $selects[] = DB::raw('NULL as brand_name');
        }

        $order = $orderQuery->select($selects)->first();

        if (!$order) {
            throw new RuntimeException('Data order tidak ditemukan untuk pencetakan struk.');
        }

        $items = DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->where('order_items.order_id', $orderId)
            ->where('order_items.is_voided', false)
            ->where('order_items.kitchen_status', '!=', 'VOID')
            ->orderBy('order_items.id')
            ->select(
                'order_items.id',
                'menu_items.code as menu_code',
                'menu_items.name as menu_name',
                'order_items.qty',
                'order_items.unit_price',
                'order_items.subtotal',
                'order_items.notes',
                'order_items.kitchen_status'
            )
            ->get()
            ->map(fn($row) => [
                'id'             => $row->id,
                'menu_code'      => $row->menu_code,
                'menu_name'      => $row->menu_name,
                'qty'            => (int) $row->qty,
                'unit_price'     => (float) $row->unit_price,
                'subtotal'       => (float) $row->subtotal,
                'notes'          => $row->notes,
                'kitchen_status' => $row->kitchen_status,
            ])
            ->values();

        $payments = DB::table('payments')
            ->where('order_id', $orderId)
            ->orderBy('id')
            ->get()
            ->map(fn($p) => [
                'id'               => $p->id,
                'payment_method'   => $p->payment_method,
                'method_label'     => $this->formatPaymentMethodLabel($p->payment_method),
                'amount_paid'      => (float) $p->amount_paid,
                'change_given'     => (float) $p->change_given,
                'reference_number' => $p->reference_number,
                'paid_at'          => $p->paid_at ? Carbon::parse($p->paid_at)->format('d/m/Y H:i') : null,
            ])
            ->values();

        $totalPaid = (float) $payments->sum('amount_paid');
        $totalChange = (float) $payments->sum('change_given');
        $lastPayment = $payments->last();

        $channel = !empty($order->channel)
            ? strtoupper((string) $order->channel)
            : $this->detectChannelFromOrderNumber($order->order_number);

        $queueCode = !empty($order->queue_code)
            ? (string) $order->queue_code
            : substr($order->order_number, -4);

        $createdAt = Carbon::parse($order->created_at);
        $paidAt = $lastPayment['paid_at']
            ?? (!empty($order->paid_at) ? Carbon::parse($order->paid_at)->format('d/m/Y H:i') : null);

        $isPaid = $order->status === 'PAID';
        $billPrintCount = (int) ($order->bill_print_count ?? 0);
        $reprintCount = $reprintCountOverride ?? (int) ($order->reprint_count ?? 0);

        $watermark = match (true) {
            $isReprint                         => 'REPRINT #' . max(1, $reprintCount) . ' / COPY',
            !$isPaid && $billPrintCount > 1    => 'COPY BILL #' . $billPrintCount,
            default                            => null,
        };

        $receiptTitle = match (true) {
            !$isPaid && $billPrintCount > 1 => 'COPY TAGIHAN SEMENTARA (BILL)',
            !$isPaid                        => 'TAGIHAN SEMENTARA (BILL)',
            $isReprint                      => 'SALINAN STRUK (REPRINT)',
            $channel === 'KIOSK'            => 'STRUK & TIKET AMBIL PESANAN',
            default                         => 'STRUK PEMBAYARAN',
        };

        $defaultWidth = (string) config('pos.paper_width', '80mm');
        $resolvedWidth = in_array($paperWidth, ['58mm', '80mm'], true)
            ? $paperWidth
            : (in_array($defaultWidth, ['58mm', '80mm'], true) ? $defaultWidth : '80mm');

        $receiptData = [
            'paper_width'      => $resolvedWidth,
            'is_paid'          => $isPaid,
            'is_kiosk'         => $channel === 'KIOSK',
            'is_reprint'       => $isReprint,
            'reprint_count'    => $reprintCount,
            'bill_print_count' => $billPrintCount,
            'watermark'        => $watermark,
            'receipt_title'    => $receiptTitle,
            'store' => [
                'brand_name'     => $order->brand_name ?: $order->branch_name,
                'branch_name'    => $order->branch_name,
                'branch_code'    => $order->branch_code,
                'branch_address' => $order->branch_address ?? '',
                'branch_phone'   => $order->branch_phone ?? '',
            ],
            'transaction' => [
                'order_id'         => $order->id,
                'order_number'     => $order->order_number,
                'queue_code'       => $queueCode,
                'channel'          => $channel,
                'order_type'       => $order->order_type,
                'order_type_label' => $this->formatOrderTypeLabel($order->order_type),
                'table_number'     => $order->table_number,
                'cashier_name'     => $channel === 'POS' ? ($order->cashier_name ?? 'Kasir') : "Self-Order ({$channel})",
                'status'           => $order->status,
                'created_at'       => $createdAt->format('d/m/Y H:i'),
                'paid_at'          => $paidAt,
                'printed_at'       => Carbon::now()->format('d/m/Y H:i:s'),
            ],
            'items' => $items,
            'totals' => [
                'total_qty'             => (int) $items->sum('qty'),
                'subtotal'              => (float) $order->subtotal,
                'discount_amount'       => (float) $order->discount_amount,
                'service_charge_amount' => (float) $order->service_charge_amount,
                'tax_amount'            => (float) $order->tax_amount,
                'grand_total'           => (float) $order->grand_total,
            ],
            'payment' => [
                'is_paid'          => $isPaid,
                'primary_method'   => $lastPayment['payment_method'] ?? null,
                'method_label'     => $lastPayment['method_label'] ?? 'BELUM DIBAYAR',
                'reference_number' => $lastPayment['reference_number'] ?? null,
                'amount_paid'      => $totalPaid,
                'change_given'     => $totalChange,
                'records'          => $payments,
            ],
            'footer' => [
                'pickup_instruction' => $channel === 'KIOSK'
                    ? 'Tunjukkan nomor antrean ini di konter pengambilan saat nomor Anda dipanggil.'
                    : null,
                'thank_you_note'     => (string) config('pos.thank_you_note', 'Terima kasih atas kunjungan Anda!'),
                'tax_note'           => (string) config('pos.tax_note', 'Pajak restoran (PB1) & service charge dihitung terpisah pada rincian.'),
            ],
        ];

        $receiptData['raw_escpos_text'] = $this->formatEscPosText($receiptData);

        return $receiptData;
    }

    /**
     * =========================================================================
     * 2. STRUK KHUSUS KIOSK (PICKUP TICKET + BUKTI LUNAS MIDTRANS)
     * =========================================================================
     */
    public function buildKioskPickupReceipt(
        string $orderNumber,
        string $paperWidth = '80mm',
        bool $isReprint = false,
        ?int $reprintCountOverride = null
    ): array {
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();

        if (!$order) {
            throw new RuntimeException('Pesanan Kiosk tidak ditemukan.');
        }

        if ($order->status !== 'PAID') {
            throw new RuntimeException('Struk pengambilan pesanan hanya dapat dicetak setelah pembayaran Midtrans lunas.');
        }

        return $this->buildCustomerReceipt((int) $order->id, $paperWidth, $isReprint, $reprintCountOverride);
    }

    /**
     * =========================================================================
     * 3. DATA TIKET DAPUR / BAR CHECKER (KITCHEN TICKET)
     * =========================================================================
     */
    public function buildKitchenTicket(int $orderId, ?array $onlyOrderItemIds = null): array
    {
        $order = DB::table('orders')
            ->join('branches', 'orders.branch_id', '=', 'branches.id')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id')
            ->where('orders.id', $orderId)
            ->select(
                'orders.*',
                'branches.name as branch_name',
                'tables.number as table_number',
                'users.name as cashier_name'
            )
            ->first();

        if (!$order) {
            throw new RuntimeException('Order tidak ditemukan untuk tiket dapur.');
        }

        $itemsQuery = DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->where('order_items.order_id', $orderId)
            ->where('order_items.is_voided', false)
            ->where('order_items.kitchen_status', '!=', 'VOID')
            ->orderBy('order_items.id')
            ->select(
                'order_items.id',
                'menu_items.code as menu_code',
                'menu_items.name as menu_name',
                'order_items.qty',
                'order_items.notes',
                'order_items.kitchen_status'
            );

        if (!empty($onlyOrderItemIds)) {
            $itemsQuery->whereIn('order_items.id', array_map('intval', $onlyOrderItemIds));
        }

        $items = $itemsQuery->get()->map(fn($row) => [
            'id'             => $row->id,
            'menu_code'      => $row->menu_code,
            'menu_name'      => $row->menu_name,
            'qty'            => (int) $row->qty,
            'notes'          => $row->notes,
            'kitchen_status' => $row->kitchen_status,
        ])->values();

        $orderTypeLabel = $this->formatOrderTypeLabel($order->order_type);
        $channel = !empty($order->channel)
            ? strtoupper((string) $order->channel)
            : $this->detectChannelFromOrderNumber($order->order_number);

        return [
            'ticket_title' => 'KITCHEN ORDER TICKET',
            'branch_name'  => $order->branch_name,
            'order_number' => $order->order_number,
            'queue_code'   => !empty($order->queue_code) ? (string) $order->queue_code : substr($order->order_number, -4),
            'channel'      => $channel,
            'order_type'   => $orderTypeLabel,
            'table_number' => $order->table_number ?? strtoupper($orderTypeLabel),
            'waiter_name'  => $order->cashier_name ?? 'System',
            'printed_at'   => Carbon::now()->format('d/m/Y H:i:s'),
            'items'        => $items,
        ];
    }

    /**
     * =========================================================================
     * 4. TIKET KITCHEN CHECKER (DOCKET) PER STATION DAPUR / BAR
     * =========================================================================
     */
    public function buildKitchenCheckerTicket(
        int $orderId,
        ?int $stationId = null,
        string $paperWidth = '80mm',
        bool $isReprint = false
    ): array {
        $order = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->leftJoin('branches', 'orders.branch_id', '=', 'branches.id')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id')
            ->where('orders.id', $orderId)
            ->select(
                'orders.*',
                'tables.number as table_number',
                'branches.name as branch_name',
                'users.name as cashier_name'
            )
            ->first();

        if (!$order) {
            throw new RuntimeException('Order tidak ditemukan.');
        }

        if (in_array($order->status, ['PENDING', 'CANCELLED', 'EXPIRED'], true)) {
            throw new RuntimeException('Tiket dapur hanya tersedia untuk order aktif (OPEN / IN_KITCHEN / READY / SERVED / BILL_PRINTED / PAID).');
        }

        $hasStationOnMenu = Schema::hasColumn('menu_items', 'station_id');
        $hasStationOnCategory = Schema::hasColumn('menu_items', 'category_id')
            && Schema::hasTable('categories')
            && Schema::hasColumn('categories', 'station_id');

        $itemsQuery = DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->where('order_items.order_id', $order->id)
            ->where('order_items.is_voided', false)
            ->where('order_items.kitchen_status', '!=', 'VOID');

        if ($hasStationOnCategory) {
            $itemsQuery->leftJoin('categories', 'menu_items.category_id', '=', 'categories.id');
        }

        $stationName = 'SEMUA STATION';
        if ($stationId) {
            if ($hasStationOnMenu) {
                $itemsQuery->where('menu_items.station_id', $stationId);
            } elseif ($hasStationOnCategory) {
                $itemsQuery->where('categories.station_id', $stationId);
            }

            if (Schema::hasTable('stations')) {
                $stationName = DB::table('stations')->where('id', $stationId)->value('name') ?? "STATION #{$stationId}";
            }
        }

        $items = $itemsQuery->select(
            'order_items.id',
            'menu_items.code as menu_code',
            'menu_items.name as menu_name',
            'order_items.qty',
            'order_items.notes',
            'order_items.kitchen_status'
        )->orderBy('order_items.id')->get();

        if ($items->isEmpty()) {
            throw new RuntimeException("Tidak ada item aktif untuk station: {$stationName}.");
        }

        $rawChannel = !empty($order->channel)
            ? strtoupper((string) $order->channel)
            : $this->detectChannelFromOrderNumber($order->order_number);

        $channelLabel = match ($rawChannel) {
            'QR_TABLE' => 'QR TABLE',
            'KIOSK'    => 'KIOSK',
            default    => 'POS KASIR',
        };

        return [
            'paper_width'  => in_array($paperWidth, ['58mm', '80mm'], true) ? $paperWidth : '80mm',
            'is_reprint'   => $isReprint,
            'ticket_title' => $isReprint ? "REPRINT • {$stationName}" : $stationName,
            'station_id'   => $stationId,
            'station_name' => $stationName,
            'branch_name'  => $order->branch_name ?? 'Restoran',
            'transaction'  => [
                'order_id'         => $order->id,
                'order_number'     => $order->order_number,
                'queue_code'       => !empty($order->queue_code) ? (string) $order->queue_code : substr($order->order_number, -4),
                'channel'          => $channelLabel,
                'order_type'       => $order->order_type,
                'order_type_label' => strtoupper($this->formatOrderTypeLabel($order->order_type)),
                'table_number'     => $order->table_number,
                'cashier_name'     => $order->cashier_name ?? 'Kasir',
                'created_at'       => Carbon::parse($order->created_at)->format('d/m/Y H:i'),
                'printed_at'       => Carbon::now()->format('d/m/Y H:i:s'),
            ],
            'total_qty'    => (int) $items->sum('qty'),
            'items'        => $items->values(),
        ];
    }

    /**
     * =========================================================================
     * 5. FORMATTER TEKS THERMAL ESC/POS (58mm = 32 KOLOM, 80mm = 48 KOLOM)
     * =========================================================================
     */
    public function formatEscPosText(array $receipt): string
    {
        $cols = ($receipt['paper_width'] ?? '80mm') === '58mm' ? 32 : 48;
        $divider = str_repeat('-', $cols);
        $doubleDivider = str_repeat('=', $cols);
        $trx = $receipt['transaction'];
        $isKiosk = !empty($receipt['is_kiosk']);

        $lines = [];
        $lines[] = $this->centerText(strtoupper($receipt['store']['brand_name']), $cols);
        if (!empty($receipt['store']['branch_name']) && $receipt['store']['branch_name'] !== $receipt['store']['brand_name']) {
            $lines[] = $this->centerText($receipt['store']['branch_name'], $cols);
        }
        if (!empty($receipt['store']['branch_address'])) {
            $lines[] = $this->centerText($receipt['store']['branch_address'], $cols);
        }
        if (!empty($receipt['store']['branch_phone'])) {
            $lines[] = $this->centerText('Telp: ' . $receipt['store']['branch_phone'], $cols);
        }

        $lines[] = $doubleDivider;

        if (!empty($receipt['watermark'])) {
            $lines[] = $this->centerText('*** ' . $receipt['watermark'] . ' ***', $cols);
            $lines[] = $divider;
        }

        if ($isKiosk) {
            $lines[] = $this->centerText('NOMOR ANTREAN PENGAMBILAN', $cols);
            $lines[] = $this->centerText('>>>  #' . $trx['queue_code'] . '  <<<', $cols);
            $lines[] = $this->centerText('[' . strtoupper($trx['order_type_label']) . ']', $cols);
            $lines[] = $doubleDivider;
        } else {
            $lines[] = $this->centerText($receipt['receipt_title'], $cols);
            $lines[] = $divider;
        }

        $lines[] = $this->lrText('No. Order', $trx['order_number'], $cols);
        if (!$isKiosk) {
            $lines[] = $this->lrText('Antrean', '#' . $trx['queue_code'], $cols);
        }
        $lines[] = $this->lrText('Waktu', $trx['created_at'], $cols);
        $lines[] = $this->lrText('Tipe', $trx['order_type_label'] . ($trx['table_number'] ? " (Meja {$trx['table_number']})" : ''), $cols);
        $lines[] = $this->lrText('Kasir', $trx['cashier_name'], $cols);
        $lines[] = $divider;

        foreach ($receipt['items'] as $item) {
            $lines[] = mb_strimwidth($item['menu_name'], 0, $cols, '..');
            $left = sprintf('%dx %s', $item['qty'], number_format($item['unit_price'], 0, ',', '.'));
            $right = number_format($item['subtotal'], 0, ',', '.');
            $lines[] = $this->lrText('  ' . $left, $right, $cols);

            if (!empty($item['notes'])) {
                $lines[] = '  * ' . mb_strimwidth($item['notes'], 0, $cols - 4, '..');
            }
        }

        $lines[] = $divider;
        $totals = $receipt['totals'];
        $lines[] = $this->lrText('Subtotal', $this->rp($totals['subtotal']), $cols);

        if ($totals['discount_amount'] > 0) {
            $lines[] = $this->lrText('Diskon', '-' . $this->rp($totals['discount_amount']), $cols);
        }
        if ($totals['service_charge_amount'] > 0) {
            $lines[] = $this->lrText('Service Charge', $this->rp($totals['service_charge_amount']), $cols);
        }
        if ($totals['tax_amount'] > 0) {
            $lines[] = $this->lrText('Pajak Restoran (PB1)', $this->rp($totals['tax_amount']), $cols);
        }

        $lines[] = $doubleDivider;
        $lines[] = $this->lrText('GRAND TOTAL', $this->rp($totals['grand_total']), $cols);
        $lines[] = $doubleDivider;

        $pay = $receipt['payment'];
        if ($pay['is_paid']) {
            $lines[] = $this->lrText('Metode Bayar', $pay['method_label'], $cols);
            if (!empty($pay['reference_number'])) {
                $lines[] = $this->lrText('Ref Midtrans/EDC', $pay['reference_number'], $cols);
            }
            $lines[] = $this->lrText('Bayar', $this->rp($pay['amount_paid']), $cols);
            if ($pay['change_given'] > 0) {
                $lines[] = $this->lrText('Kembali', $this->rp($pay['change_given']), $cols);
            }
            $lines[] = $this->lrText('Status', 'LUNAS (PAID)', $cols);
        } else {
            $lines[] = $this->centerText('*** BELUM DIBAYAR / OPEN BILL ***', $cols);
        }

        $lines[] = $divider;
        if (!empty($receipt['footer']['pickup_instruction'])) {
            $lines[] = $this->centerText('TUNJUKKAN STRUK INI DI KONTER', $cols);
            $lines[] = $this->centerText('UNTUK PENGAMBILAN PESANAN', $cols);
            $lines[] = $divider;
        }
        if (!empty($receipt['footer']['tax_note'])) {
            $lines[] = $this->centerText($receipt['footer']['tax_note'], $cols);
        }
        $lines[] = $this->centerText($receipt['footer']['thank_you_note'], $cols);
        $lines[] = $this->centerText('Dicetak: ' . $trx['printed_at'], $cols);

        return implode("\n", $lines);
    }

    private function detectChannelFromOrderNumber(string $orderNumber): string
    {
        if (str_starts_with($orderNumber, 'QR-')) {
            return 'QR_TABLE';
        }
        if (str_starts_with($orderNumber, 'KSK-')) {
            return 'KIOSK';
        }
        return 'POS';
    }

    private function formatOrderTypeLabel(string $orderType): string
    {
        return match (strtoupper($orderType)) {
            'DINE_IN'             => 'Dine In',
            'TAKE_AWAY'           => 'Take Away',
            'DELIVERY_AGGREGATOR' => 'Delivery Online',
            'DIRECT_DELIVERY'     => 'Direct Delivery',
            'KIOSK_PICKUP'        => 'Kiosk Pickup',
            'QR_TABLE'            => 'QR Table',
            default               => $orderType,
        };
    }

    private function formatPaymentMethodLabel(string $method): string
    {
        return match (strtoupper($method)) {
            'CASH'        => 'Tunai (Cash)',
            'DEBIT_CARD'  => 'Kartu Debit / VA',
            'CREDIT_CARD' => 'Kartu Kredit',
            'QRIS'        => 'QRIS / E-Wallet',
            'GOFOOD'      => 'GoFood',
            'GRABFOOD'    => 'GrabFood',
            'SHOPEEFOOD'  => 'ShopeeFood',
            default       => $method,
        };
    }

    private function rp(float $amount): string
    {
        return 'Rp ' . number_format($amount, 0, ',', '.');
    }

    private function centerText(string $text, int $width): string
    {
        $clean = mb_strimwidth($text, 0, $width, '');
        $pad = max(0, (int) floor(($width - mb_strlen($clean)) / 2));
        return str_repeat(' ', $pad) . $clean;
    }

    private function lrText(string $left, string $right, int $width): string
    {
        $maxLeft = max(1, $width - mb_strlen($right) - 1);
        $trimmedLeft = mb_strimwidth($left, 0, $maxLeft, '..');
        $spaces = max(1, $width - mb_strlen($trimmedLeft) - mb_strlen($right));
        return $trimmedLeft . str_repeat(' ', $spaces) . $right;
    }
}
