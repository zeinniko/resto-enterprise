<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class BranchAggregatorConfig extends Model
{
    use HasFactory;

    protected $fillable = [
        'branch_id',
        'channel',
        'external_store_id',
        'is_active',
        'auto_accept_order',
        'default_markup_percent',
        'commission_percent',
        'credentials',
    ];

    protected $casts = [
        'is_active'              => 'boolean',
        'auto_accept_order'      => 'boolean',
        'default_markup_percent' => 'decimal:2',
        'commission_percent'     => 'decimal:2',
        'credentials'            => 'encrypted:array',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }
}