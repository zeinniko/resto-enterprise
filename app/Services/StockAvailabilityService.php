<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

class StockAvailabilityService
{
    /**
     * Mengecek apakah seluruh item yang diminta masih tersedia berdasarkan stok fisik aktual.
     * Wajib dipanggil di dalam DB::transaction() dengan lockForUpdate() agar bebas race condition.
     *
     * Return array item yang tidak mencukupi (kosong [] jika semua aman).
     */
    public function validateItems(int $branchId, array $items): array
    {
        if (empty($items)) {
            return [];
        }

        // 1. Pecah request items (termasuk paket combo) ke kebutuhan bahan baku
        $requestedMenuIds = collect($items)->pluck('menu_item_id')->unique()->all();
        $menuNames = DB::table('menu_items')
            ->whereIn('id', $requestedMenuIds)
            ->pluck('name', 'id')
            ->toArray();

        $packages = DB::table('menu_packages')
            ->whereIn('menu_item_id', $requestedMenuIds)
            ->get(['id', 'menu_item_id'])
            ->keyBy('menu_item_id');

        $packageItems = DB::table('menu_package_items')
            ->whereIn('menu_package_id', $packages->pluck('id'))
            ->get(['menu_package_id', 'menu_item_id', 'qty'])
            ->groupBy('menu_package_id');

        $menuQtyMap = [];
        foreach ($items as $item) {
            $menuId = (int) $item['menu_item_id'];
            $qty = (float) $item['qty'];

            if ($packages->has($menuId)) {
                $pkgId = $packages->get($menuId)->id;
                foreach ($packageItems->get($pkgId, []) as $pi) {
                    $subId = (int) $pi->menu_item_id;
                    $menuQtyMap[$subId] = ($menuQtyMap[$subId] ?? 0) + ($qty * (float) $pi->qty);
                }
            } else {
                $menuQtyMap[$menuId] = ($menuQtyMap[$menuId] ?? 0) + $qty;
            }
        }

        // 2. Ambil resep untuk semua menu yang terlibat
        $recipes = DB::table('recipe_items')
            ->whereIn('menu_item_id', array_keys($menuQtyMap))
            ->get(['menu_item_id', 'ingredient_id', 'quantity', 'waste_percentage']);

        if ($recipes->isEmpty()) {
            return []; // Menu tanpa resep (tidak melacak stok bahan)
        }

        $ingredientIds = $recipes->pluck('ingredient_id')->unique()->all();

        // 3. Kunci & hitung stok fisik aktual di cabang ini
        $physicalStock = DB::table('stock_batches')
            ->where('branch_id', $branchId)
            ->whereIn('ingredient_id', $ingredientIds)
            ->where('current_qty', '>', 0)
            ->lockForUpdate()
            ->select('ingredient_id', DB::raw('SUM(current_qty) as total_qty'))
            ->groupBy('ingredient_id')
            ->pluck('total_qty', 'ingredient_id')
            ->map(fn ($v) => (float) $v)
            ->toArray();

        // 4. Simulasikan pemakaian stok per item agar kita tahu persis menu mana yang kurang
        $remainingStock = $physicalStock;
        $shortages = [];

        foreach ($items as $item) {
            $menuId = (int) $item['menu_item_id'];
            $reqQty = (int) $item['qty'];

            // Kumpulkan kebutuhan bahan per 1 porsi menu ini
            $subMenuCounts = [];
            if ($packages->has($menuId)) {
                foreach ($packageItems->get($packages->get($menuId)->id, []) as $pi) {
                    $subId = (int) $pi->menu_item_id;
                    $subMenuCounts[$subId] = ($subMenuCounts[$subId] ?? 0) + (float) $pi->qty;
                }
            } else {
                $subMenuCounts[$menuId] = 1;
            }

            $perPortionIngredients = [];
            foreach ($subMenuCounts as $subId => $multiplier) {
                foreach ($recipes->where('menu_item_id', $subId) as $rec) {
                    $wasteFactor = 1 + ((float) ($rec->waste_percentage ?? 0) / 100);
                    $ingId = (int) $rec->ingredient_id;
                    $perPortionIngredients[$ingId] = ($perPortionIngredients[$ingId] ?? 0)
                        + ((float) $rec->quantity * $wasteFactor * $multiplier);
                }
            }

            if (empty($perPortionIngredients)) {
                continue;
            }

            // Hitung maksimal porsi yang masih bisa dibuat dari sisa stok fisik saat ini
            $maxAvailable = PHP_INT_MAX;
            foreach ($perPortionIngredients as $ingId => $neededPerPortion) {
                if ($neededPerPortion <= 0) {
                    continue;
                }
                $available = $remainingStock[$ingId] ?? 0.0;
                $possible = (int) floor(($available + 0.0001) / $neededPerPortion);
                $maxAvailable = min($maxAvailable, $possible);
            }

            if ($maxAvailable < $reqQty) {
                $shortages[] = [
                    'menu_item_id' => $menuId,
                    'menu_name' => $menuNames[$menuId] ?? "Menu #{$menuId}",
                    'requested_qty' => $reqQty,
                    'available_qty' => max(0, $maxAvailable),
                    'message' => $maxAvailable <= 0
                        ? "Produk sudah habis dibeli pelanggan lain."
                        : "Tersisa {$maxAvailable} porsi saja (diminta {$reqQty}).",
                ];
            } else {
                // Kurangi simulasi agar item lain yang memakai bahan yang sama ikut terhitung
                foreach ($perPortionIngredients as $ingId => $neededPerPortion) {
                    $remainingStock[$ingId] = ($remainingStock[$ingId] ?? 0.0) - ($neededPerPortion * $reqQty);
                }
            }
        }

        return $shortages;
    }
}