<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Station extends Model
{
    use HasFactory;

    public const CONN_LAN = 'LAN';
    public const CONN_BLUETOOTH = 'BLUETOOTH';
    public const CONN_USB = 'USB';
    public const CONN_SYSTEM = 'SYSTEM';

    protected $fillable = [
        'branch_id',
        'name',
        'connection_type',
        'printer_ip',
        'printer_port',
        'bluetooth_address',
        'printer_name',
        'paper_width',
        'is_active',
    ];

    protected $casts = [
        'printer_port' => 'integer',
        'is_active'    => 'boolean',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }
}