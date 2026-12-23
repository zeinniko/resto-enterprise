<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BranchAggregatorConfig;
use App\Models\MenuChannelPrice;
use App\Models\Order;
use App\Services\Aggregators\AggregatorManager;
use App\Services\OmnichannelOrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AggregatorWebhookController extends Controller
{
    public function __construct(
        private readonly AggregatorManager $manager,
        private readonly OmnichannelOrderService $orderService
    ) {}

    public function handleGoFood(Request $request): JsonResponse
    {
        return $this->processWebhook('GOFOOD', $request);
    }

    public function handleGrabFood(Request $request): JsonResponse
    {
        return $this->processWebhook('GRABFOOD', $request);
    }

    public function handleShopeeFood(Request $request): JsonResponse
    {
        return $this->processWebhook('SHOPEEFOOD', $request);
    }

    private function processWebhook(string $channel, Request $request): JsonResponse
    {
        $adapter = $this->manager->driver($channel);
        $parsed  = $adapter->parseIncomingOrder($request->all());

        if (empty($parsed['external_order_id']) || empty($parsed['external_store_id'])) {
            return response()->json([
                'success' => false,
                'message' => 'Payload tidak lengkap (external_order_id / external_store_id kosong).',
            ], 422);
        }

        $config = BranchAggregatorConfig::where('channel', $channel)
            ->where('external_store_id', $parsed['external_store_id'])
            ->where('is_active', true)
            ->first();

        if (!$config) {
            return response()->json([
                'success' => false,
                'message' => "Outlet {$channel} dengan store_id {$parsed['external_store_id']} belum aktif.",
            ], 404);
        }

        if (!$adapter->verifyWebhookSignature($request, $config)) {
            return response()->json(['success' => false, 'message' => 'Invalid signature.'], 401);
        }

        // Idempotency: jangan buat order duplikat jika webhook di-retry agregator
        $existing = Order::where('channel', $channel)
            ->where('external_order_id', $parsed['external_order_id'])
            ->first();

        if ($existing) {
            return response()->json([
                'success' => true,
                'message' => 'Order sudah tercatat sebelumnya (idempotent).',
                'data'    => ['order_id' => $existing->id, 'order_number' => $existing->order_number],
            ]);
        }

        // Cocokkan external_item_id dengan menu_item_id internal
        $itemsPayload = [];
        foreach ($parsed['items'] as $item) {
            $mapping = MenuChannelPrice::where('branch_id', $config->branch_id)
                ->where('channel', $channel)
                ->where('external_item_id', $item['external_item_id'])
                ->first();

            if ($mapping) {
                $itemsPayload[] = [
                    'menu_item_id' => $mapping->menu_item_id,
                    'qty'          => $item['qty'],
                    'notes'        => $item['notes'],
                ];
            }
        }

        if (empty($itemsPayload)) {
            return response()->json([
                'success' => false,
                'message' => 'Tidak ada item yang cocok dengan mapping menu_channel_prices.',
            ], 422);
        }

        $result = DB::transaction(function () use ($config, $channel, $parsed, $itemsPayload, $adapter) {
            $created = $this->orderService->createOrder([
                'branch_id'  => $config->branch_id,
                'order_type' => Order::TYPE_DELIVERY_AGGREGATOR,
                'channel'    => $channel,
                'items'      => $itemsPayload,
            ]);

            $order = $created['order'];
            $orderId = is_array($order) ? $order['id'] : $order->id;
            $grandTotal = (float) (is_array($order) ? $order['grand_total'] : $order->grand_total);
            $commission = round($grandTotal * ((float) $config->commission_percent / 100), 2);

            DB::table('orders')->where('id', $orderId)->update([
                'external_order_id' => $parsed['external_order_id'],
                'external_short_id' => $parsed['external_short_id'],
                'commission_amount' => $commission,
                'status'            => Order::STATUS_IN_KITCHEN, // Order agregator langsung masuk dapur
                'updated_at'        => now(),
            ]);

            if ($config->auto_accept_order) {
                $adapter->acceptOrder($config, $parsed['external_order_id']);
            }

            return [
                'order_id'          => $orderId,
                'external_order_id' => $parsed['external_order_id'],
                'commission_amount' => $commission,
            ];
        });

        return response()->json([
            'success' => true,
            'message' => "Order {$channel} berhasil diterima dan masuk KDS.",
            'data'    => $result,
        ], 201);
    }
}