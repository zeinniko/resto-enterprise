<?php

namespace App\Http\Controllers;

use App\Services\OmnichannelOrderService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class QrOrderPageController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    /**
     * Halaman QR Order umum / fallback (memilih meja dari query ?table_id= atau meja pertama)
     */
    public function index(Request $request): Response
    {
        $tableId = $request->query('table_id');
        $table = $tableId
            ? DB::table('tables')->where('id', (int) $tableId)->first()
            : DB::table('tables')->orderBy('id')->first();

        return $this->renderQrPage($table, false);
    }

    /**
     * Halaman utama hasil scan stiker QR Code meja:
     * Mendukung lookup berdasarkan `barcode_code`, `id`, atau `number`.
     * Mengunci pilihan meja (`isQrLocked = true`) agar tidak tertukar meja lain.
     */
    public function showTable(string $tableIdentifier): Response
    {
        $table = DB::table('tables')
            ->where('barcode_code', $tableIdentifier)
            ->orWhere('id', $tableIdentifier)
            ->orWhere('number', $tableIdentifier)
            ->first();
    
        abort_if(!$table, 404, 'Meja tidak ditemukan atau kode QR sudah tidak berlaku.');
    
        return $this->renderQrPage($table, true);
    }

    private function renderQrPage(?object $table, bool $isQrLocked): Response
    {
        $floor = $table
            ? DB::table('floors')->where('id', $table->floor_id)->first()
            : null;

        $branchId = (int) ($floor->branch_id ?? DB::table('branches')->where('is_active', true)->value('id'));
        $branch = DB::table('branches')->where('id', $branchId)->first();

        $availableTables = DB::table('tables')
            ->join('floors', 'tables.floor_id', '=', 'floors.id')
            ->where('floors.branch_id', $branchId)
            ->select(
                'tables.id',
                'tables.number',
                'tables.capacity',
                'tables.status',
                'tables.barcode_code',
                'floors.name as floor_name'
            )
            ->orderBy('floors.id')
            ->orderBy('tables.number')
            ->get();

        // Katalog & ketersediaan stok real-time dari Service Terpusat
        $catalog = $this->orderService->getCatalogForBranch($branchId);

        $activeOrder = null;
        if ($table && $branchId) {
            $orderRow = DB::table('orders')
                ->where('branch_id', $branchId)
                ->where('table_id', $table->id)
                ->whereIn('status', ['PENDING', 'IN_KITCHEN', 'SERVED', 'PAID'])
                ->where('created_at', '>=', now()->subHours(6))
                ->orderByDesc('id')
                ->first();

            if ($orderRow) {
                $detail = $this->orderService->getOrderDetail($orderRow->id);
                $activeOrder = [
                    'id'                    => $detail->id,
                    'order_number'          => $detail->order_number,
                    'queue_code'            => substr($detail->order_number, -4),
                    'status'                => $detail->status,
                    'subtotal'              => (float) $detail->subtotal,
                    'service_charge_amount' => (float) $detail->service_charge_amount,
                    'tax_amount'            => (float) $detail->tax_amount,
                    'grand_total'           => (float) $detail->grand_total,
                    'items'                 => $detail->items,
                ];
            }
        }

        return Inertia::render('SelfOrderingQRView', [
            'branch'          => [
                'id'                  => $branch->id ?? null,
                'name'                => $branch->name ?? 'Gourmet Resto',
                'address'             => $branch->address ?? '',
                'tax_rate'            => (float) config('pos.tax_rate', 10),
                'service_charge_rate' => (float) config('pos.service_charge_rate', 5),
            ],
            'table'           => $table ? [
                'id'           => $table->id,
                'number'       => $table->number,
                'capacity'     => $table->capacity,
                'status'       => $table->status,
                'barcode_code' => $table->barcode_code ?? null,
                'floor_name'   => $floor->name ?? 'Area Utama',
            ] : null,
            'isQrLocked'      => $isQrLocked,
            'availableTables' => $availableTables,
            'menus'           => $catalog['menus'],
            'packages'        => $catalog['packages'],
            'activeOrder'     => $activeOrder,
        ]);
    }
}