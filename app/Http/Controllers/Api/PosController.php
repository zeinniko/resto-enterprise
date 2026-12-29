<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\PosAuditLog;
use App\Models\User;
use App\Services\OmnichannelOrderService;
use App\Services\OmnichannelPaymentService;
use App\Services\ReceiptService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use RuntimeException;

class PosController extends Controller
{
    public function __construct(
        private readonly OmnichannelOrderService $orderService
    ) {}

    // =========================================================================
    // 0. AUTENTIKASI CEPAT KASIR (PIN) + VERIFIKASI SUPERVISOR
    // =========================================================================
    public function pinLogin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'login'     => 'required|string|max:120',
            'password'  => 'required_without:pin|string',
            'pin'       => 'required_without:password|string|min:4|max:6',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $throttleKey = 'pos-pin:' . Str::lower($validated['login']) . '|' . $request->ip();
        if (RateLimiter::tooManyAttempts($throttleKey, 5)) {
            $seconds = RateLimiter::availableIn($throttleKey);
            return response()->json([
                'success' => false,
                'message' => "Terlalu banyak percobaan login. Coba lagi dalam {$seconds} detik.",
            ], 429);
        }

        $user = User::where('is_active', true)
            ->where(function ($q) use ($validated) {
                $q->where('username', $validated['login'])
                    ->orWhere('email', $validated['login']);
            })
            ->first();

        $usePassword = !empty($validated['password']);
        $credentialValid = $user && (
            $usePassword
                ? ($user->password && Hash::check($validated['password'], $user->password))
                : ($user->pin && Hash::check($validated['pin'], $user->pin))
        );

        if (!$credentialValid) {
            RateLimiter::hit($throttleKey, 60);

            if ($validated['branch_id'] ?? null) {
                PosAuditLog::record([
                    'branch_id'   => (int) $validated['branch_id'],
                    'event_type'  => 'LOGIN_FAILED',
                    'severity'    => PosAuditLog::SEVERITY_WARNING,
                    'actor_id'    => $user?->id,
                    'description' => "Percobaan login gagal untuk: {$validated['login']}",
                ]);
            }

            return response()->json([
                'success' => false,
                'message' => $usePassword
                    ? 'Username/Email atau Password tidak valid.'
                    : 'Username/Email atau PIN POS tidak valid.',
            ], 401);
        }

        RateLimiter::clear($throttleKey);

        if (!$user->isBranchManager() && !$user->isSuperAdmin()) {
            return response()->json([
                'success' => false,
                'message' => 'Login terminal cabang hanya diperbolehkan untuk Branch Manager atau Super Admin.',
            ], 403);
        }

        $branches = DB::table('branches')
            ->join('branch_users', 'branches.id', '=', 'branch_users.branch_id')
            ->where('branch_users.user_id', $user->id)
            ->where('branches.is_active', true)
            ->select('branches.*')
            ->get()
            ->map(fn($b) => $this->attachBranchTaxRates($b));

        if ($branches->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'Akun ini belum memiliki akses cabang. Hubungi administrator.',
            ], 403);
        }

        if (!empty($validated['branch_id']) && !$branches->contains('id', (int) $validated['branch_id'])) {
            return response()->json([
                'success' => false,
                'message' => 'Akun ini tidak memiliki izin pada cabang yang dipilih.',
            ], 403);
        }

        $token = method_exists($user, 'createToken')
            ? $user->createToken('pos-terminal')->plainTextToken
            : null;

        return response()->json([
            'success' => true,
            'message' => 'Login POS berhasil.',
            'data'    => [
                'token'    => $token,
                'user'     => [
                    'id'       => $user->id,
                    'name'     => $user->name,
                    'username' => $user->username,
                    'email'    => $user->email,
                    'role'     => $user->role,
                ],
                'branches' => $branches->values(),
            ],
        ]);
    }

    public function verifySupervisor(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'branch_id'        => 'required|integer|exists:branches,id',
            'supervisor_login' => 'nullable|string|max:120',
            'supervisor_pin'   => 'required|string|min:4|max:6',
            'action'           => 'nullable|string|max:50',
        ]);

        $approver = $this->resolveSupervisorApprover(
            $request,
            (int) $validated['branch_id'],
            $validated['supervisor_pin'],
            $validated['supervisor_login'] ?? null,
            true
        );

        if (!$approver) {
            return response()->json([
                'success' => false,
                'message' => 'PIN Supervisor tidak valid atau bukan peran berwenang.',
            ], 403);
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'id'   => $approver->id,
                'name' => $approver->name,
                'role' => $approver->role,
            ],
        ]);
    }

    private function noCacheJson(array $payload, int $status = 200): JsonResponse
    {
        return response()
            ->json($payload, $status)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache');
    }

    // =========================================================================
    // 1. BOOTSTRAP & KATALOG MENU POS
    // =========================================================================
    public function bootstrap(Request $request): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $branchId = $this->resolveAuthorizedBranchId($request, $userId);

        $branch = DB::table('branches')->where('id', $branchId)->first();
        if (!$branch) {
            return response()->json(['success' => false, 'message' => 'Cabang tidak ditemukan.'], 404);
        }

        $branch = $this->attachBranchTaxRates($branch);

        $floors = DB::table('floors')
            ->where('branch_id', $branchId)
            ->get()
            ->map(function ($floor) {
                $floor->tables = DB::table('tables')
                    ->where('floor_id', $floor->id)
                    ->orderBy('number')
                    ->get();
                return $floor;
            });

        $salesModes      = DB::table('sales_modes')->where('is_active', true)->get();
        $discounts       = DB::table('discounts')->where('is_active', true)->get();
        $cancelReasons   = DB::table('cancel_reasons')->where('is_active', true)->get();
        $membershipTypes = DB::table('membership_types')->where('is_active', true)->orderBy('min_points')->get();
        $stations        = DB::table('stations')->where('branch_id', $branchId)->where('is_active', true)->get();

        $openShift = DB::table('shifts')
            ->where('branch_id', $branchId)
            ->where('user_id', $userId)
            ->where('status', 'OPEN')
            ->latest('opened_at')
            ->first();

        return $this->noCacheJson([
            'success' => true,
            'data'    => [
                'branch'           => $branch,
                'open_shift'       => $openShift,
                'floors'           => $floors,
                'sales_modes'      => $salesModes,
                'discounts'        => $discounts,
                'cancel_reasons'   => $cancelReasons,
                'membership_types' => $membershipTypes,
                'stations'         => $stations,
                'catalog_version'  => $this->orderService->getCatalogVersion($branchId),
                'security_rules'   => [
                    'max_free_reprint'              => (int) config('pos.max_free_reprint', 1),
                    'petty_cash_approval_threshold' => (float) config('pos.petty_cash_approval_threshold', 100000),
                    'manual_discount_threshold_pct' => (float) config('pos.manual_discount_threshold_pct', 10),
                ],
            ],
        ]);
    }

    public function menuCatalog(Request $request): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $branchId = $this->resolveAuthorizedBranchId($request, $userId);

        $knownVersion   = $request->query('known_version');
        $currentVersion = $this->orderService->getCatalogVersion($branchId);

        if (is_string($knownVersion) && $knownVersion !== '' && hash_equals($currentVersion, $knownVersion)) {
            return $this->noCacheJson([
                'success'   => true,
                'unchanged' => true,
                'version'   => $currentVersion,
                'data'      => null,
            ]);
        }

        $catalog = $this->orderService->getCatalogForBranch($branchId);

        return $this->noCacheJson([
            'success'   => true,
            'unchanged' => false,
            'version'   => $catalog['version'] ?? $currentVersion,
            'data'      => $catalog,
        ]);
    }

    // =========================================================================
    // 2. MANAJEMEN SHIFT KASIR (BLIND CLOSE)
    // =========================================================================
    public function currentShift(Request $request): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $branchId = $this->resolveAuthorizedBranchId($request, $userId);

        $shift = DB::table('shifts')
            ->where('branch_id', $branchId)
            ->where('user_id', $userId)
            ->where('status', 'OPEN')
            ->latest('opened_at')
            ->first();

        return response()->json(['success' => true, 'data' => $shift]);
    }

    public function openShift(Request $request): JsonResponse
    {
        $branchUserId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'branch_id'     => 'required|integer|exists:branches,id',
            'starting_cash' => 'required|numeric|min:0',
            'device_id'     => 'nullable|string|max:100',
            'notes'         => 'nullable|string|max:500',
            'cashier_login' => 'nullable|string|max:120',
            'cashier_pin'   => 'nullable|string|size:6',
        ]);

        $branchId = (int) $validated['branch_id'];
        $this->assertUserCanAccessBranch($request->user(), $branchId);

        $cashier = $request->user();
        $isCashierSwitch = !empty($validated['cashier_login']) || !empty($validated['cashier_pin']);

        if ($isCashierSwitch) {
            if (empty($validated['cashier_login']) || empty($validated['cashier_pin'])) {
                return response()->json([
                    'success' => false,
                    'message' => 'Username/Email dan PIN Kasir (6 digit) wajib diisi.',
                ], 422);
            }

            $throttleKey = 'pos-shift-pin:' . Str::lower($validated['cashier_login']) . '|' . $branchId . '|' . $request->ip();
            if (RateLimiter::tooManyAttempts($throttleKey, 5)) {
                $seconds = RateLimiter::availableIn($throttleKey);
                return response()->json([
                    'success' => false,
                    'message' => "Terlalu banyak percobaan PIN kasir. Coba lagi dalam {$seconds} detik.",
                ], 429);
            }

            $candidate = User::where('is_active', true)
                ->where(function ($q) use ($validated) {
                    $q->where('username', $validated['cashier_login'])
                        ->orWhere('email', $validated['cashier_login']);
                })
                ->first();

            if (!$candidate || !$candidate->pin || !Hash::check($validated['cashier_pin'], $candidate->pin)) {
                RateLimiter::hit($throttleKey, 60);
                PosAuditLog::record([
                    'branch_id'   => $branchId,
                    'event_type'  => 'LOGIN_FAILED',
                    'severity'    => PosAuditLog::SEVERITY_WARNING,
                    'actor_id'    => $candidate?->id ?? $branchUserId,
                    'description' => "Percobaan PIN kasir gagal saat buka shift: {$validated['cashier_login']}",
                ]);

                return response()->json([
                    'success' => false,
                    'message' => 'Username/Email atau PIN Kasir tidak valid.',
                ], 401);
            }

            RateLimiter::clear($throttleKey);

            if (!$candidate->canAccessBranch($branchId)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Akun kasir ini tidak memiliki akses pada cabang ini.',
                ], 403);
            }

            $cashier = $candidate;
        }

        $cashierId = (int) $cashier->id;

        $existingOpen = DB::table('shifts')
            ->where('branch_id', $branchId)
            ->where('user_id', $cashierId)
            ->where('status', 'OPEN')
            ->first();

        if ($existingOpen) {
            return response()->json([
                'success' => false,
                'message' => 'Kasir masih memiliki shift OPEN yang belum ditutup.',
                'data'    => $existingOpen,
            ], 422);
        }

        $now = Carbon::now();
        $shiftId = DB::table('shifts')->insertGetId([
            'branch_id'     => $branchId,
            'user_id'       => $cashierId,
            'device_id'     => $validated['device_id'] ?? null,
            'opened_at'     => $now->format('Y-m-d H:i:s'),
            'starting_cash' => $validated['starting_cash'],
            'status'        => 'OPEN',
            'notes'         => $validated['notes'] ?? null,
            'created_at'    => $now,
            'updated_at'    => $now,
        ]);

        PosAuditLog::record([
            'branch_id'   => $branchId,
            'shift_id'    => $shiftId,
            'event_type'  => 'SHIFT_OPENED',
            'actor_id'    => $cashierId,
            'description' => 'Shift kasir dibuka.',
            'metadata'    => [
                'starting_cash' => (float) $validated['starting_cash'],
                'device_id'     => $validated['device_id'] ?? null,
            ],
        ]);

        $shiftRow = DB::table('shifts')->where('id', $shiftId)->first();

        if ($isCashierSwitch) {
            $cashierToken = method_exists($cashier, 'createToken')
                ? $cashier->createToken('pos-shift-' . $shiftId)->plainTextToken
                : null;

            return response()->json([
                'success' => true,
                'message' => 'Shift kasir berhasil dibuka.',
                'data'    => [
                    'shift'         => $shiftRow,
                    'cashier_token' => $cashierToken,
                    'cashier'       => [
                        'id'       => $cashier->id,
                        'name'     => $cashier->name,
                        'username' => $cashier->username,
                        'email'    => $cashier->email,
                        'role'     => $cashier->role,
                    ],
                ],
            ], 201);
        }

        return response()->json([
            'success' => true,
            'message' => 'Shift kasir berhasil dibuka.',
            'data'    => $shiftRow,
        ], 201);
    }

    public function closeShift(Request $request, int $shiftId): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'ending_cash_actual'    => 'required|numeric|min:0',
            'actual_cash_breakdown' => 'nullable|array',
            'notes'                 => 'nullable|string|max:500',
        ]);

        $result = DB::transaction(function () use ($shiftId, $userId, $validated, $request) {
            $shift = DB::table('shifts')->where('id', $shiftId)->lockForUpdate()->first();
            if (!$shift) {
                return ['error' => 'Shift tidak ditemukan.', 'code' => 404];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $shift->branch_id);

            if ((int) $shift->user_id !== $userId && !$this->isSupervisor($request->user())) {
                return ['error' => 'Hanya pemilik shift atau Supervisor yang dapat menutup shift ini.', 'code' => 403];
            }

            if ($shift->status === 'CLOSED') {
                return ['error' => 'Shift ini sudah ditutup sebelumnya.', 'code' => 422];
            }

            $unsettledOrders = DB::table('orders')
                ->where('shift_id', $shiftId)
                ->whereNotIn('status', Order::FINAL_STATUSES)
                ->count();

            if ($unsettledOrders > 0) {
                return [
                    'error' => "Masih ada {$unsettledOrders} transaksi aktif (termasuk OPEN/PARKED) yang belum diselesaikan.",
                    'code'  => 422,
                ];
            }

            $summary      = $this->buildShiftSummaryData($shift);
            $expectedCash = $summary['expected_cash'];
            $actualCash   = (float) $validated['ending_cash_actual'];
            $variance     = round($actualCash - $expectedCash, 2);

            $now = Carbon::now();
            DB::table('shifts')->where('id', $shiftId)->update([
                'closed_at'               => $now->format('Y-m-d H:i:s'),
                'ending_cash_actual'      => $actualCash,
                'ending_cash_expected'    => $expectedCash,
                'variance'                => $variance,
                'closed_by'               => $userId,
                'actual_cash_breakdown'   => isset($validated['actual_cash_breakdown'])
                    ? json_encode($validated['actual_cash_breakdown'])
                    : null,
                'expected_cash_breakdown' => json_encode($summary),
                'status'                  => 'CLOSED',
                'notes'                   => $validated['notes'] ?? $shift->notes,
                'updated_at'              => $now,
            ]);

            PosAuditLog::record([
                'branch_id'   => (int) $shift->branch_id,
                'shift_id'    => $shiftId,
                'event_type'  => 'SHIFT_CLOSED',
                'severity'    => abs($variance) > 0 ? PosAuditLog::SEVERITY_WARNING : PosAuditLog::SEVERITY_INFO,
                'actor_id'    => $userId,
                'description' => 'Shift kasir ditutup (Blind Close).',
                'metadata'    => [
                    'expected_cash' => $expectedCash,
                    'actual_cash'   => $actualCash,
                    'variance'      => $variance,
                ],
            ]);

            return [
                'shift'   => DB::table('shifts')->where('id', $shiftId)->first(),
                'summary' => $summary,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        // Revoke token khusus shift kasir (jangan revoke token cabang/device).
        $currentToken = $request->user()?->currentAccessToken();
        if ($currentToken && str_starts_with((string) ($currentToken->name ?? ''), 'pos-shift-')) {
            $currentToken->delete();
        }

        return response()->json([
            'success' => true,
            'message' => 'Shift kasir berhasil ditutup.',
            'data'    => $result,
        ]);
    }

    public function shiftSummary(Request $request, int $shiftId): JsonResponse
    {
        $shift = DB::table('shifts')->where('id', $shiftId)->first();
        if (!$shift) {
            return response()->json(['success' => false, 'message' => 'Shift tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $shift->branch_id);

        $summary = $this->buildShiftSummaryData($shift);

        $canSeeExpected = $shift->status === 'CLOSED' || $this->isSupervisor($request->user());
        if (!$canSeeExpected) {
            return response()->json([
                'success' => true,
                'data'    => [
                    'blind_mode' => true,
                    'shift'      => [
                        'id'        => $shift->id,
                        'status'    => $shift->status,
                        'opened_at' => $shift->opened_at,
                    ],
                    'summary'    => [
                        'total_orders'      => $summary['total_orders'],
                        'paid_orders_count' => $summary['paid_orders_count'],
                        'cancelled_count'   => $summary['cancelled_count'],
                        'voided_count'      => $summary['voided_count'],
                        'unsettled_count'   => $summary['unsettled_count'],
                    ],
                ],
            ]);
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'blind_mode' => false,
                'shift'      => $shift,
                'summary'    => $summary,
            ],
        ]);
    }

    // =========================================================================
    // 3. MANAJEMEN LANTAI & MEJA
    // =========================================================================
    public function tables(Request $request): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $branchId = $this->resolveAuthorizedBranchId($request, $userId);

        $floors = DB::table('floors')
            ->where('branch_id', $branchId)
            ->get()
            ->map(function ($floor) {
                $floor->tables = DB::table('tables')
                    ->where('floor_id', $floor->id)
                    ->orderBy('number')
                    ->get()
                    ->map(function ($table) {
                        $table->active_order = DB::table('orders')
                            ->where('table_id', $table->id)
                            ->whereNotIn('status', Order::FINAL_STATUSES)
                            ->select('id', 'order_number', 'status', 'grand_total', 'pax', 'bill_print_count', 'created_at')
                            ->latest()
                            ->first();
                        return $table;
                    });
                return $floor;
            });

        return $this->noCacheJson(['success' => true, 'data' => $floors]);
    }

    public function updateTableStatus(Request $request, int $tableId): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING'])],
        ]);

        $table = DB::table('tables')
            ->join('floors', 'tables.floor_id', '=', 'floors.id')
            ->where('tables.id', $tableId)
            ->select('tables.*', 'floors.branch_id')
            ->first();

        if (!$table) {
            return response()->json(['success' => false, 'message' => 'Meja tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $table->branch_id);

        if ($validated['status'] === 'AVAILABLE') {
            $hasActiveOrder = DB::table('orders')
                ->where('table_id', $tableId)
                ->whereNotIn('status', Order::FINAL_STATUSES)
                ->exists();

            if ($hasActiveOrder) {
                return response()->json([
                    'success' => false,
                    'message' => 'Meja masih memiliki order aktif dan tidak dapat diset AVAILABLE.',
                ], 422);
            }
        }

        DB::table('tables')->where('id', $tableId)->update([
            'status'     => $validated['status'],
            'updated_at' => Carbon::now(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Status meja diperbarui.',
            'data'    => DB::table('tables')->where('id', $tableId)->first(),
        ]);
    }

    public function transferTable(Request $request, int $tableId): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'target_table_id' => 'required|integer|exists:tables,id|different:' . $tableId,
            'order_id'        => 'required|integer|exists:orders,id',
        ]);

        $result = DB::transaction(function () use ($tableId, $validated, $userId, $request) {
            $order = DB::table('orders')->where('id', $validated['order_id'])->lockForUpdate()->first();
            if (!$order || in_array($order->status, Order::FINAL_STATUSES, true)) {
                return ['error' => 'Order tidak valid untuk pindah meja.', 'code' => 422];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $order->branch_id);

            if ((int) $order->table_id !== $tableId) {
                return ['error' => 'Order tidak berada pada meja asal yang ditentukan.', 'code' => 422];
            }

            $lockIds = [$tableId, (int) $validated['target_table_id']];
            sort($lockIds);
            $tables = DB::table('tables')
                ->join('floors', 'tables.floor_id', '=', 'floors.id')
                ->whereIn('tables.id', $lockIds)
                ->select('tables.*', 'floors.branch_id')
                ->orderBy('tables.id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $sourceTable = $tables->get($tableId);
            $targetTable = $tables->get((int) $validated['target_table_id']);

            if (!$sourceTable || !$targetTable || (int) $targetTable->branch_id !== (int) $order->branch_id) {
                return ['error' => 'Meja tujuan tidak valid untuk cabang ini.', 'code' => 422];
            }

            if ($targetTable->status !== 'AVAILABLE') {
                return ['error' => 'Meja tujuan sedang tidak tersedia.', 'code' => 422];
            }

            $now = Carbon::now();
            DB::table('orders')->where('id', $order->id)->update([
                'table_id'   => $targetTable->id,
                'updated_at' => $now,
            ]);

            DB::table('tables')->where('id', $tableId)->update([
                'status'     => 'CLEANING',
                'updated_at' => $now,
            ]);

            DB::table('tables')->where('id', $targetTable->id)->update([
                'status'     => 'OCCUPIED',
                'updated_at' => $now,
            ]);

            PosAuditLog::record([
                'branch_id'   => (int) $order->branch_id,
                'shift_id'    => $order->shift_id,
                'order_id'    => $order->id,
                'event_type'  => 'TABLE_TRANSFERRED',
                'actor_id'    => $userId,
                'description' => "Pindah meja dari {$sourceTable->number} ke {$targetTable->number}",
                'metadata'    => [
                    'from_table_id'     => $sourceTable->id,
                    'from_table_number' => $sourceTable->number,
                    'to_table_id'       => $targetTable->id,
                    'to_table_number'   => $targetTable->number,
                ],
            ]);

            return ['ok' => true];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        return response()->json(['success' => true, 'message' => 'Berhasil memindahkan meja.']);
    }

    // =========================================================================
    // 4B. MERGE BILL, SPLIT BILL (BY ITEM) & SPLIT PAYMENT (MULTI-TENDER)
    // =========================================================================
    public function mergeBills(Request $request): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'target_order_id'    => 'required|integer|exists:orders,id',
            'source_order_ids'   => 'required|array|min:1',
            'source_order_ids.*' => 'integer|exists:orders,id',
            'notes'              => 'nullable|string|max:255',
        ]);

        $targetId = (int) $validated['target_order_id'];
        $sourceIds = array_values(array_unique(array_filter(
            array_map('intval', $validated['source_order_ids']),
            fn($id) => $id > 0 && $id !== $targetId
        )));

        if (empty($sourceIds)) {
            return response()->json(['success' => false, 'message' => 'Pilih minimal 1 order sumber berbeda untuk digabungkan.'], 422);
        }

        $result = DB::transaction(function () use ($targetId, $sourceIds, $validated, $userId, $request) {
            $target = DB::table('orders')->where('id', $targetId)->lockForUpdate()->first();
            if (!$target || in_array($target->status, Order::FINAL_STATUSES, true)) {
                return ['error' => 'Order tujuan tidak valid atau sudah selesai.', 'code' => 422];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $target->branch_id);

            $sources = DB::table('orders')->whereIn('id', $sourceIds)->lockForUpdate()->get();
            foreach ($sources as $src) {
                if (in_array($src->status, Order::FINAL_STATUSES, true)) {
                    return ['error' => "Order {$src->order_number} sudah selesai/batal.", 'code' => 422];
                }
                if ((int) $src->branch_id !== (int) $target->branch_id) {
                    return ['error' => 'Tidak dapat menggabungkan order dari cabang berbeda.', 'code' => 422];
                }

                DB::table('order_items')
                    ->where('order_id', $src->id)
                    ->where('is_voided', false)
                    ->update([
                        'original_order_id' => DB::raw("COALESCE(original_order_id, {$src->id})"),
                        'order_id'          => $target->id,
                        'updated_at'        => now(),
                    ]);

                DB::table('payments')
                    ->where('order_id', $src->id)
                    ->update(['order_id' => $target->id, 'updated_at' => now()]);

                DB::table('orders')->where('id', $src->id)->update([
                    'status'                => Order::STATUS_MERGED,
                    'merged_into_order_id'  => $target->id,
                    'subtotal'              => 0,
                    'discount_amount'       => 0,
                    'service_charge_amount' => 0,
                    'tax_amount'            => 0,
                    'grand_total'           => 0,
                    'paid_amount'           => 0,
                    'updated_at'            => now(),
                ]);

                if ($src->table_id && (int) $src->table_id !== (int) $target->table_id) {
                    DB::table('tables')->where('id', $src->table_id)->update([
                        'status'     => 'CLEANING',
                        'updated_at' => now(),
                    ]);
                }

                PosAuditLog::record([
                    'branch_id'   => (int) $target->branch_id,
                    'shift_id'    => $target->shift_id,
                    'order_id'    => $target->id,
                    'event_type'  => 'BILL_MERGED',
                    'actor_id'    => $userId,
                    'description' => $validated['notes'] ?? "Merge {$src->order_number} ke {$target->order_number}",
                    'metadata'    => ['source_order_id' => $src->id, 'source_order_number' => $src->order_number],
                ]);
            }

            $this->orderService->recalculateOrderTotals($target->id);
            return ['order_id' => $target->id];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Pesanan berhasil digabungkan.',
            'data'    => $this->orderService->getOrderDetail((int) $result['order_id']),
        ]);
    }

    public function splitOrderItems(Request $request, int $orderId): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'items'                 => 'required|array|min:1',
            'items.*.order_item_id' => 'required|integer|exists:order_items,id',
            'items.*.qty'           => 'required|integer|min:1',
        ]);

        $result = DB::transaction(function () use ($orderId, $validated, $userId, $request) {
            $origin = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$origin || in_array($origin->status, Order::FINAL_STATUSES, true)) {
                return ['error' => 'Order tidak valid atau sudah selesai.', 'code' => 422];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $origin->branch_id);

            $groupCode = $origin->bill_group_code ?: ('GRP-' . date('ymd') . '-' . strtoupper(Str::random(4)));
            if (!$origin->bill_group_code) {
                DB::table('orders')->where('id', $origin->id)->update(['bill_group_code' => $groupCode]);
            }

            $suffix = DB::table('orders')->where('parent_order_id', $origin->id)->count() + 1;
            $newOrderNumber = $origin->order_number . '-S' . $suffix;

            $newOrderId = DB::table('orders')->insertGetId([
                'parent_order_id'       => $origin->id,
                'bill_group_code'       => $groupCode,
                'branch_id'             => $origin->branch_id,
                'shift_id'              => $origin->shift_id,
                'table_id'              => $origin->table_id,
                'sales_mode_id'         => $origin->sales_mode_id,
                'user_id'               => $userId,
                'order_number'          => $newOrderNumber,
                'order_type'            => $origin->order_type,
                'channel'               => $origin->channel,
                'status'                => $origin->status === Order::STATUS_PARTIAL_PAID ? Order::STATUS_SERVED : $origin->status,
                'subtotal'              => 0,
                'discount_amount'       => 0,
                'service_charge_amount' => 0,
                'tax_amount'            => 0,
                'grand_total'           => 0,
                'paid_amount'           => 0,
                'created_at'            => now(),
                'updated_at'            => now(),
            ]);

            foreach ($validated['items'] as $reqItem) {
                $item = DB::table('order_items')
                    ->where('id', (int) $reqItem['order_item_id'])
                    ->where('order_id', $origin->id)
                    ->where('is_voided', false)
                    ->lockForUpdate()
                    ->first();

                if (!$item) {
                    continue;
                }

                $moveQty = (int) $reqItem['qty'];
                $currentQty = (int) $item->qty;

                if ($moveQty >= $currentQty) {
                    DB::table('order_items')->where('id', $item->id)->update([
                        'original_order_id' => $item->original_order_id ?? $origin->id,
                        'order_id'          => $newOrderId,
                        'updated_at'        => now(),
                    ]);
                } else {
                    $unitPrice = (float) $item->unit_price;
                    $remainQty = $currentQty - $moveQty;

                    DB::table('order_items')->where('id', $item->id)->update([
                        'qty'        => $remainQty,
                        'subtotal'   => $remainQty * $unitPrice,
                        'updated_at' => now(),
                    ]);

                    DB::table('order_items')->insert([
                        'order_id'          => $newOrderId,
                        'original_order_id' => $item->original_order_id ?? $origin->id,
                        'menu_item_id'      => $item->menu_item_id,
                        'unit_price'        => $unitPrice,
                        'qty'               => $moveQty,
                        'subtotal'          => $moveQty * $unitPrice,
                        'notes'             => $item->notes,
                        'kitchen_status'    => $item->kitchen_status,
                        'created_at'        => now(),
                        'updated_at'        => now(),
                    ]);
                }
            }

            $this->orderService->recalculateOrderTotals($origin->id);
            $this->orderService->recalculateOrderTotals($newOrderId);

            PosAuditLog::record([
                'branch_id'   => (int) $origin->branch_id,
                'shift_id'    => $origin->shift_id,
                'order_id'    => $origin->id,
                'event_type'  => 'BILL_SPLIT',
                'actor_id'    => $userId,
                'description' => "Split bill dari {$origin->order_number} ke {$newOrderNumber}",
                'metadata'    => ['new_order_id' => $newOrderId, 'new_order_number' => $newOrderNumber],
            ]);

            return [
                'origin_order_id'  => $origin->id,
                'new_order_id'     => $newOrderId,
                'new_order_number' => $newOrderNumber,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        return response()->json([
            'success' => true,
            'message' => "Nota berhasil dipecah menjadi {$result['new_order_number']}.",
            'data'    => [
                'origin_order' => $this->orderService->getOrderDetail((int) $result['origin_order_id']),
                'new_order'    => $this->orderService->getOrderDetail((int) $result['new_order_id']),
            ],
        ]);
    }

    public function addSplitPayment(Request $request, int $orderId): JsonResponse
    {
        $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'payment_method'   => ['required', Rule::in(['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])],
            'amount'           => 'required|numeric|gt:0',
            'reference_number' => 'nullable|string|max:100',
        ]);

        $result = DB::transaction(function () use ($orderId, $validated, $request) {
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order || in_array($order->status, Order::FINAL_STATUSES, true)) {
                return ['error' => 'Order tidak valid atau sudah selesai.', 'code' => 422];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $order->branch_id);

            $grandTotal      = (float) $order->grand_total;
            $alreadyPaid     = (float) ($order->paid_amount ?? 0);
            $remainingBefore = max(0.0, $grandTotal - $alreadyPaid);
            $tendered        = (float) $validated['amount'];
            $change          = $validated['payment_method'] === 'CASH' ? max(0.0, $tendered - $remainingBefore) : 0.0;
            $applied         = min($tendered, $remainingBefore);
            $now             = now();

            DB::table('payments')->insert([
                'order_id'         => $orderId,
                'payment_method'   => $validated['payment_method'],
                'amount_paid'      => $tendered,
                'change_given'     => $change,
                'reference_number' => $validated['reference_number'] ?? null,
                'paid_at'          => $now,
                'created_at'       => $now,
                'updated_at'       => $now,
            ]);

            $newPaidAmount = round($alreadyPaid + $applied, 2);
            $isFullyPaid   = $newPaidAmount >= $grandTotal;
            $newStatus     = $isFullyPaid ? Order::STATUS_PAID : Order::STATUS_PARTIAL_PAID;

            DB::table('orders')->where('id', $orderId)->update([
                'paid_amount' => $newPaidAmount,
                'status'      => $newStatus,
                'paid_at'     => $isFullyPaid ? $now : null,
                'updated_at'  => $now,
            ]);

            if ($isFullyPaid && $order->table_id) {
                $otherActive = DB::table('orders')
                    ->where('table_id', $order->table_id)
                    ->where('id', '!=', $orderId)
                    ->whereNotIn('status', Order::FINAL_STATUSES)
                    ->exists();
                if (!$otherActive) {
                    DB::table('tables')->where('id', $order->table_id)->update([
                        'status'     => 'CLEANING',
                        'updated_at' => $now,
                    ]);
                }
            }

            return [
                'order_id'    => $orderId,
                'status'      => $newStatus,
                'grand_total' => $grandTotal,
                'paid_amount' => $newPaidAmount,
                'remaining'   => max(0.0, $grandTotal - $newPaidAmount),
                'change'      => $change,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        return response()->json([
            'success' => true,
            'message' => $result['status'] === Order::STATUS_PAID
                ? 'Pembayaran lunas!'
                : 'Pembayaran sebagian berhasil dicatat.',
            'data'    => $result,
        ]);
    }

    // =========================================================================
    // 4. SIKLUS HIDUP ORDER POS (IDEMPOTENT & SOFT-VOID)
    // =========================================================================
    public function orders(Request $request): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $branchId = $this->resolveAuthorizedBranchId($request, $userId);

        $orders = DB::table('orders')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->leftJoin('users', 'orders.user_id', '=', 'users.id')
            ->where('orders.branch_id', $branchId)
            ->when($request->shift_id, fn($q, $s) => $q->where('orders.shift_id', $s))
            ->when($request->status, fn($q, $st) => $q->where('orders.status', $st))
            ->when($request->active_only, fn($q) => $q->whereNotIn('orders.status', Order::FINAL_STATUSES))
            ->select(
                'orders.*',
                'tables.number as table_number',
                'users.name as cashier_name'
            )
            ->orderByDesc('orders.id')
            ->paginate($request->integer('per_page', 20));

        return $this->noCacheJson(['success' => true, 'data' => $orders]);
    }

    public function showOrder(Request $request, int $orderId): JsonResponse
    {
        $order = $this->orderService->getOrderDetail($orderId);
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $branchId = is_array($order) ? ($order['branch_id'] ?? null) : ($order->branch_id ?? null);
        if ($branchId) {
            $this->assertUserCanAccessBranch($request->user(), (int) $branchId);
        }

        return response()->json(['success' => true, 'data' => $order]);
    }

    public function storeOrder(Request $request): JsonResponse
    {
        $userId    = $this->requireAuthenticatedUserId($request);
        $validated = $this->validateOrderPayload($request);

        $this->assertUserCanAccessBranch($request->user(), (int) $validated['branch_id']);
        $this->assertShiftIsOpenAndValid((int) $validated['shift_id'], (int) $validated['branch_id'], $userId, $request->user());

        $hasIdempotencyKey = !empty($validated['idempotency_key']);

        if ($hasIdempotencyKey) {
            $existing = DB::table('orders')
                ->where('branch_id', (int) $validated['branch_id'])
                ->where('idempotency_key', $validated['idempotency_key'])
                ->first();

            if ($existing) {
                return response()->json([
                    'success' => true,
                    'message' => 'Order sudah pernah dibuat (idempotent replay).',
                    'data'    => $this->orderService->getOrderDetail((int) $existing->id),
                ]);
            }
        }

        try {
            $createdOrder = DB::transaction(function () use ($validated, $userId, $hasIdempotencyKey) {
                $result = $this->orderService->createOrder([
                    ...$validated,
                    'channel' => Order::CHANNEL_POS,
                    'user_id' => $userId,
                ]);

                if ($hasIdempotencyKey) {
                    $createdId = is_array($result['order']) ? $result['order']['id'] : $result['order']->id;
                    DB::table('orders')->where('id', $createdId)->update([
                        'idempotency_key' => $validated['idempotency_key'],
                    ]);
                }

                return $result['order'];
            });

            return response()->json([
                'success' => true,
                'message' => 'Order berhasil dibuat dan dikirim ke dapur.',
                'data'    => $createdOrder,
            ], 201);
        } catch (RuntimeException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
        }
    }

    /**
     * Endpoint ATOMIC: Buat order / tambah item + langsung bayar dalam 1 transaksi DB
     */
    public function checkoutOrder(Request $request, OmnichannelPaymentService $paymentService): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'order_id'             => 'nullable|integer|exists:orders,id',
            'branch_id'            => 'required|integer|exists:branches,id',
            'shift_id'             => 'required|integer|exists:shifts,id',
            'table_id'             => 'nullable|integer|exists:tables,id',
            'order_type'           => ['required', Rule::in([
                Order::TYPE_DINE_IN,
                Order::TYPE_TAKE_AWAY,
                Order::TYPE_DELIVERY_AGGREGATOR,
                Order::TYPE_DIRECT_DELIVERY,
                Order::TYPE_KIOSK_PICKUP,
                Order::TYPE_QR_TABLE,
            ])],
            'sales_mode_code'      => 'nullable|string|exists:sales_modes,code',
            'discount_id'          => 'nullable|integer|exists:discounts,id',
            'membership_type_id'   => 'nullable|integer|exists:membership_types,id',
            'pax'                  => 'nullable|integer|min:1|max:200',
            'idempotency_key'      => 'nullable|string|max:100',
            'items'                => 'nullable|array',
            'items.*.menu_item_id' => 'required_with:items|integer|exists:menu_items,id',
            'items.*.qty'          => 'required_with:items|integer|min:1',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
            'payment_method'       => ['required', Rule::in(['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])],
            'amount_paid'          => 'required|numeric|min:0',
            'reference_number'     => 'nullable|string|max:100',
        ]);

        $branchId = (int) $validated['branch_id'];
        $this->assertUserCanAccessBranch($request->user(), $branchId);
        $this->assertShiftIsOpenAndValid((int) $validated['shift_id'], $branchId, $userId, $request->user());

        $hasIdempotencyKey = !empty($validated['idempotency_key']);
        $reusedOrderId     = null;

        if ($hasIdempotencyKey) {
            $existingByKey = DB::table('orders')
                ->where('branch_id', $branchId)
                ->where('idempotency_key', $validated['idempotency_key'])
                ->first();

            if ($existingByKey) {
                if ($existingByKey->status === Order::STATUS_PAID) {
                    $lastPayment = DB::table('payments')
                        ->where('order_id', $existingByKey->id)
                        ->latest('id')
                        ->first();

                    return response()->json([
                        'success' => true,
                        'message' => 'Transaksi sudah diproses sebelumnya (idempotent replay).',
                        'data'    => [
                            'order'          => $this->orderService->getOrderDetail((int) $existingByKey->id),
                            'payment_method' => $lastPayment->payment_method ?? $validated['payment_method'],
                            'grand_total'    => (float) $existingByKey->grand_total,
                            'amount_paid'    => (float) ($lastPayment->amount_paid ?? $existingByKey->grand_total),
                            'change_amount'  => (float) ($lastPayment->change_given ?? 0),
                        ],
                    ]);
                }

                if (in_array($existingByKey->status, Order::FINAL_STATUSES, true)) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Transaksi dengan kunci idempotency ini sudah dibatalkan/di-void.',
                    ], 422);
                }

                if (empty($validated['order_id'])) {
                    $reusedOrderId = (int) $existingByKey->id;
                }
            }
        }

        if (empty($validated['order_id']) && !$reusedOrderId && empty($validated['items'])) {
            return response()->json(['success' => false, 'message' => 'Order baru wajib memiliki minimal 1 item.'], 422);
        }

        try {
            $paymentResult = DB::transaction(function () use ($validated, $branchId, $userId, $paymentService, $hasIdempotencyKey, $reusedOrderId) {
                $targetOrderId = !empty($validated['order_id']) ? (int) $validated['order_id'] : $reusedOrderId;

                if ($targetOrderId) {
                    $lockedOrder = DB::table('orders')->where('id', $targetOrderId)->lockForUpdate()->first();
                    abort_if(!$lockedOrder, 404, 'Order tidak ditemukan.');
                    abort_if((int) $lockedOrder->branch_id !== $branchId, 403, 'Order bukan milik cabang aktif.');
                    abort_if(in_array($lockedOrder->status, Order::FINAL_STATUSES, true), 422, 'Order sudah selesai/dibatalkan.');

                    if (!empty($validated['items']) && !$reusedOrderId) {
                        $this->orderService->addItemsToOrder($targetOrderId, [
                            'sales_mode_code'    => $validated['sales_mode_code'] ?? null,
                            'discount_id'        => $validated['discount_id'] ?? null,
                            'membership_type_id' => $validated['membership_type_id'] ?? null,
                            'items'              => $validated['items'],
                        ]);
                    }
                } else {
                    $created = $this->orderService->createOrder([
                        ...$validated,
                        'channel' => Order::CHANNEL_POS,
                        'user_id' => $userId,
                    ]);
                    $targetOrderId = is_array($created['order']) ? $created['order']['id'] : $created['order']->id;

                    if ($hasIdempotencyKey) {
                        DB::table('orders')->where('id', $targetOrderId)->update([
                            'idempotency_key' => $validated['idempotency_key'],
                        ]);
                    }
                }

                return $paymentService->processPosDirectPayment($targetOrderId, [
                    'payment_method'     => $validated['payment_method'],
                    'amount_paid'        => $validated['amount_paid'],
                    'reference_number'   => $validated['reference_number'] ?? null,
                    'discount_id'        => $validated['discount_id'] ?? null,
                    'membership_type_id' => $validated['membership_type_id'] ?? null,
                    'user_id'            => $userId,
                ]);
            });

            return response()->json([
                'success' => true,
                'message' => 'Order dan pembayaran berhasil diproses.',
                'data'    => $paymentResult,
            ]);
        } catch (RuntimeException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
        }
    }

    public function addOrderItems(Request $request, int $orderId): JsonResponse
    {
        $this->requireAuthenticatedUserId($request);
        $orderRow = DB::table('orders')->where('id', $orderId)->first();
        if (!$orderRow) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $orderRow->branch_id);

        $validated = $request->validate([
            'sales_mode_code'      => 'nullable|string|exists:sales_modes,code',
            'discount_id'          => 'nullable|integer|exists:discounts,id',
            'membership_type_id'   => 'nullable|integer|exists:membership_types,id',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);

        try {
            $order = $this->orderService->addItemsToOrder($orderId, $validated);
            return response()->json([
                'success' => true,
                'message' => 'Item tambahan berhasil dimasukkan ke order.',
                'data'    => $order,
            ]);
        } catch (RuntimeException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
        }
    }

    public function payOrder(Request $request, int $orderId, OmnichannelPaymentService $paymentService): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $orderRow = DB::table('orders')->where('id', $orderId)->first();
        if (!$orderRow) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $orderRow->branch_id);

        $validated = $request->validate([
            'payment_method'     => ['required', Rule::in(['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'QRIS', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])],
            'amount_paid'        => 'required|numeric|min:0',
            'reference_number'   => 'nullable|string|max:100',
            'discount_id'        => 'nullable|integer|exists:discounts,id',
            'membership_type_id' => 'nullable|integer|exists:membership_types,id',
        ]);

        try {
            $result = $paymentService->processPosDirectPayment($orderId, [
                ...$validated,
                'user_id' => $userId,
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Pembayaran berhasil diproses.',
                'data'    => $result,
            ]);
        } catch (RuntimeException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
        }
    }

    /**
     * SOFT VOID item + simpan alasan + wajib PIN Supervisor bila sudah dikirim ke dapur
     */
    public function voidOrderItem(Request $request, int $orderItemId): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'cancel_reason_id'  => 'required|integer|exists:cancel_reasons,id',
            'reason_note'       => 'nullable|string|max:255',
            'void_stock_action' => ['nullable', Rule::in(['RETURN_TO_STOCK', 'WASTE'])],
            'supervisor_login'  => 'nullable|string|max:120',
            'supervisor_pin'    => 'nullable|string|min:4|max:6',
        ]);

        $result = DB::transaction(function () use ($orderItemId, $validated, $userId, $request) {
            $item = DB::table('order_items')->where('id', $orderItemId)->lockForUpdate()->first();
            if (!$item) {
                return ['error' => 'Item order tidak ditemukan.', 'code' => 404];
            }
            if (!empty($item->is_voided)) {
                return ['error' => 'Item ini sudah di-void sebelumnya.', 'code' => 422];
            }

            $order = DB::table('orders')->where('id', $item->order_id)->lockForUpdate()->first();
            if (!$order || in_array($order->status, Order::FINAL_STATUSES, true)) {
                return ['error' => 'Order sudah selesai dan tidak dapat diubah.', 'code' => 422];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $order->branch_id);

            $needsSupervisor = in_array($order->status, Order::KITCHEN_LOCKED_STATUSES, true)
                || ($item->kitchen_status ?? 'PENDING') !== 'PENDING';

            $approver = null;
            if ($needsSupervisor) {
                $approver = $this->resolveSupervisorApprover(
                    $request,
                    (int) $order->branch_id,
                    $validated['supervisor_pin'] ?? null,
                    $validated['supervisor_login'] ?? null
                );

                if (!$approver) {
                    return ['error' => 'Void item setelah dikirim ke dapur wajib otorisasi PIN Supervisor.', 'code' => 403];
                }
            }

            $now = Carbon::now();
            DB::table('order_items')->where('id', $item->id)->update([
                'is_voided'          => true,
                'kitchen_status'     => 'VOIDED',
                'void_stock_action'  => $validated['void_stock_action'] ?? 'WASTE',
                'cancel_reason_id'   => $validated['cancel_reason_id'],
                'cancel_reason_note' => $validated['reason_note'] ?? null,
                'voided_by'          => $userId,
                'void_approved_by'   => $approver?->id,
                'voided_at'          => $now,
                'updated_at'         => $now,
            ]);

            $remainingItems = DB::table('order_items')
                ->where('order_id', $order->id)
                ->where('is_voided', false)
                ->count();

            if ($remainingItems === 0) {
                $newStatus = in_array($order->status, Order::KITCHEN_LOCKED_STATUSES, true)
                    ? Order::STATUS_VOIDED
                    : Order::STATUS_CANCELLED;

                DB::table('orders')->where('id', $order->id)->update([
                    'status'                => $newStatus,
                    'subtotal'              => 0,
                    'discount_amount'       => 0,
                    'tax_amount'            => 0,
                    'service_charge_amount' => 0,
                    'grand_total'           => 0,
                    'cancel_reason_id'      => $validated['cancel_reason_id'],
                    'cancel_reason_note'    => $validated['reason_note'] ?? null,
                    'cancelled_by'          => $userId,
                    'approved_by'           => $approver?->id,
                    'cancelled_at'          => $now,
                    'updated_at'            => $now,
                ]);

                if ($order->table_id) {
                    DB::table('tables')->where('id', $order->table_id)->update([
                        'status'     => 'CLEANING',
                        'updated_at' => $now,
                    ]);
                }
            } else {
                $this->orderService->recalculateOrderTotals($order->id);
            }

            PosAuditLog::record([
                'branch_id'        => (int) $order->branch_id,
                'shift_id'         => $order->shift_id,
                'order_id'         => $order->id,
                'order_item_id'    => $item->id,
                'event_type'       => 'VOID_ITEM',
                'severity'         => $needsSupervisor ? PosAuditLog::SEVERITY_CRITICAL : PosAuditLog::SEVERITY_WARNING,
                'actor_id'         => $userId,
                'approved_by'      => $approver?->id,
                'cancel_reason_id' => (int) $validated['cancel_reason_id'],
                'description'      => $validated['reason_note'] ?? 'Void item order',
                'metadata'         => [
                    'qty'               => $item->qty,
                    'menu_item_id'      => $item->menu_item_id,
                    'prev_kitchen_stat' => $item->kitchen_status ?? null,
                    'void_stock_action' => $validated['void_stock_action'] ?? 'WASTE',
                ],
            ]);

            return ['order_id' => $order->id];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Item berhasil di-void dan tercatat di audit log.',
            'data'    => $this->orderService->getOrderDetail((int) $result['order_id']),
        ]);
    }

    public function cancelOrder(Request $request, int $orderId): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'cancel_reason_id' => 'required|integer|exists:cancel_reasons,id',
            'reason_note'      => 'nullable|string|max:255',
            'supervisor_login' => 'nullable|string|max:120',
            'supervisor_pin'   => 'nullable|string|min:4|max:6',
        ]);

        $result = DB::transaction(function () use ($orderId, $validated, $userId, $request) {
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) {
                return ['error' => 'Order tidak ditemukan.', 'code' => 404];
            }

            if (in_array($order->status, Order::FINAL_STATUSES, true)) {
                return ['error' => 'Order yang sudah PAID/FINAL tidak dapat dibatalkan. Gunakan alur Refund.', 'code' => 422];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $order->branch_id);

            $needsSupervisor = in_array($order->status, Order::KITCHEN_LOCKED_STATUSES, true);
            $approver = null;
            if ($needsSupervisor) {
                $approver = $this->resolveSupervisorApprover(
                    $request,
                    (int) $order->branch_id,
                    $validated['supervisor_pin'] ?? null,
                    $validated['supervisor_login'] ?? null
                );

                if (!$approver) {
                    return ['error' => 'Pembatalan order yang sudah masuk dapur wajib PIN Supervisor.', 'code' => 403];
                }
            }

            $now = Carbon::now();
            $newStatus = $needsSupervisor ? Order::STATUS_VOIDED : Order::STATUS_CANCELLED;

            DB::table('order_items')
                ->where('order_id', $order->id)
                ->where('is_voided', false)
                ->update([
                    'is_voided'          => true,
                    'kitchen_status'     => 'VOIDED',
                    'cancel_reason_id'   => $validated['cancel_reason_id'],
                    'cancel_reason_note' => $validated['reason_note'] ?? null,
                    'voided_by'          => $userId,
                    'void_approved_by'   => $approver?->id,
                    'voided_at'          => $now,
                    'updated_at'         => $now,
                ]);

            DB::table('orders')->where('id', $order->id)->update([
                'status'             => $newStatus,
                'cancel_reason_id'   => $validated['cancel_reason_id'],
                'cancel_reason_note' => $validated['reason_note'] ?? null,
                'cancelled_by'       => $userId,
                'approved_by'        => $approver?->id,
                'cancelled_at'       => $now,
                'updated_at'         => $now,
            ]);

            if ($order->table_id) {
                DB::table('tables')->where('id', $order->table_id)->update([
                    'status'     => 'CLEANING',
                    'updated_at' => $now,
                ]);
            }

            PosAuditLog::record([
                'branch_id'        => (int) $order->branch_id,
                'shift_id'         => $order->shift_id,
                'order_id'         => $order->id,
                'event_type'       => $newStatus === Order::STATUS_VOIDED ? 'VOID_ORDER' : 'CANCEL_ORDER',
                'severity'         => $needsSupervisor ? PosAuditLog::SEVERITY_CRITICAL : PosAuditLog::SEVERITY_WARNING,
                'actor_id'         => $userId,
                'approved_by'      => $approver?->id,
                'cancel_reason_id' => (int) $validated['cancel_reason_id'],
                'description'      => $validated['reason_note'] ?? 'Pembatalan order',
                'metadata'         => ['prev_status' => $order->status, 'grand_total' => (float) $order->grand_total],
            ]);

            return ['order_id' => $order->id];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Order berhasil dibatalkan/di-void.',
            'data'    => $this->orderService->getOrderDetail((int) $result['order_id']),
        ]);
    }

    // =========================================================================
    // 5. KDS, CHECKER / TEMPORARY BILL, STRUK & OPEN DRAWER
    // =========================================================================
    public function kdsItems(Request $request): JsonResponse
    {
        $userId   = $this->requireAuthenticatedUserId($request);
        $branchId = $this->resolveAuthorizedBranchId($request, $userId);
        $showVoid = $request->boolean('include_voided', false);

        $statuses = $showVoid
            ? ['PENDING', 'COOKING', 'READY', 'VOIDED']
            : ['PENDING', 'COOKING', 'READY'];

        $items = DB::table('order_items')
            ->join('orders', 'order_items.order_id', '=', 'orders.id')
            ->join('menu_items', 'order_items.menu_item_id', '=', 'menu_items.id')
            ->leftJoin('tables', 'orders.table_id', '=', 'tables.id')
            ->where('orders.branch_id', $branchId)
            ->when(!$showVoid, fn($q) => $q->whereNotIn('orders.status', Order::FINAL_STATUSES))
            ->whereIn('order_items.kitchen_status', $statuses)
            ->select(
                'order_items.id',
                'order_items.order_id',
                'orders.order_number',
                'orders.order_type',
                'tables.number as table_number',
                'menu_items.code as menu_code',
                'menu_items.name as menu_name',
                'order_items.qty',
                'order_items.notes',
                'order_items.kitchen_status',
                'order_items.is_voided',
                'order_items.created_at'
            )
            ->orderBy('order_items.created_at')
            ->get();

        return response()->json(['success' => true, 'data' => $items]);
    }

    public function updateKitchenStatus(Request $request, int $orderItemId): JsonResponse
    {
        $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'kitchen_status' => ['required', Rule::in(['PENDING', 'COOKING', 'READY', 'SERVED'])],
        ]);

        $item = DB::table('order_items')->where('id', $orderItemId)->first();
        if (!$item || !empty($item->is_voided)) {
            return response()->json(['success' => false, 'message' => 'Item order tidak ditemukan atau sudah di-void.'], 404);
        }

        $order = DB::table('orders')->where('id', $item->order_id)->first();
        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $order->branch_id);

        if (in_array($order->status, [Order::STATUS_CANCELLED, Order::STATUS_VOIDED], true)) {
            return response()->json(['success' => false, 'message' => 'Order sudah dibatalkan/di-void.'], 422);
        }

        $now = Carbon::now();
        DB::table('order_items')->where('id', $orderItemId)->update([
            'kitchen_status' => $validated['kitchen_status'],
            'updated_at'     => $now,
        ]);

        $unservedCount = DB::table('order_items')
            ->where('order_id', $item->order_id)
            ->where('is_voided', false)
            ->where('kitchen_status', '!=', 'SERVED')
            ->count();

        if (!in_array($order->status, [...Order::FINAL_STATUSES, Order::STATUS_BILL_PRINTED, Order::STATUS_PARTIAL_PAID], true)) {
            DB::table('orders')->where('id', $order->id)->update([
                'status'     => $unservedCount === 0 ? Order::STATUS_SERVED : Order::STATUS_IN_KITCHEN,
                'updated_at' => $now,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Status dapur diperbarui.',
            'data'    => DB::table('order_items')->where('id', $orderItemId)->first(),
        ]);
    }

    public function receiptData(Request $request, int $orderId, ReceiptService $receiptService): JsonResponse
    {
        $this->requireAuthenticatedUserId($request);
        $orderRow = DB::table('orders')->where('id', $orderId)->first();
        if (!$orderRow) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $orderRow->branch_id);

        $paperWidth = (string) $request->query('paper', '80mm');
        try {
            $receipt = $receiptService->buildCustomerReceipt($orderId, $paperWidth);
            return response()->json(['success' => true, 'data' => $receipt]);
        } catch (RuntimeException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 404);
        }
    }

    public function kitchenTicket(Request $request, int $orderId, ReceiptService $receiptService): JsonResponse
    {
        $this->requireAuthenticatedUserId($request);
        $orderRow = DB::table('orders')->where('id', $orderId)->first();
        if (!$orderRow) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }

        $this->assertUserCanAccessBranch($request->user(), (int) $orderRow->branch_id);

        try {
            return response()->json(['success' => true, 'data' => $receiptService->buildKitchenTicket($orderId)]);
        } catch (RuntimeException $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 404);
        }
    }

    public function printTemporaryBill(Request $request, int $orderId, ReceiptService $receiptService): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $order  = DB::table('orders')->where('id', $orderId)->first();

        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order tidak ditemukan.'], 404);
        }
        $this->assertUserCanAccessBranch($request->user(), (int) $order->branch_id);

        if (in_array($order->status, Order::FINAL_STATUSES, true)) {
            return response()->json(['success' => false, 'message' => 'Order sudah lunas/batal. Gunakan Reprint Struk.'], 422);
        }

        $now        = Carbon::now();
        $printCount = ((int) ($order->bill_print_count ?? 0)) + 1;

        DB::table('orders')->where('id', $orderId)->update([
            'bill_print_count' => $printCount,
            'bill_printed_at'  => $now,
            'status'           => $order->status === Order::STATUS_PARTIAL_PAID ? $order->status : Order::STATUS_BILL_PRINTED,
            'updated_at'       => $now,
        ]);

        PosAuditLog::record([
            'branch_id'   => (int) $order->branch_id,
            'shift_id'    => $order->shift_id,
            'order_id'    => $order->id,
            'event_type'  => $printCount > 1 ? 'BILL_REPRINTED' : 'BILL_PRINTED',
            'severity'    => $printCount > 1 ? PosAuditLog::SEVERITY_WARNING : PosAuditLog::SEVERITY_INFO,
            'actor_id'    => $userId,
            'description' => "Cetak tagihan sementara ke-{$printCount}",
            'metadata'    => ['bill_print_count' => $printCount],
        ]);

        $paperWidth = (string) $request->query('paper', '80mm');
        $receipt    = $receiptService->buildCustomerReceipt($orderId, $paperWidth);

        $receipt['is_temporary_bill'] = true;
        $receipt['watermark']         = 'TAGIHAN SEMENTARA - BUKAN BUKTI BAYAR';
        $receipt['bill_print_count']  = $printCount;

        return response()->json(['success' => true, 'data' => $receipt]);
    }

    public function reprintReceipt(Request $request, int $order, ReceiptService $receiptService): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);

        $result = DB::transaction(function () use ($request, $order, $userId) {
            $orderRow = DB::table('orders')->where('id', $order)->lockForUpdate()->first();
            if (!$orderRow) {
                return ['error' => 'Order tidak ditemukan.', 'code' => 404];
            }

            $this->assertUserCanAccessBranch($request->user(), (int) $orderRow->branch_id);

            if ($orderRow->status !== Order::STATUS_PAID) {
                return [
                    'error' => 'Reprint struk resmi hanya untuk transaksi berstatus PAID. Untuk Open Bill gunakan Tagihan Sementara.',
                    'code'  => 422,
                ];
            }

            $maxFreeReprint = (int) config('pos.max_free_reprint', 1);
            $nextCount      = ((int) ($orderRow->reprint_count ?? 0)) + 1;
            $approver       = null;

            if ($nextCount > $maxFreeReprint) {
                $approver = $this->resolveSupervisorApprover(
                    $request,
                    (int) $orderRow->branch_id,
                    $request->input('supervisor_pin'),
                    $request->input('supervisor_login')
                );
                if (!$approver) {
                    return [
                        'error' => "Reprint ke-{$nextCount} melebihi batas ({$maxFreeReprint}). Wajib PIN Supervisor.",
                        'code'  => 403,
                    ];
                }
            }

            DB::table('orders')->where('id', $orderRow->id)->update([
                'reprint_count' => $nextCount,
                'updated_at'    => Carbon::now(),
            ]);

            PosAuditLog::record([
                'branch_id'   => (int) $orderRow->branch_id,
                'shift_id'    => $orderRow->shift_id,
                'order_id'    => $orderRow->id,
                'event_type'  => 'REPRINT_RECEIPT',
                'severity'    => $nextCount > $maxFreeReprint ? PosAuditLog::SEVERITY_WARNING : PosAuditLog::SEVERITY_INFO,
                'actor_id'    => $userId,
                'approved_by' => $approver?->id,
                'description' => "Reprint struk ke-{$nextCount}",
                'metadata'    => ['reprint_count' => $nextCount],
            ]);

            return ['order_row' => $orderRow, 'next_count' => $nextCount];
        });

        if (isset($result['error'])) {
            return response()->json(['success' => false, 'message' => $result['error']], $result['code']);
        }

        $orderRow   = $result['order_row'];
        $nextCount  = $result['next_count'];
        $paperWidth = (string) $request->query('paper', '80mm');
        $receipt    = str_starts_with($orderRow->order_number, 'KSK-')
            ? $receiptService->buildKioskPickupReceipt($orderRow->order_number, $paperWidth, true, $nextCount)
            : $receiptService->buildCustomerReceipt((int) $orderRow->id, $paperWidth, true, $nextCount);

        $receipt['is_reprint']    = true;
        $receipt['reprint_count'] = $nextCount;
        $receipt['watermark']     = "REPRINT #{$nextCount} / COPY";

        return response()->json(['success' => true, 'data' => $receipt]);
    }

    public function openDrawer(Request $request): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'branch_id' => 'required|integer|exists:branches,id',
            'shift_id'  => 'nullable|integer|exists:shifts,id',
            'reason'    => 'required|string|max:255',
        ]);

        $this->assertUserCanAccessBranch($request->user(), (int) $validated['branch_id']);

        PosAuditLog::record([
            'branch_id'   => (int) $validated['branch_id'],
            'shift_id'    => $validated['shift_id'] ?? null,
            'event_type'  => 'NO_SALE_DRAWER',
            'severity'    => PosAuditLog::SEVERITY_WARNING,
            'actor_id'    => $userId,
            'description' => $validated['reason'],
        ]);

        return response()->json(['success' => true, 'message' => 'Pembukaan laci dicatat di audit log.']);
    }

    // =========================================================================
    // 7. KAS KECIL & MEMBER
    // =========================================================================
    public function storePettyCash(Request $request): JsonResponse
    {
        $userId = $this->requireAuthenticatedUserId($request);
        $validated = $request->validate([
            'branch_id'        => 'required|integer|exists:branches,id',
            'shift_id'         => 'nullable|integer|exists:shifts,id',
            'type'             => ['required', Rule::in(['IN', 'OUT'])],
            'amount'           => 'required|numeric|gt:0',
            'category'         => 'required|string|max:100',
            'description'      => 'nullable|string|max:500',
            'supervisor_login' => 'nullable|string|max:120',
            'supervisor_pin'   => 'nullable|string|min:4|max:6',
        ]);

        $this->assertUserCanAccessBranch($request->user(), (int) $validated['branch_id']);

        if (!empty($validated['shift_id'])) {
            $this->assertShiftIsOpenAndValid((int) $validated['shift_id'], (int) $validated['branch_id'], $userId, $request->user());
        }

        $threshold = (float) config('pos.petty_cash_approval_threshold', 100000);
        $approver  = null;
        if ($validated['type'] === 'OUT' && (float) $validated['amount'] >= $threshold) {
            $approver = $this->resolveSupervisorApprover(
                $request,
                (int) $validated['branch_id'],
                $validated['supervisor_pin'] ?? null,
                $validated['supervisor_login'] ?? null
            );
            if (!$approver) {
                return response()->json([
                    'success' => false,
                    'message' => 'Kas keluar di atas batas wajib otorisasi PIN Supervisor.',
                ], 403);
            }
        }

        $now = Carbon::now();
        $id  = DB::table('petty_cashes')->insertGetId([
            'branch_id'   => $validated['branch_id'],
            'shift_id'    => $validated['shift_id'] ?? null,
            'type'        => $validated['type'],
            'amount'      => $validated['amount'],
            'category'    => $validated['category'],
            'description' => $validated['description'] ?? null,
            'created_by'  => $userId,
            'created_at'  => $now,
            'updated_at'  => $now,
        ]);

        PosAuditLog::record([
            'branch_id'   => (int) $validated['branch_id'],
            'shift_id'    => $validated['shift_id'] ?? null,
            'event_type'  => $validated['type'] === 'OUT' ? 'PETTY_CASH_OUT' : 'PETTY_CASH_IN',
            'severity'    => $validated['type'] === 'OUT' ? PosAuditLog::SEVERITY_WARNING : PosAuditLog::SEVERITY_INFO,
            'actor_id'    => $userId,
            'approved_by' => $approver?->id,
            'description' => $validated['category'] . ($validated['description'] ? " - {$validated['description']}" : ''),
            'metadata'    => ['amount' => (float) $validated['amount']],
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Transaksi kas kecil berhasil dicatat.',
            'data'    => DB::table('petty_cashes')->where('id', $id)->first(),
        ], 201);
    }

    public function lookupMember(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'points' => 'nullable|integer|min:0',
            'code'   => 'nullable|string',
        ]);

        $tiers = DB::table('membership_types')
            ->where('is_active', true)
            ->orderByDesc('min_points')
            ->get();

        $matchedTier = null;
        if (!empty($validated['code'])) {
            $matchedTier = $tiers->firstWhere('code', strtoupper($validated['code']));
        } elseif (isset($validated['points'])) {
            $matchedTier = $tiers->first(fn($t) => (int) $validated['points'] >= (int) $t->min_points);
        } else {
            $matchedTier = $tiers->last();
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'matched_tier' => $matchedTier,
                'all_tiers'    => $tiers->values(),
            ],
        ]);
    }

    // =========================================================================
    // INTERNAL HELPERS (KEAMANAN & KALKULASI EXPECTED CASH)
    // =========================================================================
    private function validateOrderPayload(Request $request): array
    {
        return $request->validate([
            'branch_id'            => 'required|integer|exists:branches,id',
            'shift_id'             => 'required|integer|exists:shifts,id',
            'table_id'             => 'nullable|integer|exists:tables,id',
            'order_type'           => ['required', Rule::in([
                Order::TYPE_DINE_IN,
                Order::TYPE_TAKE_AWAY,
                Order::TYPE_DELIVERY_AGGREGATOR,
                Order::TYPE_DIRECT_DELIVERY,
                Order::TYPE_KIOSK_PICKUP,
                Order::TYPE_QR_TABLE,
            ])],
            'sales_mode_code'      => 'nullable|string|exists:sales_modes,code',
            'discount_id'          => 'nullable|integer|exists:discounts,id',
            'membership_type_id'   => 'nullable|integer|exists:membership_types,id',
            'pax'                  => 'nullable|integer|min:1|max:200',
            'idempotency_key'      => 'nullable|string|max:100',
            'items'                => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|integer|exists:menu_items,id',
            'items.*.qty'          => 'required|integer|min:1',
            'items.*.notes'        => 'nullable|string|max:255',
            'items.*.extra_ids'    => 'nullable|array',
            'items.*.extra_ids.*'  => 'integer|exists:menu_extras,id',
        ]);
    }

    private function requireAuthenticatedUserId(Request $request): int
    {
        $user = $request->user();
        abort_if(!$user, 401, 'Sesi kasir tidak valid. Silakan login kembali.');
        return (int) $user->id;
    }

    private function resolveAuthorizedBranchId(Request $request, int $userId): int
    {
        $branchId = $request->filled('branch_id')
            ? (int) $request->input('branch_id')
            : (int) DB::table('branch_users')->where('user_id', $userId)->value('branch_id');

        abort_if(!$branchId, 403, 'User belum terhubung ke cabang mana pun.');
        $this->assertUserCanAccessBranch($request->user(), $branchId);

        return $branchId;
    }

    private function assertUserCanAccessBranch(User $user, int $branchId): void
    {
        $role = strtoupper((string) $user->role);
        if (in_array($role, ['OWNER', 'SUPER_ADMIN', 'ADMIN'], true)) {
            return;
        }

        $allowed = DB::table('branch_users')
            ->where('user_id', $user->id)
            ->where('branch_id', $branchId)
            ->exists();

        abort_if(!$allowed, 403, 'Akses cabang ditolak.');
    }

    private function assertShiftIsOpenAndValid(int $shiftId, int $branchId, int $userId, User $user): void
    {
        $shift = DB::table('shifts')->where('id', $shiftId)->first();
        abort_if(!$shift || $shift->status !== 'OPEN', 422, 'Shift kasir tidak ditemukan atau sudah ditutup.');
        abort_if((int) $shift->branch_id !== $branchId, 422, 'Shift tidak sesuai dengan cabang aktif.');
        abort_if((int) $shift->user_id !== $userId && !$this->isSupervisor($user), 403, 'Tidak dapat menggunakan shift milik kasir lain.');
    }

    private function isSupervisor(User $user): bool
    {
        $roles = array_map('strtoupper', config('pos.supervisor_roles', ['SUPERVISOR', 'MANAGER', 'OWNER', 'ADMIN', 'SUPER_ADMIN']));
        return in_array(strtoupper((string) $user->role), $roles, true);
    }

    private function resolveSupervisorApprover(
        Request $request,
        int $branchId,
        ?string $pin,
        ?string $login = null,
        bool $forcePinCheck = false
    ): ?User {
        $currentUser = $request->user();
        if (!$forcePinCheck && $currentUser && $this->isSupervisor($currentUser)) {
            return $currentUser;
        }

        if (empty($pin)) {
            return null;
        }

        $throttleKey = 'pos-sup-pin:' . $branchId . '|' . ($login ?? 'any') . '|' . $request->ip();
        if (RateLimiter::tooManyAttempts($throttleKey, 5)) {
            return null;
        }

        $roles = array_map('strtoupper', config('pos.supervisor_roles', ['SUPERVISOR', 'MANAGER', 'OWNER', 'ADMIN', 'SUPER_ADMIN']));

        $query = User::where('is_active', true)
            ->whereNotNull('pin')
            ->whereIn(DB::raw('UPPER(role)'), $roles);

        if ($login !== null && $login !== '') {
            $query->where(
                fn($sub) => $sub
                    ->where('username', $login)
                    ->orWhere('email', $login)
            );
        }

        foreach ($query->get() as $candidate) {
            if (!Hash::check($pin, $candidate->pin)) {
                continue;
            }

            $role = strtoupper((string) $candidate->role);
            $hasBranch = in_array($role, ['OWNER', 'SUPER_ADMIN', 'ADMIN'], true)
                || DB::table('branch_users')->where('user_id', $candidate->id)->where('branch_id', $branchId)->exists();

            if ($hasBranch) {
                RateLimiter::clear($throttleKey);
                return $candidate;
            }
        }

        RateLimiter::hit($throttleKey, 60);
        return null;
    }

    private function attachBranchTaxRates(object $branch): object
    {
        $branch->tax_rate            = (float) ($branch->tax_rate ?? config('pos.tax_rate', 10));
        $branch->service_charge_rate = (float) ($branch->service_charge_rate ?? config('pos.service_charge_rate', 5));
        return $branch;
    }

    private function buildShiftSummaryData(object $shift): array
    {
        $orders          = DB::table('orders')->where('shift_id', $shift->id)->get();
        $paidOrders      = $orders->where('status', Order::STATUS_PAID);
        $cancelledOrders = $orders->where('status', Order::STATUS_CANCELLED);
        $voidedOrders    = $orders->where('status', Order::STATUS_VOIDED);
        $unsettledCount  = $orders->whereNotIn('status', Order::FINAL_STATUSES)->count();

        $paidOrderIds  = $paidOrders->pluck('id')->all();
        $salesByMethod = [];
        $cashSalesNet  = 0.0;

        if (!empty($paidOrderIds)) {
            $payments = DB::table('payments')->whereIn('order_id', $paidOrderIds)->get();

            foreach ($payments as $pay) {
                $method    = strtoupper((string) ($pay->payment_method ?? 'OTHER'));
                $netAmount = max(0.0, (float) $pay->amount_paid - (float) ($pay->change_given ?? 0));

                $salesByMethod[$method] = round(($salesByMethod[$method] ?? 0.0) + $netAmount, 2);
                if ($method === 'CASH') {
                    $cashSalesNet += $netAmount;
                }
            }
        }

        $pettyIn  = (float) DB::table('petty_cashes')->where('shift_id', $shift->id)->where('type', 'IN')->sum('amount');
        $pettyOut = (float) DB::table('petty_cashes')->where('shift_id', $shift->id)->where('type', 'OUT')->sum('amount');

        $expectedCash = (float) $shift->starting_cash + $cashSalesNet + $pettyIn - $pettyOut;

        return [
            'total_orders'      => $orders->count(),
            'paid_orders_count' => $paidOrders->count(),
            'cancelled_count'   => $cancelledOrders->count(),
            'voided_count'      => $voidedOrders->count(),
            'unsettled_count'   => $unsettledCount,
            'gross_sales'       => round((float) $paidOrders->sum('grand_total'), 2),
            'cash_sales_net'    => round($cashSalesNet, 2),
            'sales_by_method'   => $salesByMethod,
            'total_discount'    => round((float) $paidOrders->sum('discount_amount'), 2),
            'total_tax'         => round((float) $paidOrders->sum('tax_amount'), 2),
            'total_service'     => round((float) $paidOrders->sum('service_charge_amount'), 2),
            'petty_cash_in'     => round($pettyIn, 2),
            'petty_cash_out'    => round($pettyOut, 2),
            'expected_cash'     => round($expectedCash, 2),
        ];
    }
}