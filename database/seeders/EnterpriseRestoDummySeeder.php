<?php

namespace Database\Seeders;

use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;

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
            // 1. BRANDS
            // =========================================================================
            $brandId = $this->upsertGetId('brands', ['code' => 'RSO-MAIN'], [
                'code'        => 'RSO-MAIN',
                'name'        => 'Rasa Nusantara Group',
                'description' => 'Induk Brand Restoran & Kopi Modern',
                'is_active'   => true,
            ]);

            // =========================================================================
            // 2. BRANCHES
            // =========================================================================
            $mainBranchId = $this->upsertGetId('branches', ['code' => 'PLG-01'], [
                'brand_id'            => $brandId,
                'code'                => 'PLG-01',
                'name'                => 'Outlet Pusat Sudirman',
                'address'             => 'Jl. Jend. Sudirman No. 45, Palembang',
                'phone'               => '0711-351001',
                'tax_rate'            => 10,
                'service_charge_rate' => 5,
                'is_active'           => true,
            ]);

            $secondBranchId = $this->upsertGetId('branches', ['code' => 'PLG-02'], [
                'brand_id'            => $brandId,
                'code'                => 'PLG-02',
                'name'                => 'Outlet Cabang Kambang Iwak',
                'address'             => 'Jl. Tasik No. 12, Bukit Kecil, Palembang',
                'phone'               => '0711-351002',
                'tax_rate'            => 10,
                'service_charge_rate' => 5,
                'is_active'           => true,
            ]);

            // =========================================================================
            // 3. USERS & BRANCH USERS (Fase 1 & 7: RBAC, Isolasi Shift & Cabang)
            // =========================================================================
            $adminId = $this->upsertGetId('users', ['email' => 'admin@resto-erp.local'], [
                'name'      => 'Admin Finance & HR',
                'username'  => 'superadmin',
                'email'     => 'admin@resto-erp.local',
                'phone'     => '081271001001',
                'pin'       => Hash::make('123456'),
                'password'  => Hash::make('password'),
                'role'      => 'SUPER_ADMIN',
                'is_active' => true,
            ]);

            $managerUserId = $this->upsertGetId('users', ['email' => 'manager2@resto-erp.local'], [
                'name'      => 'Rizky Pratama (Manager)',
                'username'  => 'manager1',
                'email'     => 'manager2@resto-erp.local',
                'phone'     => '081271002001',
                'pin'       => Hash::make('222222'),
                'password'  => Hash::make('password'),
                'role'      => 'BRANCH_MANAGER',
                'is_active' => true,
            ]);

            $cashierUserId = $this->upsertGetId('users', ['email' => 'kasir1@resto-erp.local'], [
                'name'      => 'Siti Rahmawati (Kasir 1)',
                'username'  => 'kasir1',
                'email'     => 'kasir1@resto-erp.local',
                'phone'     => '081271002003',
                'pin'       => Hash::make('111111'),
                'password'  => Hash::make('password'),
                'role'      => 'CASHIER',
                'is_active' => true,
            ]);

            $cashier2UserId = $this->upsertGetId('users', ['email' => 'kasir2@resto-erp.local'], [
                'name'      => 'Dewi Lestari (Kasir 2)',
                'username'  => 'kasir2',
                'email'     => 'kasir2@resto-erp.local',
                'phone'     => '081271002004',
                'pin'       => Hash::make('333333'),
                'password'  => Hash::make('password'),
                'role'      => 'CASHIER',
                'is_active' => true,
            ]);

            $kitchenUserId = $this->upsertGetId('users', ['email' => 'kitchen1@resto-erp.local'], [
                'name'      => 'Andi Saputra (Kitchen)',
                'username'  => 'kitchen1',
                'email'     => 'kitchen1@resto-erp.local',
                'phone'     => '081271002005',
                'pin'       => Hash::make('444444'),
                'password'  => Hash::make('password'),
                'role'      => 'KITCHEN_STAFF',
                'is_active' => true,
            ]);

            // Akun sengaja TANPA relasi branch_users untuk tes HTTP 403 akses cabang
            $this->upsertGetId('users', ['email' => 'unassigned@resto-erp.local'], [
                'name'      => 'Akun Uji Tanpa Cabang',
                'username'  => 'unassigned',
                'email'     => 'unassigned@resto-erp.local',
                'phone'     => '081271009999',
                'pin'       => Hash::make('999999'),
                'password'  => Hash::make('password'),
                'role'      => 'CASHIER',
                'is_active' => true,
            ]);

            $branchUserTable = $this->resolveTable(['branch_users', 'branch_user']);
            if ($branchUserTable) {
                $buSeeds = [
                    ['branch_id' => $mainBranchId,   'user_id' => $adminId,        'role' => 'SUPER_ADMIN',    'is_default' => true,  'is_active' => true],
                    ['branch_id' => $secondBranchId, 'user_id' => $adminId,        'role' => 'SUPER_ADMIN',    'is_default' => false, 'is_active' => true],
                    // Manager sekarang punya akses PLG-01 & PLG-02 agar bisa approve void/reprint di PLG-01
                    ['branch_id' => $mainBranchId,   'user_id' => $managerUserId,  'role' => 'BRANCH_MANAGER', 'is_default' => true,  'is_active' => true],
                    ['branch_id' => $secondBranchId, 'user_id' => $managerUserId,  'role' => 'BRANCH_MANAGER', 'is_default' => false, 'is_active' => true],
                    ['branch_id' => $mainBranchId,   'user_id' => $cashierUserId,  'role' => 'CASHIER',        'is_default' => true,  'is_active' => true],
                    ['branch_id' => $mainBranchId,   'user_id' => $cashier2UserId, 'role' => 'CASHIER',        'is_default' => true,  'is_active' => true],
                    ['branch_id' => $mainBranchId,   'user_id' => $kitchenUserId,  'role' => 'KITCHEN_STAFF',  'is_default' => true,  'is_active' => true],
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
            // 4. UNITS & UNIT CONVERSIONS (Cocokkan kolom unik units yang benar-benar ada)
            // =========================================================================
            $unitTable = $this->resolveTable(['units', 'item_units']);
            $units = [];
            if ($unitTable) {
                $unitCols = Schema::getColumnListing($unitTable);
                $unitKeyCol = match (true) {
                    in_array('code', $unitCols, true)         => 'code',
                    in_array('symbol', $unitCols, true)       => 'symbol',
                    in_array('abbreviation', $unitCols, true) => 'abbreviation',
                    default                                   => 'name',
                };

                $unitSeeds = [
                    ['code' => 'KG',    'name' => 'Kilogram',        'symbol' => 'kg',    'abbreviation' => 'kg'],
                    ['code' => 'GR',    'name' => 'Gram',            'symbol' => 'gr',    'abbreviation' => 'gr'],
                    ['code' => 'LTR',   'name' => 'Liter',           'symbol' => 'L',     'abbreviation' => 'L'],
                    ['code' => 'ML',    'name' => 'Mililiter',       'symbol' => 'ml',    'abbreviation' => 'ml'],
                    ['code' => 'PCS',   'name' => 'Pieces / Buah',   'symbol' => 'pcs',   'abbreviation' => 'pcs'],
                    ['code' => 'PORSI', 'name' => 'Porsi Siap Saji', 'symbol' => 'porsi', 'abbreviation' => 'porsi'],
                    ['code' => 'BTL',   'name' => 'Botol (Uji)',     'symbol' => 'btl',   'abbreviation' => 'btl'],
                ];
                foreach ($unitSeeds as $u) {
                    $units[$u['code']] = $this->upsertGetId(
                        $unitTable,
                        [$unitKeyCol => $u[$unitKeyCol]],
                        $u
                    );
                }
            }

            if (Schema::hasTable('unit_conversions') && !empty($units)) {
                // Konversi dua arah; sengaja TIDAK mengisi BTL <-> ML untuk uji Fase 3 (#30)
                $this->seedUnitConversion($units['KG'],  $units['GR'],  1000.0);
                $this->seedUnitConversion($units['GR'],  $units['KG'],  0.001);
                $this->seedUnitConversion($units['LTR'], $units['ML'],  1000.0);
                $this->seedUnitConversion($units['ML'],  $units['LTR'], 0.001);
            }

            // =========================================================================
            // 5. CATEGORIES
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
            // 6. STORAGE LOCATIONS
            // =========================================================================
            $locMainDryId = $this->upsertGetId('storage_locations', ['name' => 'Gudang Kering Pusat'], [
                'branch_id' => $mainBranchId,
                'name'      => 'Gudang Kering Pusat',
                'type'      => 'dry',
                'is_active' => true,
            ]);
            $locMainColdId = $this->upsertGetId('storage_locations', ['name' => 'Chiller & Freezer Kitchen Pusat'], [
                'branch_id' => $mainBranchId,
                'name'      => 'Chiller & Freezer Kitchen Pusat',
                'type'      => 'cold',
                'is_active' => true,
            ]);
            $locSecondDryId = $this->upsertGetId('storage_locations', ['name' => 'Gudang Operasional Kambang Iwak'], [
                'branch_id' => $secondBranchId,
                'name'      => 'Gudang Operasional Kambang Iwak',
                'type'      => 'dry',
                'is_active' => true,
            ]);
            $locSecondColdId = $this->upsertGetId('storage_locations', ['name' => 'Chiller Kambang Iwak'], [
                'branch_id' => $secondBranchId,
                'name'      => 'Chiller Kambang Iwak',
                'type'      => 'cold',
                'is_active' => true,
            ]);

            // =========================================================================
            // 7. ITEMS & BRANCH ITEMS
            // =========================================================================
            $itemSeeds = [
                'BERAS' => [
                    'sku'              => 'ITM-001',
                    'name'             => 'Beras Pandan Wangi Premium',
                    'category_id'      => $catDryId,
                    'primary_unit_id'  => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days'  => 180,
                    'cost_price'       => 15000,
                    'is_active'        => true,
                ],
                'AYAM' => [
                    'sku'              => 'ITM-002',
                    'name'             => 'Daging Ayam Fillet Dada',
                    'category_id'      => $catRawId,
                    'primary_unit_id'  => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days'  => 5,
                    'cost_price'       => 42000,
                    'is_active'        => true,
                ],
                'KOPI' => [
                    'sku'              => 'ITM-003',
                    'name'             => 'Biji Kopi Arabika Gayo Roast',
                    'category_id'      => $catDryId,
                    'primary_unit_id'  => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days'  => 90,
                    'cost_price'       => 185000,
                    'is_active'        => true,
                ],
                'SUSU' => [
                    'sku'              => 'ITM-004',
                    'name'             => 'Susu Fresh Milk Full Cream',
                    'category_id'      => $catRawId,
                    'primary_unit_id'  => $units['ML'] ?? 1,
                    'purchase_unit_id' => $units['LTR'] ?? 1,
                    'shelf_life_days'  => 14,
                    'cost_price'       => 19500,
                    'is_active'        => true,
                ],
                'BUMBU_BASE' => [
                    'sku'              => 'ITM-005',
                    'name'             => 'Bumbu Dasar Merah Siap Pakai (Prep)',
                    'category_id'      => $catSemiId,
                    'primary_unit_id'  => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days'  => 7,
                    'cost_price'       => 38000,
                    'is_active'        => true,
                ],
                // Item sengaja STOK 0 untuk uji kartu menu/paket Habis (is_in_stock = false)
                'SAPI' => [
                    'sku'              => 'ITM-006',
                    'name'             => 'Daging Sapi Rendang (Stok 0 - Uji Habis)',
                    'category_id'      => $catRawId,
                    'primary_unit_id'  => $units['GR'] ?? 1,
                    'purchase_unit_id' => $units['KG'] ?? 1,
                    'shelf_life_days'  => 5,
                    'cost_price'       => 130000,
                    'is_active'        => true,
                ],
                // Item sengaja TANPA konversi BTL <-> ML untuk uji RuntimeException convertQty (Fase 3 #30)
                'SAUS_TRUFFLE' => [
                    'sku'              => 'ITM-007',
                    'name'             => 'Saus Truffle (Uji Tanpa Konversi)',
                    'category_id'      => $catDryId,
                    'primary_unit_id'  => $units['ML'] ?? 1,
                    'purchase_unit_id' => $units['BTL'] ?? 1,
                    'shelf_life_days'  => 120,
                    'cost_price'       => 95000,
                    'is_active'        => true,
                ],
            ];

            $items = [];
            foreach ($itemSeeds as $key => $itm) {
                $items[$key] = $this->upsertGetId('items', ['sku' => $itm['sku']], $itm);
            }

            // Sinkronisasi branch_items dengan total batch awal (dalam primary_unit GR/ML)
            $mainPrimaryStock = [
                'BERAS'        => 50000, // 50 KG
                'AYAM'         => 2100,  // 0.6 KG + 1.5 KG = 2.1 KG (tepat 8 porsi MNU-001/MNU-005!)
                'KOPI'         => 5000,  // 5 KG
                'SUSU'         => 10000, // 10 LTR
                'BUMBU_BASE'   => 5000,  // 5 KG
                'SAPI'         => 0,     // 0 KG (uji stok habis)
                'SAUS_TRUFFLE' => 0,
            ];
            $secondPrimaryStock = [
                'BERAS'        => 20000,
                'AYAM'         => 5000,
                'KOPI'         => 3000,
                'SUSU'         => 5000,
                'BUMBU_BASE'   => 2000,
                'SAPI'         => 0,
                'SAUS_TRUFFLE' => 0,
            ];

            if (Schema::hasTable('branch_items')) {
                foreach ($items as $key => $itemId) {
                    foreach ([$mainBranchId => $mainPrimaryStock[$key], $secondBranchId => $secondPrimaryStock[$key]] as $bId => $qty) {
                        $exists = DB::table('branch_items')
                            ->where('branch_id', $bId)
                            ->where('item_id', $itemId)
                            ->exists();
                        if (!$exists) {
                            DB::table('branch_items')->insert($this->filterColumns('branch_items', [
                                'branch_id'     => $bId,
                                'item_id'       => $itemId,
                                'current_stock' => $qty,
                                'stock'         => $qty,
                                'min_stock'     => 1000,
                                'reorder_point' => 1000,
                                'cost_price'    => $itemSeeds[$key]['cost_price'],
                                'last_cost'     => $itemSeeds[$key]['cost_price'],
                                'is_available'  => $qty > 0,
                                'is_active'     => true,
                                'created_at'    => $now,
                                'updated_at'    => $now,
                            ]));
                        }
                    }
                }
            }

            // =========================================================================
            // 8. SUPPLIERS
            // =========================================================================
            $sup1Id = $this->upsertGetId('suppliers', ['name' => 'PT Sumber Pangan Nusantara'], [
                'code'           => 'SUP-001',
                'name'           => 'PT Sumber Pangan Nusantara',
                'contact_person' => 'Budi Santoso',
                'phone'          => '081271001101',
                'email'          => 'order@sumberpangan.co.id',
                'address'        => 'Kawasan Pergudangan Sukarami Blok B-12, Palembang',
                'payment_terms'  => 14,
                'is_active'      => true,
            ]);

            $sup2Id = $this->upsertGetId('suppliers', ['name' => 'CV Segar Jaya Sembako & Daging'], [
                'code'           => 'SUP-002',
                'name'           => 'CV Segar Jaya Sembako & Daging',
                'contact_person' => 'Hendra Wijaya',
                'phone'          => '081271001102',
                'email'          => 'sales@segarjaya.id',
                'address'        => 'Jl. Veteran No. 88, Palembang',
                'payment_terms'  => 7,
                'is_active'      => true,
            ]);

            // =========================================================================
            // 9. PURCHASE ORDERS & GOODS RECEIPTS
            // =========================================================================
            $po1Id = null;
            if (Schema::hasTable('purchase_orders')) {
                $po1Id = $this->upsertGetId('purchase_orders', ['po_number' => 'PO-202612-0001'], [
                    'po_number'              => 'PO-202612-0001',
                    'branch_id'              => $mainBranchId,
                    'supplier_id'            => $sup1Id,
                    'order_date'             => $yesterday,
                    'expected_delivery_date' => $today,
                    'status'                 => 'COMPLETED',
                    'total_amount'           => 2850000,
                    'created_by'             => $adminId,
                ]);

                $this->upsertGetId('purchase_orders', ['po_number' => 'PO-202612-0002'], [
                    'po_number'              => 'PO-202612-0002',
                    'branch_id'              => $secondBranchId,
                    'supplier_id'            => $sup2Id,
                    'order_date'             => $today,
                    'expected_delivery_date' => $now->copy()->addDays(2)->format('Y-m-d'),
                    'status'                 => 'ORDERED',
                    'total_amount'           => 1260000,
                    'created_by'             => $adminId,
                ]);

                if ($po1Id && Schema::hasTable('purchase_order_items') && DB::table('purchase_order_items')->where('purchase_order_id', $po1Id)->count() === 0) {
                    DB::table('purchase_order_items')->insert([
                        $this->filterColumns('purchase_order_items', [
                            'purchase_order_id' => $po1Id,
                            'item_id'           => $items['BERAS'],
                            'qty_ordered'       => 100,
                            'unit_id'           => $units['KG'] ?? 1,
                            'unit_price'        => 15000,
                            'subtotal'          => 1500000,
                            'created_at'        => $now,
                            'updated_at'        => $now,
                        ]),
                        $this->filterColumns('purchase_order_items', [
                            'purchase_order_id' => $po1Id,
                            'item_id'           => $items['KOPI'],
                            'qty_ordered'       => 10,
                            'unit_id'           => $units['KG'] ?? 1,
                            'unit_price'        => 135000,
                            'subtotal'          => 1350000,
                            'created_at'        => $now,
                            'updated_at'        => $now,
                        ]),
                    ]);
                }
            }

            $gr1Id = null;
            if (Schema::hasTable('goods_receipts')) {
                $gr1Id = $this->upsertGetId('goods_receipts', ['receipt_number' => 'GR-202612-0001'], [
                    'branch_id'         => $mainBranchId,
                    'purchase_order_id' => $po1Id,
                    'receipt_number'    => 'GR-202612-0001',
                    'received_date'     => $now->format('Y-m-d H:i:s'),
                    'received_by'       => $adminId,
                    'notes'             => 'Barang diterima lengkap kondisi segel baik',
                ]);

                if ($gr1Id && Schema::hasTable('goods_receipt_items') && DB::table('goods_receipt_items')->where('goods_receipt_id', $gr1Id)->count() === 0) {
                    DB::table('goods_receipt_items')->insert([
                        $this->filterColumns('goods_receipt_items', [
                            'goods_receipt_id'    => $gr1Id,
                            'item_id'             => $items['BERAS'],
                            'storage_location_id' => $locMainDryId,
                            'qty_received'        => 50,
                            'unit_id'             => $units['KG'] ?? 1,
                            'unit_cost'           => 15000,
                            'exp_date'            => $now->copy()->addMonths(3)->format('Y-m-d'),
                            'batch_number'        => 'BCH-BRS-PLG1',
                            'created_at'          => $now,
                            'updated_at'          => $now,
                        ]),
                        $this->filterColumns('goods_receipt_items', [
                            'goods_receipt_id'    => $gr1Id,
                            'item_id'             => $items['KOPI'],
                            'storage_location_id' => $locMainDryId,
                            'qty_received'        => 5,
                            'unit_id'             => $units['KG'] ?? 1,
                            'unit_cost'           => 185000,
                            'exp_date'            => $now->copy()->addMonths(2)->format('Y-m-d'),
                            'batch_number'        => 'BCH-KPI-PLG1',
                            'created_at'          => $now,
                            'updated_at'          => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 10. STOCK BATCHES (FEFO 2-Batch AYAM + Lengkap Semua Bahan & 2 Cabang)
            // =========================================================================
            $berasBatchId = null;
            $susuBatchId = null;
            if (Schema::hasTable('stock_batches')) {
                $berasBatchId = $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-BRS-PLG1'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainDryId,
                    'item_id'             => $items['BERAS'],
                    'batch_number'        => 'BCH-BRS-PLG1',
                    'initial_qty'         => 50,
                    'current_qty'         => 50,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 15000,
                    'exp_date'            => $now->copy()->addMonths(3)->format('Y-m-d'),
                ]);

                // AYAM BATCH A (FEFO pertama): exp +1 hari, 0.6 KG @ Rp40.000
                // Jual 3 porsi MNU-001 (0.7875 KG) -> Batch A habis ke 0, Batch B kepotong 0.1875 KG!
                $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-AYM-FEFO-A'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainColdId,
                    'item_id'             => $items['AYAM'],
                    'batch_number'        => 'BCH-AYM-FEFO-A',
                    'initial_qty'         => 0.6,
                    'current_qty'         => 0.6,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 40000,
                    'exp_date'            => $now->copy()->addDay()->format('Y-m-d'),
                ]);

                // AYAM BATCH B (FEFO kedua): exp +5 hari, 1.5 KG @ Rp45.000
                $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-AYM-FEFO-B'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainColdId,
                    'item_id'             => $items['AYAM'],
                    'batch_number'        => 'BCH-AYM-FEFO-B',
                    'initial_qty'         => 1.5,
                    'current_qty'         => 1.5,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 45000,
                    'exp_date'            => $now->copy()->addDays(5)->format('Y-m-d'),
                ]);

                $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-KPI-PLG1'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainDryId,
                    'item_id'             => $items['KOPI'],
                    'batch_number'        => 'BCH-KPI-PLG1',
                    'initial_qty'         => 5,
                    'current_qty'         => 5,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 185000,
                    'exp_date'            => $now->copy()->addMonths(2)->format('Y-m-d'),
                ]);

                $susuBatchId = $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-SSU-PLG1'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainColdId,
                    'item_id'             => $items['SUSU'],
                    'batch_number'        => 'BCH-SSU-PLG1',
                    'initial_qty'         => 10,
                    'current_qty'         => 10,
                    'unit_id'             => $units['LTR'] ?? 1,
                    'unit_cost'           => 19500,
                    'exp_date'            => $now->copy()->addDays(7)->format('Y-m-d'),
                ]);

                $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-BMB-PLG1'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainColdId,
                    'item_id'             => $items['BUMBU_BASE'],
                    'batch_number'        => 'BCH-BMB-PLG1',
                    'initial_qty'         => 5,
                    'current_qty'         => 5,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 38000,
                    'exp_date'            => $now->copy()->addDays(6)->format('Y-m-d'),
                ]);

                // Batch uji tanpa konversi satuan (dipakai hanya oleh MNU-999 nonaktif)
                $this->upsertGetId('stock_batches', ['branch_id' => $mainBranchId, 'batch_number' => 'BCH-TRF-NOCONV'], [
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainDryId,
                    'item_id'             => $items['SAUS_TRUFFLE'],
                    'batch_number'        => 'BCH-TRF-NOCONV',
                    'initial_qty'         => 2,
                    'current_qty'         => 2,
                    'unit_id'             => $units['BTL'] ?? 1,
                    'unit_cost'           => 95000,
                    'exp_date'            => $now->copy()->addMonths(4)->format('Y-m-d'),
                ]);

                // Stok PLG-02 agar uji ganti cabang tetap punya stok normal
                $this->upsertGetId('stock_batches', ['branch_id' => $secondBranchId, 'batch_number' => 'BCH-BRS-PLG2'], [
                    'branch_id'           => $secondBranchId,
                    'storage_location_id' => $locSecondDryId,
                    'item_id'             => $items['BERAS'],
                    'batch_number'        => 'BCH-BRS-PLG2',
                    'initial_qty'         => 20,
                    'current_qty'         => 20,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 15000,
                    'exp_date'            => $now->copy()->addMonths(3)->format('Y-m-d'),
                ]);
                $this->upsertGetId('stock_batches', ['branch_id' => $secondBranchId, 'batch_number' => 'BCH-AYM-PLG2'], [
                    'branch_id'           => $secondBranchId,
                    'storage_location_id' => $locSecondColdId,
                    'item_id'             => $items['AYAM'],
                    'batch_number'        => 'BCH-AYM-PLG2',
                    'initial_qty'         => 5,
                    'current_qty'         => 5,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 42000,
                    'exp_date'            => $now->copy()->addDays(4)->format('Y-m-d'),
                ]);
                $this->upsertGetId('stock_batches', ['branch_id' => $secondBranchId, 'batch_number' => 'BCH-KPI-PLG2'], [
                    'branch_id'           => $secondBranchId,
                    'storage_location_id' => $locSecondDryId,
                    'item_id'             => $items['KOPI'],
                    'batch_number'        => 'BCH-KPI-PLG2',
                    'initial_qty'         => 3,
                    'current_qty'         => 3,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 185000,
                    'exp_date'            => $now->copy()->addMonths(2)->format('Y-m-d'),
                ]);
                $this->upsertGetId('stock_batches', ['branch_id' => $secondBranchId, 'batch_number' => 'BCH-SSU-PLG2'], [
                    'branch_id'           => $secondBranchId,
                    'storage_location_id' => $locSecondColdId,
                    'item_id'             => $items['SUSU'],
                    'batch_number'        => 'BCH-SSU-PLG2',
                    'initial_qty'         => 5,
                    'current_qty'         => 5,
                    'unit_id'             => $units['LTR'] ?? 1,
                    'unit_cost'           => 19500,
                    'exp_date'            => $now->copy()->addDays(7)->format('Y-m-d'),
                ]);
                $this->upsertGetId('stock_batches', ['branch_id' => $secondBranchId, 'batch_number' => 'BCH-BMB-PLG2'], [
                    'branch_id'           => $secondBranchId,
                    'storage_location_id' => $locSecondColdId,
                    'item_id'             => $items['BUMBU_BASE'],
                    'batch_number'        => 'BCH-BMB-PLG2',
                    'initial_qty'         => 2,
                    'current_qty'         => 2,
                    'unit_id'             => $units['KG'] ?? 1,
                    'unit_cost'           => 38000,
                    'exp_date'            => $now->copy()->addDays(6)->format('Y-m-d'),
                ]);
            }

            if (Schema::hasTable('stock_movements') && DB::table('stock_movements')->count() === 0) {
                DB::table('stock_movements')->insert([
                    $this->filterColumns('stock_movements', [
                        'branch_id'        => $mainBranchId,
                        'item_id'          => $items['BERAS'],
                        'stock_batch_id'   => $berasBatchId,
                        'from_location_id' => null,
                        'to_location_id'   => $locMainDryId,
                        'movement_type'    => 'IN_PURCHASE',
                        'qty'              => 50,
                        'unit_id'          => $units['KG'] ?? 1,
                        'reference_type'   => class_exists(\App\Models\GoodsReceipt::class)
                            ? \App\Models\GoodsReceipt::class
                            : 'goods_receipts',
                        'reference_id'     => $gr1Id,
                        'created_by'       => $adminId,
                        'created_at'       => $now->copy()->subHours(5),
                        'updated_at'       => $now->copy()->subHours(5),
                    ]),
                ]);
            }

            if (Schema::hasTable('stock_counts')) {
                $scCountId = $this->upsertGetId('stock_counts', ['count_number' => 'SO-202612-0001'], [
                    'count_number'        => 'SO-202612-0001',
                    'branch_id'           => $mainBranchId,
                    'storage_location_id' => $locMainColdId,
                    'count_date'          => $today,
                    'status'              => 'APPROVED',
                    'conducted_by'        => $adminId,
                    'approved_by'         => $adminId,
                ]);

                $scDetailTable = $this->resolveTable(['stock_count_details', 'stock_count_items']);
                if ($scDetailTable && $scCountId && DB::table($scDetailTable)->where('stock_count_id', $scCountId)->count() === 0) {
                    DB::table($scDetailTable)->insert($this->filterColumns($scDetailTable, [
                        'stock_count_id' => $scCountId,
                        'item_id'        => $items['AYAM'],
                        'system_qty'     => 2.6,
                        'physical_qty'   => 2.1,
                        'variance_qty'   => -0.5,
                        'unit_id'        => $units['KG'] ?? 1,
                        'unit_cost'      => 42000,
                        'variance_cost'  => -21000,
                        'notes'          => 'Susut potong fillet',
                        'created_at'     => $now,
                        'updated_at'     => $now,
                    ]));
                }
            }

            if (Schema::hasTable('transfer_orders')) {
                $toId = $this->upsertGetId('transfer_orders', ['transfer_number' => 'TRF-202612-0001'], [
                    'transfer_number' => 'TRF-202612-0001',
                    'from_branch_id'  => $mainBranchId,
                    'to_branch_id'    => $secondBranchId,
                    'status'          => 'RECEIVED',
                    'requested_by'    => $managerUserId,
                    'shipped_by'      => $adminId,
                    'received_by'     => $managerUserId,
                    'shipped_at'      => $now->copy()->subHours(4),
                    'received_at'     => $now->copy()->subHours(1),
                ]);

                if ($toId && Schema::hasTable('transfer_order_items') && DB::table('transfer_order_items')->where('transfer_order_id', $toId)->count() === 0) {
                    DB::table('transfer_order_items')->insert([
                        $this->filterColumns('transfer_order_items', [
                            'transfer_order_id' => $toId,
                            'item_id'           => $items['KOPI'],
                            'qty_requested'     => 3,
                            'qty_shipped'       => 3,
                            'qty_received'      => 3,
                            'unit_id'           => $units['KG'] ?? 1,
                            'created_at'        => $now,
                            'updated_at'        => $now,
                        ]),
                        $this->filterColumns('transfer_order_items', [
                            'transfer_order_id' => $toId,
                            'item_id'           => $items['BERAS'],
                            'qty_requested'     => 20,
                            'qty_shipped'       => 20,
                            'qty_received'      => 20,
                            'unit_id'           => $units['KG'] ?? 1,
                            'created_at'        => $now,
                            'updated_at'        => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 11. STATIONS, MENU ITEMS, RECIPES, PRODUCTION, WASTE, EXTRAS, PACKAGES
            // =========================================================================
            $hotStationId = null;
            $barStationId = null;
            if (Schema::hasTable('stations')) {
                $hotStationId = $this->upsertGetId('stations', ['name' => 'Hot Kitchen Station'], [
                    'branch_id'  => $mainBranchId,
                    'name'       => 'Hot Kitchen Station',
                    'printer_ip' => '192.168.1.201',
                    'is_active'  => true,
                ]);
                $barStationId = $this->upsertGetId('stations', ['name' => 'Coffee & Beverage Bar'], [
                    'branch_id'  => $mainBranchId,
                    'name'       => 'Coffee & Beverage Bar',
                    'printer_ip' => '192.168.1.202',
                    'is_active'  => true,
                ]);
            }

            $menu1Id = $this->upsertGetId('menu_items', ['code' => 'MNU-001'], [
                'code'          => 'MNU-001',
                'name'          => 'Nasi Ayam Bakar Madu Nusantara',
                'description'   => 'Nasi pandan wangi hangat dengan ayam bakar bumbu madu & sambal terasi',
                'selling_price' => 45000,
                'station_id'    => $hotStationId,
                'is_package'    => false,
                'is_active'     => true,
            ]);

            $menu2Id = $this->upsertGetId('menu_items', ['code' => 'MNU-002'], [
                'code'          => 'MNU-002',
                'name'          => 'Es Kopi Susu Gula Aren Signature',
                'description'   => 'Double shot espresso Arabika Gayo dengan fresh milk dan gula aren organik',
                'selling_price' => 28000,
                'station_id'    => $barStationId,
                'is_package'    => false,
                'is_active'     => true,
            ]);

            // Menu STOK 0 (DAGING_SAPI tanpa batch)
            $menu3Id = $this->upsertGetId('menu_items', ['code' => 'MNU-003'], [
                'code'          => 'MNU-003',
                'name'          => 'Rendang Sapi Minang (Uji Stok 0)',
                'description'   => 'Menu uji untuk memastikan badge Habis & tombol nonaktif di POS',
                'selling_price' => 55000,
                'station_id'    => $hotStationId,
                'is_package'    => false,
                'is_active'     => true,
            ]);

            // Menu berbagi bahan AYAM/BERAS/BUMBU_BASE dengan MNU-001 (uji shared ingredient)
            $menu5Id = $this->upsertGetId('menu_items', ['code' => 'MNU-005'], [
                'code'          => 'MNU-005',
                'name'          => 'Ayam Crispy Sambal Matah',
                'description'   => 'Berbagi bahan ayam fillet & beras dengan MNU-001',
                'selling_price' => 42000,
                'station_id'    => $hotStationId,
                'is_package'    => false,
                'is_active'     => true,
            ]);

            // Menu nonaktif untuk uji konversi satuan yang belum terdaftar (Fase 3 #30)
            $menuNoConvId = $this->upsertGetId('menu_items', ['code' => 'MNU-999'], [
                'code'          => 'MNU-999',
                'name'          => 'Pasta Truffle (Uji Error Konversi)',
                'description'   => 'Sengaja nonaktif agar POS bootstrap aman; aktifkan khusus saat uji convertQty',
                'selling_price' => 68000,
                'station_id'    => $hotStationId,
                'is_package'    => false,
                'is_active'     => false,
            ]);

            // Baris menu_items KHUSUS untuk Paket Combo (tidak menimpa MNU-001!)
            $pkg1MenuId = $this->upsertGetId('menu_items', ['code' => 'PKG-001'], [
                'code'          => 'PKG-001',
                'name'          => 'Paket Makan Siang Nusantara + Kopi',
                'description'   => 'Berisi 1x Nasi Ayam Bakar Madu + 1x Es Kopi Susu Gula Aren',
                'selling_price' => 65000,
                'station_id'    => $hotStationId,
                'is_package'    => true,
                'is_active'     => true,
            ]);

            $pkg2MenuId = $this->upsertGetId('menu_items', ['code' => 'PKG-002'], [
                'code'          => 'PKG-002',
                'name'          => 'Paket Sultan Rendang + Kopi (Uji Habis)',
                'description'   => 'Berisi 1x Rendang Sapi (Stok 0) + 1x Es Kopi Susu',
                'selling_price' => 78000,
                'station_id'    => $hotStationId,
                'is_package'    => true,
                'is_active'     => true,
            ]);

            $rec1Id = null;
            if (Schema::hasTable('recipes') && Schema::hasTable('recipe_items')) {
                // Resep MNU-001: BERAS 150g (+2%=153g), AYAM 250g (+5%=262.5g), BUMBU_BASE 30g
                $rec1Id = $this->upsertGetId('recipes', ['menu_item_id' => $menu1Id], [
                    'menu_item_id' => $menu1Id,
                    'yield_qty'    => 1.00,
                    'instructions' => '1. Panggang ayam fillet dengan bumbu dasar. 2. Sajikan bersama nasi hangat.',
                    'is_active'    => true,
                ]);
                $this->seedRecipeItems($rec1Id, [
                    ['item_id' => $items['BERAS'],      'quantity' => 150, 'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 2.00],
                    ['item_id' => $items['AYAM'],       'quantity' => 250, 'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 5.00],
                    ['item_id' => $items['BUMBU_BASE'], 'quantity' => 30,  'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 0.00],
                ]);

                // Resep MNU-002 (Es Kopi Susu): KOPI 18g (+2%=18.36g), SUSU 150ml (+3%=154.5ml) -> 64 porsi
                $rec2Id = $this->upsertGetId('recipes', ['menu_item_id' => $menu2Id], [
                    'menu_item_id' => $menu2Id,
                    'yield_qty'    => 1.00,
                    'instructions' => 'Ekstrak double shot Arabika Gayo, tuang susu fresh milk & gula aren.',
                    'is_active'    => true,
                ]);
                $this->seedRecipeItems($rec2Id, [
                    ['item_id' => $items['KOPI'], 'quantity' => 18,  'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 2.00],
                    ['item_id' => $items['SUSU'], 'quantity' => 150, 'unit_id' => $units['ML'] ?? 1, 'waste_percentage' => 3.00],
                ]);

                // Resep MNU-003 (Rendang Sapi - stok 0)
                $rec3Id = $this->upsertGetId('recipes', ['menu_item_id' => $menu3Id], [
                    'menu_item_id' => $menu3Id,
                    'yield_qty'    => 1.00,
                    'instructions' => 'Masak daging sapi dengan bumbu dasar hingga meresap.',
                    'is_active'    => true,
                ]);
                $this->seedRecipeItems($rec3Id, [
                    ['item_id' => $items['SAPI'],       'quantity' => 200, 'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 5.00],
                    ['item_id' => $items['BUMBU_BASE'], 'quantity' => 40,  'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 0.00],
                ]);

                // Resep MNU-005 (Ayam Crispy Sambal Matah - shared ingredient dengan MNU-001)
                $rec5Id = $this->upsertGetId('recipes', ['menu_item_id' => $menu5Id], [
                    'menu_item_id' => $menu5Id,
                    'yield_qty'    => 1.00,
                    'instructions' => 'Goreng ayam crispy, sajikan dengan nasi hangat & sambal matah.',
                    'is_active'    => true,
                ]);
                $this->seedRecipeItems($rec5Id, [
                    ['item_id' => $items['BERAS'],      'quantity' => 150, 'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 2.00],
                    ['item_id' => $items['AYAM'],       'quantity' => 250, 'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 5.00],
                    ['item_id' => $items['BUMBU_BASE'], 'quantity' => 20,  'unit_id' => $units['GR'] ?? 1, 'waste_percentage' => 0.00],
                ]);

                // Resep MNU-999 (Uji error konversi BTL <-> ML)
                $recNoConvId = $this->upsertGetId('recipes', ['menu_item_id' => $menuNoConvId], [
                    'menu_item_id' => $menuNoConvId,
                    'yield_qty'    => 1.00,
                    'instructions' => 'Khusus uji RuntimeException convertQty.',
                    'is_active'    => true,
                ]);
                $this->seedRecipeItems($recNoConvId, [
                    ['item_id' => $items['SAUS_TRUFFLE'], 'quantity' => 15, 'unit_id' => $units['ML'] ?? 1, 'waste_percentage' => 0.00],
                ]);
            }

            if (Schema::hasTable('production_orders')) {
                $prodId = $this->upsertGetId('production_orders', ['production_number' => 'PRD-202612-0001'], [
                    'production_number'   => 'PRD-202612-0001',
                    'branch_id'           => $mainBranchId,
                    'recipe_id'           => $rec1Id,
                    'target_item_id'      => $items['BUMBU_BASE'],
                    'storage_location_id' => $locMainColdId,
                    'target_qty'          => 5,
                    'actual_qty'          => 5,
                    'unit_id'             => $units['KG'] ?? 1,
                    'status'              => 'COMPLETED',
                    'production_date'     => $today,
                    'created_by'          => $adminId,
                ]);

                if ($prodId && Schema::hasTable('production_order_items') && DB::table('production_order_items')->where('production_order_id', $prodId)->count() === 0) {
                    DB::table('production_order_items')->insert([
                        $this->filterColumns('production_order_items', [
                            'production_order_id' => $prodId,
                            'item_id'             => $items['BERAS'],
                            'qty_required'        => 2.00,
                            'qty_used'            => 1.85,
                            'unit_id'             => $units['KG'] ?? 1,
                            'created_at'          => $now,
                            'updated_at'          => $now,
                        ]),
                    ]);
                }
            }

            if (Schema::hasTable('waste_logs') && DB::table('waste_logs')->count() === 0) {
                DB::table('waste_logs')->insert([
                    $this->filterColumns('waste_logs', [
                        'branch_id'           => $mainBranchId,
                        'storage_location_id' => $locMainColdId,
                        'item_id'             => $items['SUSU'],
                        'stock_batch_id'      => $susuBatchId,
                        'qty'                 => 2,
                        'unit_id'             => $units['LTR'] ?? 1,
                        'unit_cost'           => 19500,
                        'total_cost'          => 39000,
                        'reason'              => 'QUALITY_REJECT',
                        'logged_by'           => $adminId,
                        'created_at'          => $now,
                        'updated_at'          => $now,
                    ]),
                ]);
            }

            if (Schema::hasTable('menu_extras')) {
                $extraShotId = $this->upsertGetId('menu_extras', ['name' => 'Extra Espresso Shot'], [
                    'name'      => 'Extra Espresso Shot',
                    'price'     => 8000,
                    'is_active' => true,
                ]);
                $extraSambalId = $this->upsertGetId('menu_extras', ['name' => 'Extra Sambal Matah & Lalapan'], [
                    'name'      => 'Extra Sambal Matah & Lalapan',
                    'price'     => 6000,
                    'is_active' => true,
                ]);
                $extraNasiId = $this->upsertGetId('menu_extras', ['name' => 'Extra Nasi Pandan'], [
                    'name'      => 'Extra Nasi Pandan',
                    'price'     => 7000,
                    'is_active' => true,
                ]);

                if (Schema::hasTable('menu_item_extras')) {
                    $pivotRows = [
                        [$menu1Id, $extraSambalId],
                        [$menu1Id, $extraNasiId],
                        [$menu5Id, $extraSambalId],
                        [$menu5Id, $extraNasiId],
                        [$menu2Id, $extraShotId],
                    ];
                    foreach ($pivotRows as [$mId, $eId]) {
                        if ($mId && $eId && !DB::table('menu_item_extras')->where('menu_item_id', $mId)->where('menu_extra_id', $eId)->exists()) {
                            DB::table('menu_item_extras')->insert($this->filterColumns('menu_item_extras', [
                                'menu_item_id'  => $mId,
                                'menu_extra_id' => $eId,
                                'created_at'    => $now,
                                'updated_at'    => $now,
                            ]));
                        }
                    }
                }
            }

            if (Schema::hasTable('menu_packages')) {
                $pkg1Id = $this->upsertGetId('menu_packages', ['name' => 'Paket Makan Siang Nusantara + Kopi'], [
                    'menu_item_id'  => $pkg1MenuId,
                    'name'          => 'Paket Makan Siang Nusantara + Kopi',
                    'package_price' => 65000,
                    'is_active'     => true,
                ]);

                if ($pkg1Id && Schema::hasTable('menu_package_items') && DB::table('menu_package_items')->where('menu_package_id', $pkg1Id)->count() === 0) {
                    DB::table('menu_package_items')->insert([
                        $this->filterColumns('menu_package_items', [
                            'menu_package_id' => $pkg1Id,
                            'menu_item_id'    => $menu1Id,
                            'qty'             => 1,
                            'created_at'      => $now,
                            'updated_at'      => $now,
                        ]),
                        $this->filterColumns('menu_package_items', [
                            'menu_package_id' => $pkg1Id,
                            'menu_item_id'    => $menu2Id,
                            'qty'             => 1,
                            'created_at'      => $now,
                            'updated_at'      => $now,
                        ]),
                    ]);
                }

                // Paket HABIS karena komponen MNU-003 (Rendang) berstok 0
                $pkg2Id = $this->upsertGetId('menu_packages', ['name' => 'Paket Sultan Rendang + Kopi (Uji Habis)'], [
                    'menu_item_id'  => $pkg2MenuId,
                    'name'          => 'Paket Sultan Rendang + Kopi (Uji Habis)',
                    'package_price' => 78000,
                    'is_active'     => true,
                ]);

                if ($pkg2Id && Schema::hasTable('menu_package_items') && DB::table('menu_package_items')->where('menu_package_id', $pkg2Id)->count() === 0) {
                    DB::table('menu_package_items')->insert([
                        $this->filterColumns('menu_package_items', [
                            'menu_package_id' => $pkg2Id,
                            'menu_item_id'    => $menu3Id,
                            'qty'             => 1,
                            'created_at'      => $now,
                            'updated_at'      => $now,
                        ]),
                        $this->filterColumns('menu_package_items', [
                            'menu_package_id' => $pkg2Id,
                            'menu_item_id'    => $menu2Id,
                            'qty'             => 1,
                            'created_at'      => $now,
                            'updated_at'      => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 12. ACCOUNTING COA (Wajib sebelum auto-journal order!)
            // =========================================================================
            $coaIds = [];
            if (Schema::hasTable('chart_of_accounts')) {
                $coaSeeds = [
                    ['code' => '1101', 'name' => 'Kas Operasional Kasir',         'type' => 'ASSET'],
                    ['code' => '1102', 'name' => 'Bank BCA Operasional',          'type' => 'ASSET'],
                    ['code' => '1201', 'name' => 'Piutang Aggregator & EDC',      'type' => 'ASSET'],
                    ['code' => '1301', 'name' => 'Persediaan Bahan Baku',         'type' => 'ASSET'],
                    ['code' => '2101', 'name' => 'Hutang Dagang Supplier',        'type' => 'LIABILITY'],
                    ['code' => '2102', 'name' => 'Hutang Pajak Restoran (PB1)',   'type' => 'LIABILITY'],
                    ['code' => '2103', 'name' => 'Hutang Service Charge Karyawan', 'type' => 'LIABILITY'],
                    ['code' => '4101', 'name' => 'Pendapatan Penjualan F&B',      'type' => 'REVENUE'],
                    ['code' => '5101', 'name' => 'HPP Bahan Baku & Gaji',         'type' => 'COGS'],
                    ['code' => '5205', 'name' => 'Beban Komisi & MDR Aggregator', 'type' => 'EXPENSE'],
                ];
                foreach ($coaSeeds as $coa) {
                    $coaIds[$coa['code']] = $this->upsertGetId('chart_of_accounts', ['code' => $coa['code']], array_merge($coa, ['is_active' => true]));
                }
            }

            // =========================================================================
            // 13. FLOORS & TABLES, SALES MODES, DISCOUNTS, REASONS, SHIFTS, ORDERS
            // =========================================================================
            $table1Id = null;
            $table2Id = null;
            if (Schema::hasTable('floors')) {
                $floor1Id = $this->upsertGetId('floors', ['name' => 'Lantai 1 - Main Dining Hall'], [
                    'branch_id' => $mainBranchId,
                    'name'      => 'Lantai 1 - Main Dining Hall',
                ]);
                $floor2Id = $this->upsertGetId('floors', ['name' => 'Area Kambang Iwak Indoor'], [
                    'branch_id' => $secondBranchId,
                    'name'      => 'Area Kambang Iwak Indoor',
                ]);

                if ($floor1Id && Schema::hasTable('tables')) {
                    $table1Id = $this->upsertGetId('tables', ['floor_id' => $floor1Id, 'number' => 'T-01'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-01',
                        'capacity' => 4,
                        'status' => 'AVAILABLE',
                    ]);
                    $table2Id = $this->upsertGetId('tables', ['floor_id' => $floor1Id, 'number' => 'T-02'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-02',
                        'capacity' => 8,
                        'status' => 'OCCUPIED',
                    ]);
                    $this->upsertGetId('tables', ['floor_id' => $floor1Id, 'number' => 'T-03'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-03',
                        'capacity' => 4,
                        'status' => 'AVAILABLE',
                    ]);
                    $this->upsertGetId('tables', ['floor_id' => $floor1Id, 'number' => 'T-04'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-04',
                        'capacity' => 2,
                        'status' => 'CLEANING',
                    ]);
                    $this->upsertGetId('tables', ['floor_id' => $floor1Id, 'number' => 'T-05'], [
                        'floor_id' => $floor1Id,
                        'number' => 'T-05',
                        'capacity' => 6,
                        'status' => 'RESERVED',
                    ]);
                }

                if ($floor2Id && Schema::hasTable('tables')) {
                    $this->upsertGetId('tables', ['floor_id' => $floor2Id, 'number' => 'K-01'], [
                        'floor_id' => $floor2Id,
                        'number' => 'K-01',
                        'capacity' => 4,
                        'status' => 'AVAILABLE',
                    ]);
                    $this->upsertGetId('tables', ['floor_id' => $floor2Id, 'number' => 'K-02'], [
                        'floor_id' => $floor2Id,
                        'number' => 'K-02',
                        'capacity' => 4,
                        'status' => 'AVAILABLE',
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

            // Shift OPEN Kasir 1 (tanpa ending_cash_expected hardcode agar Blind Close akurat!)
            $posShiftId = null;
            $closedShiftId = null;
            if (Schema::hasTable('shifts')) {
                $posShiftId = $this->upsertGetId('shifts', [
                    'branch_id' => $mainBranchId,
                    'user_id'   => $cashierUserId,
                    'status'    => 'OPEN',
                ], [
                    'branch_id'            => $mainBranchId,
                    'user_id'              => $cashierUserId,
                    'opened_at'            => $now->copy()->subHours(4)->format('Y-m-d H:i:s'),
                    'closed_at'            => null,
                    'starting_cash'        => 500000,
                    'ending_cash_actual'   => null,
                    'ending_cash_expected' => null,
                    'variance'             => null,
                    'status'               => 'OPEN',
                    'notes'                => 'Shift Kasir 1 Aktif (Outlet Sudirman)',
                ]);

                // Shift CLOSED Kasir 2 (kemarin, variance -10.000) -> untuk uji rekonsiliasi BRANCH_MANAGER
                // Kasir 2 sengaja TIDAK punya shift OPEN agar uji isolasi shift (#7) langsung lolos
                $closedShiftId = $this->upsertGetId('shifts', [
                    'branch_id' => $mainBranchId,
                    'user_id'   => $cashier2UserId,
                    'status'    => 'CLOSED',
                ], [
                    'branch_id'               => $mainBranchId,
                    'user_id'                 => $cashier2UserId,
                    'opened_at'               => $yesterday . ' 08:00:00',
                    'closed_at'               => $yesterday . ' 16:00:00',
                    'starting_cash'           => 500000,
                    'ending_cash_expected'    => 650000,
                    'ending_cash_actual'      => 640000,
                    'variance'                => -10000,
                    'expected_cash_breakdown' => json_encode([
                        'starting_cash'  => 500000,
                        'cash_sales_net' => 200000,
                        'petty_in'       => 0,
                        'petty_out'      => 50000,
                        'non_cash_total' => 150000,
                    ]),
                    'actual_cash_breakdown' => json_encode([
                        '100000' => 6,
                        '20000'  => 2,
                    ]),
                    'status'                  => 'CLOSED',
                    'closed_by'               => $managerUserId,
                    'notes'                   => 'Selisih kurang Rp10.000 (contoh rekonsiliasi)',
                ]);

                if ($closedShiftId && Schema::hasTable('pos_audit_logs') && !DB::table('pos_audit_logs')->where('event_type', 'SHIFT_CLOSED')->where('shift_id', $closedShiftId)->exists()) {
                    DB::table('pos_audit_logs')->insert($this->filterColumns('pos_audit_logs', [
                        'branch_id'   => $mainBranchId,
                        'shift_id'    => $closedShiftId,
                        'order_id'    => null,
                        'event_type'  => 'SHIFT_CLOSED',
                        'severity'    => 'WARNING',
                        'actor_id'    => $cashier2UserId,
                        'approved_by' => $managerUserId,
                        'description' => 'Tutup shift Kasir 2 kemarin dengan selisih kurang Rp10.000',
                        'metadata'    => json_encode(['variance' => -10000]),
                        'created_at'  => $yesterday . ' 16:00:00',
                        'updated_at'  => $yesterday . ' 16:00:00',
                    ]));
                }
            }

            if (Schema::hasTable('orders') && $posShiftId && $menu1Id && $menu2Id) {
                // 1) Order PAID (CASH): Subtotal 118000, SC 5% = 5900, PB1 10% = 12390, Total = 136290
                $order1Id = $this->upsertGetId('orders', ['order_number' => 'ORD-20261202-0001'], [
                    'branch_id'             => $mainBranchId,
                    'shift_id'              => $posShiftId,
                    'table_id'              => $table1Id,
                    'order_number'          => 'ORD-20261202-0001',
                    'queue_code'            => '0001',
                    'channel'               => 'POS',
                    'order_type'            => 'DINE_IN',
                    'status'                => 'PAID',
                    'subtotal'              => 118000,
                    'discount_amount'       => 0,
                    'service_charge_amount' => 5900,
                    'tax_amount'            => 12390,
                    'grand_total'           => 136290,
                    'paid_at'               => $now->copy()->subHours(2)->format('Y-m-d H:i:s'),
                    'user_id'               => $cashierUserId,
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
                            'is_voided' => false,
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
                            'is_voided' => false,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
                if ($order1Id && Schema::hasTable('payments') && !DB::table('payments')->where('order_id', $order1Id)->exists()) {
                    DB::table('payments')->insert($this->filterColumns('payments', [
                        'order_id'         => $order1Id,
                        'payment_method'   => 'CASH',
                        'amount_paid'      => 150000,
                        'change_given'     => 13710, // Net CASH = 136.290
                        'reference_number' => 'PAY-ORD-20261202-0001',
                        'paid_at'          => $now->copy()->subHours(2)->format('Y-m-d H:i:s'),
                        'created_at'       => $now,
                        'updated_at'       => $now,
                    ]));
                    $this->createDummyJournal(
                        'JRN-ORD-20261202-0001',
                        $mainBranchId,
                        $today,
                        'Penjualan POS Tunai ORD-20261202-0001',
                        'orders',
                        $order1Id,
                        $cashierUserId,
                        $coaIds['1101'] ?? 1,
                        $coaIds['4101'] ?? 1,
                        136290
                    );
                }

                // 2) Open Bill AKTIF di T-02 (IN_KITCHEN): Subtotal 73000, SC 3650, PB1 7665, Total = 84315
                //    Dipakai untuk uji Open Bills, Void PIN, Print Bill, Transfer Meja, & blokir closeShift
                $order2Id = $this->upsertGetId('orders', ['order_number' => 'ORD-20261218-0002'], [
                    'branch_id'             => $mainBranchId,
                    'shift_id'              => $posShiftId,
                    'table_id'              => $table2Id,
                    'order_number'          => 'ORD-20261218-0002',
                    'queue_code'            => '0002',
                    'channel'               => 'POS',
                    'order_type'            => 'DINE_IN',
                    'status'                => 'IN_KITCHEN',
                    'customer_name'         => 'Meja Tamu Pak Budi',
                    'pax'                   => 2,
                    'subtotal'              => 73000,
                    'discount_amount'       => 0,
                    'service_charge_amount' => 3650,
                    'tax_amount'            => 7665,
                    'grand_total'           => 84315,
                    'user_id'               => $cashierUserId,
                ]);
                if ($order2Id && Schema::hasTable('order_items') && DB::table('order_items')->where('order_id', $order2Id)->count() === 0) {
                    DB::table('order_items')->insert([
                        $this->filterColumns('order_items', [
                            'order_id' => $order2Id,
                            'menu_item_id' => $menu1Id,
                            'unit_price' => 45000,
                            'qty' => 1,
                            'subtotal' => 45000,
                            'notes' => 'Sambal pisah',
                            'kitchen_status' => 'COOKING',
                            'is_voided' => false,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                        $this->filterColumns('order_items', [
                            'order_id' => $order2Id,
                            'menu_item_id' => $menu2Id,
                            'unit_price' => 28000,
                            'qty' => 1,
                            'subtotal' => 28000,
                            'notes' => 'Normal sugar',
                            'kitchen_status' => 'PENDING',
                            'is_voided' => false,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }

                // 3) Order PAID (QRIS, Take Away): Subtotal 28000, SC 0, PB1 2800, Total = 30800
                //    Dipakai untuk uji Reprint Struk & memastikan QRIS tidak masuk expected_cash
                $order3Id = $this->upsertGetId('orders', ['order_number' => 'ORD-20261218-0003'], [
                    'branch_id'             => $mainBranchId,
                    'shift_id'              => $posShiftId,
                    'table_id'              => null,
                    'order_number'          => 'ORD-20261218-0003',
                    'queue_code'            => '0003',
                    'channel'               => 'POS',
                    'order_type'            => 'TAKE_AWAY',
                    'status'                => 'PAID',
                    'subtotal'              => 28000,
                    'discount_amount'       => 0,
                    'service_charge_amount' => 0,
                    'tax_amount'            => 2800,
                    'grand_total'           => 30800,
                    'paid_at'               => $now->copy()->subHour()->format('Y-m-d H:i:s'),
                    'user_id'               => $cashierUserId,
                ]);
                if ($order3Id && Schema::hasTable('order_items') && DB::table('order_items')->where('order_id', $order3Id)->count() === 0) {
                    DB::table('order_items')->insert([
                        $this->filterColumns('order_items', [
                            'order_id' => $order3Id,
                            'menu_item_id' => $menu2Id,
                            'unit_price' => 28000,
                            'qty' => 1,
                            'subtotal' => 28000,
                            'notes' => 'Less ice',
                            'kitchen_status' => 'SERVED',
                            'is_voided' => false,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
                if ($order3Id && Schema::hasTable('payments') && !DB::table('payments')->where('order_id', $order3Id)->exists()) {
                    DB::table('payments')->insert($this->filterColumns('payments', [
                        'order_id'         => $order3Id,
                        'payment_method'   => 'QRIS',
                        'amount_paid'      => 30800,
                        'change_given'     => 0,
                        'reference_number' => 'MIDTRANS-QR-SEED-0003',
                        'paid_at'          => $now->copy()->subHour()->format('Y-m-d H:i:s'),
                        'created_at'       => $now,
                        'updated_at'       => $now,
                    ]));
                    $this->createDummyJournal(
                        'JRN-ORD-20261218-0003',
                        $mainBranchId,
                        $today,
                        'Penjualan POS QRIS ORD-20261218-0003',
                        'orders',
                        $order3Id,
                        $cashierUserId,
                        $coaIds['1201'] ?? 1,
                        $coaIds['4101'] ?? 1,
                        30800
                    );
                }

                // 4) Order PENDING Kiosk (untuk uji handleMidtransFailure('KSK-20261218-0004', 'expire'))
                $order4Id = $this->upsertGetId('orders', ['order_number' => 'KSK-20261218-0004'], [
                    'branch_id'             => $mainBranchId,
                    'shift_id'              => $posShiftId,
                    'table_id'              => null,
                    'order_number'          => 'KSK-20261218-0004',
                    'queue_code'            => '0004',
                    'channel'               => 'KIOSK',
                    'order_type'            => 'TAKE_AWAY',
                    'status'                => 'PENDING',
                    'customer_name'         => 'Tamu Kiosk Antrean 0004',
                    'subtotal'              => 45000,
                    'discount_amount'       => 0,
                    'service_charge_amount' => 0,
                    'tax_amount'            => 4500,
                    'grand_total'           => 49500,
                    'user_id'               => $cashierUserId,
                ]);
                if ($order4Id && Schema::hasTable('order_items') && DB::table('order_items')->where('order_id', $order4Id)->count() === 0) {
                    DB::table('order_items')->insert([
                        $this->filterColumns('order_items', [
                            'order_id' => $order4Id,
                            'menu_item_id' => $menu1Id,
                            'unit_price' => 45000,
                            'qty' => 1,
                            'subtotal' => 45000,
                            'notes' => 'Bungkus rapi',
                            'kitchen_status' => 'PENDING',
                            'is_voided' => false,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]),
                    ]);
                }
            }

            // =========================================================================
            // 14. COST CENTERS, PETTY CASH, AP, AR, JOURNALS
            // =========================================================================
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
                    // Historis (shift_id = null agar tidak mengganggu hitungan kas laci shift aktif Kasir 1!)
                    $this->filterColumns($pettyCashTable, [
                        'branch_id'   => $mainBranchId,
                        'shift_id'    => null,
                        'type'        => 'IN',
                        'amount'      => 2500000,
                        'category'    => 'Isi Ulang Kas (Top Up)',
                        'description' => 'Top up saldo kas kecil operasional minggu pertama',
                        'created_by'  => $adminId,
                        'created_at'  => $now->copy()->subDays(5),
                        'updated_at'  => $now->copy()->subDays(5),
                    ]),
                    $this->filterColumns($pettyCashTable, [
                        'branch_id'   => $mainBranchId,
                        'shift_id'    => null,
                        'type'        => 'OUT',
                        'amount'      => 320000,
                        'category'    => 'Gas / Air / Utilitas',
                        'description' => 'Tukar isi ulang tabung gas LPG 12kg 2 tabung',
                        'created_by'  => $adminId,
                        'created_at'  => $now->copy()->subDays(2),
                        'updated_at'  => $now->copy()->subDays(2),
                    ]),
                    // Transaksi petty cash shift aktif Kasir 1 (500.000 + 136.290 - 50.000 = 586.290)
                    $this->filterColumns($pettyCashTable, [
                        'branch_id'   => $mainBranchId,
                        'shift_id'    => $posShiftId,
                        'type'        => 'OUT',
                        'amount'      => 50000,
                        'category'    => 'Operasional Kasir',
                        'description' => 'Beli es batu kristal tambahan (shift aktif)',
                        'created_by'  => $cashierUserId,
                        'created_at'  => $now->copy()->subHour(),
                        'updated_at'  => $now->copy()->subHour(),
                    ]),
                ]);
            }

            if (Schema::hasTable('accounts_payables')) {
                $this->upsertGetId('accounts_payables', ['invoice_number' => 'INV-SUP/2026/1101'], [
                    'branch_id'         => $mainBranchId,
                    'supplier_id'       => $sup1Id,
                    'purchase_order_id' => $po1Id,
                    'invoice_number'    => 'INV-SUP/2026/1101',
                    'total_amount'      => 8500000,
                    'paid_amount'       => 0,
                    'due_date'          => $now->copy()->subDays(4)->format('Y-m-d'),
                    'status'            => 'UNPAID',
                ]);
                $ap2Id = $this->upsertGetId('accounts_payables', ['invoice_number' => 'INV-SUP/2026/1102'], [
                    'branch_id'         => $mainBranchId,
                    'supplier_id'       => $sup2Id,
                    'purchase_order_id' => null,
                    'invoice_number'    => 'INV-SUP/2026/1102',
                    'total_amount'      => 12400000,
                    'paid_amount'       => 6000000,
                    'due_date'          => $now->copy()->addDays(5)->format('Y-m-d'),
                    'status'            => 'PARTIAL',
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
                    'branch_id'       => $mainBranchId,
                    'partner_name'    => 'GoFood',
                    'total_amount'    => 6450000,
                    'received_amount' => 0,
                    'due_date'        => $now->copy()->subDays(2)->format('Y-m-d'),
                    'status'          => 'UNPAID',
                    'created_at'      => $now,
                    'updated_at'      => $now,
                ]));
                DB::table('accounts_receivables')->insert($this->filterColumns('accounts_receivables', [
                    'branch_id'       => $mainBranchId,
                    'partner_name'    => 'EDC QRIS',
                    'total_amount'    => 30800,
                    'received_amount' => 0,
                    'due_date'        => $now->copy()->addDay()->format('Y-m-d'),
                    'status'          => 'UNPAID',
                    'created_at'      => $now,
                    'updated_at'      => $now,
                ]));
                $ar2Id = DB::table('accounts_receivables')->insertGetId($this->filterColumns('accounts_receivables', [
                    'branch_id'       => $mainBranchId,
                    'partner_name'    => 'QRIS / EDC BCA',
                    'total_amount'    => 9850000,
                    'received_amount' => 9850000,
                    'due_date'        => $yesterday,
                    'status'          => 'PAID',
                    'created_at'      => $now,
                    'updated_at'      => $now,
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
            // 15. HR, PAYROLL & CRM
            // =========================================================================
            $wsPagiId = null;
            if (Schema::hasTable('work_shifts')) {
                $wsPagiId = $this->upsertGetId('work_shifts', ['branch_id' => $mainBranchId, 'name' => 'Shift Pagi'], [
                    'branch_id' => $mainBranchId,
                    'name' => 'Shift Pagi',
                    'start_time' => '07:30:00',
                    'end_time' => '15:30:00',
                    'is_overnight' => false,
                ]);
                $this->upsertGetId('work_shifts', ['branch_id' => $mainBranchId, 'name' => 'Shift Malam'], [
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
                $this->upsertGetId('attendances', ['employee_id' => $emp1Id, 'date' => $today], [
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
                $this->upsertGetId('attendances', ['employee_id' => $emp2Id, 'date' => $today], [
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
                $scAllocId = $this->upsertGetId('service_charge_allocations', ['branch_id' => $mainBranchId, 'period' => $lastPeriod], [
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
                    ['code' => 'BRONZE',   'name' => 'Bronze Regular Member',    'min_points' => 0,    'discount_percentage' => 2.50,  'is_active' => true],
                    ['code' => 'SILVER',   'name' => 'Silver Loyal Member',      'min_points' => 500,  'discount_percentage' => 5.00,  'is_active' => true],
                    ['code' => 'GOLD',     'name' => 'Gold VIP Member',          'min_points' => 2000, 'discount_percentage' => 10.00, 'is_active' => true],
                    ['code' => 'PLATINUM', 'name' => 'Platinum Priority Dining', 'min_points' => 5000, 'discount_percentage' => 15.00, 'is_active' => true],
                ];
                foreach ($tiers as $tier) {
                    $this->upsertGetId('membership_types', ['code' => $tier['code']], $tier);
                }
            }
        });
    }

    private function seedUnitConversion(int $fromUnitId, int $toUnitId, float $factor): void
    {
        if (!Schema::hasTable('unit_conversions')) {
            return;
        }

        $exists = DB::table('unit_conversions')
            ->where('from_unit_id', $fromUnitId)
            ->where('to_unit_id', $toUnitId)
            ->exists();

        if ($exists) {
            return;
        }

        $columns = Schema::getColumnListing('unit_conversions');
        $payload = [
            'from_unit_id' => $fromUnitId,
            'to_unit_id'   => $toUnitId,
            'created_at'   => Carbon::now(),
            'updated_at'   => Carbon::now(),
        ];

        // Dukung variasi penamaan kolom faktor konversi
        foreach (['conversion_factor', 'factor', 'multiplier', 'rate'] as $col) {
            if (in_array($col, $columns, true)) {
                $payload[$col] = $factor;
                break;
            }
        }

        DB::table('unit_conversions')->insert($this->filterColumns('unit_conversions', $payload));
    }

    private function seedRecipeItems(?int $recipeId, array $rows): void
    {
        if (!$recipeId || !Schema::hasTable('recipe_items')) {
            return;
        }
        if (DB::table('recipe_items')->where('recipe_id', $recipeId)->count() > 0) {
            return;
        }

        $now = Carbon::now();
        $payload = array_map(fn($row) => $this->filterColumns('recipe_items', array_merge($row, [
            'recipe_id'  => $recipeId,
            'created_at' => $now,
            'updated_at' => $now,
        ])), $rows);

        DB::table('recipe_items')->insert($payload);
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
        $appliedWhere = 0;

        foreach ($uniqueWhere as $col => $val) {
            if (Schema::hasColumn($table, $col)) {
                $query->where($col, $val);
                $appliedWhere++;
            }
        }

        if ($appliedWhere === 0) {
            throw new \RuntimeException(
                "Seeder error: tidak ada kolom unik yang cocok di tabel `{$table}` untuk kunci: "
                    . implode(', ', array_keys($uniqueWhere))
            );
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
                'branch_id'        => $branchId,
                'journal_number'   => $journalNumber,
                'transaction_date' => $date,
                'description'      => $description,
                'reference_type'   => $refType,
                'reference_id'     => $refId,
                'created_by'       => $userId,
                'created_at'       => $now,
                'updated_at'       => $now,
            ])
        );

        DB::table('journal_entries')->insert([
            $this->filterColumns('journal_entries', [
                'journal_id'          => $journalId,
                'chart_of_account_id' => $debitCoaId,
                'debit'               => $amount,
                'credit'              => 0,
                'created_at'          => $now,
                'updated_at'          => $now,
            ]),
            $this->filterColumns('journal_entries', [
                'journal_id'          => $journalId,
                'chart_of_account_id' => $creditCoaId,
                'debit'               => 0,
                'credit'              => $amount,
                'created_at'          => $now,
                'updated_at'          => $now,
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
