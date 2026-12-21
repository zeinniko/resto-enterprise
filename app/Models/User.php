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

    public function isSupervisor(): bool
    {
        $supervisorRoles = array_map(
            'strtoupper',
            (array) config('pos.supervisor_roles', ['SUPER_ADMIN', 'BRANCH_MANAGER'])
        );

        return in_array(strtoupper((string) $this->role), $supervisorRoles, true);
    }

    public function canAccessBranch(int $branchId): bool
    {
        return $this->branches()->where('branches.id', $branchId)->exists();
    }
    
    /*
    |--------------------------------------------------------------------------
    | Eloquent Relationships
    |--------------------------------------------------------------------------
    */

    /**
     * Cabang yang diakses/dikelola oleh user ini
     */
    public function branches()
    {
        return $this->belongsToMany(Branch::class, 'branch_users');
    }

    /**
     * Relasi ke record pivot penugasan cabang user
     */
    public function branchUser()
    {
        return $this->hasOne(BranchUser::class);
    }

    public function branchUsers()
    {
        return $this->hasMany(BranchUser::class);
    }

    /**
     * Profil data pegawai terkait (jika user merupakan karyawan)
     */
    public function employee()
    {
        return $this->hasOne(Employee::class);
    }

    /**
     * History shift kasir yang dibuka oleh user ini
     */
    public function shifts()
    {
        return $this->hasMany(Shift::class);
    }

    /**
     * Transaksi POS yang diproses oleh user ini (Kasir/Waiter)
     */
    public function orders()
    {
        return $this->hasMany(Order::class);
    }

    /**
     * Transaksi Kas Kecil yang dicatat oleh user
     */
    public function pettyCashes()
    {
        return $this->hasMany(PettyCash::class, 'created_by');
    }
}