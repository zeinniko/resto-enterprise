<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureKdsAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!$user instanceof User) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated.',
            ], 401);
        }

        if (!$user->is_active) {
            return response()->json([
                'success' => false,
                'message' => 'Akun Anda sedang nonaktif.',
            ], 403);
        }

        if (!$user->canAccessKds()) {
            return response()->json([
                'success' => false,
                'message' => 'Role Anda tidak memiliki akses ke Kitchen Display System (KDS).',
            ], 403);
        }

        return $next($request);
    }
}
