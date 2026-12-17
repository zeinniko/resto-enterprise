<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Floor extends Model
{
    use HasFactory;

    protected $fillable = [
        'branch_id',
        'name',
        'layout_image',
    ];

    protected $appends = [
        'layout_image_url',
    ];

    public function getLayoutImageUrlAttribute(): ?string
    {
        if (!$this->layout_image) {
            return null;
        }

        if (str_starts_with($this->layout_image, 'http://') || str_starts_with($this->layout_image, 'https://')) {
            return $this->layout_image;
        }

        return '/storage/' . ltrim($this->layout_image, '/');
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function tables()
    {
        return $this->hasMany(Table::class)->orderBy('id');
    }
}