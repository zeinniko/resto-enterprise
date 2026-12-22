<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\OutOfStockException;
use App\Exceptions\TableUnavailableException;
use App\Http\Controllers\Controller;
use App\Models\Floor;
use App\Models\Order;
use App\Models\Table;
use App\Services\OmnichannelOrderService;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use RuntimeException;

class KioskController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    private function noCacheJson(array $payload, int $status = 200): JsonResponse
    {
        return response()
            ->json($payload, $status)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache');
    }

    private function resolveActiveBranch(Request $request): ?object
    {
        $query = DB::table('branches')->where('is_active', true);

        if ($request->filled('branch_id')) {
            return $query->where('id', (int) $request->input('branch_id'))->first();
        }

        return $query->orderBy('id')->first();
    }

    public function bootstrap(Request $request): JsonResponse
    {
        $branch = $this->resolveActiveBranch($request);
        if (!$branch) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Cabang aktif tidak ditemukan.',
            ], 404);
        }

        $openShift = DB::table('shifts')
            ->where('branch_id', $branch->id)
            ->where('status', 'OPEN')
            ->exists();

        $floors = Floor::where('branch_id', $branch->id)
            ->orderBy('id')
            ->get()
            ->map(fn($f) => [
                'id'               => $f->id,
                'name'             => $f->name,
                'layout_image_url' => $f->layout_image_url,
            ]);

        $tables = Table::whereHas('floor', fn($q) => $q->where('branch_id', $branch->id))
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

        return $this->noCacheJson([
            'success' => true,
            'data'    => [
                'branch' => [
                    'id'                  => $branch->id,
                    'code'                => $branch->code,
                    'name'                => $branch->name,
                    'address'             => $branch->address ?? '',
                    // Sinkron dengan PosController::attachBranchTaxRates()
                    'tax_rate'            => (float) ($branch->tax_rate ?? config('pos.tax_rate', 10)),
                    'service_charge_rate' => (float) ($branch->service_charge_rate ?? config('pos.service_charge_rate', 5)),
                ],
                'is_store_open'   => $openShift,
                'catalog_version' => $this->orderService->getCatalogVersion((int) $branch->id),
                'floors'          => $floors,
                'tables'          => $tables,
                'sales_modes'     => $salesModes,
            ],
        ]);
    }

    public function menuCatalog(Request $request): JsonResponse
    {
        $branch = $this->resolveActiveBranch($request);
        if (!$branch) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Cabang aktif tidak ditemukan.',
            ], 404);
        }

        $branchId       = (int) $branch->id;
        $knownVersion   = $request->query('known_version');
        $currentVersion = $this->orderService->getCatalogVersion($branchId);

        if (is_string($knownVersion) && $knownVersion !== '' && hash_equals($currentVersion, $knownVersion)) {
            return $this->noCacheJson([
                'success'   => true,
                'unchanged' => true,
                'version'   => $currentVersion,
                'data'      => null,
            ]);
        }

        $catalog = $this->orderService->getCatalogForBranch($branchId);

        return $this->noCacheJson([
            'success'   => true,
            'unchanged' => false,
            'version'   => $catalog['version'] ?? $currentVersion,
            'data'      => $catalog,
        ]);
    }

    public function submitOrder(Request $request, OmnichannelPaymentService $paymentService): JsonResponse
    {
        $validated = $request->validate([
            'branch_id'            => 'required|integer|exists:branches,id',
            'order_type'           => ['required', Rule::in(['DINE_IN', 'TAKE_AWAY'])],
            'table_id'             => 'nullable|required_if:order_type,DINE_IN|integer|exists:tables,id',
            'customer_name'        => 'nullable|string|max:100',
            'idempotency_key'      => 'nullable|string|max:100',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1|max:99',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        $branchId = (int) $validated['branch_id'];

        $branchActive = DB::table('branches')
            ->where('id', $branchId)
            ->where('is_active', true)
            ->exists();

        if (!$branchActive) {
            return response()->json([
                'success' => false,
                'message' => 'Cabang sedang tidak aktif.',
            ], 422);
        }

        if ($validated['order_type'] === 'DINE_IN') {
            $tableInBranch = DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->where('tables.id', (int) $validated['table_id'])
                ->where('floors.branch_id', $branchId)
                ->exists();

            if (!$tableInBranch) {
                return response()->json([
                    'success' => false,
                    'message' => 'Meja yang dipilih tidak sesuai dengan cabang ini.',
                ], 422);
            }
        }

        $idempotencyKey = $validated['idempotency_key'] ?? null;
        $hasIdempCol    = !empty($idempotencyKey) && Schema::hasColumn('orders', 'idempotency_key');
        $lock           = $hasIdempCol
            ? Cache::lock("kiosk-order:{$branchId}:{$idempotencyKey}", 15)
            : null;

        if ($lock && !$lock->get()) {
            return response()->json([
                'success'    => false,
                'error_code' => 'ORDER_IN_PROGRESS',
                'message'    => 'Pesanan Anda sedang diproses. Mohon tunggu sebentar.',
            ], 409);
        }

        try {
            if ($hasIdempCol) {
                $existing = DB::table('orders')
                    ->where('branch_id', $branchId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($existing && !in_array($existing->status, [Order::STATUS_CANCELLED, Order::STATUS_VOIDED], true)) {
                    return response()->json([
                        'success'    => false,
                        'error_code' => 'DUPLICATE_ORDER',
                        'message'    => $existing->status === Order::STATUS_PAID
                            ? 'Pesanan ini sudah lunas.'
                            : 'Pesanan yang sama sudah dibuat dan menunggu pembayaran.',
                        'data'       => [
                            'order_number' => $existing->order_number,
                            'queue_code'   => substr($existing->order_number, -4),
                            'grand_total'  => (float) $existing->grand_total,
                            'status'       => $existing->status,
                        ],
                    ], 409);
                }
            }

            $checkout = $paymentService->initiateMidtransCheckout([
                ...$validated,
                'channel'         => 'KIOSK',
                'sales_mode_code' => $validated['order_type'],
            ]);

            if ($hasIdempCol) {
                $createdOrderId = data_get($checkout, 'order.id');
                if ($createdOrderId) {
                    DB::table('orders')->where('id', $createdOrderId)->update([
                        'idempotency_key' => $idempotencyKey,
                    ]);
                }
            }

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
        } finally {
            $lock?->release();
        }
    }

    public function receipt(Request $request, string $orderNumber, ReceiptService $receiptService): JsonResponse
    {
        $paperWidth = (string) $request->query('paper', '80mm');
        if (!in_array($paperWidth, ['58mm', '80mm'], true)) {
            $paperWidth = '80mm';
        }

        try {
            $receipt = $receiptService->buildKioskPickupReceipt($orderNumber, $paperWidth);

            return $this->noCacheJson([
                'success' => true,
                'data'    => $receipt,
            ]);
        } catch (RuntimeException $e) {
            return $this->noCacheJson([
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
            ->select('orders.id', 'orders.order_number', 'tables.number as table_number')
            ->first();

        if (!$order) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Nomor pesanan tidak ditemukan.',
            ], 404);
        }

        $detail = $this->orderService->getOrderDetail((int) $order->id);
        if (!$detail) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Detail pesanan tidak ditemukan.',
            ], 404);
        }

        $orderNum = is_array($detail) ? $detail['order_number'] : $detail->order_number;
        $items    = is_array($detail) ? ($detail['items'] ?? []) : ($detail->items ?? []);

        return $this->noCacheJson([
            'success' => true,
            'data'    => [
                'order'      => $detail,
                'queue_code' => substr((string) $orderNum, -4),
                'items'      => $items,
            ],
        ]);
    }

    public function liveKitchenAndQueue(Request $request): JsonResponse
    {
        $branch = $this->resolveActiveBranch($request);
        if (!$branch) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Cabang aktif tidak ditemukan.',
            ], 404);
        }

        $orders = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.branch_id', (int) $branch->id)
            ->whereIn('orders.status', [
                'OPEN',
                Order::STATUS_IN_KITCHEN,
                Order::STATUS_BILL_PRINTED,
                Order::STATUS_PARTIAL_PAID,
                Order::STATUS_SERVED,
                Order::STATUS_PAID,
            ])
            ->where(function ($q) {
                $q->whereDate('orders.created_at', now()->toDateString())
                    ->orWhere('orders.status', Order::STATUS_IN_KITCHEN);
            })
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
                ->where('order_items.is_voided', false)
                ->whereNotIn('order_items.kitchen_status', ['VOID', 'VOIDED'])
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

            $hasPending = $items->contains(fn($i) => in_array($i->kitchen_status, ['PENDING', 'COOKING'], true));
            $hasReady   = $items->contains(fn($i) => $i->kitchen_status === 'READY');

            // READY hanya bila seluruh item non-void sudah siap / tidak ada lagi PENDING/COOKING
            $queueStage = (!$hasPending && $hasReady)
                ? 'READY'
                : ($hasPending ? 'PREPARING' : 'COMPLETED');

            return [
                'id'                => $ord->id,
                'order_number'      => $ord->order_number,
                'queue_code'        => substr($ord->order_number, -4),
                'source'            => $source,
                'order_type'        => $ord->order_type,
                'table_number'      => $ord->table_number,
                'status'            => $ord->status,
                'queue_stage'       => $queueStage,
                'has_partial_ready' => $hasPending && $hasReady,
                'created_at'        => $ord->created_at,
                'items'             => $items->values(),
            ];
        })->filter(fn($o) => $o['items']->isNotEmpty())->values();

        return $this->noCacheJson([
            'success' => true,
            'data'    => [
                'kds_tickets'     => $enrichedOrders->filter(
                    fn($o) => in_array($o['queue_stage'], ['PREPARING', 'READY'], true)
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

    /**
     * CATATAN KEAMANAN: Lindungi route ini dengan auth:sanctum (atau arahkan KDS ke PosController::updateKitchenStatus).
     */
    public function updateKitchenItemStatus(Request $request, int $orderItemId): JsonResponse
    {
        $validated = $request->validate([
            'kitchen_status' => ['required', Rule::in(['PENDING', 'COOKING', 'READY', 'SERVED'])],
        ]);

        $item = DB::table('order_items')->where('id', $orderItemId)->first();
        if (!$item || !empty($item->is_voided) || in_array($item->kitchen_status, ['VOID', 'VOIDED'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Item tidak ditemukan atau sudah di-void.',
            ], 404);
        }

        $order = DB::table('orders')->where('id', $item->order_id)->first();
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        if (in_array($order->status, [Order::STATUS_CANCELLED, Order::STATUS_VOIDED], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Order sudah dibatalkan/di-void.',
            ], 422);
        }

        $now = now();
        DB::table('order_items')
            ->where('id', $orderItemId)
            ->update([
                'kitchen_status' => $validated['kitchen_status'],
                'updated_at'     => $now,
            ]);

        $remainingUnserved = DB::table('order_items')
            ->where('order_id', $item->order_id)
            ->where('is_voided', false)
            ->whereNotIn('kitchen_status', ['SERVED', 'VOID', 'VOIDED'])
            ->count();

        if (!in_array($order->status, [...Order::FINAL_STATUSES, Order::STATUS_BILL_PRINTED, Order::STATUS_PARTIAL_PAID], true)) {
            DB::table('orders')
                ->where('id', $item->order_id)
                ->update([
                    'status'     => $remainingUnserved === 0 ? Order::STATUS_SERVED : Order::STATUS_IN_KITCHEN,
                    'updated_at' => $now,
                ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Status dapur diperbarui ke ' . $validated['kitchen_status'],
        ]);
    }
}