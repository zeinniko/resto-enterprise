<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class MenuChannelPrice extends Model
{
    use HasFactory;

    protected $fillable = [
        'branch_id',
        'menu_item_id',
        'channel',
        'price',
        'is_available',
        'external_item_id',
        'last_synced_at',
    ];

    protected $casts = [
        'price'          => 'decimal:2',
        'is_available'   => 'boolean',
        'last_synced_at' => 'datetime',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function menuItem()
    {
        return $this->belongsTo(MenuItem::class);
    }
}