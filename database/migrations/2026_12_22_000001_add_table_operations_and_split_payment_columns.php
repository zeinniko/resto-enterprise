<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (!Schema::hasColumn('orders', 'merged_into_order_id')) {
                $table->unsignedBigInteger('merged_into_order_id')
                    ->nullable()
                    ->after('parent_order_id')
                    ->index();
            }
            if (!Schema::hasColumn('orders', 'paid_amount')) {
                $table->decimal('paid_amount', 15, 2)
                    ->default(0)
                    ->after('grand_total');
            }
            if (!Schema::hasColumn('orders', 'bill_group_code')) {
                $table->string('bill_group_code', 50)
                    ->nullable()
                    ->after('order_number')
                    ->index();
            }
        });

        Schema::table('order_items', function (Blueprint $table) {
            if (!Schema::hasColumn('order_items', 'original_order_id')) {
                $table->unsignedBigInteger('original_order_id')
                    ->nullable()
                    ->after('order_id')
                    ->index();
            }
        });
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            if (Schema::hasColumn('order_items', 'original_order_id')) {
                $table->dropColumn('original_order_id');
            }
        });

        Schema::table('orders', function (Blueprint $table) {
            foreach (['merged_into_order_id', 'paid_amount', 'bill_group_code'] as $col) {
                if (Schema::hasColumn('orders', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};