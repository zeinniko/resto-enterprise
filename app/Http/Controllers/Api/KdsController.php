<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class KdsController extends Controller
{
    /**
     * Inisialisasi Layar KDS Dapur (Cabang & Daftar Station Dapur/Bar)
     */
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

        $stations = Schema::hasTable('stations')
            ? DB::table('stations')
            ->where('branch_id', $branch->id)
            ->select('id', 'name', 'code')
            ->orderBy('id')
            ->get()
            : collect();

        return response()->json([
            'success' => true,
            'data' => [
                'branch' => [
                    'id' => $branch->id,
                    'code' => $branch->code,
                    'name' => $branch->name,
                ],
                'stations' => $stations,
                'server_time' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Fetch Tiket Pesanan Masuk untuk KDS Dapur (dari POS Kasir, QR Table, & Kiosk)
     */
    public function orders(Request $request): JsonResponse
    {
        $branchId = $request->query('branch_id')
            ?? DB::table('branches')->where('is_active', true)->value('id');

        $stationId = $request->query('station_id');
        $statusFilter = $request->query('status'); // ALL, PENDING, COOKING, READY

        // Di dalam KdsController::orders()
        $orders = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.branch_id', $branchId)
            // HANYA tampilkan order yang sudah dikonfirmasi ke dapur (IN_KITCHEN/SERVED) atau sudah lunas (PAID).
            // Order 'PENDING' (belum bayar Midtrans) WAJIB dikecualikan.
            ->whereIn('orders.status', ['IN_KITCHEN', 'SERVED', 'PAID'])
            ->where('orders.created_at', '>=', now()->subHours(24))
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
        if ($orderIds->isEmpty()) {
            return response()->json([
                'success' => true,
                'data' => [
                    'tickets' => [],
                    'summary' => [
                        'total_tickets' => 0,
                        'pending_items' => 0,
                        'cooking_items' => 0,
                        'ready_items' => 0,
                    ],
                ],
            ]);
        }

        $hasStationOnMenu = Schema::hasColumn('menu_items', 'station_id');
        $hasStationOnCategory = Schema::hasColumn('menu_items', 'category_id')
            && Schema::hasTable('categories')
            && Schema::hasColumn('categories', 'station_id');

        $itemsQuery = DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->whereIn('order_items.order_id', $orderIds)
            ->where('order_items.kitchen_status', '!=', 'VOID');

        if ($hasStationOnCategory) {
            $itemsQuery->leftJoin('categories', 'menu_items.category_id', '=', 'categories.id');
        }

        if ($stationId) {
            if ($hasStationOnMenu) {
                $itemsQuery->where('menu_items.station_id', $stationId);
            } elseif ($hasStationOnCategory) {
                $itemsQuery->where('categories.station_id', $stationId);
            }
        }

        $selectFields = [
            'order_items.id',
            'order_items.order_id',
            'menu_items.code as menu_code',
            'menu_items.name as menu_name',
            'order_items.qty',
            'order_items.notes',
            'order_items.kitchen_status',
            'order_items.created_at',
            'order_items.updated_at',
        ];

        if ($hasStationOnMenu) {
            $selectFields[] = 'menu_items.station_id as station_id';
        } elseif ($hasStationOnCategory) {
            $selectFields[] = 'categories.station_id as station_id';
        }

        $allItems = $itemsQuery->select($selectFields)->get();

        // Hitung summary item aktif di dapur hari ini
        $pendingCount = $allItems->where('kitchen_status', 'PENDING')->sum('qty');
        $cookingCount = $allItems->where('kitchen_status', 'COOKING')->sum('qty');
        $readyCount = $allItems->where('kitchen_status', 'READY')->sum('qty');

        // Hanya tampilkan tiket yang masih memiliki item aktif di dapur (kecuali diminta SERVED)
        $activeKitchenStatuses = ($statusFilter && $statusFilter !== 'ALL')
            ? [$statusFilter]
            : ['PENDING', 'COOKING', 'READY'];

        $itemsByOrder = $allItems
            ->whereIn('kitchen_status', $activeKitchenStatuses)
            ->groupBy('order_id');

        $now = Carbon::now();
        $tickets = $orders->map(function ($ord) use ($itemsByOrder, $now) {
            $items = $itemsByOrder->get($ord->id, collect());
            if ($items->isEmpty()) {
                return null;
            }

            $source = str_starts_with($ord->order_number, 'QR-')
                ? 'QR_TABLE'
                : (str_starts_with($ord->order_number, 'KSK-') ? 'KIOSK' : 'POS_KASIR');

            $createdAt = Carbon::parse($ord->created_at);
            $elapsedMinutes = (int) $createdAt->diffInMinutes($now);

            return [
                'id' => $ord->id,
                'order_number' => $ord->order_number,
                'queue_code' => substr($ord->order_number, -4),
                'source' => $source,
                'order_type' => $ord->order_type,
                'table_number' => $ord->table_number,
                'order_status' => $ord->status,
                'created_at' => $ord->created_at,
                'elapsed_minutes' => $elapsedMinutes,
                'is_overdue' => $elapsedMinutes >= 15,
                'items' => $items->values(),
            ];
        })->filter()->values();

        return response()->json([
            'success' => true,
            'data' => [
                'tickets' => $tickets,
                'summary' => [
                    'total_tickets' => $tickets->count(),
                    'pending_items' => (int) $pendingCount,
                    'cooking_items' => (int) $cookingCount,
                    'ready_items' => (int) $readyCount,
                ],
            ],
        ]);
    }

    /**
     * Update Status Masak per Item (PENDING -> COOKING -> READY -> SERVED)
     */
    public function updateItemStatus(Request $request, int $orderItem): JsonResponse
    {
        $validated = $request->validate([
            'kitchen_status' => 'required|in:PENDING,COOKING,READY,SERVED',
        ]);


        $item = DB::table('order_items')->where('id', $orderItem)->first();
        if (!$item) {
            return response()->json([
                'success' => false,
                'message' => 'Item pesanan tidak ditemukan.',
            ], 404);
        }


        $orderStatus = DB::table('orders')->where('id', $item->order_id)->value('status');
        if (in_array($orderStatus, ['PENDING', 'CANCELLED'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan belum dibayar (PENDING) atau sudah dibatalkan.',
            ], 422);
        }

        DB::table('order_items')
            ->where('id', $orderItem)
            ->update([
                'kitchen_status' => $validated['kitchen_status'],
                'updated_at' => now(),
            ]);

        $this->syncOrderKitchenCompletion($item->order_id);

        return response()->json([
            'success' => true,
            'message' => "Status item diperbarui menjadi {$validated['kitchen_status']}.",
        ]);
    }

    /**
     * Bump 1 Tiket Order Sekaligus (misal semua item PENDING -> COOKING atau COOKING -> READY/SERVED)
     */
    public function bumpOrder(Request $request, int $order): JsonResponse
    {
        $validated = $request->validate([
            'target_status' => 'required|in:COOKING,READY,SERVED',
            'station_id' => 'nullable|integer',
        ]);

        $orderRow = DB::table('orders')->where('id', $order)->first();
        if (!$orderRow) {
            return response()->json([
                'success' => false,
                'message' => 'Order tidak ditemukan.',
            ], 404);
        }

        $query = DB::table('order_items')
            ->where('order_id', $order)
            ->whereNotIn('kitchen_status', ['VOID', 'SERVED']);

        if (!empty($validated['station_id']) && Schema::hasColumn('menu_items', 'station_id')) {
            $menuIds = DB::table('menu_items')
                ->where('station_id', $validated['station_id'])
                ->pluck('id');
            $query->whereIn('menu_item_id', $menuIds);
        }

        $query->update([
            'kitchen_status' => $validated['target_status'],
            'updated_at' => now(),
        ]);

        $this->syncOrderKitchenCompletion($order);

        return response()->json([
            'success' => true,
            'message' => "Seluruh item pada {$orderRow->order_number} diperbarui ke {$validated['target_status']}.",
        ]);
    }

    /**
     * Recall Item yang Terlanjur Selesai Kembali ke Status COOKING
     */
    public function recallItem(int $orderItem): JsonResponse
    {
        $item = DB::table('order_items')->where('id', $orderItem)->first();
        if (!$item) {
            return response()->json([
                'success' => false,
                'message' => 'Item tidak ditemukan.',
            ], 404);
        }

        DB::table('order_items')
            ->where('id', $orderItem)
            ->update([
                'kitchen_status' => 'COOKING',
                'updated_at' => now(),
            ]);

        DB::table('orders')
            ->where('id', $item->order_id)
            ->where('status', 'SERVED')
            ->update([
                'status'     => 'IN_KITCHEN',
                'updated_at' => now(),
            ]);

        return response()->json([
            'success' => true,
            'message' => 'Item dikembalikan ke antrean COOKING.',
        ]);
    }

    /**
     * Sinkronisasi status header orders bila seluruh item dapur sudah SERVED
     */
    private function syncOrderKitchenCompletion(int $orderId): void
    {
        $remainingUnserved = DB::table('order_items')
            ->where('order_id', $orderId)
            ->whereNotIn('kitchen_status', ['SERVED', 'VOID'])
            ->count();

        if ($remainingUnserved === 0) {
            DB::table('orders')
                ->where('id', $orderId)
                ->whereNotIn('status', ['PAID', 'CANCELLED'])
                ->update([
                    'status' => 'SERVED',
                    'updated_at' => now(),
                ]);
        }
    }

    public function kitchenTicket(Request $request, int $order, \App\Services\ReceiptService $receiptService): JsonResponse
{
    $stationId = $request->query('station_id') ? (int) $request->query('station_id') : null;
    $paperWidth = (string) $request->query('paper', '80mm');
    $isReprint = $request->boolean('reprint', false);

    try {
        $ticket = $receiptService->buildKitchenCheckerTicket($order, $stationId, $paperWidth, $isReprint);

        return response()->json([
            'success' => true,
            'data'    => $ticket,
        ]);
    } catch (\RuntimeException $e) {
        return response()->json([
            'success' => false,
            'message' => $e->getMessage(),
        ], 422);
    }
}
}
