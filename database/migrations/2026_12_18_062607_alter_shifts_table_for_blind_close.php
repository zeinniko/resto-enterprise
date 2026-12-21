<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shifts', function (Blueprint $table) {
            if (!Schema::hasColumn('shifts', 'device_id')) {
                $table->string('device_id', 100)->nullable()->after('user_id');
            }
            if (!Schema::hasColumn('shifts', 'closed_by')) {
                $table->foreignId('closed_by')->nullable()->after('ending_cash_actual')
                    ->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('shifts', 'actual_cash_breakdown')) {
                $table->json('actual_cash_breakdown')->nullable()->after('closed_by')
                    ->comment('Rincian pecahan uang fisik saat Blind Close');
            }
            if (!Schema::hasColumn('shifts', 'expected_cash_breakdown')) {
                $table->json('expected_cash_breakdown')->nullable()->after('actual_cash_breakdown')
                    ->comment('Snapshot ringkasan sistem saat shift ditutup');
            }
        });
    }

    public function down(): void
    {
        Schema::table('shifts', function (Blueprint $table) {
            foreach (['device_id', 'closed_by', 'actual_cash_breakdown', 'expected_cash_breakdown'] as $col) {
                if (Schema::hasColumn('shifts', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};