<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('floors', function (Blueprint $table) {
            if (!Schema::hasColumn('floors', 'layout_image')) {
                $table->string('layout_image')->nullable()->after('name');
            }
        });

        Schema::table('tables', function (Blueprint $table) {
            if (!Schema::hasColumn('tables', 'barcode_code')) {
                $table->string('barcode_code', 64)->nullable()->unique()->after('number');
            }
            if (!Schema::hasColumn('tables', 'pos_x')) {
                $table->decimal('pos_x', 5, 2)->nullable()->after('status');
            }
            if (!Schema::hasColumn('tables', 'pos_y')) {
                $table->decimal('pos_y', 5, 2)->nullable()->after('pos_x');
            }
        });
    }

    public function down(): void
    {
        Schema::table('floors', function (Blueprint $table) {
            if (Schema::hasColumn('floors', 'layout_image')) {
                $table->dropColumn('layout_image');
            }
        });

        Schema::table('tables', function (Blueprint $table) {$cols = array_filter(['barcode_code', 'pos_x', 'pos_y'], fn ($c) => Schema::hasColumn('tables',$c));
            if (!empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};