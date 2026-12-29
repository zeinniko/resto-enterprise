<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tabel menu yang mendapatkan kolom thumbnail (path relatif disk public atau URL penuh).
     */
    private array $tables = ['menu_items', 'menu_packages', 'menu_extras'];

    public function up(): void
    {
        foreach ($this->tables as $tableName) {
            if (Schema::hasTable($tableName) && !Schema::hasColumn($tableName, 'thumbnail')) {
                Schema::table($tableName, function (Blueprint $table) {
                    $table->string('thumbnail')->nullable();
                });
            }
        }
    }

    public function down(): void
    {
        foreach ($this->tables as $tableName) {
            if (Schema::hasTable($tableName) && Schema::hasColumn($tableName, 'thumbnail')) {
                Schema::table($tableName, function (Blueprint $table) {
                    $table->dropColumn('thumbnail');
                });
            }
        }
    }
};
