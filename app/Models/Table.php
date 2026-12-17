<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Table extends Model
{
    use HasFactory;

    protected $fillable = [
        'floor_id',
        'number',
        'barcode_code',
        'capacity',
        'status',
        'pos_x',
        'pos_y',
        'shape',
    ];

    protected $casts = [
        'capacity' => 'integer',
        'pos_x' => 'float',
        'pos_y' => 'float',
    ];

    protected $appends = [
        'qr_order_url',
    ];

    protected static function booted(): void
    {
        static::creating(function (Table $table) {
            if (empty($table->barcode_code)) {
                $table->barcode_code = 'TBL-' . strtoupper(Str::random(6));
            }
            if (empty($table->shape)) {
                $table->shape = 'ROUNDED';
            }
        });
    }

    // Di Model Table.php (jika pakai accessor) atau saat mapping tables di Controller:
    public function getQrOrderUrlAttribute(): string
    {
        $code = $this->barcode_code ?: ('TBL-' . $this->id);
        return url("/qr-order/{$code}");
    }

    public function floor()
    {
        return $this->belongsTo(Floor::class);
    }

    public function orders()
    {
        return $this->hasMany(Order::class);
    }
}
