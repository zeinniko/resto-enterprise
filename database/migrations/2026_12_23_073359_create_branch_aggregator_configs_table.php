<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_aggregator_configs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->enum('channel', ['GOFOOD', 'GRABFOOD', 'SHOPEEFOOD']);
            $table->string('external_store_id', 100)->nullable()->index();
            $table->boolean('is_active')->default(false);
            $table->boolean('auto_accept_order')->default(false);
            $table->decimal('default_markup_percent', 5, 2)->default(20.00);
            $table->decimal('commission_percent', 5, 2)->default(20.00);
            $table->text('credentials')->nullable(); // Disimpan terenkripsi via Eloquent cast
            $table->timestamps();

            $table->unique(['branch_id', 'channel'], 'uniq_branch_aggregator');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('branch_aggregator_configs');
    }
};