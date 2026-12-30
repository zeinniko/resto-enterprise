<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureModuleAccess
{
    public function handle(Request $request, Closure $next, string $module): Response
    {
        $user = $request->user();

        if (!$user instanceof User) {
            return $request->expectsJson()
                ? response()->json(['success' => false, 'message' => 'Unauthenticated.'], 401)
                : redirect()->route('login');
        }

        if (!$user->canAccessWebBackoffice()) {
            return $request->expectsJson()
                ? response()->json([
                    'success' => false,
                    'message' => 'Akun Kasir dan Waiter tidak memiliki akses ke panel web backoffice.',
                ], 403)
                : abort(403, 'Akun Kasir dan Waiter tidak memiliki akses ke panel web backoffice.');
        }

        if (!$user->canAccessModule($module)) {
            return $request->expectsJson()
                ? response()->json([
                    'success' => false,
                    'message' => 'Role Anda tidak memiliki izin mengakses modul ini.',
                ], 403)
                : abort(403, 'Role Anda tidak memiliki izin mengakses modul ini.');
        }

        return $next($request);
    }
}
