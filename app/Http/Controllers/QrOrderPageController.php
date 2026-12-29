<?php

namespace App\Http\Controllers;

use App\Models\MenuItem;
use App\Services\OmnichannelOrderService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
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
        $branchIdParam = $this->parsePositiveInt($request->query('branch_id'));
        $tableIdParam = $request->query('table_id');

        if ($tableIdParam !== null && $tableIdParam !== '') {
            $table = $this->resolveTable((string) $tableIdParam, $branchIdParam);
        } else {
            $table = DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->when($branchIdParam, fn ($q) => $q->where('floors.branch_id', $branchIdParam))
                ->select('tables.*', 'floors.branch_id', 'floors.name as floor_name')
                ->orderBy('tables.id')
                ->first();
        }

        return $this->renderQrPage($table, false, $branchIdParam);
    }

    /**
     * Halaman utama hasil scan stiker QR Code meja:
     * Mendukung lookup berdasarkan `barcode_code`, `id`, atau `number`.
     * Mengunci pilihan meja (`isQrLocked = true`) agar tidak tertukar meja lain.
     */
    public function showTable(Request $request, string $tableIdentifier): Response|\Illuminate\Http\Response
    {
        $branchIdParam = $this->parsePositiveInt($request->query('branch_id'));
        $table = $this->resolveTable($tableIdentifier, $branchIdParam);

        if (!$table) {
            return Inertia::render('QrOrderNotFound', [
                'kodeTable' => $tableIdentifier,
                'reason'    => 'Meja tidak ditemukan atau kode QR sudah tidak berlaku.',
            ])
                ->toResponse($request)
                ->setStatusCode(404);
        }

        return $this->renderQrPage($table, true, (int) $table->branch_id);
    }

    private function renderQrPage(?object $table, bool $isQrLocked, ?int $fallbackBranchId = null): Response
    {
        $branchId = (int) (
            $table?->branch_id
            ?? $fallbackBranchId
            ?? DB::table('branches')->where('is_active', true)->value('id')
            ?? 0
        );

        $branch = $branchId > 0
            ? DB::table('branches')->where('id', $branchId)->first()
            : null;

        // Jangan kirim barcode_code meja lain ke browser publik
        $availableTables = $branchId > 0
            ? DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->where('floors.branch_id', $branchId)
                ->select(
                    'tables.id',
                    'tables.number',
                    'tables.capacity',
                    'tables.status',
                    'floors.name as floor_name'
                )
                ->orderBy('floors.id')
                ->orderBy('tables.number')
                ->get()
            : collect();

        // Katalog & stok bahan baku real-time dari Service terpusat
        $catalog = $branchId > 0
            ? MenuItem::attachCatalogThumbnails($this->orderService->getCatalogForBranch($branchId))
            : ['menus' => [], 'packages' => [], 'ingredient_stocks' => []];

        $activeOrder = ($table && $branchId > 0)
            ? $this->getActiveOrderPayload($table, $branchId)
            : null;

        return Inertia::render('SelfOrderingQRView', [
            'branch'           => [
                'id'                  => $branch->id ?? null,
                'name'                => $branch->name ?? 'Gourmet Resto',
                'address'             => $branch->address ?? '',
                'tax_rate'            => (float) config('pos.tax_rate', 10),
                'service_charge_rate' => (float) config('pos.service_charge_rate', 5),
            ],
            'table'            => $table ? [
                'id'           => $table->id,
                'number'       => $table->number,
                'capacity'     => $table->capacity,
                'status'       => $table->status,
                'barcode_code' => $table->barcode_code ?? null,
                'floor_name'   => $table->floor_name ?? 'Area Utama',
            ] : null,
            'isQrLocked'       => $isQrLocked,
            'availableTables'  => $availableTables,
            'menus'            => $catalog['menus'] ?? [],
            'packages'         => $catalog['packages'] ?? [],
            'ingredientStocks' => $catalog['ingredient_stocks'] ?? [],
            'activeOrder'      => $activeOrder,
        ]);
    }

    /**
     * Sinkron dengan QrOrderController::activeOrder()
     */
    private function getActiveOrderPayload(object $table, int $branchId): ?array
    {
        if ($table->status === 'AVAILABLE') {
            return null;
        }

        $holdMinutes = max(1, (int) config('pos.pending_stock_hold_minutes', 15));
        $pendingCutoff = Carbon::now()->subMinutes($holdMinutes);

        $orderRow = DB::table('orders')
            ->where('branch_id', $branchId)
            ->where('table_id', $table->id)
            ->where(function ($q) use ($table, $pendingCutoff) {
                $q->where(function ($qPending) use ($pendingCutoff) {
                    $qPending->where('status', 'PENDING')
                        ->where('created_at', '>=', $pendingCutoff);
                })
                ->orWhereIn('status', ['OPEN', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_PRINTED', 'PARTIAL_PAID']);

                if ($table->status === 'OCCUPIED') {
                    $q->orWhere(function ($qPaid) {
                        $qPaid->where('status', 'PAID')
                            ->where('updated_at', '>=', now()->subMinutes(15));
                    });
                }
            })
            ->orderByDesc('id')
            ->first();

        if (!$orderRow) {
            return null;
        }

        $detail = $this->orderService->getOrderDetail((int) $orderRow->id);

        $activeItems = collect($detail->items ?? [])
            ->filter(fn ($item) => empty($item->is_voided) && !in_array($item->kitchen_status ?? '', ['VOID', 'VOIDED'], true))
            ->values()
            ->all();

        $paymentMethod = null;
        if ($detail->status === 'PAID' && Schema::hasTable('payments')) {
            $paymentMethod = DB::table('payments')
                ->where('order_id', $detail->id)
                ->latest('id')
                ->value('payment_method');
        }

        $holdExpiresAt = $detail->status === 'PENDING' && !empty($detail->created_at)
            ? Carbon::parse($detail->created_at)->addMinutes($holdMinutes)->toIso8601String()
            : null;

        return [
            'id'                    => $detail->id,
            'order_number'          => $detail->order_number,
            'queue_code'            => substr($detail->order_number, -4),
            'status'                => $detail->status,
            'payment_method'        => $paymentMethod,
            'hold_expires_at'       => $holdExpiresAt,
            'subtotal'              => (float) $detail->subtotal,
            'discount_amount'       => (float) ($detail->discount_amount ?? 0),
            'service_charge_amount' => (float) $detail->service_charge_amount,
            'tax_amount'            => (float) $detail->tax_amount,
            'grand_total'           => (float) $detail->grand_total,
            'items'                 => $activeItems,
        ];
    }

    private function resolveTable(string $tableIdentifier, ?int $branchId = null): ?object
    {
        $baseQuery = fn () => DB::table('tables')
            ->join('floors', 'tables.floor_id', '=', 'floors.id')
            ->select('tables.*', 'floors.branch_id', 'floors.name as floor_name')
            ->when($branchId, fn ($q) => $q->where('floors.branch_id', $branchId));

        $byBarcode = $baseQuery()->where('tables.barcode_code', $tableIdentifier)->first();
        if ($byBarcode) {
            return $byBarcode;
        }

        if (ctype_digit($tableIdentifier)) {
            $byId = $baseQuery()->where('tables.id', (int) $tableIdentifier)->first();
            if ($byId) {
                return $byId;
            }
        }

        return $baseQuery()->where('tables.number', $tableIdentifier)->first();
    }

    private function parsePositiveInt(mixed $value): ?int
    {
        if ($value === null || $value === '' || !ctype_digit((string) $value)) {
            return null;
        }

        $intVal = (int) $value;
        return $intVal > 0 ? $intVal : null;
    }
}