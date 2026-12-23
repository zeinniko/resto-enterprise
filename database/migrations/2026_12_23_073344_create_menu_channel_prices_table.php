<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('menu_channel_prices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('menu_item_id')->constrained()->cascadeOnDelete();
            $table->enum('channel', ['GOFOOD', 'GRABFOOD', 'SHOPEEFOOD']);
            $table->decimal('price', 15, 2);
            $table->boolean('is_available')->default(true);
            $table->string('external_item_id', 100)->nullable();
            $table->timestamp('last_synced_at')->nullable();
            $table->timestamps();

            $table->unique(['branch_id', 'menu_item_id', 'channel'], 'uniq_branch_menu_channel');
            $table->index(['branch_id', 'channel', 'is_available'], 'idx_channel_availability');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('menu_channel_prices');
    }
};