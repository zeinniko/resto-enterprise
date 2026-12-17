<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\OmnichannelOrderService;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use App\Exceptions\OutOfStockException;
use App\Exceptions\TableUnavailableException;

class KioskController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    public function bootstrap(Request $request): JsonResponse
    {
        $branchId = $request->query('branch_id')
            ?? DB::table('branches')->where('is_active', true)->value('id');

        $branch = DB::table('branches')->where('id', $branchId)->first();
        if (!$branch) {
            return response()->json([
                'success' => false,
                'message' => 'Cabang tidak ditemukan.',
            ], 404);
        }

        $openShift = DB::table('shifts')
            ->where('branch_id', $branch->id)
            ->where('status', 'OPEN')
            ->orderByDesc('id')
            ->first();

        $floors = \App\Models\Floor::where('branch_id', $branch->id)
            ->orderBy('id')
            ->get()
            ->map(fn($f) => [
                'id'               => $f->id,
                'name'             => $f->name,
                'layout_image_url' => $f->layout_image_url,
            ]);

        $tables = \App\Models\Table::whereHas('floor', fn($q) => $q->where('branch_id', $branch->id))
            ->with('floor:id,name')
            ->orderBy('floor_id')
            ->orderBy('id')
            ->get()
            ->map(fn($t) => [
                'id'         => $t->id,
                'floor_id'   => $t->floor_id,
                'floor_name' => $t->floor?->name ?? 'Area Utama',
                'number'     => $t->number,
                'capacity'   => $t->capacity,
                'status'     => $t->status,
                'pos_x'      => $t->pos_x,
                'pos_y'      => $t->pos_y,
                'shape'      => $t->shape ?? 'ROUNDED',
            ]);

        $salesModes = Schema::hasTable('sales_modes')
            ? DB::table('sales_modes')
            ->where('is_active', true)
            ->whereIn('code', ['DINE_IN', 'TAKE_AWAY'])
            ->get()
            : collect();

        return response()->json([
            'success' => true,
            'data'    => [
                'branch'        => [
                    'id'                  => $branch->id,
                    'code'                => $branch->code,
                    'name'                => $branch->name,
                    'address'             => $branch->address ?? '',
                    'tax_rate'            => (float) config('pos.tax_rate', 10),
                    'service_charge_rate' => (float) config('pos.service_charge_rate', 5),
                ],
                'is_store_open' => (bool) $openShift,
                'floors'        => $floors,
                'tables'        => $tables,
                'sales_modes'   => $salesModes,
            ],
        ]);
    }

    public function menuCatalog(Request $request): JsonResponse
    {
        $branchId = (int) ($request->query('branch_id')
            ?? DB::table('branches')->where('is_active', true)->value('id'));

        return response()->json([
            'success' => true,
            'data'    => $this->orderService->getCatalogForBranch($branchId),
        ]);
    }

    public function submitOrder(Request $request, OmnichannelPaymentService $paymentService): JsonResponse
    {
        $validated = $request->validate([
            'branch_id'            => 'required|integer|exists:branches,id',
            'order_type'           => 'required|in:DINE_IN,TAKE_AWAY',
            'table_id'             => 'nullable|integer|exists:tables,id',
            'customer_name'        => 'nullable|string|max:100',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1|max:99',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        try {
            $checkout = $paymentService->initiateMidtransCheckout([
                ...$validated,
                'channel'         => 'KIOSK',
                'sales_mode_code' => $validated['order_type'],
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Silakan selesaikan pembayaran melalui Midtrans.',
                'data'    => $checkout,
            ], 201);
        } catch (OutOfStockException $e) {
            return response()->json([
                'success'            => false,
                'error_code'         => 'OUT_OF_STOCK',
                'message'            => $e->getMessage(),
                'out_of_stock_items' => $e->shortages,
            ], 422);
        } catch (TableUnavailableException $e) {
            return response()->json([
                'success'    => false,
                'error_code' => 'TABLE_UNAVAILABLE',
                'message'    => $e->getMessage(),
                'table_id'   => $e->tableId,
                'table_no'   => $e->tableNumber,
            ], 422);
        } catch (RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }
    
    public function receipt(Request $request, string $orderNumber, ReceiptService $receiptService): JsonResponse
    {
        $paperWidth = $request->query('paper', '80mm');

        try {
            $receipt = $receiptService->buildKioskPickupReceipt($orderNumber, $paperWidth);

            return response()->json([
                'success' => true,
                'data'    => $receipt,
            ]);
        } catch (\RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }
    public function orderStatus(string $orderNumber): JsonResponse
    {
        $order = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.order_number', $orderNumber)
            ->select('orders.*', 'tables.number as table_number')
            ->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => 'Nomor pesanan tidak ditemukan.',
            ], 404);
        }

        $detail = $this->orderService->getOrderDetail($order->id);

        return response()->json([
            'success' => true,
            'data'    => [
                'order'      => $detail,
                'queue_code' => substr($detail->order_number, -4),
                'items'      => $detail->items,
            ],
        ]);
    }


    public function liveKitchenAndQueue(Request $request): JsonResponse
    {
        $branchId = $request->query('branch_id')
            ?? DB::table('branches')->where('is_active', true)->value('id');

        $orders = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.branch_id', $branchId)
            ->whereIn('orders.status', ['IN_KITCHEN', 'SERVED', 'PAID'])
            ->whereDate('orders.created_at', now()->toDateString())
            ->select(
                'orders.id',
                'orders.order_number',
                'orders.order_type',
                'orders.status',
                'orders.created_at',
                'tables.number as table_number'
            )
            ->orderBy('orders.id')
            ->get();

        $orderIds = $orders->pluck('id');
        $itemsByOrder = $orderIds->isNotEmpty()
            ? DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->whereIn('order_items.order_id', $orderIds)
            ->where('order_items.kitchen_status', '!=', 'VOID')
            ->select(
                'order_items.id',
                'order_items.order_id',
                'menu_items.name as menu_name',
                'order_items.qty',
                'order_items.notes',
                'order_items.kitchen_status'
            )
            ->get()
            ->groupBy('order_id')
            : collect();

        $enrichedOrders = $orders->map(function ($ord) use ($itemsByOrder) {
            $items = $itemsByOrder->get($ord->id, collect());
            $source = str_starts_with($ord->order_number, 'QR-')
                ? 'QR_TABLE'
                : (str_starts_with($ord->order_number, 'KSK-') ? 'KIOSK' : 'POS_KASIR');

            $hasPending = $items->contains(fn($i) => in_array($i->kitchen_status, ['PENDING', 'COOKING']));
            $hasReady = $items->contains(fn($i) => $i->kitchen_status === 'READY');

            return [
                'id'           => $ord->id,
                'order_number' => $ord->order_number,
                'queue_code'   => substr($ord->order_number, -4),
                'source'       => $source,
                'order_type'   => $ord->order_type,
                'table_number' => $ord->table_number,
                'status'       => $ord->status,
                'queue_stage'  => $hasReady ? 'READY' : ($hasPending ? 'PREPARING' : 'COMPLETED'),
                'created_at'   => $ord->created_at,
                'items'        => $items->values(),
            ];
        })->filter(fn($o) => $o['items']->isNotEmpty())->values();

        return response()->json([
            'success' => true,
            'data'    => [
                'kds_tickets'     => $enrichedOrders->filter(
                    fn($o) => in_array($o['queue_stage'], ['PREPARING', 'READY'])
                )->values(),
                'queue_preparing' => $enrichedOrders->filter(
                    fn($o) => $o['queue_stage'] === 'PREPARING'
                )->values(),
                'queue_ready'     => $enrichedOrders->filter(
                    fn($o) => $o['queue_stage'] === 'READY'
                )->values(),
            ],
        ]);
    }

    public function updateKitchenItemStatus(Request $request, int $orderItemId): JsonResponse
    {
        $validated = $request->validate([
            'kitchen_status' => 'required|in:PENDING,COOKING,READY,SERVED',
        ]);

        $item = DB::table('order_items')->where('id', $orderItemId)->first();
        if (!$item) {
            return response()->json(['success' => false, 'message' => 'Item tidak ditemukan.'], 404);
        }

        DB::table('order_items')
            ->where('id', $orderItemId)
            ->update([
                'kitchen_status' => $validated['kitchen_status'],
                'updated_at'     => now(),
            ]);

        $remainingUnserved = DB::table('order_items')
            ->where('order_id', $item->order_id)
            ->whereNotIn('kitchen_status', ['SERVED', 'VOID'])
            ->count();

        if ($remainingUnserved === 0) {
            DB::table('orders')
                ->where('id', $item->order_id)
                ->where('status', '!=', 'PAID')
                ->update(['status' => 'SERVED', 'updated_at' => now()]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Status dapur diperbarui ke ' . $validated['kitchen_status'],
        ]);
    }
}
