<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Http\Request;

class BranchAccess
{
    /**
     * Resolve filter branch_id dari request secara aman:
     * - SUPER_ADMIN: null berarti semua cabang; ID valid berarti [id].
     * - Non-SUPER_ADMIN: tanpa akses cabang -> 403; menembak ?branch_id= lain / 'all' -> 403.
     *
     * @return list<int>|null
     */
    public static function resolveFilterBranchIds(Request $request, string $param = 'branch_id'): ?array
    {
        $user = $request->user();
        if (!$user instanceof User) {
            abort(401, 'Unauthenticated.');
        }

        $raw = $request->input($param);
        $hasValue = $raw !== null && $raw !== '';

        if ($user->isSuperAdmin()) {
            if (!$hasValue || strtolower((string) $raw) === 'all') {
                return null;
            }
            if (is_numeric($raw) && (int) $raw > 0) {
                return [(int) $raw];
            }
            return null;
        }

        $allowed = $user->allowedBranchIds();
        if (empty($allowed)) {
            abort(403, 'Akun Anda belum memiliki penugasan akses cabang.');
        }

        if ($hasValue) {
            if (strtolower((string) $raw) === 'all') {
                abort(403, 'Akses filter semua cabang ditolak.');
            }
            $requestedId = (int) $raw;
            if ($requestedId <= 0 || !in_array($requestedId, $allowed, true)) {
                abort(403, 'Akses filter cabang lain ditolak.');
            }
            return [$requestedId];
        }

        return $allowed;
    }

    /**
     * Pastikan user memiliki akses ke branch_id tertentu (anti-IDOR & anti-tampering).
     */
    public static function assertBranchAllowed(User $user, int $branchId): void
    {
        if ($user->isSuperAdmin()) {
            return;
        }

        if (!in_array($branchId, $user->allowedBranchIds(), true)) {
            abort(403, 'Anda tidak memiliki izin mengakses data cabang ini.');
        }
    }
}
