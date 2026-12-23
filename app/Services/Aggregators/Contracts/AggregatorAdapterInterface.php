<?php

namespace App\Services\Aggregators\Contracts;

use App\Models\BranchAggregatorConfig;
use Illuminate\Http\Request;

interface AggregatorAdapterInterface
{
    public function getChannelName(): string;

    /**
     * Verifikasi signature webhook dari platform agregator.
     */
    public function verifyWebhookSignature(Request $request, BranchAggregatorConfig $config): bool;

    /**
     * Ubah payload webhook mentah dari agregator ke format standar POS.
     *
     * Return format:
     * [
     *   'external_order_id' => string,
     *   'external_short_id' => ?string,
     *   'external_store_id' => string,
     *   'customer_name'     => ?string,
     *   'notes'             => ?string,
     *   'items'             => [
     *       ['external_item_id' => string, 'qty' => int, 'notes' => ?string, 'unit_price' => float]
     *   ]
     * ]
     */
    public function parseIncomingOrder(array $payload): array;

    /**
     * Kirim katalog menu & harga khusus channel ke agregator.
     */
    public function syncCatalog(BranchAggregatorConfig $config, array $items): array;

    /**
     * Update status ketersediaan (Sold Out / Ready) 1 item menu.
     */
    public function updateItemAvailability(BranchAggregatorConfig $config, string $externalItemId, bool $isAvailable): bool;

    /**
     * Terima order (Accept) atau tandai siap diambil driver (Mark Ready).
     */
    public function acceptOrder(BranchAggregatorConfig $config, string $externalOrderId): bool;
    public function markOrderReady(BranchAggregatorConfig $config, string $externalOrderId): bool;
}