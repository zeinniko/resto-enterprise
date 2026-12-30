<?php

namespace Database\Seeders;

use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;

class EntityMasterSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            $now = Carbon::now();

            // 1. BRANDS (BR-001 .. BR-003)
            $brandSeeds = [
                ['code' => 'BR-001', 'name' => 'Rasa Nusantara Group', 'is_active' => true],
                ['code' => 'BR-002', 'name' => 'Kopi Senja Roastery', 'is_active' => true],
                ['code' => 'BR-003', 'name' => 'Nusantara Lounge & Bar', 'is_active' => true],
            ];

            $brandIds = [];
            foreach ($brandSeeds as $brand) {
                $brandIds[$brand['code']] = $this->upsertGetId('brands', ['code' => $brand['code']], $brand, $now);
            }

            // 2. BRANCHES (CBG-001 .. CBG-003)
            $branchSeeds = [
                [
                    'code'                => 'CBG-001',
                    'brand_id'            => $brandIds['BR-001'],
                    'name'                => 'Headquarter Sudirman',
                    'type'                => 'headquarter',
                    'address'             => 'Jl. Jend. Sudirman No. 45, Palembang',
                    'phone'               => '0711-351001',
                    'tax_rate'            => 10,
                    'service_charge_rate' => 5,
                    'is_active'           => true,
                ],
                [
                    'code'                => 'CBG-002',
                    'brand_id'            => $brandIds['BR-001'],
                    'name'                => 'Central Kitchen Palembang',
                    'type'                => 'central_kitchen',
                    'address'             => 'Jl. Soekarno-Hatta No. 88, Palembang',
                    'phone'               => '0711-351002',
                    'tax_rate'            => 0,
                    'service_charge_rate' => 0,
                    'is_active'           => true,
                ],
                [
                    'code'                => 'CBG-003',
                    'brand_id'            => $brandIds['BR-002'],
                    'name'                => 'Outlet Kambang Iwak',
                    'type'                => 'outlet',
                    'address'             => 'Jl. Tasik No. 12, Bukit Kecil, Palembang',
                    'phone'               => '0711-351003',
                    'tax_rate'            => 10,
                    'service_charge_rate' => 5,
                    'is_active'           => true,
                ],
            ];

            $branchIds = [];
            foreach ($branchSeeds as $branch) {
                $branchIds[$branch['code']] = $this->upsertGetId('branches', ['code' => $branch['code']], $branch, $now);
            }

            // 3. USERS (firstOrCreate agar akun existing yang aktif tidak tertimpa)
            $userSeeds = [
                [
                    'email'    => 'admin@resto-erp.local',
                    'username' => 'superadmin',
                    'name'     => 'Admin Finance & HR',
                    'phone'    => '081271001001',
                    'pin'      => '123456',
                    'role'     => 'SUPER_ADMIN',
                ],
                [
                    'email'    => 'manager.master@resto-erp.local',
                    'username' => 'manager_master',
                    'name'     => 'Budi Santoso (Branch Manager)',
                    'phone'    => '081271002010',
                    'pin'      => '222222',
                    'role'     => 'BRANCH_MANAGER',
                ],
                [
                    'email'    => 'kasir.master@resto-erp.local',
                    'username' => 'kasir_master',
                    'name'     => 'Siti Rahmawati (Kasir)',
                    'phone'    => '081271002011',
                    'pin'      => '111111',
                    'role'     => 'CASHIER',
                ],
                [
                    'email'    => 'inventory.master@resto-erp.local',
                    'username' => 'inventory_master',
                    'name'     => 'Hendra Wijaya (Inventory)',
                    'phone'    => '081271002012',
                    'pin'      => '555555',
                    'role'     => 'INVENTORY_STAFF',
                ],
                [
                    'email'    => 'kitchen.master@resto-erp.local',
                    'username' => 'kitchen_master',
                    'name'     => 'Andi Saputra (Kitchen)',
                    'phone'    => '081271002013',
                    'pin'      => '444444',
                    'role'     => 'KITCHEN_STAFF',
                ],
            ];

            $userIds = [];
            foreach ($userSeeds as $u) {
                $existing = DB::table('users')->where('email', $u['email'])->first();
                if ($existing) {
                    $userIds[$u['email']] = (int) $existing->id;
                    continue;
                }

                $payload = $this->filterColumns('users', [
                    'name'       => $u['name'],
                    'username'   => $u['username'],
                    'email'      => $u['email'],
                    'phone'      => $u['phone'],
                    'pin'        => Hash::make($u['pin']),
                    'password'   => Hash::make('password'),
                    'role'       => $u['role'],
                    'is_active'  => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                $userIds[$u['email']] = (int) DB::table('users')->insertGetId($payload);
            }

            // 4. BRANCH USERS PIVOT
            if (Schema::hasTable('branch_users')) {
                $pivotSeeds = [
                    ['branch' => 'CBG-001', 'email' => 'admin@resto-erp.local',            'role' => 'SUPER_ADMIN',     'is_default' => true],
                    ['branch' => 'CBG-002', 'email' => 'admin@resto-erp.local',            'role' => 'SUPER_ADMIN',     'is_default' => false],
                    ['branch' => 'CBG-003', 'email' => 'admin@resto-erp.local',            'role' => 'SUPER_ADMIN',     'is_default' => false],
                    ['branch' => 'CBG-003', 'email' => 'manager.master@resto-erp.local',   'role' => 'BRANCH_MANAGER',  'is_default' => true],
                    ['branch' => 'CBG-003', 'email' => 'kasir.master@resto-erp.local',     'role' => 'CASHIER',         'is_default' => true],
                    ['branch' => 'CBG-002', 'email' => 'inventory.master@resto-erp.local', 'role' => 'INVENTORY_STAFF', 'is_default' => true],
                    ['branch' => 'CBG-003', 'email' => 'kitchen.master@resto-erp.local',   'role' => 'KITCHEN_STAFF',   'is_default' => true],
                ];

                foreach ($pivotSeeds as $p) {
                    $branchId = $branchIds[$p['branch']] ?? null;
                    $userId = $userIds[$p['email']] ?? null;
                    if (!$branchId || !$userId) {
                        continue;
                    }

                    $exists = DB::table('branch_users')
                        ->where('branch_id', $branchId)
                        ->where('user_id', $userId)
                        ->exists();

                    if (!$exists) {
                        DB::table('branch_users')->insert($this->filterColumns('branch_users', [
                            'branch_id'  => $branchId,
                            'user_id'    => $userId,
                            'role'       => $p['role'],
                            'is_default' => $p['is_default'],
                            'is_active'  => true,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]));
                    }
                }
            }
        });
    }

    private function upsertGetId(string $table, array $unique, array $values, Carbon $now): int
    {
        if (!Schema::hasTable($table)) {
            return 0;
        }
        $existing = DB::table($table)->where($unique)->first();
        if ($existing) {
            $updatePayload = $this->filterColumns($table, array_merge($values, ['updated_at' => $now]));
            unset($updatePayload['created_at']);
            DB::table($table)->where('id', $existing->id)->update($updatePayload);
            return (int) $existing->id;
        }

        $insertPayload = $this->filterColumns($table, array_merge($values, [
            'created_at' => $now,
            'updated_at' => $now,
        ]));
        return (int) DB::table($table)->insertGetId($insertPayload);
    }

    private function filterColumns(string $table, array $data): array
    {
        $cols = Schema::getColumnListing($table);
        return array_intersect_key($data, array_flip($cols));
    }
}
