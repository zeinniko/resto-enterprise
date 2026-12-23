<?php

namespace App\Services\Aggregators\Drivers;

use App\Models\BranchAggregatorConfig;
use App\Services\Aggregators\Contracts\AggregatorAdapterInterface;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class ShopeeFoodAdapter implements AggregatorAdapterInterface
{
    public function getChannelName(): string
    {
        return 'SHOPEEFOOD';
    }

    public function verifyWebhookSignature(Request $request, BranchAggregatorConfig $config): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            return true;
        }

        $partnerKey = $config->credentials['partner_key'] ?? null;
        $signature  = $request->header('Authorization');
        if (!$partnerKey || !$signature) {
            return false;
        }

        $baseString = $request->fullUrl() . '|' . $request->getContent();
        $computed   = hash_hmac('sha256', $baseString, $partnerKey);
        return hash_equals($computed, $signature);
    }

    public function parseIncomingOrder(array $payload): array
    {
        $data = $payload['data'] ?? $payload;
        $items = [];

        foreach ($data['items'] ?? [] as $item) {
            $items[] = [
                'external_item_id' => (string) ($item['item_id'] ?? ''),
                'qty'              => (int) ($item['quantity'] ?? 1),
                'notes'            => $item['note'] ?? null,
                'unit_price'       => (float) ($item['price'] ?? 0),
            ];
        }

        return [
            'external_order_id' => (string) ($data['order_id'] ?? ''),
            'external_short_id' => $data['short_id'] ?? null,
            'external_store_id' => (string) ($data['store_id'] ?? ''),
            'customer_name'     => $data['buyer_name'] ?? 'ShopeeFood Customer',
            'notes'             => $data['note'] ?? null,
            'items'             => $items,
        ];
    }

    public function syncCatalog(BranchAggregatorConfig $config, array $items): array
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[ShopeeFoodAdapter][DRY-RUN] syncCatalog', [
                'store_id'   => $config->external_store_id,
                'item_count' => count($items),
            ]);
            return ['success' => true, 'dry_run' => true, 'synced' => count($items)];
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner.shopeemobile.com/api/v2';
        $response = Http::post("{$baseUrl}/food/menu/sync", [
            'store_id' => $config->external_store_id,
            'items'    => $items,
        ]);

        return ['success' => $response->successful(), 'body' => $response->json()];
    }

    public function updateItemAvailability(BranchAggregatorConfig $config, string $externalItemId, bool $isAvailable): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[ShopeeFoodAdapter][DRY-RUN] updateItemAvailability', compact('externalItemId', 'isAvailable'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner.shopeemobile.com/api/v2';
        return Http::post("{$baseUrl}/food/menu/item/status", [
            'store_id'     => $config->external_store_id,
            'item_id'      => $externalItemId,
            'is_available' => $isAvailable,
        ])->successful();
    }

    public function acceptOrder(BranchAggregatorConfig $config, string $externalOrderId): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[ShopeeFoodAdapter][DRY-RUN] acceptOrder', compact('externalOrderId'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner.shopeemobile.com/api/v2';
        return Http::post("{$baseUrl}/food/order/accept", [
            'order_id' => $externalOrderId,
        ])->successful();
    }

    public function markOrderReady(BranchAggregatorConfig $config, string $externalOrderId): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[ShopeeFoodAdapter][DRY-RUN] markOrderReady', compact('externalOrderId'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner.shopeemobile.com/api/v2';
        return Http::post("{$baseUrl}/food/order/ready", [
            'order_id' => $externalOrderId,
        ])->successful();
    }
}