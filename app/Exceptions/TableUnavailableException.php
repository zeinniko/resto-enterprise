<?php

namespace App\Exceptions;

use RuntimeException;

class TableUnavailableException extends RuntimeException
{
    public function __construct(
        public readonly int $tableId,
        public readonly string $tableNumber,
        string $message = 'Meja yang Anda pilih baru saja ditempati pelanggan lain. Silakan pilih meja lain yang tersedia.'
    ) {
        parent::__construct($message);
    }
}