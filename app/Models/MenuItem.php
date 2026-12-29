<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class MenuItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'code',
        'name',
        'description',
        'selling_price',
        'is_active',
        'thumbnail',
    ];

    protected $casts = [
        'selling_price' => 'decimal:2',
        'is_active' => 'boolean',
    ];

    public function recipe()
    {
        return $this->hasOne(Recipe::class);
    }

    public function orderItems()
    {
        return $this->hasMany(OrderItem::class);
    }

    public function getThumbnailUrlAttribute(): ?string
    {
        return static::resolveThumbnailUrl($this->attributes['thumbnail'] ?? null);
    }

    /**
     * Konversi nilai kolom thumbnail menjadi URL publik yang aman.
     */
    public static function resolveThumbnailUrl(?string $path): ?string
    {
        $path = is_string($path) ? trim($path) : '';
        if ($path === '') {
            return null;
        }

        if (preg_match('#^https?://#i', $path) || str_starts_with($path, '/storage/')) {
            return $path;
        }

        return Storage::disk('public')->url(ltrim($path, '/'));
    }

    /**
     * Tambahkan `thumbnail_url` ke payload katalog QR (menus, packages, extras)
     * dengan batch query per tabel (tanpa N+1). Struktur payload lain tidak diubah.
     */
    public static function attachCatalogThumbnails(array $catalog): array
    {
        $menus = $catalog['menus'] ?? [];
        $packages = $catalog['packages'] ?? [];

        $get = fn ($row, string $key) => is_array($row) ? ($row[$key] ?? null) : ($row->{$key} ?? null);
        $set = function ($row, string $key, $value) {
            if (is_array($row)) {
                $row[$key] = $value;
            } elseif (is_object($row)) {
                $row->{$key} = $value;
            }
            return $row;
        };

        $menuIds = [];
        $extraIds = [];
        $packageIds = [];

        foreach ($menus as $menu) {
            if ($id = $get($menu, 'id')) {
                $menuIds[] = (int) $id;
            }
            $menuExtras = $get($menu, 'extras');
            foreach (is_iterable($menuExtras) ? $menuExtras : [] as $extra) {
                if ($id = $get($extra, 'id')) {
                    $extraIds[] = (int) $id;
                }
            }
        }
        foreach ($packages as $pkg) {
            if ($id = $get($pkg, 'id')) {
                $packageIds[] = (int) $id;
            }
            if ($id = $get($pkg, 'menu_item_id')) {
                $menuIds[] = (int) $id;
            }
        }

        $load = function (string $table, array $ids): array {
            $ids = array_values(array_unique(array_filter($ids)));
            if (!$ids || !Schema::hasTable($table) || !Schema::hasColumn($table, 'thumbnail')) {
                return [];
            }
            return DB::table($table)->whereIn('id', $ids)->pluck('thumbnail', 'id')->all();
        };

        $menuThumbs = $load('menu_items', $menuIds);
        $extraThumbs = $load('menu_extras', $extraIds);
        $packageThumbs = $load('menu_packages', $packageIds);

        $catalog['menus'] = array_map(function ($menu) use ($get, $set, $menuThumbs, $extraThumbs) {
            $menu = $set($menu, 'thumbnail_url', static::resolveThumbnailUrl($menuThumbs[(int) $get($menu, 'id')] ?? null));

            $extras = $get($menu, 'extras');
            if (is_iterable($extras)) {
                $mapped = [];
                foreach ($extras as $extra) {
                    $mapped[] = $set($extra, 'thumbnail_url', static::resolveThumbnailUrl($extraThumbs[(int) $get($extra, 'id')] ?? null));
                }
                $menu = $set($menu, 'extras', $mapped);
            }

            return $menu;
        }, is_array($menus) ? $menus : collect($menus)->all());

        $catalog['packages'] = array_map(function ($pkg) use ($get, $set, $menuThumbs, $packageThumbs) {
            // Fallback ke thumbnail menu induk paket bila paket belum punya thumbnail sendiri
            $raw = $packageThumbs[(int) $get($pkg, 'id')] ?? null;
            if (!$raw) {
                $raw = $menuThumbs[(int) $get($pkg, 'menu_item_id')] ?? null;
            }
            return $set($pkg, 'thumbnail_url', static::resolveThumbnailUrl($raw));
        }, is_array($packages) ? $packages : collect($packages)->all());

        return $catalog;
    }
}
