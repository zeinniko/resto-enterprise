<?php

namespace App\Exceptions;

use RuntimeException;

class OutOfStockException extends RuntimeException
{
    /**
     * @param array<int, array{menu_item_id:int, menu_name:string, requested_qty:int, available_qty:int, message:string}> $shortages
     */
    public function __construct(
        public readonly array $shortages,
        string $message = 'Beberapa produk di keranjang Anda baru saja habis atau stoknya tidak mencukupi.'
    ) {
        parent::__construct($message);
    }
}