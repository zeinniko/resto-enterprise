<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

class PosAuditLog extends Model
{
    public const UPDATED_AT = null;

    public const SEVERITY_INFO     = 'INFO';
    public const SEVERITY_WARNING  = 'WARNING';
    public const SEVERITY_CRITICAL = 'CRITICAL';

    protected $fillable = [
        'branch_id',
        'shift_id',
        'order_id',
        'order_item_id',
        'event_type',
        'severity',
        'actor_id',
        'approved_by',
        'cancel_reason_id',
        'device_id',
        'ip_address',
        'description',
        'metadata',
        'created_at',
    ];

    protected $casts = [
        'metadata'   => 'array',
        'created_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::updating(fn() => throw new LogicException('POS audit log bersifat immutable dan tidak dapat diubah.'));
        static::deleting(fn() => throw new LogicException('POS audit log bersifat immutable dan tidak dapat dihapus.'));
    }

    public static function record(array $data): self
    {
        return self::create([
            'branch_id'        => $data['branch_id'],
            'shift_id'         => $data['shift_id'] ?? null,
            'order_id'         => $data['order_id'] ?? null,
            'order_item_id'    => $data['order_item_id'] ?? null,
            'event_type'       => $data['event_type'],
            'severity'         => $data['severity'] ?? self::SEVERITY_INFO,
            'actor_id'         => $data['actor_id'] ?? auth()->id(),
            'approved_by'      => $data['approved_by'] ?? null,
            'cancel_reason_id' => $data['cancel_reason_id'] ?? null,
            'device_id'        => $data['device_id'] ?? request()->header('X-Device-Id'),
            'ip_address'       => $data['ip_address'] ?? request()->ip(),
            'description'      => $data['description'] ?? null,
            'metadata'         => $data['metadata'] ?? null,
            'created_at'       => now(),
        ]);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
    public function shift(): BelongsTo
    {
        return $this->belongsTo(Shift::class);
    }
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
    public function orderItem(): BelongsTo
    {
        return $this->belongsTo(OrderItem::class);
    }
    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
    public function cancelReason(): BelongsTo
    {
        return $this->belongsTo(CancelReason::class);
    }
}
