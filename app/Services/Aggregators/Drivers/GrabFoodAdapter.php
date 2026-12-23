<?php

namespace App\Services\Aggregators\Drivers;

use App\Models\BranchAggregatorConfig;
use App\Services\Aggregators\Contracts\AggregatorAdapterInterface;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GrabFoodAdapter implements AggregatorAdapterInterface
{
    public function getChannelName(): string
    {
        return 'GRABFOOD';
    }

    public function verifyWebhookSignature(Request $request, BranchAggregatorConfig $config): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            return true;
        }

        $secret = $config->credentials['client_secret'] ?? null;
        $header = $request->header('Authorization');
        return $secret && $header === "Bearer {$secret}";
    }

    public function parseIncomingOrder(array $payload): array
    {
        $items = [];
        foreach ($payload['items'] ?? [] as $item) {
            $items[] = [
                'external_item_id' => (string) ($item['id'] ?? ''),
                'qty'              => (int) ($item['quantity'] ?? 1),
                'notes'            => $item['specifications'] ?? null,
                'unit_price'       => (float) ($item['price'] ?? 0) / 100, // Grab sering kirim dalam satuan minor/sen
            ];
        }

        return [
            'external_order_id' => (string) ($payload['orderID'] ?? ''),
            'external_short_id' => $payload['shortOrderNumber'] ?? null,
            'external_store_id' => (string) ($payload['merchantID'] ?? ''),
            'customer_name'     => 'GrabFood Customer',
            'notes'             => $payload['cutlery'] ?? null,
            'items'             => $items,
        ];
    }

    public function syncCatalog(BranchAggregatorConfig $config, array $items): array
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GrabFoodAdapter][DRY-RUN] syncCatalog', [
                'merchant_id' => $config->external_store_id,
                'item_count'  => count($items),
            ]);
            return ['success' => true, 'dry_run' => true, 'synced' => count($items)];
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner-api.grab.com/grabfood/partner/v1';
        $token   = $config->credentials['access_token'] ?? '';

        $response = Http::withToken($token)
            ->post("{$baseUrl}/merchant/menu/notification", [
                'merchantID' => $config->external_store_id,
            ]);

        return ['success' => $response->successful(), 'body' => $response->json()];
    }

    public function updateItemAvailability(BranchAggregatorConfig $config, string $externalItemId, bool $isAvailable): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GrabFoodAdapter][DRY-RUN] updateItemAvailability', compact('externalItemId', 'isAvailable'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner-api.grab.com/grabfood/partner/v1';
        $token   = $config->credentials['access_token'] ?? '';

        return Http::withToken($token)->put("{$baseUrl}/menu", [
            'merchantID'      => $config->external_store_id,
            'field'           => 'ITEM',
            'id'              => $externalItemId,
            'availableStatus' => $isAvailable ? 'AVAILABLE' : 'UNAVAILABLE',
        ])->successful();
    }

    public function acceptOrder(BranchAggregatorConfig $config, string $externalOrderId): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GrabFoodAdapter][DRY-RUN] acceptOrder', compact('externalOrderId'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner-api.grab.com/grabfood/partner/v1';
        $token   = $config->credentials['access_token'] ?? '';

        return Http::withToken($token)->post("{$baseUrl}/orders/state", [
            'orderID' => $externalOrderId,
            'toState' => 'ACCEPTED',
        ])->successful();
    }

    public function markOrderReady(BranchAggregatorConfig $config, string $externalOrderId): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GrabFoodAdapter][DRY-RUN] markOrderReady', compact('externalOrderId'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://partner-api.grab.com/grabfood/partner/v1';
        $token   = $config->credentials['access_token'] ?? '';

        return Http::withToken($token)->post("{$baseUrl}/orders/mark", [
            'orderID'    => $externalOrderId,
            'markStatus' => 1, // Ready for pickup
        ])->successful();
    }
}