<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use InvalidArgumentException;

class OrderTableOperationService
{
    private const ACTIVE_STATUSES = [
        'OPEN',
        'IN_KITCHEN',
        'READY',
        'SERVED',
        'BILL_PRINTED',
        'PARTIAL_PAID',
    ];

    /**
     * 1. TRANSFER MEJA (ganti meja kosong)
     */
    public function transferTable(int $orderId, int $toTableId, ?int $userId = null, ?string $notes = null): array
    {
        return DB::transaction(function () use ($orderId, $toTableId, $userId, $notes) {
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) {
                throw new InvalidArgumentException('Pesanan tidak ditemukan.');
            }
            if (!in_array($order->status, self::ACTIVE_STATUSES, true)) {
                throw new InvalidArgumentException("Order berstatus {$order->status} tidak dapat dipindahkan.");
            }
            if ((int) $order->table_id === $toTableId) {
                throw new InvalidArgumentException('Meja tujuan sama dengan meja asal.');
            }

            $toTable = DB::table('tables')->where('id', $toTableId)->lockForUpdate()->first();
            if (!$toTable) {
                throw new InvalidArgumentException('Meja tujuan tidak ditemukan.');
            }
            if ($toTable->status !== 'AVAILABLE') {
                throw new InvalidArgumentException(
                    "Meja {$toTable->number} sedang terisi. Gunakan fitur Merge Bill untuk menggabungkan pesanan."
                );
            }

            $fromTableId = $order->table_id ? (int) $order->table_id : null;

            DB::table('orders')->where('id', $orderId)->update([
                'table_id'   => $toTableId,
                'updated_at' => now(),
            ]);

            if ($fromTableId) {
                DB::table('tables')->where('id', $fromTableId)->update([
                    'status'     => 'AVAILABLE',
                    'updated_at' => now(),
                ]);
            }

            DB::table('tables')->where('id', $toTableId)->update([
                'status'     => 'OCCUPIED',
                'updated_at' => now(),
            ]);

            $this->logTableAction($orderId, 'TRANSFER', $fromTableId, $toTableId, $userId, $notes);

            return [
                'order_id'      => $orderId,
                'from_table_id' => $fromTableId,
                'to_table_id'   => $toTableId,
            ];
        });
    }

    /**
     * 2. MERGE BILL (gabungkan 1 atau lebih order ke order master)
     */
    public function mergeBills(int $targetOrderId, array $sourceOrderIds, ?int $userId = null, ?string $notes = null): array
    {
        $sourceOrderIds = array_values(array_unique(array_filter(
            array_map('intval', $sourceOrderIds),
            fn ($id) => $id > 0 && $id !== $targetOrderId
        )));

        if (empty($sourceOrderIds)) {
            throw new InvalidArgumentException('Pilih minimal 1 order sumber untuk digabungkan.');
        }

        return DB::transaction(function () use ($targetOrderId, $sourceOrderIds, $userId, $notes) {
            $target = DB::table('orders')->where('id', $targetOrderId)->lockForUpdate()->first();
            if (!$target || !in_array($target->status, self::ACTIVE_STATUSES, true)) {
                throw new InvalidArgumentException('Order tujuan tidak valid atau sudah lunas.');
            }

            $sources = DB::table('orders')
                ->whereIn('id', $sourceOrderIds)
                ->lockForUpdate()
                ->get();

            if ($sources->count() !== count($sourceOrderIds)) {
                throw new InvalidArgumentException('Sebagian order sumber tidak ditemukan.');
            }

            foreach ($sources as $src) {
                if (!in_array($src->status, self::ACTIVE_STATUSES, true)) {
                    throw new InvalidArgumentException(
                        "Order {$src->order_number} berstatus {$src->status} dan tidak dapat digabungkan."
                    );
                }
                if ((int) $src->branch_id !== (int) $target->branch_id) {
                    throw new InvalidArgumentException('Tidak dapat menggabungkan order dari cabang berbeda.');
                }

                // Pindahkan item ke target (kitchen_status tetap utuh)
                DB::table('order_items')
                    ->where('order_id', $src->id)
                    ->update([
                        'original_order_id' => DB::raw("COALESCE(original_order_id, {$src->id})"),
                        'order_id'          => $target->id,
                        'updated_at'        => now(),
                    ]);

                // Pindahkan DP / pembayaran yang mungkin sudah masuk
                if (Schema::hasTable('payments')) {
                    DB::table('payments')
                        ->where('order_id', $src->id)
                        ->update([
                            'order_id'   => $target->id,
                            'updated_at' => now(),
                        ]);
                }

                // Nonaktifkan order lama agar tidak double-count di laporan omzet
                DB::table('orders')->where('id', $src->id)->update([
                    'status'                => 'MERGED',
                    'merged_into_order_id'  => $target->id,
                    'subtotal'              => 0,
                    'discount_amount'       => 0,
                    'service_charge_amount' => 0,
                    'tax_amount'            => 0,
                    'grand_total'           => 0,
                    'paid_amount'           => 0,
                    'updated_at'            => now(),
                ]);

                // Bebaskan meja sumber jika berbeda dari meja target
                if ($src->table_id && (int) $src->table_id !== (int) $target->table_id) {
                    DB::table('tables')->where('id', $src->table_id)->update([
                        'status'     => 'AVAILABLE',
                        'updated_at' => now(),
                    ]);
                }

                $this->logTableAction(
                    $target->id,
                    'MERGE',
                    $src->table_id ? (int) $src->table_id : null,
                    $target->table_id ? (int) $target->table_id : null,
                    $userId,
                    $notes ?? "Merge dari {$src->order_number} ke {$target->order_number}"
                );
            }

            $totals = $this->recalculateTotals($target->id);

            return [
                'target_order_id'  => $target->id,
                'merged_order_ids' => $sourceOrderIds,
                'totals'           => $totals,
            ];
        });
    }

    /**
     * 3. SPLIT BILL BY ITEM (pecah nota agar bisa bayar masing-masing)
     * $selectedItems = [['order_item_id' => 10, 'qty' => 1], ...]
     */
    public function splitByItems(int $orderId, array $selectedItems, ?int $userId = null): array
    {
        if (empty($selectedItems)) {
            throw new InvalidArgumentException('Pilih minimal 1 item untuk dipisahkan.');
        }

        return DB::transaction(function () use ($orderId, $selectedItems, $userId) {
            $origin = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$origin || !in_array($origin->status, self::ACTIVE_STATUSES, true)) {
                throw new InvalidArgumentException('Order tidak valid atau sudah lunas.');
            }

            $groupCode = $origin->bill_group_code ?: ('GRP-' . date('ymd') . '-' . strtoupper(Str::random(4)));
            if (!$origin->bill_group_code) {
                DB::table('orders')->where('id', $origin->id)->update(['bill_group_code' => $groupCode]);
            }

            $suffix = DB::table('orders')->where('parent_order_id', $origin->id)->count() + 1;
            $newOrderNumber = $origin->order_number . '-S' . $suffix;

            $newOrderId = DB::table('orders')->insertGetId([
                'parent_order_id'       => $origin->id,
                'bill_group_code'       => $groupCode,
                'branch_id'             => $origin->branch_id,
                'table_id'              => $origin->table_id,
                'order_number'          => $newOrderNumber,
                'order_type'            => $origin->order_type,
                'status'                => $origin->status === 'PARTIAL_PAID' ? 'SERVED' : $origin->status,
                'subtotal'              => 0,
                'discount_amount'       => 0,
                'service_charge_amount' => 0,
                'tax_amount'            => 0,
                'grand_total'           => 0,
                'paid_amount'           => 0,
                'created_at'            => now(),
                'updated_at'            => now(),
            ]);

            foreach ($selectedItems as $reqItem) {
                $itemId = (int) ($reqItem['order_item_id'] ?? 0);
                $moveQty = (float) ($reqItem['qty'] ?? 0);
                if ($itemId <= 0 || $moveQty <= 0) {
                    continue;
                }

                $item = DB::table('order_items')
                    ->where('id', $itemId)
                    ->where('order_id', $origin->id)
                    ->lockForUpdate()
                    ->first();

                if (!$item) {
                    continue;
                }

                $currentQty = (float) $item->qty;
                if ($moveQty >= $currentQty) {
                    // Pindahkan seluruh baris item (kitchen_status tetap utuh)
                    DB::table('order_items')->where('id', $item->id)->update([
                        'original_order_id' => $item->original_order_id ?? $origin->id,
                        'order_id'          => $newOrderId,
                        'updated_at'        => now(),
                    ]);
                } else {
                    // Pecah qty: kurangi di order asal, buat baris baru di order hasil split
                    $unitPrice = (float) $item->price;
                    $remainQty = $currentQty - $moveQty;

                    DB::table('order_items')->where('id', $item->id)->update([
                        'qty'        => $remainQty,
                        'subtotal'   => $remainQty * $unitPrice,
                        'updated_at' => now(),
                    ]);

                    DB::table('order_items')->insert([
                        'order_id'          => $newOrderId,
                        'original_order_id' => $item->original_order_id ?? $origin->id,
                        'menu_item_id'      => $item->menu_item_id,
                        'qty'               => $moveQty,
                        'price'             => $unitPrice,
                        'subtotal'          => $moveQty * $unitPrice,
                        'notes'             => $item->notes,
                        'kitchen_status'    => $item->kitchen_status,
                        'created_at'        => now(),
                        'updated_at'        => now(),
                    ]);
                }
            }

            $originTotals = $this->recalculateTotals($origin->id);
            $newTotals = $this->recalculateTotals($newOrderId);

            $this->logTableAction(
                $origin->id,
                'SPLIT',
                $origin->table_id ? (int) $origin->table_id : null,
                $origin->table_id ? (int) $origin->table_id : null,
                $userId,
                "Split bill ke {$newOrderNumber}"
            );

            return [
                'origin_order_id' => $origin->id,
                'origin_totals'   => $originTotals,
                'new_order_id'    => $newOrderId,
                'new_order_number'=> $newOrderNumber,
                'new_totals'      => $newTotals,
            ];
        });
    }

    /**
     * 4. SPLIT PAYMENT (Multi-Tender: EDC + CASH atau sebaliknya)
     */
    public function addPayment(
        int $orderId,
        string $paymentMethod,
        float $amount,
        ?string $referenceCode = null,
        ?int $userId = null
    ): array {
        if ($amount <= 0) {
            throw new InvalidArgumentException('Nominal pembayaran harus lebih besar dari 0.');
        }

        return DB::transaction(function () use ($orderId, $paymentMethod, $amount, $referenceCode, $userId) {
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) {
                throw new InvalidArgumentException('Pesanan tidak ditemukan.');
            }
            if (in_array($order->status, ['PAID', 'CANCELLED', 'MERGED'], true)) {
                throw new InvalidArgumentException("Order berstatus {$order->status} tidak dapat menerima pembayaran.");
            }

            $paymentId = DB::table('payments')->insertGetId([
                'order_id'       => $orderId,
                'payment_method' => strtoupper(trim($paymentMethod)),
                'amount'         => $amount,
                'reference_code' => $referenceCode,
                'status'         => 'PAID',
                'created_by'     => $userId,
                'created_at'     => now(),
                'updated_at'     => now(),
            ]);

            $totalPaid = (float) DB::table('payments')
                ->where('order_id', $orderId)
                ->where('status', 'PAID')
                ->sum('amount');

            $grandTotal = (float) $order->grand_total;
            $isFullyPaid = $totalPaid >= $grandTotal;
            $newStatus = $isFullyPaid ? 'PAID' : 'PARTIAL_PAID';

            DB::table('orders')->where('id', $orderId)->update([
                'paid_amount' => $totalPaid,
                'status'      => $newStatus,
                'updated_at'  => now(),
            ]);

            // Bebaskan meja hanya jika semua order aktif di meja tersebut sudah lunas
            if ($isFullyPaid && $order->table_id) {
                $otherUnpaid = DB::table('orders')
                    ->where('table_id', $order->table_id)
                    ->where('id', '!=', $orderId)
                    ->whereIn('status', self::ACTIVE_STATUSES)
                    ->exists();

                if (!$otherUnpaid) {
                    DB::table('tables')->where('id', $order->table_id)->update([
                        'status'     => 'AVAILABLE',
                        'updated_at' => now(),
                    ]);
                }
            }

            return [
                'payment_id'   => $paymentId,
                'order_id'     => $orderId,
                'status'       => $newStatus,
                'grand_total'  => $grandTotal,
                'paid_amount'  => $totalPaid,
                'remaining'    => max(0, $grandTotal - $totalPaid),
                'change'       => max(0, $totalPaid - $grandTotal),
            ];
        });
    }

    /**
     * Hitung ulang subtotal, service charge, pajak, dan grand_total
     */
    private function recalculateTotals(int $orderId): array
    {
        $order = DB::table('orders')->where('id', $orderId)->first();
        $subtotal = (float) DB::table('order_items')
            ->where('order_id', $orderId)
            ->whereNotIn('kitchen_status', ['VOID', 'VOIDED'])
            ->selectRaw('COALESCE(SUM(qty * price), 0) as total')
            ->value('total');

        $discount = min($subtotal, (float) ($order->discount_amount ?? 0));
        $net = max(0, $subtotal - $discount);

        $scRate = (float) config('pos.service_charge_rate', 5) / 100;
        $taxRate = (float) config('pos.tax_rate', 10) / 100;

        $serviceCharge = round($net * $scRate, 2);
        $tax = round(($net + $serviceCharge) * $taxRate, 2);
        $grandTotal = round($net + $serviceCharge + $tax, 2);

        $paidAmount = Schema::hasTable('payments')
            ? (float) DB::table('payments')->where('order_id', $orderId)->where('status', 'PAID')->sum('amount')
            : 0.0;

        DB::table('orders')->where('id', $orderId)->update([
            'subtotal'              => $subtotal,
            'discount_amount'       => $discount,
            'service_charge_amount' => $serviceCharge,
            'tax_amount'            => $tax,
            'grand_total'           => $grandTotal,
            'paid_amount'           => $paidAmount,
            'updated_at'            => now(),
        ]);

        return [
            'subtotal'              => $subtotal,
            'discount_amount'       => $discount,
            'service_charge_amount' => $serviceCharge,
            'tax_amount'            => $tax,
            'grand_total'           => $grandTotal,
            'paid_amount'           => $paidAmount,
            'remaining'             => max(0, $grandTotal - $paidAmount),
        ];
    }

    private function logTableAction(
        int $orderId,
        string $action,
        ?int $fromTableId,
        ?int $toTableId,
        ?int $userId,
        ?string $notes
    ): void {
        if (!Schema::hasTable('table_logs')) {
            return;
        }
        DB::table('table_logs')->insert([
            'order_id'      => $orderId,
            'action'        => $action,
            'from_table_id' => $fromTableId,
            'to_table_id'   => $toTableId,
            'user_id'       => $userId,
            'notes'         => $notes,
            'created_at'    => now(),
            'updated_at'    => now(),
        ]);
    }
}