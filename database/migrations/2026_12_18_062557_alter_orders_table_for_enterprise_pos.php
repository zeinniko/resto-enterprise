<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Ubah ENUM order_type & status -> VARCHAR(30) (aman untuk data lama di MySQL/MariaDB)
        $driver = DB::getDriverName();
        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::statement("ALTER TABLE `orders` MODIFY COLUMN `order_type` VARCHAR(30) NOT NULL DEFAULT 'DINE_IN'");
            DB::statement("ALTER TABLE `orders` MODIFY COLUMN `status` VARCHAR(30) NOT NULL DEFAULT 'PENDING'");
        }

        // 2. Tambahkan kolom enterprise secara defensif
        Schema::table('orders', function (Blueprint $table) {
            if (!Schema::hasColumn('orders', 'sales_mode_id')) {
                $table->foreignId('sales_mode_id')->nullable()->after('table_id')
                    ->constrained('sales_modes')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'discount_id')) {
                $table->foreignId('discount_id')->nullable()->after('sales_mode_id')
                    ->constrained('discounts')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'membership_type_id')) {
                $table->foreignId('membership_type_id')->nullable()->after('discount_id')
                    ->constrained('membership_types')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'parent_order_id')) {
                $table->foreignId('parent_order_id')->nullable()->after('id')
                    ->comment('Induk order jika hasil Split Bill')
                    ->constrained('orders')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'channel')) {
                $table->string('channel', 30)->default('POS')->after('order_type');
            }
            if (!Schema::hasColumn('orders', 'queue_code')) {
                $table->string('queue_code', 20)->nullable()->after('order_number');
            }
            if (!Schema::hasColumn('orders', 'external_order_id')) {
                $table->string('external_order_id', 100)->nullable()->after('queue_code')
                    ->comment('ID order GoFood/GrabFood/ShopeeFood/Midtrans');
            }
            if (!Schema::hasColumn('orders', 'customer_name')) {
                $table->string('customer_name', 120)->nullable()->after('table_id');
            }
            if (!Schema::hasColumn('orders', 'customer_phone')) {
                $table->string('customer_phone', 30)->nullable()->after('customer_name');
            }
            if (!Schema::hasColumn('orders', 'pax')) {
                $table->unsignedSmallInteger('pax')->default(1)->after('customer_phone');
            }
            if (!Schema::hasColumn('orders', 'notes')) {
                $table->string('notes', 500)->nullable()->after('grand_total');
            }
            if (!Schema::hasColumn('orders', 'idempotency_key')) {
                $table->string('idempotency_key', 100)->nullable()->unique()->after('external_order_id');
            }

            // Anti-Fraud: Counter cetak bill & reprint struk
            if (!Schema::hasColumn('orders', 'bill_print_count')) {
                $table->unsignedSmallInteger('bill_print_count')->default(0)->after('notes');
            }
            if (!Schema::hasColumn('orders', 'reprint_count')) {
                $table->unsignedSmallInteger('reprint_count')->default(0)->after('bill_print_count');
            }
            if (!Schema::hasColumn('orders', 'bill_printed_at')) {
                $table->timestamp('bill_printed_at')->nullable()->after('reprint_count');
            }
            if (!Schema::hasColumn('orders', 'parked_at')) {
                $table->timestamp('parked_at')->nullable()->after('bill_printed_at');
            }
            if (!Schema::hasColumn('orders', 'paid_at')) {
                $table->timestamp('paid_at')->nullable()->after('parked_at');
            }

            // Cancel / Void Tracking
            if (!Schema::hasColumn('orders', 'cancel_reason_id')) {
                $table->foreignId('cancel_reason_id')->nullable()->after('paid_at')
                    ->constrained('cancel_reasons')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'cancel_reason_note')) {
                $table->string('cancel_reason_note', 255)->nullable()->after('cancel_reason_id');
            }
            if (!Schema::hasColumn('orders', 'cancelled_by')) {
                $table->foreignId('cancelled_by')->nullable()->after('cancel_reason_note')
                    ->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'approved_by')) {
                $table->foreignId('approved_by')->nullable()->after('cancelled_by')
                    ->comment('Supervisor yang menyetujui Void/Cancel/Diskon')
                    ->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('orders', 'cancelled_at')) {
                $table->timestamp('cancelled_at')->nullable()->after('approved_by');
            }

            // Indexing untuk performa POS & KDS jam sibuk
            $table->index(['branch_id', 'status'], 'orders_branch_status_idx');
            $table->index(['shift_id', 'status'], 'orders_shift_status_idx');
            $table->index(['table_id', 'status'], 'orders_table_status_idx');
            $table->index(['channel', 'external_order_id'], 'orders_channel_ext_idx');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropIndex('orders_branch_status_idx');
            $table->dropIndex('orders_shift_status_idx');
            $table->dropIndex('orders_table_status_idx');
            $table->dropIndex('orders_channel_ext_idx');

            $dropCols = [
                'parent_order_id', 'discount_id', 'membership_type_id',
                'channel', 'queue_code', 'external_order_id', 'idempotency_key',
                'customer_name', 'customer_phone', 'pax', 'notes',
                'bill_print_count', 'reprint_count', 'bill_printed_at', 'parked_at', 'paid_at',
                'cancel_reason_id', 'cancel_reason_note', 'cancelled_by', 'approved_by', 'cancelled_at',
            ];

            foreach ($dropCols as $col) {
                if (Schema::hasColumn('orders', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};