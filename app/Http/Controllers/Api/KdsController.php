<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\ReceiptService;
use App\Support\BranchAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class KdsController extends Controller
{
    private const ACTIVE_ORDER_STATUSES = ['IN_KITCHEN', 'SERVED', 'PAID'];

    /**
     * Login khusus terminal KDS Dapur (SUPER_ADMIN, BRANCH_MANAGER, KITCHEN_STAFF).
     * TIDAK melonggarkan POST /api/pos/pin-login.
     */
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'login'    => 'required|string|max:120',
            'password' => 'nullable|string|max:120',
            'pin'      => 'nullable|string|max:20',
        ]);

        if (empty($validated['password']) && empty($validated['pin'])) {
            return response()->json([
                'success' => false,
                'message' => 'Password atau PIN wajib diisi.',
            ], 422);
        }

        $throttleKey = 'kds-login:' . Str::lower($validated['login']) . '|' . $request->ip();
        if (RateLimiter::tooManyAttempts($throttleKey, 8)) {
            return response()->json([
                'success' => false,
                'message' => 'Terlalu banyak percobaan login. Silakan coba lagi beberapa saat.',
            ], 429);
        }

        $user = User::query()
            ->where('email', $validated['login'])
            ->orWhere('username', $validated['login'])
            ->first();

        $credentialOk = false;
        if ($user) {
            if (!empty($validated['password']) && $user->password && Hash::check($validated['password'], $user->password)) {
                $credentialOk = true;
            } elseif (!empty($validated['pin']) && $user->pin && Hash::check($validated['pin'], $user->pin)) {
                $credentialOk = true;
            }
        }

        if (!$user || !$credentialOk) {
            RateLimiter::hit($throttleKey, 60);
            return response()->json([
                'success' => false,
                'message' => 'Kredensial KDS tidak valid.',
            ], 401);
        }

        RateLimiter::clear($throttleKey);

        if (!$user->is_active) {
            return response()->json([
                'success' => false,
                'message' => 'Akun Anda sedang nonaktif.',
            ], 403);
        }

        if (!$user->canAccessKds()) {
            return response()->json([
                'success' => false,
                'message' => 'Role Anda tidak memiliki akses ke KDS.',
            ], 403);
        }

        $allowedBranchIds = $user->allowedBranchIds();
        if (!$user->isSuperAdmin() && empty($allowedBranchIds)) {
            return response()->json([
                'success' => false,
                'message' => 'Akun Anda belum memiliki akses cabang untuk KDS.',
            ], 403);
        }

        $token = $user->createToken('kds-terminal')->plainTextToken;
        $branches = DB::table('branches')
            ->whereIn('id', $allowedBranchIds)
            ->select('id', 'code', 'name')
            ->orderBy('name')
            ->get();

        return $this->noCacheJson([
            'success' => true,
            'data' => [
                'token' => $token,
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'username' => $user->username,
                    'role' => $user->role,
                    'is_super_admin' => $user->isSuperAdmin(),
                ],
                'branches' => $branches,
            ],
        ]);
    }

    /**
     * Inisialisasi Layar KDS Dapur (Cabang & Daftar Station Dapur/Bar)
     */
    public function bootstrap(Request $request): JsonResponse
    {
        $branchId = $this->resolveBranchId($request);

        $branch = $branchId
            ? DB::table('branches')->where('id', $branchId)->first()
            : null;

        if (!$branch) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Cabang aktif tidak ditemukan.',
            ], 404);
        }

        $stations = collect();
        if (Schema::hasTable('stations')) {
            $hasStationBranch = Schema::hasColumn('stations', 'branch_id');
            $hasStationCode = Schema::hasColumn('stations', 'code');
            $hasStationActive = Schema::hasColumn('stations', 'is_active');

            $stationQuery = DB::table('stations')->orderBy('id');

            if ($hasStationBranch) {
                $stationQuery->where('branch_id', $branch->id);
            }
            if ($hasStationActive) {
                $stationQuery->where('is_active', true);
            }

            $selectCols = $hasStationCode ? ['id', 'name', 'code'] : ['id', 'name'];
            $stations = $stationQuery->select($selectCols)->get()->map(function ($st) {
                return [
                    'id' => (int) $st->id,
                    'name' => (string) $st->name,
                    'code' => isset($st->code) ? (string) $st->code : '',
                ];
            })->values();
        }

        return $this->noCacheJson([
            'success' => true,
            'data' => [
                'branch' => [
                    'id' => (int) $branch->id,
                    'code' => (string) ($branch->code ?? ''),
                    'name' => (string) $branch->name,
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
        $branchId = $this->resolveBranchId($request);
        if (!$branchId || !DB::table('branches')->where('id', $branchId)->exists()) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Cabang tidak ditemukan.',
            ], 404);
        }

        $rawStationId = $request->query('station_id');
        $stationId = (is_numeric($rawStationId) && (int) $rawStationId > 0)
            ? (int) $rawStationId
            : null;

        $rawStatus = strtoupper(trim((string) $request->query('status', 'ALL')));
        $statusFilter = in_array($rawStatus, ['PENDING', 'COOKING', 'READY', 'SERVED'], true)
            ? $rawStatus
            : 'ALL';

        // Hanya tampilkan order yang sudah dikonfirmasi ke dapur (IN_KITCHEN/SERVED) atau lunas (PAID).
        // Order 'PENDING' (belum bayar Midtrans), 'CANCELLED', 'VOIDED' wajib dikecualikan.
        $orders = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.branch_id', $branchId)
            ->whereIn('orders.status', self::ACTIVE_ORDER_STATUSES)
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
            return $this->noCacheJson([
                'success' => true,
                'data' => [
                    'tickets' => [],
                    'summary' => [
                        'total_tickets' => 0,
                        'total_active_tickets' => 0,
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
            ->whereNotIn('order_items.kitchen_status', ['VOID', 'VOIDED']);

        if (Schema::hasColumn('order_items', 'is_voided')) {
            $itemsQuery->where(function ($q) {
                $q->where('order_items.is_voided', false)->orWhereNull('order_items.is_voided');
            });
        }

        if ($hasStationOnCategory) {
            $itemsQuery->leftJoin('categories', 'menu_items.category_id', '=', 'categories.id');
        }

        if ($stationId !== null) {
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

        $allItems = $itemsQuery->select($selectFields)->get()->map(function ($it) {
            $it->id = (int) $it->id;
            $it->order_id = (int) $it->order_id;
            $it->qty = (int) $it->qty;
            if (property_exists($it, 'station_id') && $it->station_id !== null) {
                $it->station_id = (int) $it->station_id;
            }
            return $it;
        });

        // Summary item & tiket aktif lintas status dapur (PENDING/COOKING/READY)
        $pendingCount = (int) $allItems->where('kitchen_status', 'PENDING')->sum('qty');
        $cookingCount = (int) $allItems->where('kitchen_status', 'COOKING')->sum('qty');
        $readyCount = (int) $allItems->where('kitchen_status', 'READY')->sum('qty');
        $totalActiveTickets = $allItems
            ->whereIn('kitchen_status', ['PENDING', 'COOKING', 'READY'])
            ->pluck('order_id')
            ->unique()
            ->count();

        $activeKitchenStatuses = ($statusFilter !== 'ALL')
            ? [$statusFilter]
            : ['PENDING', 'COOKING', 'READY'];

        $itemsByOrder = $allItems
            ->whereIn('kitchen_status', $activeKitchenStatuses)
            ->groupBy('order_id');

        $now = Carbon::now();
        $tickets = $orders->map(function ($ord) use ($itemsByOrder, $now) {
            $items = $itemsByOrder->get((int) $ord->id, collect());
            if ($items->isEmpty()) {
                return null;
            }

            $source = str_starts_with($ord->order_number, 'QR-')
                ? 'QR_TABLE'
                : (str_starts_with($ord->order_number, 'KSK-') ? 'KIOSK' : 'POS_KASIR');

            $createdAt = Carbon::parse($ord->created_at);
            $elapsedMinutes = max(0, (int) $createdAt->diffInMinutes($now));

            return [
                'id' => (int) $ord->id,
                'order_number' => (string) $ord->order_number,
                'queue_code' => substr((string) $ord->order_number, -4),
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

        return $this->noCacheJson([
            'success' => true,
            'data' => [
                'tickets' => $tickets,
                'summary' => [
                    'total_tickets' => $tickets->count(),
                    'total_active_tickets' => $totalActiveTickets,
                    'pending_items' => $pendingCount,
                    'cooking_items' => $cookingCount,
                    'ready_items' => $readyCount,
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

        return DB::transaction(function () use ($validated, $orderItem) {
            $item = DB::table('order_items')->where('id', $orderItem)->lockForUpdate()->first();
            if (!$item) {
                return response()->json([
                    'success' => false,
                    'message' => 'Item pesanan tidak ditemukan.',
                ], 404);
            }

            if (in_array($item->kitchen_status, ['VOID', 'VOIDED'], true) || (!empty($item->is_voided))) {
                return response()->json([
                    'success' => false,
                    'message' => 'Item sudah dibatalkan (VOID) dan tidak bisa diproses.',
                ], 422);
            }

            $orderRow = DB::table('orders')->where('id', $item->order_id)->first();
            if (!$orderRow) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan tidak ditemukan.',
                ], 404);
            }
            BranchAccess::assertBranchAllowed(request()->user(), (int) $orderRow->branch_id);
            $orderStatus = $orderRow->status;
            if (!in_array($orderStatus, self::ACTIVE_ORDER_STATUSES, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan belum dikonfirmasi/lunas atau sudah dibatalkan.',
                ], 422);
            }

            DB::table('order_items')
                ->where('id', $orderItem)
                ->update([
                    'kitchen_status' => $validated['kitchen_status'],
                    'updated_at' => now(),
                ]);

            $this->syncOrderKitchenCompletion((int) $item->order_id);

            return response()->json([
                'success' => true,
                'message' => "Status item diperbarui menjadi {$validated['kitchen_status']}.",
            ]);
        });
    }

    /**
     * Bump 1 Tiket Order Sekaligus (Forward-only agar item yang sudah READY tidak mundur ke COOKING)
     */
    public function bumpOrder(Request $request, int $order): JsonResponse
    {
        $validated = $request->validate([
            'target_status' => 'required|in:COOKING,READY,SERVED',
            'station_id' => 'nullable|integer|min:1',
        ]);

        return DB::transaction(function () use ($validated, $order) {
            $orderRow = DB::table('orders')->where('id', $order)->lockForUpdate()->first();
            if (!$orderRow) {
                return response()->json([
                    'success' => false,
                    'message' => 'Order tidak ditemukan.',
                ], 404);
            }
            BranchAccess::assertBranchAllowed(request()->user(), (int) $orderRow->branch_id);

            if (!in_array($orderRow->status, self::ACTIVE_ORDER_STATUSES, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Order belum dibayar/dikonfirmasi atau sudah dibatalkan.',
                ], 422);
            }

            // Hanya majukan status ke depan
            $allowedFromStatuses = match ($validated['target_status']) {
                'COOKING' => ['PENDING'],
                'READY' => ['PENDING', 'COOKING'],
                'SERVED' => ['PENDING', 'COOKING', 'READY'],
            };

            $query = DB::table('order_items')
                ->where('order_id', $order)
                ->whereIn('kitchen_status', $allowedFromStatuses);

            if (!empty($validated['station_id'])) {
                $stationId = (int) $validated['station_id'];
                $hasStationOnMenu = Schema::hasColumn('menu_items', 'station_id');
                $hasStationOnCategory = Schema::hasColumn('menu_items', 'category_id')
                    && Schema::hasTable('categories')
                    && Schema::hasColumn('categories', 'station_id');

                if ($hasStationOnMenu) {
                    $menuIds = DB::table('menu_items')
                        ->where('station_id', $stationId)
                        ->pluck('id');
                    $query->whereIn('menu_item_id', $menuIds);
                } elseif ($hasStationOnCategory) {
                    $menuIds = DB::table('menu_items')
                        ->join('categories', 'menu_items.category_id', '=', 'categories.id')
                        ->where('categories.station_id', $stationId)
                        ->pluck('menu_items.id');
                    $query->whereIn('menu_item_id', $menuIds);
                }
            }

            $updatedCount = $query->update([
                'kitchen_status' => $validated['target_status'],
                'updated_at' => now(),
            ]);

            $this->syncOrderKitchenCompletion($order);

            return response()->json([
                'success' => true,
                'updated_count' => $updatedCount,
                'message' => $updatedCount > 0
                    ? "{$updatedCount} item pada {$orderRow->order_number} diperbarui ke {$validated['target_status']}."
                    : "Tidak ada item yang perlu diperbarui ke {$validated['target_status']}.",
            ]);
        });
    }

    /**
     * Recall Item yang Terlanjur READY/SERVED Kembali ke Status COOKING
     */
    public function recallItem(int $orderItem): JsonResponse
    {
        return DB::transaction(function () use ($orderItem) {
            $item = DB::table('order_items')->where('id', $orderItem)->lockForUpdate()->first();
            if (!$item) {
                return response()->json([
                    'success' => false,
                    'message' => 'Item tidak ditemukan.',
                ], 404);
            }

            if (!in_array($item->kitchen_status, ['READY', 'SERVED'], true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Hanya item berstatus READY atau SERVED yang dapat di-recall.',
                ], 422);
            }

            $orderRow = DB::table('orders')->where('id', $item->order_id)->first();
            if (!$orderRow) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan tidak ditemukan.',
                ], 404);
            }
            BranchAccess::assertBranchAllowed(request()->user(), (int) $orderRow->branch_id);
            $orderStatus = $orderRow->status;
            if (!in_array($orderStatus, self::ACTIVE_ORDER_STATUSES, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan belum dikonfirmasi/lunas atau sudah dibatalkan.',
                ], 422);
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
                    'status' => 'IN_KITCHEN',
                    'updated_at' => now(),
                ]);

            return response()->json([
                'success' => true,
                'message' => 'Item dikembalikan ke antrean COOKING.',
            ]);
        });
    }

    /**
     * Cetak Tiket Dapur / Checker Thermal
     */
    public function kitchenTicket(Request $request, int $order, ReceiptService $receiptService): JsonResponse
    {
        $orderRow = DB::table('orders')->where('id', $order)->first();
        if (!$orderRow) {
            return response()->json([
                'success' => false,
                'message' => 'Order tidak ditemukan.',
            ], 404);
        }
        BranchAccess::assertBranchAllowed($request->user(), (int) $orderRow->branch_id);

        $stationId = $request->query('station_id') && is_numeric($request->query('station_id'))
            ? (int) $request->query('station_id')
            : null;
        $paperWidth = (string) $request->query('paper', '80mm');
        $isReprint = $request->boolean('reprint', false);

        try {
            $ticket = $receiptService->buildKitchenCheckerTicket($order, $stationId, $paperWidth, $isReprint);

            return $this->noCacheJson([
                'success' => true,
                'data' => $ticket,
            ]);
        } catch (\RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Sinkronisasi status header orders bila seluruh item aktif dapur sudah SERVED
     */
    private function syncOrderKitchenCompletion(int $orderId): void
    {
        $hasIsVoided = Schema::hasColumn('order_items', 'is_voided');

        $totalActiveItemsQuery = DB::table('order_items')
            ->where('order_id', $orderId)
            ->whereNotIn('kitchen_status', ['VOID', 'VOIDED']);
        if ($hasIsVoided) {
            $totalActiveItemsQuery->where(function ($q) {
                $q->where('is_voided', false)->orWhereNull('is_voided');
            });
        }
        $totalActiveItems = $totalActiveItemsQuery->count();

        if ($totalActiveItems === 0) {
            return;
        }

        $remainingUnservedQuery = DB::table('order_items')
            ->where('order_id', $orderId)
            ->whereNotIn('kitchen_status', ['SERVED', 'VOID', 'VOIDED']);
        if ($hasIsVoided) {
            $remainingUnservedQuery->where(function ($q) {
                $q->where('is_voided', false)->orWhereNull('is_voided');
            });
        }
        $remainingUnserved = $remainingUnservedQuery->count();

        if ($remainingUnserved === 0) {
            DB::table('orders')
                ->where('id', $orderId)
                ->where('status', 'IN_KITCHEN')
                ->update([
                    'status' => 'SERVED',
                    'updated_at' => now(),
                ]);
        }
    }

    private function resolveBranchId(Request $request): ?int
    {
        $user = $request->user();
        $allowed = BranchAccess::resolveFilterBranchIds($request, 'branch_id');

        if ($allowed !== null) {
            return $allowed[0] ?? null;
        }

        // SUPER_ADMIN tanpa filter branch_id: gunakan cabang aktif pertama
        $query = DB::table('branches');
        if (Schema::hasColumn('branches', 'is_active')) {
            $query->where('is_active', true);
        }

        $id = $query->value('id');
        return $id !== null ? (int) $id : null;
    }

    private function noCacheJson(array $payload, int $status = 200): JsonResponse
    {
        return response()
            ->json($payload, $status)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache');
    }
}