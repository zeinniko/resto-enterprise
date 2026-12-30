<?php

namespace Database\Seeders;

use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class InventoryMasterSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            $now = Carbon::now();

            // 1. UNITS & UNIT CONVERSIONS
            $units = [];
            if (Schema::hasTable('units')) {
                $unitCols = Schema::getColumnListing('units');
                $unitKey = in_array('symbol', $unitCols, true) ? 'symbol' : 'name';

                $unitSeeds = [
                    ['code' => 'GR',    'name' => 'Gram',            'symbol' => 'gr'],
                    ['code' => 'KG',    'name' => 'Kilogram',        'symbol' => 'kg'],
                    ['code' => 'ML',    'name' => 'Mililiter',       'symbol' => 'ml'],
                    ['code' => 'LTR',   'name' => 'Liter',           'symbol' => 'L'],
                    ['code' => 'PCS',   'name' => 'Pieces',          'symbol' => 'pcs'],
                    ['code' => 'PACK',  'name' => 'Pack',            'symbol' => 'pack'],
                    ['code' => 'BOX',   'name' => 'Box / Karton',    'symbol' => 'box'],
                    ['code' => 'BTL',   'name' => 'Botol',           'symbol' => 'btl'],
                    ['code' => 'KLG',   'name' => 'Kaleng',          'symbol' => 'klg'],
                    ['code' => 'PORSI', 'name' => 'Porsi Siap Saji', 'symbol' => 'porsi'],
                ];

                foreach ($unitSeeds as $u) {
                    $units[$u['code']] = $this->upsertGetId('units', [$unitKey => $u[$unitKey]], $u, $now);
                }
            }

            if (Schema::hasTable('unit_conversions') && isset($units['KG'], $units['GR'], $units['LTR'], $units['ML'])) {
                $convSeeds = [
                    ['from' => $units['KG'],  'to' => $units['GR'], 'factor' => 1000.0],
                    ['from' => $units['GR'],  'to' => $units['KG'], 'factor' => 0.001],
                    ['from' => $units['LTR'], 'to' => $units['ML'], 'factor' => 1000.0],
                    ['from' => $units['ML'],  'to' => $units['LTR'], 'factor' => 0.001],
                ];
                foreach ($convSeeds as $c) {
                    $exists = DB::table('unit_conversions')
                        ->where('from_unit_id', $c['from'])
                        ->where('to_unit_id', $c['to'])
                        ->exists();
                    if (!$exists) {
                        DB::table('unit_conversions')->insert($this->filterColumns('unit_conversions', [
                            'from_unit_id'      => $c['from'],
                            'to_unit_id'        => $c['to'],
                            'conversion_factor' => $c['factor'],
                            'created_at'        => $now,
                            'updated_at'        => $now,
                        ]));
                    }
                }
            }

            // 2. CATEGORIES
            $categorySeeds = [
                ['name' => 'Protein & Daging Segar',   'type' => 'raw_material'],
                ['name' => 'Sayur & Buah Segar',       'type' => 'raw_material'],
                ['name' => 'Dry Goods & Sembako',      'type' => 'raw_material'],
                ['name' => 'Dairy & Susu',             'type' => 'raw_material'],
                ['name' => 'Kopi & Bahan Minuman',     'type' => 'raw_material'],
                ['name' => 'Bumbu Dasar & Olahan Prep','type' => 'semi_finished'],
                ['name' => 'Kemasan & Packaging',      'type' => 'packaging'],
                ['name' => 'Perlengkapan Non-Food',    'type' => 'non_food'],
            ];

            foreach ($categorySeeds as $cat) {
                $this->upsertGetId('categories', ['name' => $cat['name']], $cat, $now);
            }

            // 3. STORAGE LOCATIONS (per cabang aktif hasil EntityMasterSeeder)
            if (Schema::hasTable('storage_locations') && Schema::hasTable('branches')) {
                $branches = DB::table('branches')->whereIn('code', ['CBG-001', 'CBG-002', 'CBG-003'])->get();
                $locTemplates = [
                    ['suffix' => 'Dry Store',     'type' => 'dry'],
                    ['suffix' => 'Chiller',       'type' => 'cold'],
                    ['suffix' => 'Freezer',       'type' => 'freezer'],
                    ['suffix' => 'Display & Bar', 'type' => 'display'],
                ];

                foreach ($branches as $branch) {
                    foreach ($locTemplates as $tpl) {
                        $locName = "{$tpl['suffix']} - {$branch->code}";
                        $this->upsertGetId(
                            'storage_locations',
                            ['branch_id' => $branch->id, 'name' => $locName],
                            [
                                'branch_id' => $branch->id,
                                'name'      => $locName,
                                'type'      => $tpl['type'],
                                'is_active' => true,
                            ],
                            $now
                        );
                    }
                }
            }

            // 4. SUPPLIERS (SUP-001 .. SUP-006)
            $supplierSeeds = [
                [
                    'code'           => 'SUP-001',
                    'name'           => 'PT Segar Protein Nusantara',
                    'contact_person' => 'Bapak Rahmat',
                    'phone'          => '081234560001',
                    'email'          => 'order@segarprotein.local',
                    'address'        => 'Jl. Industri Pangan No. 10, Palembang',
                    'lead_time_days' => 1,
                ],
                [
                    'code'           => 'SUP-002',
                    'name'           => 'CV Hijau Kebun Mandiri',
                    'contact_person' => 'Ibu Ratna',
                    'phone'          => '081234560002',
                    'email'          => 'sayur@hijaukebun.local',
                    'address'        => 'Pasar Induk Jakabaring Blok B-4, Palembang',
                    'lead_time_days' => 1,
                ],
                [
                    'code'           => 'SUP-003',
                    'name'           => 'PT Sembako Makmur Jaya',
                    'contact_person' => 'Hendra Gunawan',
                    'phone'          => '081234560003',
                    'email'          => 'sales@sembakomakmur.local',
                    'address'        => 'Jl. Veteran No. 72, Palembang',
                    'lead_time_days' => 2,
                ],
                [
                    'code'           => 'SUP-004',
                    'name'           => 'Roastery Nusantara Coffee',
                    'contact_person' => 'Dina Marlina',
                    'phone'          => '081234560004',
                    'email'          => 'roast@nusantaracoffee.local',
                    'address'        => 'Jl. Demang Lebar Daun No. 19, Palembang',
                    'lead_time_days' => 3,
                ],
                [
                    'code'           => 'SUP-005',
                    'name'           => 'PT Prima Dairy Lestari',
                    'contact_person' => 'Agus Salim',
                    'phone'          => '081234560005',
                    'email'          => 'cs@primadairy.local',
                    'address'        => 'Jl. Kol. H. Burlian No. 105, Palembang',
                    'lead_time_days' => 2,
                ],
                [
                    'code'           => 'SUP-006',
                    'name'           => 'CV Kemasan Eco Pack',
                    'contact_person' => 'Sari Wulandari',
                    'phone'          => '081234560006',
                    'email'          => 'order@ecopack.local',
                    'address'        => 'Kawasan Pergudangan Alang-Alang Lebar, Palembang',
                    'lead_time_days' => 4,
                ],
            ];

            foreach ($supplierSeeds as $sup) {
                $this->upsertGetId('suppliers', ['code' => $sup['code']], $sup, $now);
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
