<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Carbon\Carbon;

class EnterpriseRestoDummySeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            $now = Carbon::now();
            $today = $now->format('Y-m-d');
            $yesterday = $now->copy()->subDay()->format('Y-m-d');
            $currentPeriod = $now->format('Y-m');
            $lastPeriod = $now->copy()->subMonth()->format('Y-m');

            // =========================================================================
            // 1. BRANDS (Page: Brands)
            // =========================================================================
            $brandId = $this->upsertGetId('brands', ['code' => 'RSO-MAIN'], [
                'code' => 'RSO-MAIN',
                'name' => 'Rasa Nusantara Group',
                'description' => 'Induk Brand Restoran & Kopi Modern',
                'is_active' => true,
            ]);

            // =========================================================================
            // 2. BRANCHES (Page: Branches)
            // =========================================================================
            $mainBranchId = $this->upsertGetId('branches', ['code' => 'PLG-01'], [
                'brand_id' => $brandId,
                'code' => 'PLG-01',
                'name' => 'Outlet Pusat Sudirman',
                'address' => 'Jl. Jend. Sudirman No. 45, Palembang',
                'phone' => '0711-351001',
                'tax_rate' => 10,
                'service_charge_rate' => 5,
                'is_active' => true,
            ]);

            $secondBranchId = $this->upsertGetId('branches', ['code' => 'PLG-02'], [
                'brand_id' => $brandId,
                'code' => 'PLG-02',
                'name' => 'Outlet Cabang Kambang Iwak',
                'address' => 'Jl. Tasik No. 12, Bukit Kecil, Palembang',
                'phone' => '0711-351002',
                'tax_rate' => 10,
                'service_charge_rate' => 5,
                'is_active' => true,
            ]);

            // =========================================================================
            // 3. USERS & BRANCH USERS (Page: BranchUsers)
            // =========================================================================
            $adminId = $this->upsertGetId('users', ['email' => 'admin@resto-erp.local'], [
                'name' => 'Admin Finance & HR',
                'username' => 'superadmin',
                'email' => 'admin@resto-erp.local',
                'phone' => '081271001001',
                'pin' => Hash::make('123456'),
                'password' => Hash::make('password'),
                'role' => 'SUPER_ADMIN',
                'is_active' => true,
            ]);

            $cashierUserId = $this->upsertGetId('users', ['email' => 'kasir1@resto-erp.local'], [
                'name' => 'Siti Rahmawati (Kasir)',
                'username' => 'kasir1',
                'email' => 'kasir1@resto-erp.local',
                'phone' => '081271002003',
                'pin' => Hash::make('111111'),
                'password' => Hash::make('password'),
                'role' => 'CASHIER',
                'is_active' => true,
            ]);

            $managerUserId = $this->upsertGetId('users', ['email' => 'manager2@resto-erp.local'], [
                'name' => 'Rizky Pratama (Manager)',
                'username' => 'manager1',
                'email' => 'manager2@resto-erp.local',
                'phone' => '081271002001',
                'pin' => Hash::make('222222'),
                'password' => Hash::make('password'),
                'role' => 'BRANCH_MANAGER',
                'is_active' => true,
            ]);

            $branchUserTable = $this->resolveTable(['branch_users', 'branch_user']);
            if ($branchUserTable) {
                $buSeeds = [
                    ['branch_id' => $mainBranchId, 'user_id' => $adminId, 'role' => 'SUPER_ADMIN', 'is_default' => true, 'is_active' => true],
                    ['branch_id' => $secondBranchId, 'user_id' => $adminId, 'role' => 'SUPER_ADMIN', 'is_default' => false, 'is_active' => true],
                    ['branch_id' => $mainBranchId, 'user_id' => $cashierUserId, 'role' => 'CASHIER', 'is_default' => true, 'is_active' => true],
                    ['branch_id' => $secondBranchId, 'user_id' => $managerUserId, 'role' => 'BRANCH_MANAGER', 'is_default' => true, 'is_active' => true],
                ];
                foreach ($buSeeds as $bu) {
                    $exists = DB::table($branchUserTable)
                        ->where('branch_id', $bu['branch_id'])
                        ->where('user_id', $bu['user_id'])
                        ->exists();
                    if (!$exists) {
                        DB::table($branchUserTable)->insert($this->filterColumns($branchUserTable, array_merge($bu, [
                            'created_at' => $now,
                            'updated_at' => $now,
                        ])));
                    }
                }
            }

            // =========================================================================
            // 4. UNITS (Page: Units)
            // =========================================================================
            $unitTable = $this->resolveTable(['units', 'item_units']);
            $units = [];
            if ($unitTable) {
                $unitSeeds = [
                    ['code' => 'KG', 'name' => 'Kilogram', 'symbol' => 'kg'],
                    ['code' => 'GR', 'name' => 'Gram', 'symbol' => 'gr'],
                    ['code' => 'LTR', 'name' => 'Liter', 'symbol' => 'L'],
                    ['code' => 'ML', 'name' => 'Mililiter', 'symbol' => 'ml'],
                    ['code' => 'PCS', 'name' => 'Pieces / Buah', 'symbol' => 'pcs'],
                    ['code' => 'PORSI', 'name' => 'Porsi Siap Saji', 'symbol' => 'porsi'],
                ];
                foreach ($unitSeeds as $u) {
                    $units[$u['code']] = $this->upsertGetId($unitTable, ['code' => $u['code']], $u);
                }
            }

            // =========================================================================
            // 5. CATEGORIES (Page: Categories)
            // =========================================================================
            $catRawId = $this->upsertGetId('categories', ['name' => 'Bahan Baku Segar & Daging'], [
                'name' => 'Bahan Baku Segar & Daging',
                'type' => 'raw_material',
            ]);
            $catDryId = $this->upsertGetId('categories', ['name' => 'Sembako & Biji Kopi'], [
                'name' => 'Sembako & Biji Kopi',
                'type' => 'raw_material',
            ]);
            $catSemiId = $this->upsertGetId('categories', ['name' => 'Bumbu Dasar & Olahan Prep'], [
                'name' => 'Bumbu Dasar & Olahan Prep',
                'type' => 'semi_finished',
            ]);
            $this->upsertGetId('categories', ['name' => 'Kemasan Take Away & Cup'], [
                'name' => 'Kemasan Take Away & Cup',
                'type' => 'packaging',
            ]);

            // =========================================================================
            // 6. STORAGE LOCATIONS (Page: StorageLocations)
            // =========================================================================
            $locMainDryId = $this->upsertGetId('storage_locations', ['name' => 'Gudang Kering Pusat'], [
                'branch_id' => $mainBranchId,
                'name' => 'Gudang Kering Pusat',
                'type' => 'dry',
                'is_active' => true,
            ]);
            $locMainColdId = $this->upsertGetId('storage_locations', ['name' => 'Chiller & Freezer Kitchen Pusat'], [
                'branch_id' => $mainBranchId,
                'name' => 'Chiller & Freezer Kitchen Pusat',
                'type' => 'cold',
                'is_active' => true,
            ]);
            $locSecondDryId = $this->upsertGetId('storage_locations', ['name' => 'Gudang Operasional Kambang Iwak'], [
                'branch_id' => $secondBranchId,
                'name' => 'Gudang Operasional Kambang Iwak',
                'type' => 'dry',
                'is_active' => true,
            ]);

            // =========================================================================
            // 7. ITEMS & BRANCH ITEMS (Pages: Items, BranchItems)
            // =========================================================================
            $itemSeeds = [
                'BERAS' => [
                    'sku' => 'ITM-001',
                    'name' => 'Beras Pandan Wangi Premium',
                    'category_id' => $catDryId,
                    'primary_unit_id' => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days' => 180,
                    'cost_price' => 15000,
                    'is_active' => true,
                ],
                'AYAM' => [
                    'sku' => 'ITM-002',
                    'name' => 'Daging Ayam Fillet Dada',
                    'category_id' => $catRawId,
                    'primary_unit_id' => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days' => 5,
                    'cost_price' => 42000,
                    'is_active' => true,
                ],
                'KOPI' => [
                    'sku' => 'ITM-003',
                    'name' => 'Biji Kopi Arabika Gayo Roast',
                    'category_id' => $catDryId,
                    'primary_unit_id' => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days' => 90,
                    'cost_price' => 185000,
                    'is_active' => true,
                ],
                'SUSU' => [
                    'sku' => 'ITM-004',
                    'name' => 'Susu Fresh Milk Full Cream',
                    'category_id' => $catRawId,
                    'primary_unit_id' => $units['ML'] ?? 1,
                    'purchase_unit_id' => $units['LTR'] ?? 1,
                    'shelf_life_days' => 14,
                    'cost_price' => 19500,
                    'is_active' => true,
                ],
                'BUMBU_BASE' => [
                    'sku' => 'ITM-005',
                    'name' => 'Bumbu Dasar Merah Siap Pakai (Prep)',
                    'category_id' => $catSemiId,
                    'primary_unit_id' => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days' => 7,
                    'cost_price' => 38000,
                    'is_active' => true,
                ],
            ];

            $items = [];
            foreach ($itemSeeds as $key => $itm) {
                $items[$key] = $this->upsertGetId('items', ['sku' => $itm['sku']], $itm);
            }

            if (Schema::hasTable('branch_items')) {
                foreach ($items as $key => $itemId) {
                    foreach ([$mainBranchId, $secondBranchId] as $bId) {
                        $exists = DB::table('branch_items')
                            ->where('branch_id', $bId)
                            ->where('item_id', $itemId)
                            ->exists();
                        if (!$exists) {
                            DB::table('branch_items')->insert($this->filterColumns('branch_items', [
                                'branch_id' => $bId,
                                'item_id' => $itemId,
                                'current_stock' => $bId === $mainBranchId ? 50000 : 25000,
                                'stock' => $bId === $mainBranchId ? 50000 : 25000,
                                'min_stock' => 5000,
                                'reorder_point' => 5000,
                                'cost_price' => $itemSeeds[$key]['cost_price'],
                                'last_cost' => $itemSeeds[$key]['cost_price'],
                                'is_available' => true,
                                'is_active' => true,
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]));
                        }
                    }
                }
            }

            // =========================================================================
            // 8. SUPPLIERS (Page: Suppliers)
            // =========================================================================
            $sup1Id = $this->upsertGetId('suppliers', ['name' => 'PT Sumber Pangan Nusantara'], [
                'code' => 'SUP-001',
                'name' => 'PT Sumber Pangan Nusantara',
                'contact_person' => 'Budi Santoso',
                'phone' => '081271001101',
                'email' => 'order@sumberpangan.co.id',
                'address' => 'Kawasan Pergudangan Sukarami Blok B-12, Palembang',
                'payment_terms' => 14,
                'is_active' => true,
            ]);

            $sup2Id = $this->upsertGetId('suppliers', ['name' => 'CV Segar Jaya Sembako & Daging'], [
                'code' => 'SUP-002',
                'name' => 'CV Segar Jaya Sembako & Daging',
                'contact_person' => 'Hendra Wijaya',
                'phone' => '081271001102',
                'email' => 'sales@segarjaya.id',
                'address' => 'Jl. Veteran No. 88, Palembang',
                'payment_terms' => 7,
                'is_active' => true,
            ]);

            // =========================================================================
            // 9. PURCHASE ORDERS & GOODS RECEIPTS (Pages: PurchaseOrders, GoodsReceipts)
            // =========================================================================
            $po1Id = null;
            if (Schema::hasTable('purchase_orders')) {
                $po1Id = $this->upsertGetId('purchase_orders', ['po_number' => 'PO-202612-0001'], [
                    'po_number' => 'PO-202612-0001',
                    'branch_id' => $mainBranchId,
                    'supplier_id' => $sup1Id,
                    'order_date' => $yesterday,
                    'expected_delivery_date' => $today,
                    'status' => 'COMPLETED',
                    'total_amount' => 2850000,
                    'created_by' => $adminId,
                ]);

                $this->upsertGetId('purchase_orders', ['po_number' => 'PO-202612-0002'], [
                    'po_number' => 'PO-202612-0002',
                    'branch_id' => $secondBranchId,
                    'supplier_id' => $sup2Id,
                    'order_date' => $today,
                    'expected_delivery_date' => $now->copy()->addDays(2)->format('Y-m-d'),
                    'status' => 'ORDERED',
                    'total_amount' => 1260000,
                    'created_by' => $adminId,
                ]);

                if ($po1Id && Schema::hasTable('purchase_order_items') && DB::table('purchase_order_items')->where('purchase_order_id', $po1Id)->count() === 0) {
                    DB::table('purchase_order_items')->insert([
                        $this->filterColumns('purchase_order_items', [
                            'purchase_order_id' => $po1Id,
                            'item_id' => $items['BERAS'],
                            'qty_ordered' => 100,
                            'unit_id' => $units['KG'] ?? 1,
                            'unit_price' => 15000,
                            'subtotal' => 1500000,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('purchase_order_items', [
                            'purchase_order_id' => $po1Id,
                            'item_id' => $items['KOPI'],
                            'qty_ordered' => 10,
                            'unit_id' => $units['KG'] ?? 1,
                            'unit_price' => 135000,
                            'subtotal' => 1350000,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            $gr1Id = null;
            if (Schema::hasTable('goods_receipts')) {
                $gr1Id = $this->upsertGetId('goods_receipts', ['receipt_number' => 'GR-202612-0001'], [
                    'branch_id' => $mainBranchId,
                    'purchase_order_id' => $po1Id,
                    'receipt_number' => 'GR-202612-0001',
                    'received_date' => $now->format('Y-m-d H:i:s'),
                    'received_by' => $adminId,
                    'notes' => 'Barang diterima lengkap kondisi segel baik',
                ]);

                if ($gr1Id && Schema::hasTable('goods_receipt_items') && DB::table('goods_receipt_items')->where('goods_receipt_id', $gr1Id)->count() === 0) {
                    DB::table('goods_receipt_items')->insert([
                        $this->filterColumns('goods_receipt_items', [
                            'goods_receipt_id' => $gr1Id,
                            'item_id' => $items['BERAS'],
                            'storage_location_id' => $locMainDryId,
                            'qty_received' => 100,
                            'unit_id' => $units['KG'] ?? 1,
                            'unit_cost' => 15000,
                            'exp_date' => $now->copy()->addMonths(6)->format('Y-m-d'),
                            'batch_number' => 'BCH-BRS-202612',
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('goods_receipt_items', [
                            'goods_receipt_id' => $gr1Id,
                            'item_id' => $items['KOPI'],
                            'storage_location_id' => $locMainDryId,
                            'qty_received' => 10,
                            'unit_id' => $units['KG'] ?? 1,
                            'unit_cost' => 135000,
                            'exp_date' => $now->copy()->addMonths(3)->format('Y-m-d'),
                            'batch_number' => 'BCH-KPI-202612',
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 10. STOCK BATCHES, MOVEMENTS, COUNTS, TRANSFER ORDERS
            // =========================================================================
            if (Schema::hasTable('stock_batches') && DB::table('stock_batches')->count() === 0) {
                DB::table('stock_batches')->insert([
                    $this->filterColumns('stock_batches', [
                        'branch_id' => $mainBranchId,
                        'storage_location_id' => $locMainDryId,
                        'item_id' => $items['BERAS'],
                        'batch_number' => 'BCH-BRS-202612',
                        'initial_qty' => 100,
                        'current_qty' => 82,
                        'unit_id' => $units['KG'] ?? 1,
                        'unit_cost' => 15000,
                        'exp_date' => $now->copy()->addMonths(6)->format('Y-m-d'),
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]),
                    $this->filterColumns('stock_batches', [
                        'branch_id' => $mainBranchId,
                        'storage_location_id' => $locMainColdId,
                        'item_id' => $items['AYAM'],
                        'batch_number' => 'BCH-AYM-202612',
                        'initial_qty' => 30,
                        'current_qty' => 18.5,
                        'unit_id' => $units['KG'] ?? 1,
                        'unit_cost' => 42000,
                        'exp_date' => $now->copy()->addDays(4)->format('Y-m-d'),
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]),
                ]);
            }

            if (Schema::hasTable('stock_movements') && DB::table('stock_movements')->count() === 0) {
                $firstBatchId = Schema::hasTable('stock_batches')
                    ? DB::table('stock_batches')->value('id')
                    : null;

                DB::table('stock_movements')->insert([
                    $this->filterColumns('stock_movements', [
                        'branch_id' => $mainBranchId,
                        'item_id' => $items['BERAS'],
                        'stock_batch_id' => $firstBatchId,
                        'from_location_id' => null,
                        'to_location_id' => $locMainDryId,
                        'movement_type' => 'IN_PURCHASE',
                        'qty' => 100,
                        'unit_id' => $units['KG'] ?? 1,
                        'reference_type' => class_exists(\App\Models\GoodsReceipt::class)
                            ? \App\Models\GoodsReceipt::class
                            : 'goods_receipts',
                        'reference_id' => $gr1Id,
                        'created_by' => $adminId,
                        'created_at' => $now->copy()->subHours(5),
                        'updated_at' => $now->copy()->subHours(5),
                    ]),
                    $this->filterColumns('stock_movements', [
                        'branch_id' => $mainBranchId,
                        'item_id' => $items['AYAM'],
                        'stock_batch_id' => null,
                        'from_location_id' => $locMainColdId,
                        'to_location_id' => null,
                        'movement_type' => 'OUT_SALE',
                        'qty' => -4.5,
                        'unit_id' => $units['KG'] ?? 1,
                        'reference_type' => null,
                        'reference_id' => null,
                        'created_by' => $cashierUserId,
                        'created_at' => $now->copy()->subHours(2),
                        'updated_at' => $now->copy()->subHours(2),
                    ]),
                ]);
            }

            if (Schema::hasTable('stock_counts')) {
                $scCountId = $this->upsertGetId('stock_counts', ['count_number' => 'SO-202612-0001'], [
                    'count_number' => 'SO-202612-0001',
                    'branch_id' => $mainBranchId,
                    'storage_location_id' => $locMainColdId,
                    'count_date' => $today,
                    'status' => 'APPROVED',
                    'conducted_by' => $adminId,
                    'approved_by' => $adminId,
                ]);

                $scDetailTable = $this->resolveTable(['stock_count_details', 'stock_count_items']);
                if ($scDetailTable && $scCountId && DB::table($scDetailTable)->where('stock_count_id', $scCountId)->count() === 0) {
                    DB::table($scDetailTable)->insert($this->filterColumns($scDetailTable, [
                        'stock_count_id' => $scCountId,
                        'item_id' => $items['AYAM'],
                        'system_qty' => 19.0,
                        'physical_qty' => 18.5,
                        'variance_qty' => -0.5,
                        'unit_id' => $units['KG'] ?? 1,
                        'unit_cost' => 42000,
                        'variance_cost' => -21000,
                        'notes' => 'Susut potong fillet',
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]));
                }
            }

            if (Schema::hasTable('transfer_orders')) {
                $toId = $this->upsertGetId('transfer_orders', ['transfer_number' => 'TRF-202612-0001'], [
                    'transfer_number' => 'TRF-202612-0001',
                    'from_branch_id' => $mainBranchId,
                    'to_branch_id' => $secondBranchId,
                    'status' => 'RECEIVED',
                    'requested_by' => $managerUserId,
                    'shipped_by' => $adminId,
                    'received_by' => $managerUserId,
                    'shipped_at' => $now->copy()->subHours(4),
                    'received_at' => $now->copy()->subHours(1),
                ]);

                if ($toId && Schema::hasTable('transfer_order_items') && DB::table('transfer_order_items')->where('transfer_order_id', $toId)->count() === 0) {
                    DB::table('transfer_order_items')->insert([
                        $this->filterColumns('transfer_order_items', [
                            'transfer_order_id' => $toId,
                            'item_id' => $items['KOPI'],
                            'qty_requested' => 3,
                            'qty_shipped' => 3,
                            'qty_received' => 3,
                            'unit_id' => $units['KG'] ?? 1,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('transfer_order_items', [
                            'transfer_order_id' => $toId,
                            'item_id' => $items['BERAS'],
                            'qty_requested' => 20,
                            'qty_shipped' => 20,
                            'qty_received' => 20,
                            'unit_id' => $units['KG'] ?? 1,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 11. STATIONS, MENU ITEMS, RECIPES, PRODUCTION ORDERS, WASTE LOGS, EXTRAS, PACKAGES
            // =========================================================================
            if (Schema::hasTable('stations')) {
                $this->upsertGetId('stations', ['name' => 'Hot Kitchen Station'], [
                    'branch_id' => $mainBranchId,
                    'name' => 'Hot Kitchen Station',
                    'printer_ip' => '192.168.1.201',
                    'is_active' => true,
                ]);
                $this->upsertGetId('stations', ['name' => 'Coffee & Beverage Bar'], [
                    'branch_id' => $mainBranchId,
                    'name' => 'Coffee & Beverage Bar',
                    'printer_ip' => '192.168.1.202',
                    'is_active' => true,
                ]);
            }

            $menu1Id = $this->upsertGetId('menu_items', ['code' => 'MNU-001'], [
                'code' => 'MNU-001',
                'name' => 'Nasi Ayam Bakar Madu Nusantara',
                'description' => 'Nasi pandan wangi hangat dengan ayam bakar bumbu madu & sambal terasi',
                'selling_price' => 45000,
                'is_active' => true,
            ]);

            $menu2Id = $this->upsertGetId('menu_items', ['code' => 'MNU-002'], [
                'code' => 'MNU-002',
                'name' => 'Es Kopi Susu Gula Aren Signature',
                'description' => 'Double shot espresso Arabika Gayo dengan fresh milk dan gula aren organik',
                'selling_price' => 28000,
                'is_active' => true,
            ]);

            $rec1Id = null;
            if (Schema::hasTable('recipes') && $menu1Id) {
                $rec1Id = $this->upsertGetId('recipes', ['menu_item_id' => $menu1Id], [
                    'menu_item_id' => $menu1Id,
                    'yield_qty' => 1.00,
                    'instructions' => '1. Panggang ayam fillet dengan olesan madu & bumbu dasar. 2. Sajikan bersama nasi hangat & sambal.',
                    'is_active' => true,
                ]);

                if ($rec1Id && Schema::hasTable('recipe_items') && DB::table('recipe_items')->where('recipe_id', $rec1Id)->count() === 0) {
                    DB::table('recipe_items')->insert([
                        $this->filterColumns('recipe_items', [
                            'recipe_id' => $rec1Id,
                            'item_id' => $items['BERAS'],
                            'quantity' => 150,
                            'unit_id' => $units['GR'] ?? 1,
                            'waste_percentage' => 2.00,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('recipe_items', [
                            'recipe_id' => $rec1Id,
                            'item_id' => $items['AYAM'],
                            'quantity' => 250,
                            'unit_id' => $units['GR'] ?? 1,
                            'waste_percentage' => 5.00,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            if (Schema::hasTable('production_orders')) {
                $prodId = $this->upsertGetId('production_orders', ['production_number' => 'PRD-202612-0001'], [
                    'production_number' => 'PRD-202612-0001',
                    'branch_id' => $mainBranchId,
                    'recipe_id' => $rec1Id,
                    'target_item_id' => $items['BUMBU_BASE'],
                    'storage_location_id' => $locMainColdId,
                    'target_qty' => 10,
                    'actual_qty' => 10,
                    'unit_id' => $units['KG'] ?? 1,
                    'status' => 'COMPLETED',
                    'production_date' => $today,
                    'created_by' => $adminId,
                ]);

                if ($prodId && Schema::hasTable('production_order_items') && DB::table('production_order_items')->where('production_order_id', $prodId)->count() === 0) {
                    DB::table('production_order_items')->insert([
                        $this->filterColumns('production_order_items', [
                            'production_order_id' => $prodId,
                            'item_id' => $items['BERAS'],
                            'qty_required' => 2.00,
                            'qty_used' => 1.85,
                            'unit_id' => $units['KG'] ?? 1,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            if (Schema::hasTable('waste_logs') && DB::table('waste_logs')->count() === 0) {
                $firstBatchId = Schema::hasTable('stock_batches')
                    ? DB::table('stock_batches')->value('id')
                    : null;

                DB::table('waste_logs')->insert([
                    $this->filterColumns('waste_logs', [
                        'branch_id' => $mainBranchId,
                        'storage_location_id' => $locMainColdId,
                        'item_id' => $items['SUSU'],
                        'stock_batch_id' => $firstBatchId,
                        'qty' => 2,
                        'unit_id' => $units['LTR'] ?? 1,
                        'unit_cost' => 19500,
                        'total_cost' => 39000,
                        'reason' => 'QUALITY_REJECT',
                        'logged_by' => $adminId,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]),
                ]);
            }

            if (Schema::hasTable('menu_extras') && DB::table('menu_extras')->count() === 0) {
                $extra1Id = DB::table('menu_extras')->insertGetId($this->filterColumns('menu_extras', [
                    'name' => 'Extra Espresso Shot',
                    'price' => 8000,
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));
                $extra2Id = DB::table('menu_extras')->insertGetId($this->filterColumns('menu_extras', [
                    'name' => 'Extra Sambal Matah & Lalapan',
                    'price' => 6000,
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));

                if (Schema::hasTable('menu_item_extras') && $menu1Id && $menu2Id) {
                    DB::table('menu_item_extras')->insert([
                        $this->filterColumns('menu_item_extras', [
                            'menu_item_id' => $menu1Id,
                            'menu_extra_id' => $extra2Id,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('menu_item_extras', [
                            'menu_item_id' => $menu2Id,
                            'menu_extra_id' => $extra1Id,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            if (Schema::hasTable('menu_packages') && $menu1Id && $menu2Id) {
                $pkgId = $this->upsertGetId('menu_packages', ['name' => 'Paket Makan Siang Nusantara + Kopi'], [
                    'menu_item_id' => $menu1Id,
                    'name' => 'Paket Makan Siang Nusantara + Kopi',
                    'package_price' => 65000,
                    'is_active' => true,
                ]);

                if ($pkgId && Schema::hasTable('menu_package_items') && DB::table('menu_package_items')->where('menu_package_id', $pkgId)->count() === 0) {
                    DB::table('menu_package_items')->insert([
                        $this->filterColumns('menu_package_items', [
                            'menu_package_id' => $pkgId,
                            'menu_item_id' => $menu1Id,
                            'qty' => 1,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('menu_package_items', [
                            'menu_package_id' => $pkgId,
                            'menu_item_id' => $menu2Id,
                            'qty' => 1,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 12. POS CONFIG: FLOORS & TABLES, SALES MODES, DISCOUNTS, CANCEL REASONS, SHIFTS, ORDERS
            // =========================================================================
            $table1Id = null;
            if (Schema::hasTable('floors')) {
                $floor1Id = $this->upsertGetId('floors', ['name' => 'Lantai 1 - Main Dining Hall'], [
                    'branch_id' => $mainBranchId,
                    'name' => 'Lantai 1 - Main Dining Hall',
                ]);

                if ($floor1Id && Schema::hasTable('tables')) {
                    $table1Id = $this->upsertGetId('tables', ['number' => 'T-01'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-01',
                        'capacity' => 4,
                        'status' => 'AVAILABLE',
                    ]);
                    $this->upsertGetId('tables', ['number' => 'T-02'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-02',
                        'capacity' => 8,
                        'status' => 'OCCUPIED',
                    ]);
                }
            }

            if (Schema::hasTable('sales_modes')) {
                $this->upsertGetId('sales_modes', ['code' => 'DINE_IN'], [
                    'code' => 'DINE_IN',
                    'name' => 'Dine In (Makan di Tempat)',
                    'markup_percentage' => 0.00,
                    'is_active' => true,
                ]);
                $this->upsertGetId('sales_modes', ['code' => 'TAKE_AWAY'], [
                    'code' => 'TAKE_AWAY',
                    'name' => 'Take Away (Bawa Pulang)',
                    'markup_percentage' => 0.00,
                    'is_active' => true,
                ]);
                $this->upsertGetId('sales_modes', ['code' => 'DELIVERY_AGGREGATOR'], [
                    'code' => 'DELIVERY_AGGREGATOR',
                    'name' => 'Delivery Aggregator (GoFood/GrabFood)',
                    'markup_percentage' => 20.00,
                    'is_active' => true,
                ]);
            }

            if (Schema::hasTable('discounts')) {
                $this->upsertGetId('discounts', ['name' => 'Promo Weekday Hemat 10%'], [
                    'name' => 'Promo Weekday Hemat 10%',
                    'type' => 'PERCENTAGE',
                    'value' => 10,
                    'is_active' => true,
                ]);
                $this->upsertGetId('discounts', ['name' => 'Potongan Langsung Rp 15.000'], [
                    'name' => 'Potongan Langsung Rp 15.000',
                    'type' => 'FIXED_AMOUNT',
                    'value' => 15000,
                    'is_active' => true,
                ]);
            }

            if (Schema::hasTable('cancel_reasons')) {
                $this->upsertGetId('cancel_reasons', ['reason' => 'Pelanggan Berubah Pikiran / Ganti Menu'], [
                    'reason' => 'Pelanggan Berubah Pikiran / Ganti Menu',
                    'type' => 'ORDER_CANCEL',
                    'is_active' => true,
                ]);
                $this->upsertGetId('cancel_reasons', ['reason' => 'Salah Input Kasir (Double Order)'], [
                    'reason' => 'Salah Input Kasir (Double Order)',
                    'type' => 'ITEM_VOID',
                    'is_active' => true,
                ]);
            }

            $posShiftId = null;
            if (Schema::hasTable('shifts')) {
                $posShiftId = $this->upsertGetId('shifts', [
                    'branch_id' => $mainBranchId,
                    'user_id' => $cashierUserId,
                ], [
                    'branch_id' => $mainBranchId,
                    'user_id' => $cashierUserId,
                    'opened_at' => $now->copy()->subHours(6)->format('Y-m-d H:i:s'),
                    'closed_at' => null,
                    'starting_cash' => 1000000,
                    'ending_cash_actual' => null,
                    'ending_cash_expected' => 2450000,
                    'variance' => null,
                    'status' => 'OPEN',
                    'notes' => 'Shift Kasir Pagi Outlet Sudirman',
                ]);
            }

            if (Schema::hasTable('orders') && $posShiftId && $menu1Id && $menu2Id) {
                $order1Id = $this->upsertGetId('orders', ['order_number' => 'ORD-20261202-0001'], [
                    'branch_id' => $mainBranchId,
                    'shift_id' => $posShiftId,
                    'table_id' => $table1Id,
                    'order_number' => 'ORD-20261202-0001',
                    'order_type' => 'DINE_IN',
                    'status' => 'PAID',
                    'subtotal' => 118000,
                    'discount_amount' => 0,
                    'tax_amount' => 12390,
                    'service_charge_amount' => 5900,
                    'grand_total' => 136290,
                    'user_id' => $cashierUserId,
                ]);

                if ($order1Id && Schema::hasTable('order_items') && DB::table('order_items')->where('order_id', $order1Id)->count() === 0) {
                    DB::table('order_items')->insert([
                        $this->filterColumns('order_items', [
                            'order_id' => $order1Id,
                            'menu_item_id' => $menu1Id,
                            'unit_price' => 45000,
                            'qty' => 2,
                            'subtotal' => 90000,
                            'notes' => 'Pedas sedang',
                            'kitchen_status' => 'SERVED',
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('order_items', [
                            'order_id' => $order1Id,
                            'menu_item_id' => $menu2Id,
                            'unit_price' => 28000,
                            'qty' => 1,
                            'subtotal' => 28000,
                            'notes' => 'Less ice',
                            'kitchen_status' => 'SERVED',
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 13. ACCOUNTING: CHART OF ACCOUNTS, COST CENTERS, PETTY CASH, AP, AR, JOURNALS
            // =========================================================================
            $coaIds = [];
            if (Schema::hasTable('chart_of_accounts')) {
                $coaSeeds = [
                    ['code' => '1101', 'name' => 'Kas Operasional Kasir', 'type' => 'ASSET'],
                    ['code' => '1102', 'name' => 'Bank BCA Operasional', 'type' => 'ASSET'],
                    ['code' => '1201', 'name' => 'Piutang Aggregator & EDC', 'type' => 'ASSET'],
                    ['code' => '2101', 'name' => 'Hutang Dagang Supplier', 'type' => 'LIABILITY'],
                    ['code' => '4101', 'name' => 'Pendapatan Penjualan F&B', 'type' => 'REVENUE'],
                    ['code' => '5101', 'name' => 'HPP Bahan Baku & Gaji', 'type' => 'COGS'],
                    ['code' => '5205', 'name' => 'Beban Komisi & MDR Aggregator', 'type' => 'EXPENSE'],
                ];
                foreach ($coaSeeds as $coa) {
                    $coaIds[$coa['code']] = $this->upsertGetId('chart_of_accounts', ['code' => $coa['code']], array_merge($coa, ['is_active' => true]));
                }
            }

            if (Schema::hasTable('cost_centers')) {
                $this->upsertGetId('cost_centers', ['code' => 'CC-OPS-PLG1'], [
                    'code' => 'CC-OPS-PLG1',
                    'name' => 'Operasional Outlet Sudirman',
                    'is_active' => true,
                ]);
                $this->upsertGetId('cost_centers', ['code' => 'CC-KIT-CENTRAL'], [
                    'code' => 'CC-KIT-CENTRAL',
                    'name' => 'Central Kitchen & Produksi',
                    'is_active' => true,
                ]);
            }

            $pettyCashTable = $this->resolveTable(['petty_cashes', 'petty_cash_records']);
            if ($pettyCashTable && DB::table($pettyCashTable)->count() === 0) {
                DB::table($pettyCashTable)->insert([
                    $this->filterColumns($pettyCashTable, [
                        'branch_id' => $mainBranchId,
                        'shift_id' => $posShiftId,
                        'type' => 'IN',
                        'amount' => 2500000,
                        'category' => 'Isi Ulang Kas (Top Up)',
                        'description' => 'Top up saldo kas kecil operasional minggu pertama',
                        'created_by' => $adminId,
                        'created_at' => $now->copy()->subDays(5),
                        'updated_at' => $now->copy()->subDays(5),
                    ]),
                    $this->filterColumns($pettyCashTable, [
                        'branch_id' => $mainBranchId,
                        'shift_id' => $posShiftId,
                        'type' => 'OUT',
                        'amount' => 320000,
                        'category' => 'Gas / Air / Utilitas',
                        'description' => 'Tukar isi ulang tabung gas LPG 12kg 2 tabung',
                        'created_by' => $adminId,
                        'created_at' => $now->copy()->subDays(2),
                        'updated_at' => $now->copy()->subDays(2),
                    ]),
                ]);
            }

            if (Schema::hasTable('accounts_payables')) {
                $this->upsertGetId('accounts_payables', ['invoice_number' => 'INV-SUP/2026/1101'], [
                    'branch_id' => $mainBranchId,
                    'supplier_id' => $sup1Id,
                    'purchase_order_id' => $po1Id,
                    'invoice_number' => 'INV-SUP/2026/1101',
                    'total_amount' => 8500000,
                    'paid_amount' => 0,
                    'due_date' => $now->copy()->subDays(4)->format('Y-m-d'),
                    'status' => 'UNPAID',
                ]);
                $ap2Id = $this->upsertGetId('accounts_payables', ['invoice_number' => 'INV-SUP/2026/1102'], [
                    'branch_id' => $mainBranchId,
                    'supplier_id' => $sup2Id,
                    'purchase_order_id' => null,
                    'invoice_number' => 'INV-SUP/2026/1102',
                    'total_amount' => 12400000,
                    'paid_amount' => 6000000,
                    'due_date' => $now->copy()->addDays(5)->format('Y-m-d'),
                    'status' => 'PARTIAL',
                ]);

                if ($ap2Id) {
                    $this->createDummyJournal(
                        'JRN-AP-' . $ap2Id,
                        $mainBranchId,
                        $yesterday,
                        'Pembayaran Cicilan Hutang INV-SUP/2026/1102',
                        'accounts_payable',
                        $ap2Id,
                        $adminId,
                        $coaIds['2101'] ?? 1,
                        $coaIds['1102'] ?? 1,
                        6000000
                    );
                }
            }

            if (Schema::hasTable('accounts_receivables') && DB::table('accounts_receivables')->count() === 0) {
                DB::table('accounts_receivables')->insert($this->filterColumns('accounts_receivables', [
                    'branch_id' => $mainBranchId,
                    'partner_name' => 'GoFood',
                    'total_amount' => 6450000,
                    'received_amount' => 0,
                    'due_date' => $now->copy()->subDays(2)->format('Y-m-d'),
                    'status' => 'UNPAID',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));
                $ar2Id = DB::table('accounts_receivables')->insertGetId($this->filterColumns('accounts_receivables', [
                    'branch_id' => $mainBranchId,
                    'partner_name' => 'QRIS / EDC BCA',
                    'total_amount' => 9850000,
                    'received_amount' => 9850000,
                    'due_date' => $yesterday,
                    'status' => 'PAID',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));

                $this->createDummyJournal(
                    'JRN-AR-' . $ar2Id,
                    $mainBranchId,
                    $yesterday,
                    'Settlement Pencairan QRIS / EDC BCA',
                    'accounts_receivable',
                    $ar2Id,
                    $adminId,
                    $coaIds['1102'] ?? 1,
                    $coaIds['1201'] ?? 1,
                    9850000
                );
            }

            // =========================================================================
            // 14. HR, PAYROLL & CRM: WORK SHIFTS, EMPLOYEES, ATTENDANCES, SERVICE CHARGES, PAYROLLS, MEMBERSHIP TYPES
            // =========================================================================
            $wsPagiId = null;
            if (Schema::hasTable('work_shifts')) {
                $wsPagiId = $this->upsertGetId('work_shifts', [
                    'branch_id' => $mainBranchId,
                    'name' => 'Shift Pagi',
                ], [
                    'branch_id' => $mainBranchId,
                    'name' => 'Shift Pagi',
                    'start_time' => '07:30:00',
                    'end_time' => '15:30:00',
                    'is_overnight' => false,
                ]);
                $this->upsertGetId('work_shifts', [
                    'branch_id' => $mainBranchId,
                    'name' => 'Shift Malam',
                ], [
                    'branch_id' => $mainBranchId,
                    'name' => 'Shift Malam',
                    'start_time' => '16:00:00',
                    'end_time' => '00:30:00',
                    'is_overnight' => true,
                ]);
            }

            $emp1Id = null;
            $emp2Id = null;
            if (Schema::hasTable('employees')) {
                $emp1Id = $this->upsertGetId('employees', ['employee_code' => 'EMP-001'], [
                    'branch_id' => $mainBranchId,
                    'user_id' => $managerUserId,
                    'employee_code' => 'EMP-001',
                    'name' => 'Rizky Pratama Wijaya',
                    'nik' => '1671011205920001',
                    'phone' => '081271002001',
                    'email' => 'rizky.manager@resto-erp.local',
                    'position' => 'MANAGER',
                    'employment_status' => 'PERMANENT',
                    'basic_salary' => 6500000,
                    'hourly_rate' => 35000,
                    'joined_date' => '2024-01-15',
                    'is_active' => true,
                ]);
                $emp2Id = $this->upsertGetId('employees', ['employee_code' => 'EMP-002'], [
                    'branch_id' => $mainBranchId,
                    'user_id' => $cashierUserId,
                    'employee_code' => 'EMP-002',
                    'name' => 'Siti Rahmawati',
                    'nik' => '1671031509980003',
                    'phone' => '081271002003',
                    'email' => 'siti.kasir@resto-erp.local',
                    'position' => 'CASHIER',
                    'employment_status' => 'CONTRACT',
                    'basic_salary' => 3600000,
                    'hourly_rate' => 20000,
                    'joined_date' => '2025-02-10',
                    'is_active' => true,
                ]);
            }

            if (Schema::hasTable('attendances') && $emp1Id && $emp2Id) {
                $this->upsertGetId('attendances', [
                    'employee_id' => $emp1Id,
                    'date' => $today,
                ], [
                    'employee_id' => $emp1Id,
                    'branch_id' => $mainBranchId,
                    'work_shift_id' => $wsPagiId,
                    'date' => $today,
                    'clock_in' => $today . ' 07:25:00',
                    'clock_out' => $today . ' 16:30:00',
                    'status' => 'PRESENT',
                    'overtime_hours' => 1.00,
                    'notes' => 'Briefing pagi & audit stok harian',
                ]);
                $this->upsertGetId('attendances', [
                    'employee_id' => $emp2Id,
                    'date' => $today,
                ], [
                    'employee_id' => $emp2Id,
                    'branch_id' => $mainBranchId,
                    'work_shift_id' => $wsPagiId,
                    'date' => $today,
                    'clock_in' => $today . ' 07:45:00',
                    'clock_out' => $today . ' 15:35:00',
                    'status' => 'LATE',
                    'overtime_hours' => 0.00,
                    'notes' => 'Terlambat 15 menit',
                ]);
            }

            $scAllocId = null;
            if (Schema::hasTable('service_charge_allocations')) {
                $scAllocId = $this->upsertGetId('service_charge_allocations', [
                    'branch_id' => $mainBranchId,
                    'period' => $lastPeriod,
                ], [
                    'branch_id' => $mainBranchId,
                    'period' => $lastPeriod,
                    'total_collected' => 14500000,
                    'allocated_percentage' => 80.00,
                    'total_amount_allocated' => 11600000,
                    'status' => 'DISTRIBUTED',
                ]);
            }

            if (Schema::hasTable('payrolls') && $emp1Id && $emp2Id && DB::table('payrolls')->count() === 0) {
                $payId = DB::table('payrolls')->insertGetId($this->filterColumns('payrolls', [
                    'employee_id' => $emp1Id,
                    'branch_id' => $mainBranchId,
                    'service_charge_allocation_id' => $scAllocId,
                    'period' => $lastPeriod,
                    'basic_salary' => 6500000,
                    'overtime_pay' => 350000,
                    'service_charge_bonus' => 1450000,
                    'deductions' => 100000,
                    'net_salary' => 8200000,
                    'status' => 'PAID',
                    'paid_at' => $now->copy()->subDays(5)->format('Y-m-d H:i:s'),
                    'created_by' => $adminId,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));

                $this->createDummyJournal(
                    'JRN-PAY-' . $payId,
                    $mainBranchId,
                    $now->copy()->subDays(5)->format('Y-m-d'),
                    'Pembayaran Gaji Karyawan Periode ' . $lastPeriod,
                    'payroll',
                    $payId,
                    $adminId,
                    $coaIds['5101'] ?? 1,
                    $coaIds['1102'] ?? 1,
                    8200000
                );

                DB::table('payrolls')->insert($this->filterColumns('payrolls', [
                    'employee_id' => $emp2Id,
                    'branch_id' => $mainBranchId,
                    'service_charge_allocation_id' => $scAllocId,
                    'period' => $currentPeriod,
                    'basic_salary' => 3600000,
                    'overtime_pay' => 160000,
                    'service_charge_bonus' => 850000,
                    'deductions' => 0,
                    'net_salary' => 4610000,
                    'status' => 'APPROVED',
                    'paid_at' => null,
                    'created_by' => $adminId,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));
            }

            if (Schema::hasTable('membership_types')) {
                $tiers = [
                    ['code' => 'BRONZE', 'name' => 'Bronze Regular Member', 'min_points' => 0, 'discount_percentage' => 2.50, 'is_active' => true],
                    ['code' => 'SILVER', 'name' => 'Silver Loyal Member', 'min_points' => 500, 'discount_percentage' => 5.00, 'is_active' => true],
                    ['code' => 'GOLD', 'name' => 'Gold VIP Member', 'min_points' => 2000, 'discount_percentage' => 10.00, 'is_active' => true],
                    ['code' => 'PLATINUM', 'name' => 'Platinum Priority Dining', 'min_points' => 5000, 'discount_percentage' => 15.00, 'is_active' => true],
                ];
                foreach ($tiers as $tier) {
                    $this->upsertGetId('membership_types', ['code' => $tier['code']], $tier);
                }
            }
        });
    }

    private function resolveTable(array $candidates): ?string
    {
        foreach ($candidates as $table) {
            if (Schema::hasTable($table)) {
                return $table;
            }
        }
        return null;
    }

    private function upsertGetId(string $table, array $uniqueWhere, array $attributes): ?int
    {
        if (!Schema::hasTable($table)) {
            return null;
        }

        $query = DB::table($table);
        foreach ($uniqueWhere as $col => $val) {
            if (Schema::hasColumn($table, $col)) {
                $query->where($col, $val);
            }
        }

        $existing = $query->first();
        if ($existing) {
            return $existing->id;
        }

        $now = Carbon::now();
        $payload = $this->filterColumns($table, array_merge($attributes, [
            'created_at' => $now,
            'updated_at' => $now,
        ]));

        return DB::table($table)->insertGetId($payload);
    }

    private function createDummyJournal(
        string $journalNumber,
        int $branchId,
        string $date,
        string $description,
        string $refType,
        int $refId,
        int $userId,
        int $debitCoaId,
        int $creditCoaId,
        float|int $amount
    ): void {
        if (!Schema::hasTable('journals') || !Schema::hasTable('journal_entries')) {
            return;
        }

        if (DB::table('journals')->where('journal_number', $journalNumber)->exists()) {
            return;
        }

        $now = Carbon::now();
        $journalId = DB::table('journals')->insertGetId(
            $this->filterColumns('journals', [
                'branch_id' => $branchId,
                'journal_number' => $journalNumber,
                'transaction_date' => $date,
                'description' => $description,
                'reference_type' => $refType,
                'reference_id' => $refId,
                'created_by' => $userId,
                'created_at' => $now,
                'updated_at' => $now,
            ])
        );

        DB::table('journal_entries')->insert([
            $this->filterColumns('journal_entries', [
                'journal_id' => $journalId,
                'chart_of_account_id' => $debitCoaId,
                'debit' => $amount,
                'credit' => 0,
                'created_at' => $now,
                'updated_at' => $now,
            ]),
            $this->filterColumns('journal_entries', [
                'journal_id' => $journalId,
                'chart_of_account_id' => $creditCoaId,
                'debit' => 0,
                'credit' => $amount,
                'created_at' => $now,
                'updated_at' => $now,
            ]),
        ]);
    }

    private function filterColumns(string $table, array $data): array
    {
        if (!Schema::hasTable($table)) {
            return [];
        }

        $columns = Schema::getColumnListing($table);
        return array_intersect_key($data, array_flip($columns));
    }
}