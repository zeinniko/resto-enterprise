<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stations', function (Blueprint $table) {
            // LAN | BLUETOOTH | USB | SYSTEM
            $table->string('connection_type', 20)->default('LAN')->after('name');
            $table->unsignedInteger('printer_port')->default(9100)->after('printer_ip');
            $table->string('bluetooth_address', 100)->nullable()->after('printer_port');
            $table->string('printer_name', 150)->nullable()->after('bluetooth_address'); // untuk USB/System Windows
            $table->string('paper_width', 10)->default('80mm')->after('printer_name'); // 58mm | 80mm
        });
    }

    public function down(): void
    {
        Schema::table('stations', function (Blueprint $table) {
            $table->dropColumn([
                'connection_type',
                'printer_port',
                'bluetooth_address',
                'printer_name',
                'paper_width',
            ]);
        });
    }
};