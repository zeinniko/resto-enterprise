<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();
        if (in_array($driver, ['mysql', 'mariadb'], true) && Schema::hasColumn('order_items', 'kitchen_status')) {
            DB::statement("ALTER TABLE `order_items` MODIFY COLUMN `kitchen_status` VARCHAR(20) NOT NULL DEFAULT 'PENDING'");
        }

        Schema::table('order_items', function (Blueprint $table) {
            if (!Schema::hasColumn('order_items', 'is_voided')) {
                $table->boolean('is_voided')->default(false)->index();
            }
            if (!Schema::hasColumn('order_items', 'void_stock_action')) {
                $table->string('void_stock_action', 30)->nullable()
                    ->comment('RETURN_TO_STOCK atau WASTE');
            }
            if (!Schema::hasColumn('order_items', 'cancel_reason_id')) {
                $table->foreignId('cancel_reason_id')->nullable()
                    ->constrained('cancel_reasons')->nullOnDelete();
            }
            if (!Schema::hasColumn('order_items', 'cancel_reason_note')) {
                $table->string('cancel_reason_note', 255)->nullable();
            }
            if (!Schema::hasColumn('order_items', 'voided_by')) {
                $table->foreignId('voided_by')->nullable()
                    ->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('order_items', 'void_approved_by')) {
                $table->foreignId('void_approved_by')->nullable()
                    ->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('order_items', 'voided_at')) {
                $table->timestamp('voided_at')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            foreach ([
                'is_voided', 'void_stock_action', 'cancel_reason_id',
                'cancel_reason_note', 'voided_by', 'void_approved_by', 'voided_at',
            ] as $col) {
                if (Schema::hasColumn('order_items', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};