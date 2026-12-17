<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class QueueDisplayController extends Controller
{
    /**
     * Inisialisasi Layar Monitor Antrean (TV Area Tunggu / Counter)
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

        return response()->json([
            'success' => true,
            'data' => [
                'branch' => [
                    'id' => $branch->id,
                    'code' => $branch->code,
                    'name' => $branch->name,
                    'address' => $branch->address ?? '',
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
        $branchId = $request->query('branch_id')
            ?? DB::table('branches')->where('is_active', true)->value('id');

        // Di dalam QueueDisplayController::active()
$orders = DB::table('orders')
->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
->where('orders.branch_id', $branchId)
// Hanya tampilkan antrean yang sudah dikonfirmasi/lunas. Order Midtrans PENDING tidak muncul di layar TV.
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
            $items = $itemsByOrder->get($ord->id, collect());
            if ($items->isEmpty()) {
                continue;
            }

            $readyItems = $items->where('kitchen_status', 'READY');
            $preparingItems = $items->whereIn('kitchen_status', ['PENDING', 'COOKING']);

            // Abaikan order yang seluruh itemnya sudah SERVED
            if ($readyItems->isEmpty() && $preparingItems->isEmpty()) {
                continue;
            }

            $source = str_starts_with($ord->order_number, 'QR-')
                ? 'QR_TABLE'
                : (str_starts_with($ord->order_number, 'KSK-') ? 'KIOSK' : 'POS_KASIR');

            // Ekstrak nama pelanggan jika ada prefix [Nama] atau [KIOSK: Nama] di catatan item pertama
            $customerName = $this->extractCustomerLabel($items->first()->notes ?? null);

            $basePayload = [
                'id' => $ord->id,
                'order_number' => $ord->order_number,
                'queue_code' => substr($ord->order_number, -4),
                'source' => $source,
                'order_type' => $ord->order_type,
                'table_number' => $ord->table_number,
                'customer_name' => $customerName,
                'total_items' => (int) $items->sum('qty'),
                'elapsed_minutes' => (int) Carbon::parse($ord->created_at)->diffInMinutes($now),
            ];

            if ($readyItems->isNotEmpty()) {
                $latestReadyAt = $readyItems->max('updated_at');
                $ready->push(array_merge($basePayload, [
                    'stage' => 'READY',
                    'ready_items_count' => (int) $readyItems->sum('qty'),
                    'pending_items_count' => (int) $preparingItems->sum('qty'),
                    'called_at' => $latestReadyAt,
                    // Token unik berubah setiap kali item baru siap atau di-recall (memicu chime di UI)
                    'call_token' => $ord->id . '_' . strtotime((string) $latestReadyAt),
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

        return response()->json([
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
        $orderRow = DB::table('orders')->where('id', $order)->first();
        if (!$orderRow) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan tidak ditemukan.',
            ], 404);
        }

        DB::table('order_items')
            ->where('order_id', $order)
            ->where('kitchen_status', 'READY')
            ->update([
                'kitchen_status' => 'SERVED',
                'updated_at' => now(),
            ]);

        $remainingUnserved = DB::table('order_items')
            ->where('order_id', $order)
            ->whereNotIn('kitchen_status', ['SERVED', 'VOID'])
            ->count();

        if ($remainingUnserved === 0) {
            DB::table('orders')
                ->where('id', $order)
                ->whereNotIn('status', ['PAID', 'CANCELLED'])
                ->update([
                    'status' => 'SERVED',
                    'updated_at' => now(),
                ]);
        }

        return response()->json([
            'success' => true,
            'message' => "Antrean {$orderRow->order_number} ditandai sudah diambil.",
        ]);
    }

    /**
     * Panggil Ulang Nomor Antrean di Monitor TV (Memicu ulang animasi & suara chime)
     */
    public function recall(int $order): JsonResponse
    {
        $orderRow = DB::table('orders')->where('id', $order)->first();
        if (!$orderRow) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan tidak ditemukan.',
            ], 404);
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
            'message' => "Memanggil ulang nomor antrean " . substr($orderRow->order_number, -4),
        ]);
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
}