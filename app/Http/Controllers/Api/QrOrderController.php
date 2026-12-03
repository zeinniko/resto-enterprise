<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Table;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class QrOrderController extends Controller
{
    /**
     * Halaman utama QR Order (otomatis memilih meja default atau dari ?table_id=)
     */
    public function index(Request $request): Response
    {
        $tableId = $request->query('table_id');
        $table = $tableId
            ? DB::table('tables')->where('id', $tableId)->first()
            : DB::table('tables')->orderBy('id')->first();

        return $this->renderQrPage($table);
    }

    /**
     * Halaman QR Order spesifik meja (misal: /qr-order/8 atau /qr-order/MEJA-08)
     */
    public function showTable(string $tableIdentifier): Response
    {
        $table = DB::table('tables')
            ->where('id', $tableIdentifier)
            ->orWhere('number', $tableIdentifier)
            ->first();

        abort_if(!$table, 404, 'Meja tidak ditemukan atau QR sudah tidak berlaku.');

        return $this->renderQrPage($table);
    }

    /**
     * Render Inertia View beserta data cabang, meja, katalog & active order meja
     */
    private function renderQrPage(?object $table): Response
    {
        $floor = $table
            ? DB::table('floors')->where('id', $table->floor_id)->first()
            : null;

        $branchId = $floor->branch_id ?? DB::table('branches')->where('is_active', true)->value('id');
        $branch = DB::table('branches')->where('id', $branchId)->first();

        // Daftar seluruh meja cabang (untuk switcher demo / ganti meja)
        $availableTables = DB::table('tables')
            ->join('floors', 'tables.floor_id', '=', 'floors.id')
            ->where('floors.branch_id', $branchId)
            ->select('tables.id', 'tables.number', 'tables.capacity', 'tables.status', 'floors.name as floor_name')
            ->orderBy('floors.id')
            ->orderBy('tables.number')
            ->get();

        // Katalog Menu Aktif + Extras + Estimasi Porsi Stok FEFO
        $menus = DB::table('menu_items')
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        $extrasByMenu = Schema::hasTable('menu_extras')
            ? DB::table('menu_extras')
            ->where('is_active', true)
            ->get()
            ->groupBy('menu_item_id')
            : collect();

        $recipesByMenu = Schema::hasTable('recipes')
            ? DB::table('recipes')->get()->keyBy('menu_item_id')
            : collect();

        $recipeItemsByRecipe = Schema::hasTable('recipe_items')
            ? DB::table('recipe_items')->get()->groupBy('recipe_id')
            : collect();

        $stockByItem = ($branchId && Schema::hasTable('stock_batches'))
            ? DB::table('stock_batches')
            ->where('branch_id', $branchId)
            ->where('current_qty', '>', 0)
            ->select('item_id', DB::raw('SUM(current_qty) as total_qty'))
            ->groupBy('item_id')
            ->pluck('total_qty', 'item_id')
            : collect();

        $catalogMenus = $menus->map(function ($m, $idx) use ($extrasByMenu, $recipesByMenu, $recipeItemsByRecipe, $stockByItem) {
            $recipe = $recipesByMenu->get($m->id);
            $availablePortions = null;

            if ($recipe) {
                $ingredients = $recipeItemsByRecipe->get($recipe->id, collect());
                if ($ingredients->isNotEmpty()) {
                    $minPortions = PHP_INT_MAX;
                    $yieldQty = max(1, (float) ($recipe->yield_qty ?? 1));

                    foreach ($ingredients as $ing) {
                        $wasteFactor = 1 + ((float) ($ing->waste_percentage ?? 0) / 100);
                        $needed = (((float) ($ing->quantity ?? $ing->qty ?? 0)) * $wasteFactor) / $yieldQty;

                        if ($needed <= 0) {
                            continue;
                        }
                        $avail = (float) ($stockByItem->get($ing->item_id, 0));
                        $minPortions = min($minPortions, (int) floor($avail / $needed));
                    }
                    $availablePortions = $minPortions === PHP_INT_MAX ? null : max(0, $minPortions);
                }
            }

            return [
                'id' => $m->id,
                'code' => $m->code,
                'name' => $m->name,
                'description' => $m->description ?? 'Disajikan hangat langsung dari dapur kami.',
                'price' => (float) $m->selling_price,
                'is_popular' => $idx < 3,
                'available_portions' => $availablePortions,
                'is_in_stock' => $availablePortions === null || $availablePortions > 0,
                'extras' => ($extrasByMenu->get($m->id, collect()))->map(fn($e) => [
                    'id' => $e->id,
                    'name' => $e->name,
                    'price' => (float) $e->price,
                ])->values(),
            ];
        })->values();

        // Paket Combo Aktif
        $packages = [];
        if (Schema::hasTable('menu_packages')) {
            $rawPackages = DB::table('menu_packages')->where('is_active', true)->get();
            $pkgItems = Schema::hasTable('menu_package_items')
                ? DB::table('menu_package_items')
                ->join('menu_items', 'menu_package_items.menu_item_id', '=', 'menu_items.id')
                ->select('menu_package_items.menu_package_id', 'menu_items.name', 'menu_package_items.qty')
                ->get()
                ->groupBy('menu_package_id')
                : collect();

            $packages = $rawPackages->map(fn($p) => [
                'id' => $p->id,
                'menu_item_id' => $p->menu_item_id,
                'name' => $p->name,
                'price' => (float) $p->package_price,
                'items' => ($pkgItems->get($p->id, collect()))->map(fn($i) => [
                    'name' => $i->name,
                    'qty' => (int) $i->qty,
                ])->values(),
            ])->values();
        }

        // Cek apakah meja saat ini punya Open Bill (pesanan Dine-In yang belum lunas)
        $activeOrder = null;
        if ($table && $branchId) {
            $orderRow = DB::table('orders')
                ->where('branch_id', $branchId)
                ->where('table_id', $table->id)
                ->whereIn('status', ['OPEN', 'SENT_TO_KITCHEN', 'SERVED'])
                ->orderByDesc('id')
                ->first();

            if ($orderRow) {
                $orderItems = DB::table('order_items')
                    ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
                    ->where('order_items.order_id', $orderRow->id)
                    ->where('order_items.kitchen_status', '!=', 'VOID')
                    ->select(
                        'order_items.id',
                        'menu_items.name as menu_name',
                        'order_items.qty',
                        'order_items.unit_price',
                        'order_items.subtotal',
                        'order_items.notes',
                        'order_items.kitchen_status'
                    )
                    ->get();

                $activeOrder = [
                    'id' => $orderRow->id,
                    'order_number' => $orderRow->order_number,
                    'status' => $orderRow->status,
                    'subtotal' => (float) $orderRow->subtotal,
                    'service_charge_amount' => (float) $orderRow->service_charge_amount,
                    'tax_amount' => (float) $orderRow->tax_amount,
                    'grand_total' => (float) $orderRow->grand_total,
                    'items' => $orderItems,
                ];
            }
        }

        return Inertia::render('SelfOrderingQRView', [
            'branch' => [
                'id' => $branch->id ?? null,
                'name' => $branch->name ?? 'Gourmet Resto',
                'address' => $branch->address ?? '',
                'tax_rate' => (float) config('pos.tax_rate', 10),
                'service_charge_rate' => (float) config('pos.service_charge_rate', 5),
            ],
            'table' => $table ? [
                'id' => $table->id,
                'number' => $table->number,
                'capacity' => $table->capacity,
                'status' => $table->status,
                'floor_name' => $floor->name ?? 'Area Utama',
            ] : null,
            'availableTables' => $availableTables,
            'menus' => $catalogMenus,
            'packages' => $packages,
            'activeOrder' => $activeOrder,
        ]);
    }

    /**
     * Terima pesanan mandiri pelanggan dari QR Meja & kirim langsung ke KDS Dapur
     */
    public function submitOrder(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => 'required|integer|exists:branches,id',
            'table_id' => 'required|integer|exists:tables,id',
            'customer_name' => 'nullable|string|max:100',
            'items' => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty' => 'required|integer|min:1|max:99',
            'items.*.notes' => 'nullable|string|max:255',
            'items.*.extra_ids' => 'nullable|array',
            'items.*.extra_ids.*' => 'integer',
        ]);

        // Pastikan ada shift kasir yang terbuka di cabang ini
        $openShift = DB::table('shifts')
            ->where('branch_id', $validated['branch_id'])
            ->where('status', 'OPEN')
            ->orderByDesc('id')
            ->first();

        if (!$openShift) {
            return back()->withErrors([
                'order' => 'Maaf, terminal kasir cabang belum dibuka. Silakan hubungi staf kami.',
            ]);
        }

        $dineInMode = DB::table('sales_modes')->where('code', 'DINE_IN')->first();
        $markupPct = (float) ($dineInMode->markup_percentage ?? 0);

        DB::transaction(function () use ($validated, $openShift, $dineInMode, $markupPct) {
            // Cek apakah meja sudah memiliki Open Bill yang aktif
            $existingOrder = DB::table('orders')
                ->where('branch_id', $validated['branch_id'])
                ->where('table_id', $validated['table_id'])
                ->whereIn('status', ['OPEN', 'SENT_TO_KITCHEN', 'SERVED'])
                ->orderByDesc('id')
                ->first();

            if ($existingOrder) {
                $orderId = $existingOrder->id;
            } else {
                $orderNumber = 'QR-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
                $orderId = DB::table('orders')->insertGetId([
                    'branch_id' => $validated['branch_id'],
                    'shift_id' => $openShift->id,
                    'table_id' => $validated['table_id'],
                    'sales_mode_id' => $dineInMode->id ?? null,
                    'order_number' => $orderNumber,
                    'order_type' => 'DINE_IN',
                    'status' => 'SENT_TO_KITCHEN',
                    'subtotal' => 0,
                    'discount_amount' => 0,
                    'service_charge_amount' => 0,
                    'tax_amount' => 0,
                    'grand_total' => 0,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                DB::table('tables')
                    ->where('id', $validated['table_id'])
                    ->update(['status' => 'OCCUPIED', 'updated_at' => now()]);
            }

            // Simpan item pesanan + extras ke order_items
            $customerPrefix = !empty($validated['customer_name'])
                ? '[' . trim($validated['customer_name']) . '] '
                : '';

            foreach ($validated['items'] as $row) {
                $menu = DB::table('menu_items')->where('id', $row['menu_item_id'])->first();
                $basePrice = round((float) $menu->selling_price * (1 + $markupPct / 100), 2);

                $extraIds = $row['extra_ids'] ?? [];
                $extras = (!empty($extraIds) && Schema::hasTable('menu_extras'))
                    ? DB::table('menu_extras')->whereIn('id', $extraIds)->get()
                    : collect();

                $extrasTotal = (float) $extras->sum('price');
                $unitPrice = $basePrice + $extrasTotal;
                $lineSubtotal = $unitPrice * (int) $row['qty'];

                $extraNames = $extras->pluck('name')->implode(', ');
                $fullNote = trim(
                    $customerPrefix
                        . ($extraNames ? "+ {$extraNames}. " : '')
                        . ($row['notes'] ?? '')
                );

                $orderItemId = DB::table('order_items')->insertGetId([
                    'order_id' => $orderId,
                    'menu_item_id' => $menu->id,
                    'qty' => (int) $row['qty'],
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSubtotal,
                    'notes' => $fullNote !== '' ? $fullNote : null,
                    'kitchen_status' => 'PENDING',
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                if (Schema::hasTable('order_item_extras') && $extras->isNotEmpty()) {
                    foreach ($extras as $ext) {
                        DB::table('order_item_extras')->insert([
                            'order_item_id' => $orderItemId,
                            'menu_extra_id' => $ext->id,
                            'price' => $ext->price,
                            'created_at' => now(),
                            'updated_at' => now(),
                        ]);
                    }
                }
            }

            // Hitung ulang total order (Subtotal + Service Charge + PB1)
            $subtotal = (float) DB::table('order_items')
                ->where('order_id', $orderId)
                ->where('kitchen_status', '!=', 'VOID')
                ->sum('subtotal');

            $discount = (float) (DB::table('orders')->where('id', $orderId)->value('discount_amount') ?? 0);
            $netSubtotal = max(0, $subtotal - $discount);

            $scRate = (float) config('pos.service_charge_rate', 5);
            $taxRate = (float) config('pos.tax_rate', 10);

            $serviceCharge = round($netSubtotal * ($scRate / 100), 2);
            $taxAmount = round(($netSubtotal + $serviceCharge) * ($taxRate / 100), 2);
            $grandTotal = round($netSubtotal + $serviceCharge + $taxAmount, 2);

            DB::table('orders')->where('id', $orderId)->update([
                'status' => 'SENT_TO_KITCHEN',
                'subtotal' => $subtotal,
                'service_charge_amount' => $serviceCharge,
                'tax_amount' => $taxAmount,
                'grand_total' => $grandTotal,
                'updated_at' => now(),
            ]);
        });

        return back()->with('success', 'Pesanan berhasil dikirim ke dapur!');
    }
}
