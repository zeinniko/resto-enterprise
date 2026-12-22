<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class QueueDisplayController extends Controller
{
    private const ACTIVE_ORDER_STATUSES = ['IN_KITCHEN', 'SERVED', 'PAID'];

    /**
     * Inisialisasi Layar Monitor Antrean (TV Area Tunggu / Counter)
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
                'message' => 'Cabang tidak ditemukan.',
            ], 404);
        }

        return $this->noCacheJson([
            'success' => true,
            'data' => [
                'branch' => [
                    'id' => (int) $branch->id,
                    'code' => (string) ($branch->code ?? ''),
                    'name' => (string) $branch->name,
                    'address' => (string) ($branch->address ?? ''),
                ],
                'server_time' => now()->toIso8601String(),
                'running_text' => "Selamat datang di {$branch->name} • Silakan perhatikan nomor antrean Anda pada layar monitor.",
            ],
        ]);
    }

    /**
     * Fetch Daftar Nomor Antrean Real-Time (Preparing vs Ready)
     * Tersinkronisasi otomatis dengan POS Kasir, QR Table, Kiosk, dan KDS Dapur
     */
    public function active(Request $request): JsonResponse
    {
        $branchId = $this->resolveBranchId($request);
        if (!$branchId || !DB::table('branches')->where('id', $branchId)->exists()) {
            return $this->noCacheJson([
                'success' => false,
                'message' => 'Cabang tidak ditemukan.',
            ], 404);
        }

        // Hanya tampilkan antrean yang sudah dikonfirmasi/lunas. Order Midtrans PENDING tidak muncul di layar TV.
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
                    'preparing' => [],
                    'ready' => [],
                    'latest_call' => null,
                    'stats' => [
                        'preparing_count' => 0,
                        'ready_count' => 0,
                    ],
                ],
            ]);
        }

        $itemsByOrder = DB::table('order_items')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->whereIn('order_items.order_id', $orderIds)
            ->where('order_items.kitchen_status', '!=', 'VOID')
            ->select(
                'order_items.id',
                'order_items.order_id',
                'menu_items.name as menu_name',
                'order_items.qty',
                'order_items.notes',
                'order_items.kitchen_status',
                'order_items.updated_at'
            )
            ->get()
            ->groupBy('order_id');

        $preparing = collect();
        $ready = collect();
        $now = Carbon::now();

        foreach ($orders as $ord) {
            $items = $itemsByOrder->get((int) $ord->id, collect());
            if ($items->isEmpty()) {
                continue;
            }

            $readyItems = $items->where('kitchen_status', 'READY');
            $preparingItems = $items->whereIn('kitchen_status', ['PENDING', 'COOKING']);

            // Abaikan order yang seluruh itemnya sudah SERVED
            if ($readyItems->isEmpty() && $preparingItems->isEmpty()) {
                continue;
            }

            $orderNumber = (string) $ord->order_number;
            $source = str_starts_with($orderNumber, 'QR-')
                ? 'QR_TABLE'
                : (str_starts_with($orderNumber, 'KSK-') ? 'KIOSK' : 'POS_KASIR');

            // Ekstrak nama pelanggan jika ada prefix [Nama] atau [KIOSK: Nama] pada item mana pun
            $firstNoteWithLabel = $items->pluck('notes')->filter()->first();
            $customerName = $this->extractCustomerLabel($firstNoteWithLabel);

            $basePayload = [
                'id' => (int) $ord->id,
                'order_number' => $orderNumber,
                'queue_code' => substr($orderNumber, -4),
                'source' => $source,
                'order_type' => $ord->order_type,
                'table_number' => $ord->table_number,
                'customer_name' => $customerName,
                'total_items' => (int) $items->sum('qty'),
                'elapsed_minutes' => max(0, (int) Carbon::parse($ord->created_at)->diffInMinutes($now)),
            ];

            if ($readyItems->isNotEmpty()) {
                $latestReadyAt = $readyItems->max('updated_at');
                $timestamp = $latestReadyAt ? (strtotime((string) $latestReadyAt) ?: time()) : time();

                $ready->push(array_merge($basePayload, [
                    'stage' => 'READY',
                    'ready_items_count' => (int) $readyItems->sum('qty'),
                    'pending_items_count' => (int) $preparingItems->sum('qty'),
                    'called_at' => $latestReadyAt,
                    // Token unik berubah setiap kali item baru siap atau di-recall (memicu chime di UI)
                    'call_token' => $ord->id . '_' . $timestamp,
                ]));
            } else {
                $preparing->push(array_merge($basePayload, [
                    'stage' => 'PREPARING',
                    'preparing_items_count' => (int) $preparingItems->sum('qty'),
                    'cooking_count' => (int) $items->where('kitchen_status', 'COOKING')->sum('qty'),
                    'pending_count' => (int) $items->where('kitchen_status', 'PENDING')->sum('qty'),
                ]));
            }
        }

        // Urutkan antrean READY berdasarkan yang paling baru dipanggil (teratas)
        $sortedReady = $ready->sortByDesc('called_at')->values();
        $sortedPreparing = $preparing->values();

        return $this->noCacheJson([
            'success' => true,
            'data' => [
                'preparing' => $sortedPreparing,
                'ready' => $sortedReady,
                'latest_call' => $sortedReady->first(),
                'stats' => [
                    'preparing_count' => $sortedPreparing->count(),
                    'ready_count' => $sortedReady->count(),
                ],
            ],
        ]);
    }

    /**
     * Tandai Pesanan Sudah Diambil Pelanggan / Diantar ke Meja (READY -> SERVED)
     */
    public function markCollected(int $order): JsonResponse
    {
        return DB::transaction(function () use ($order) {
            $orderRow = DB::table('orders')->where('id', $order)->lockForUpdate()->first();
            if (!$orderRow) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan tidak ditemukan.',
                ], 404);
            }

            if (!in_array($orderRow->status, self::ACTIVE_ORDER_STATUSES, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan belum dikonfirmasi/lunas atau sudah dibatalkan.',
                ], 422);
            }

            $updatedCount = DB::table('order_items')
                ->where('order_id', $order)
                ->where('kitchen_status', 'READY')
                ->update([
                    'kitchen_status' => 'SERVED',
                    'updated_at' => now(),
                ]);

            if ($updatedCount === 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Tidak ada item berstatus READY untuk ditandai diambil.',
                ], 422);
            }

            $totalActiveItems = DB::table('order_items')
                ->where('order_id', $order)
                ->where('kitchen_status', '!=', 'VOID')
                ->count();

            $remainingUnserved = DB::table('order_items')
                ->where('order_id', $order)
                ->whereNotIn('kitchen_status', ['SERVED', 'VOID'])
                ->count();

            if ($totalActiveItems > 0 && $remainingUnserved === 0) {
                DB::table('orders')
                    ->where('id', $order)
                    ->where('status', 'IN_KITCHEN')
                    ->update([
                        'status' => 'SERVED',
                        'updated_at' => now(),
                    ]);
            }

            return response()->json([
                'success' => true,
                'message' => "Antrean {$orderRow->order_number} ditandai sudah diambil.",
            ]);
        });
    }

    /**
     * Panggil Ulang Nomor Antrean di Monitor TV (Memicu ulang animasi & suara chime)
     */
    public function recall(int $order): JsonResponse
    {
        return DB::transaction(function () use ($order) {
            $orderRow = DB::table('orders')->where('id', $order)->lockForUpdate()->first();
            if (!$orderRow) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan tidak ditemukan.',
                ], 404);
            }

            if (!in_array($orderRow->status, self::ACTIVE_ORDER_STATUSES, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan belum dikonfirmasi/lunas atau sudah dibatalkan.',
                ], 422);
            }

            $updated = DB::table('order_items')
                ->where('order_id', $order)
                ->where('kitchen_status', 'READY')
                ->update([
                    'updated_at' => now(),
                ]);

            if ($updated === 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Belum ada item yang berstatus READY untuk dipanggil.',
                ], 422);
            }

            return response()->json([
                'success' => true,
                'message' => 'Memanggil ulang nomor antrean ' . substr((string) $orderRow->order_number, -4),
            ]);
        });
    }

    /**
     * Ekstrak label nama pemesan dari prefix catatan item (jika ada)
     */
    private function extractCustomerLabel(?string $note): ?string
    {
        if (!$note) {
            return null;
        }

        if (preg_match('/^\[(?:KIOSK:\s*)?([^\]]+)\]/i', trim($note), $matches)) {
            $label = trim($matches[1]);
            return strtoupper($label) === 'KIOSK' ? null : $label;
        }

        return null;
    }

    private function resolveBranchId(Request $request): ?int
    {
        $raw = $request->query('branch_id');
        if (is_numeric($raw) && (int) $raw > 0) {
            return (int) $raw;
        }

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