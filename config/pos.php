<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Tarif Default Pajak & Service Charge (Fallback jika di branches kosong)
    |--------------------------------------------------------------------------
    */
    'service_charge_rate' => (float) env('POS_SERVICE_CHARGE_RATE', 5),
    'tax_rate'            => (float) env('POS_TAX_RATE', 10),

    /*
    |--------------------------------------------------------------------------
    | Otorisasi Supervisor (harus selaras dengan nilai kolom users.role)
    |--------------------------------------------------------------------------
    */
    'supervisor_roles' => [
        'SUPER_ADMIN',
        'BRANCH_MANAGER',
    ],

    /*
    |--------------------------------------------------------------------------
    | Kontrol Anti-Fraud (Reprint, Kas Kecil, & Keamanan PIN)
    |--------------------------------------------------------------------------
    */
    'max_free_reprint'              => (int) env('POS_MAX_FREE_REPRINT', 1),
    'petty_cash_approval_threshold' => (float) env('POS_PETTY_CASH_APPROVAL_THRESHOLD', 200000),
    'pin_max_attempts'              => (int) env('POS_PIN_MAX_ATTEMPTS', 5),
    'pin_decay_seconds'             => (int) env('POS_PIN_DECAY_SECONDS', 60),

    /*
    |--------------------------------------------------------------------------
    | Standar Cetak Struk Thermal
    |--------------------------------------------------------------------------
    */
    'paper_width'    => env('POS_PAPER_WIDTH', '80mm'), // 58mm | 80mm
    'thank_you_note' => env('POS_THANK_YOU_NOTE', 'Terima kasih atas kunjungan Anda!'),
    'tax_note'       => env('POS_TAX_NOTE', 'Pajak restoran (PB1) & service charge dihitung terpisah pada rincian.'),
];