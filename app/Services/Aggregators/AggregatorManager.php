<?php

namespace App\Services\Aggregators;

use App\Models\BranchAggregatorConfig;
use App\Models\MenuChannelPrice;
use App\Models\MenuItem;
use App\Services\Aggregators\Contracts\AggregatorAdapterInterface;
use App\Services\Aggregators\Drivers\GoFoodAdapter;
use App\Services\Aggregators\Drivers\GrabFoodAdapter;
use App\Services\Aggregators\Drivers\ShopeeFoodAdapter;
use InvalidArgumentException;

class AggregatorManager
{
    public function driver(string $channel): AggregatorAdapterInterface
    {
        return match (strtoupper($channel)) {
            'GOFOOD'     => new GoFoodAdapter(),
            'GRABFOOD'   => new GrabFoodAdapter(),
            'SHOPEEFOOD' => new ShopeeFoodAdapter(),
            default      => throw new InvalidArgumentException("Channel agregator tidak dikenal: {$channel}"),
        };
    }

    /**
     * Hitung harga efektif suatu menu untuk channel tertentu:
     * 1. Cek harga manual di menu_channel_prices
     * 2. Jika belum diatur, fallback ke harga normal + default_markup_percent
     */
    public function resolvePrice(int $branchId, MenuItem $menuItem, string $channel): float
    {
        $channel = strtoupper($channel);
        $override = MenuChannelPrice::where('branch_id', $branchId)
            ->where('menu_item_id', $menuItem->id)
            ->where('channel', $channel)
            ->first();

        if ($override) {
            return (float) $override->price;
        }

        $config = BranchAggregatorConfig::where('branch_id', $branchId)
            ->where('channel', $channel)
            ->first();

        $markupPercent = $config ? (float) $config->default_markup_percent : 20.0;
        $basePrice     = (float) $menuItem->price;

        return round($basePrice * (1 + ($markupPercent / 100)), -2); // pembulatan ratusan terdekat
    }
}