<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class OrderItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id',
        'menu_item_id',
        'unit_price',
        'qty',
        'subtotal',
        'notes',
        'kitchen_status',
        'is_voided',
        'void_stock_action',
        'cancel_reason_id',
        'cancel_reason_note',
        'voided_by',
        'void_approved_by',
        'voided_at',
        'original_order_id',
    ];

    protected $casts = [
        'unit_price' => 'decimal:2',
        'qty' => 'integer',
        'subtotal' => 'decimal:2',
        'is_voided' => 'boolean',
        'voided_at' => 'datetime',
    ];

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function menuItem()
    {
        return $this->belongsTo(MenuItem::class);
    }
}
