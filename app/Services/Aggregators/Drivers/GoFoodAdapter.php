<?php

namespace App\Services\Aggregators\Drivers;

use App\Models\BranchAggregatorConfig;
use App\Services\Aggregators\Contracts\AggregatorAdapterInterface;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GoFoodAdapter implements AggregatorAdapterInterface
{
    public function getChannelName(): string
    {
        return 'GOFOOD';
    }

    public function verifyWebhookSignature(Request $request, BranchAggregatorConfig $config): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            return true;
        }

        $secret = $config->credentials['webhook_secret'] ?? null;
        $signature = $request->header('X-Go-Signature');

        if (!$secret || !$signature) {
            return false;
        }

        $computed = hash_hmac('sha256', $request->getContent(), $secret);
        return hash_equals($computed, $signature);
    }

    public function parseIncomingOrder(array $payload): array
    {
        $order = $payload['order'] ?? $payload;
        $items = [];

        foreach ($order['order_items'] ?? [] as $item) {
            $items[] = [
                'external_item_id' => (string) ($item['id'] ?? $item['external_id'] ?? ''),
                'qty'              => (int) ($item['quantity'] ?? 1),
                'notes'            => $item['notes'] ?? null,
                'unit_price'       => (float) ($item['price'] ?? 0),
            ];
        }

        return [
            'external_order_id' => (string) ($order['order_number'] ?? $order['id'] ?? ''),
            'external_short_id' => $order['short_order_id'] ?? null,
            'external_store_id' => (string) ($order['outlet_id'] ?? ''),
            'customer_name'     => $order['customer']['name'] ?? 'GoFood Customer',
            'notes'             => $order['notes'] ?? null,
            'items'             => $items,
        ];
    }

    public function syncCatalog(BranchAggregatorConfig $config, array $items): array
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GoFoodAdapter][DRY-RUN] syncCatalog', [
                'store_id'   => $config->external_store_id,
                'item_count' => count($items),
            ]);
            return ['success' => true, 'dry_run' => true, 'synced' => count($items)];
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://api.gobiz.co.id';
        $token   = $config->credentials['access_token'] ?? '';

        $response = Http::withToken($token)
            ->post("{$baseUrl}/integrations/gofood/outlets/{$config->external_store_id}/v2/catalog", [
                'items' => $items,
            ]);

        return ['success' => $response->successful(), 'body' => $response->json()];
    }

    public function updateItemAvailability(BranchAggregatorConfig $config, string $externalItemId, bool $isAvailable): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GoFoodAdapter][DRY-RUN] updateItemAvailability', compact('externalItemId', 'isAvailable'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://api.gobiz.co.id';
        $token   = $config->credentials['access_token'] ?? '';

        return Http::withToken($token)
            ->put("{$baseUrl}/integrations/gofood/outlets/{$config->external_store_id}/v2/catalog/items/{$externalItemId}/availability", [
                'in_stock' => $isAvailable,
            ])->successful();
    }

    public function acceptOrder(BranchAggregatorConfig $config, string $externalOrderId): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GoFoodAdapter][DRY-RUN] acceptOrder', compact('externalOrderId'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://api.gobiz.co.id';
        $token   = $config->credentials['access_token'] ?? '';

        return Http::withToken($token)
            ->post("{$baseUrl}/integrations/gofood/outlets/{$config->external_store_id}/v1/orders/{$externalOrderId}/accept")
            ->successful();
    }

    public function markOrderReady(BranchAggregatorConfig $config, string $externalOrderId): bool
    {
        if (config('services.aggregators.dry_run', true)) {
            Log::info('[GoFoodAdapter][DRY-RUN] markOrderReady', compact('externalOrderId'));
            return true;
        }

        $baseUrl = $config->credentials['base_url'] ?? 'https://api.gobiz.co.id';
        $token   = $config->credentials['access_token'] ?? '';

        return Http::withToken($token)
            ->post("{$baseUrl}/integrations/gofood/outlets/{$config->external_store_id}/v1/orders/{$externalOrderId}/ready")
            ->successful();
    }
}