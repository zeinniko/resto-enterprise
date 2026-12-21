<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('pos_audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->foreignId('shift_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('order_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('order_item_id')->nullable()->constrained()->nullOnDelete();

            $table->string('event_type', 50)->index();
            $table->string('severity', 15)->default('INFO')->index(); // INFO, WARNING, CRITICAL

            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('cancel_reason_id')->nullable()->constrained()->nullOnDelete();

            $table->string('device_id', 100)->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('description')->nullable();
            $table->json('metadata')->nullable();

            $table->timestamp('created_at')->useCurrent()->index();

            $table->index(['branch_id', 'event_type', 'created_at']);
            $table->index(['shift_id', 'event_type']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('pos_audit_logs');
    }
};
