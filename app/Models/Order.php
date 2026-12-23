<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    use HasFactory;

    // =========================================================================
    // KONSTANTA STATUS ORDER (STATE MACHINE)
    // =========================================================================
    public const STATUS_DRAFT            = 'DRAFT';
    public const STATUS_PARKED           = 'PARKED';
    public const STATUS_PENDING          = 'PENDING';
    public const STATUS_IN_KITCHEN       = 'IN_KITCHEN';
    public const STATUS_SERVED           = 'SERVED';
    public const STATUS_BILL_PRINTED     = 'BILL_PRINTED';
    public const STATUS_PARTIAL_PAID     = 'PARTIAL_PAID';
    public const STATUS_PAID             = 'PAID';
    public const STATUS_VOIDED           = 'VOIDED';
    public const STATUS_CANCELLED        = 'CANCELLED';
    public const STATUS_PARTIAL_REFUNDED = 'PARTIAL_REFUNDED';
    public const STATUS_REFUNDED         = 'REFUNDED';
    public const STATUS_MERGED           = 'MERGED';

    // Order yang masih aktif di operasional kasir/meja (belum selesai)
    public const ACTIVE_STATUSES = [
        self::STATUS_DRAFT,
        self::STATUS_PARKED,
        self::STATUS_PENDING,
        self::STATUS_IN_KITCHEN,
        self::STATUS_SERVED,
        self::STATUS_BILL_PRINTED,
        self::STATUS_PARTIAL_PAID,
    ];

    // Order yang itemnya sudah terkunci (hapus/batal wajib Void + PIN Supervisor)
    public const KITCHEN_LOCKED_STATUSES = [
        self::STATUS_IN_KITCHEN,
        self::STATUS_SERVED,
        self::STATUS_BILL_PRINTED,
        self::STATUS_PARTIAL_PAID,
    ];

    // Order yang sudah selesai (aman untuk tutup shift & mengosongkan meja)
    public const FINAL_STATUSES = [
        self::STATUS_PAID,
        self::STATUS_VOIDED,
        self::STATUS_CANCELLED,
        self::STATUS_MERGED,
        self::STATUS_PARTIAL_REFUNDED,
        self::STATUS_REFUNDED,
    ];

    // =========================================================================
    // KONSTANTA ORDER TYPE & CHANNEL
    // =========================================================================
    public const TYPE_DINE_IN             = 'DINE_IN';
    public const TYPE_TAKE_AWAY           = 'TAKE_AWAY';
    public const TYPE_DELIVERY_AGGREGATOR = 'DELIVERY_AGGREGATOR';
    public const TYPE_DIRECT_DELIVERY     = 'DIRECT_DELIVERY';
    public const TYPE_KIOSK_PICKUP        = 'KIOSK_PICKUP';
    public const TYPE_QR_TABLE            = 'QR_TABLE';

    public const CHANNEL_POS        = 'POS';
    public const CHANNEL_KIOSK      = 'KIOSK';
    public const CHANNEL_QR_TABLE   = 'QR_TABLE';
    public const CHANNEL_GOFOOD     = 'GOFOOD';
    public const CHANNEL_GRABFOOD   = 'GRABFOOD';
    public const CHANNEL_SHOPEEFOOD = 'SHOPEEFOOD';
    public const CHANNEL_WEB_ORDER  = 'WEB_ORDER';

    public const AGGREGATOR_CHANNELS = [
        self::CHANNEL_GOFOOD,
        self::CHANNEL_GRABFOOD,
        self::CHANNEL_SHOPEEFOOD,
    ];

    // =========================================================================
    // FILLABLE & CASTS
    // =========================================================================
    protected $fillable = [
        'parent_order_id',
        'branch_id',
        'shift_id',
        'table_id',
        'sales_mode_id',
        'discount_id',
        'membership_type_id',
        'user_id',
        'merged_into_order_id',
        'paid_amount',
        'bill_group_code',
        'order_number',
        'queue_code',
        'external_order_id',
        'external_short_id',
        'idempotency_key',
        'order_type',
        'channel',
        'status',
        'customer_name',
        'customer_phone',
        'pax',
        'subtotal',
        'discount_amount',
        'tax_amount',
        'service_charge_amount',
        'grand_total',
        'commission_amount',
        'notes',
        'bill_print_count',
        'reprint_count',
        'bill_printed_at',
        'parked_at',
        'paid_at',
        'cancel_reason_id',
        'cancel_reason_note',
        'cancelled_by',
        'approved_by',
        'cancelled_at',
    ];

    protected $casts = [
        'pax'                   => 'integer',
        'bill_print_count'      => 'integer',
        'reprint_count'         => 'integer',
        'subtotal'              => 'decimal:2',
        'discount_amount'       => 'decimal:2',
        'tax_amount'            => 'decimal:2',
        'service_charge_amount' => 'decimal:2',
        'grand_total'           => 'decimal:2',
        'commission_amount'     => 'decimal:2',
        'paid_amount'           => 'decimal:2',
        'bill_printed_at'       => 'datetime',
        'parked_at'             => 'datetime',
        'paid_at'               => 'datetime',
        'cancelled_at'          => 'datetime',
    ];

    // =========================================================================
    // RELATIONS
    // =========================================================================
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function shift(): BelongsTo
    {
        return $this->belongsTo(Shift::class);
    }

    public function table(): BelongsTo
    {
        return $this->belongsTo(Table::class);
    }

    public function salesMode(): BelongsTo
    {
        return $this->belongsTo(SalesMode::class);
    }

    public function discount(): BelongsTo
    {
        return $this->belongsTo(Discount::class);
    }

    public function membershipType(): BelongsTo
    {
        return $this->belongsTo(MembershipType::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function cancelReason(): BelongsTo
    {
        return $this->belongsTo(CancelReason::class);
    }

    public function cancelledBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by');
    }

    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function parentOrder(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_order_id');
    }

    public function childOrders(): HasMany
    {
        return $this->hasMany(self::class, 'parent_order_id');
    }

    public function mergedIntoOrder(): BelongsTo
    {
        return $this->belongsTo(self::class, 'merged_into_order_id');
    }

    public function mergedSourceOrders(): HasMany
    {
        return $this->hasMany(self::class, 'merged_into_order_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function activeItems(): HasMany
    {
        return $this->hasMany(OrderItem::class)->where('is_voided', false);
    }

    public function voidedItems(): HasMany
    {
        return $this->hasMany(OrderItem::class)->where('is_voided', true);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(PosAuditLog::class);
    }

    // =========================================================================
    // QUERY SCOPES
    // =========================================================================
    public function scopeActive(Builder $query): Builder
    {
        return $query->whereIn('status', self::ACTIVE_STATUSES);
    }

    public function scopeFinalized(Builder $query): Builder
    {
        return $query->whereIn('status', self::FINAL_STATUSES);
    }

    public function scopePaid(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_PAID);
    }

    public function scopeAggregator(Builder $query): Builder
    {
        return $query->whereIn('channel', self::AGGREGATOR_CHANNELS);
    }

    public function scopeForBranch(Builder $query, int $branchId): Builder
    {
        return $query->where('branch_id', $branchId);
    }

    public function scopeForShift(Builder $query, int $shiftId): Builder
    {
        return $query->where('shift_id', $shiftId);
    }

    // =========================================================================
    // DOMAIN HELPERS & ACCESSORS (AMAN TANPA N+1)
    // =========================================================================
    public function isPaid(): bool
    {
        return $this->status === self::STATUS_PAID;
    }

    public function isFinal(): bool
    {
        return in_array($this->status, self::FINAL_STATUSES, true);
    }

    public function isKitchenLocked(): bool
    {
        return in_array($this->status, self::KITCHEN_LOCKED_STATUSES, true);
    }

    public function isKioskOrder(): bool
    {
        return $this->channel === self::CHANNEL_KIOSK
            || str_starts_with((string) $this->order_number, 'KSK-');
    }

    public function isAggregatorOrder(): bool
    {
        return in_array(strtoupper((string) $this->channel), self::AGGREGATOR_CHANNELS, true)
            || $this->order_type === self::TYPE_DELIVERY_AGGREGATOR;
    }

    public function canBeModified(): bool
    {
        return !$this->isFinal();
    }

    public function canBePaid(): bool
    {
        return in_array($this->status, self::ACTIVE_STATUSES, true)
            && (float) $this->grand_total >= 0;
    }

    public function getDisplayQueueCodeAttribute(): string
    {
        if (!empty($this->external_short_id)) {
            return $this->external_short_id;
        }
        if (!empty($this->queue_code)) {
            return $this->queue_code;
        }
        return substr((string) $this->order_number, -4);
    }

    public function getNetRevenueAttribute(): float
    {
        return round(max(0.0, (float) $this->grand_total - (float) ($this->commission_amount ?? 0)), 2);
    }
}