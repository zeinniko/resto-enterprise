<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class MasterDataBaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            EntityMasterSeeder::class,
            InventoryMasterSeeder::class,
        ]);
    }
}
