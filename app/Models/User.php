<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /*
    |--------------------------------------------------------------------------
    | Role Constants & Groups (Sinkron dengan enum kolom users.role)
    |--------------------------------------------------------------------------
    */
    public const ROLE_SUPER_ADMIN     = 'SUPER_ADMIN';
    public const ROLE_BRANCH_MANAGER  = 'BRANCH_MANAGER';
    public const ROLE_CASHIER         = 'CASHIER';
    public const ROLE_WAITER          = 'WAITER';
    public const ROLE_KITCHEN_STAFF   = 'KITCHEN_STAFF';
    public const ROLE_INVENTORY_STAFF = 'INVENTORY_STAFF';
    public const ROLE_ACCOUNTANT      = 'ACCOUNTANT';
    public const ROLE_HRD             = 'HRD';

    public const ALL_ROLES = [
        self::ROLE_SUPER_ADMIN,
        self::ROLE_BRANCH_MANAGER,
        self::ROLE_CASHIER,
        self::ROLE_WAITER,
        self::ROLE_KITCHEN_STAFF,
        self::ROLE_INVENTORY_STAFF,
        self::ROLE_ACCOUNTANT,
        self::ROLE_HRD,
    ];

    public const ROLE_LABELS = [
        self::ROLE_SUPER_ADMIN     => 'Super Admin',
        self::ROLE_BRANCH_MANAGER  => 'Branch Manager',
        self::ROLE_CASHIER         => 'Kasir',
        self::ROLE_WAITER          => 'Waiter / Pramusaji',
        self::ROLE_KITCHEN_STAFF   => 'Staf Dapur',
        self::ROLE_INVENTORY_STAFF => 'Staf Gudang / Inventaris',
        self::ROLE_ACCOUNTANT      => 'Akuntan',
        self::ROLE_HRD             => 'HRD',
    ];

    /** Role dengan akses seluruh cabang tanpa wajib ada di pivot branch_users */
    public const GLOBAL_ACCESS_ROLES = [
        self::ROLE_SUPER_ADMIN,
    ];

    /** Role supervisor untuk otorisasi void/diskon/override POS */
    public const SUPERVISOR_ROLES = [
        self::ROLE_SUPER_ADMIN,
        self::ROLE_BRANCH_MANAGER,
    ];

    /** Role yang boleh membuka halaman POS Kasir */
    public const POS_ROLES = [
        self::ROLE_SUPER_ADMIN,
        self::ROLE_BRANCH_MANAGER,
        self::ROLE_CASHIER,
    ];

    /** Role yang hanya boleh membuka halaman POS (diblokir dari Dashboard & Backoffice) */
    public const POS_ONLY_ROLES = [
        self::ROLE_CASHIER,
    ];

    /** Role yang boleh membuka Dashboard & modul Backoffice */
    public const BACKOFFICE_ROLES = [
        self::ROLE_SUPER_ADMIN,
        self::ROLE_BRANCH_MANAGER,
        self::ROLE_KITCHEN_STAFF,
        self::ROLE_INVENTORY_STAFF,
        self::ROLE_ACCOUNTANT,
        self::ROLE_HRD,
    ];

    /** Role yang boleh mengakses KDS Dapur */
    public const KDS_ROLES = [
        self::ROLE_SUPER_ADMIN,
        self::ROLE_BRANCH_MANAGER,
        self::ROLE_KITCHEN_STAFF,
    ];

    /** Peta izin modul per role (single source of truth untuk middleware & sidebar) */
    public const MODULE_MAP = [
        self::ROLE_SUPER_ADMIN => [
            'dashboard', 'entitas', 'inventaris', 'produk', 'logistik', 'pos', 'keuangan', 'sdm', 'platforms',
        ],
        self::ROLE_BRANCH_MANAGER => [
            'dashboard', 'produk', 'logistik', 'pos', 'keuangan', 'sdm', 'platforms',
        ],
        self::ROLE_KITCHEN_STAFF => [
            'produk',
        ],
        self::ROLE_INVENTORY_STAFF => [
            'logistik',
        ],
        self::ROLE_ACCOUNTANT => [
            'keuangan',
        ],
        self::ROLE_HRD => [
            'sdm',
        ],
        self::ROLE_CASHIER => [],
        self::ROLE_WAITER => [],
    ];

    /** Role yang boleh mengubah status meja lewat quick-action scan QR */
    public const TABLE_STAFF_ROLES = [
        self::ROLE_SUPER_ADMIN,
        self::ROLE_BRANCH_MANAGER,
        self::ROLE_CASHIER,
        self::ROLE_WAITER,
    ];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'username',
        'email',
        'phone',
        'pin',
        'password',
        'role',
        'is_active',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'pin',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'pin' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    /*
    |--------------------------------------------------------------------------
    | Authorization Helpers
    |--------------------------------------------------------------------------
    */

    public function normalizedRole(): string
    {
        return strtoupper((string) $this->role);
    }

    public function hasRole(string|array $roles): bool
    {
        $targets = array_map('strtoupper', (array) $roles);
        return in_array($this->normalizedRole(), $targets, true);
    }

    public function isSuperAdmin(): bool
    {
        return $this->normalizedRole() === self::ROLE_SUPER_ADMIN;
    }

    public function isBranchManager(): bool
    {
        return $this->normalizedRole() === self::ROLE_BRANCH_MANAGER;
    }

    public function isCashier(): bool
    {
        return $this->normalizedRole() === self::ROLE_CASHIER;
    }

    public function isPosOnly(): bool
    {
        return $this->hasRole(self::POS_ONLY_ROLES);
    }

    public function canAccessDashboard(): bool
    {
        return $this->hasRole([self::ROLE_SUPER_ADMIN, self::ROLE_BRANCH_MANAGER]);
    }

    public function canAccessWebBackoffice(): bool
    {
        return $this->hasRole(self::BACKOFFICE_ROLES);
    }

    public function canAccessKds(): bool
    {
        return $this->hasRole(self::KDS_ROLES);
    }

    /**
     * Daftar ID cabang yang boleh diakses user.
     *
     * @return list<int>
     */
    public function allowedBranchIds(): array
    {
        if ($this->isSuperAdmin()) {
            return Branch::query()->pluck('id')->map(fn ($id) => (int) $id)->values()->all();
        }

        return $this->branches()->pluck('branches.id')->map(fn ($id) => (int) $id)->values()->all();
    }

    /**
     * Daftar key modul yang boleh diakses role user ini.
     *
     * @return list<string>
     */
    public function allowedModules(): array
    {
        return self::MODULE_MAP[$this->normalizedRole()] ?? [];
    }

    public function canAccessModule(string $module): bool
    {
        return in_array($module, $this->allowedModules(), true);
    }

    public function defaultBackofficeRoute(): string
    {
        return match ($this->normalizedRole()) {
            self::ROLE_SUPER_ADMIN, self::ROLE_BRANCH_MANAGER => 'dashboard',
            self::ROLE_KITCHEN_STAFF   => 'menu-items.index',
            self::ROLE_INVENTORY_STAFF => 'purchase-orders.index',
            self::ROLE_ACCOUNTANT      => 'chart-of-accounts.index',
            self::ROLE_HRD             => 'employees.index',
            default                    => 'login',
        };
    }

    public function homeRoute(): string
    {
        return $this->isPosOnly() ? 'platforms.pos-app' : $this->defaultBackofficeRoute();
    }

    public function isSupervisor(): bool
    {
        $supervisorRoles = array_map(
            'strtoupper',
            (array) config('pos.supervisor_roles', self::SUPERVISOR_ROLES)
        );

        return in_array($this->normalizedRole(), $supervisorRoles, true);
    }

    public function canAccessBranch(int $branchId): bool
    {
        if ($this->hasRole(self::GLOBAL_ACCESS_ROLES)) {
            return true;
        }

        return $this->branches()->where('branches.id', $branchId)->exists();
    }

    /*
    |--------------------------------------------------------------------------
    | Eloquent Relationships
    |--------------------------------------------------------------------------
    */

    public function branches()
    {
        return $this->belongsToMany(Branch::class, 'branch_users');
    }

    public function branchUser()
    {
        return $this->hasOne(BranchUser::class);
    }

    public function branchUsers()
    {
        return $this->hasMany(BranchUser::class);
    }

    public function employee()
    {
        return $this->hasOne(Employee::class);
    }

    public function shifts()
    {
        return $this->hasMany(Shift::class);
    }

    public function orders()
    {
        return $this->hasMany(Order::class);
    }

    public function pettyCashes()
    {
        return $this->hasMany(PettyCash::class, 'created_by');
    }
}