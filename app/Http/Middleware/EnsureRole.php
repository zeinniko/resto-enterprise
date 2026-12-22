<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class EnsureRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();

        if (!$user instanceof User) {
            return $request->expectsJson()
                ? response()->json(['success' => false, 'message' => 'Unauthenticated.'], 401)
                : redirect()->route('login');
        }

        if (!$user->is_active) {
            Auth::guard('web')->logout();
            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }

            return $request->expectsJson()
                ? response()->json(['success' => false, 'message' => 'Akun Anda sedang nonaktif.'], 403)
                : redirect()->route('login')->withErrors(['email' => 'Akun Anda sedang nonaktif.']);
        }

        $allowedRoles = $this->resolveRoles($roles);

        if (!empty($allowedRoles) && !$user->hasRole($allowedRoles)) {
            if ($request->expectsJson()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Role Anda tidak memiliki akses ke halaman atau aksi ini.',
                ], 403);
            }

            if ($user->isPosOnly()) {
                return redirect()
                    ->route($user->homeRoute())
                    ->with('error', 'Akun Kasir hanya memiliki akses ke halaman POS.');
            }

            abort(403, 'Role Anda tidak memiliki akses ke halaman ini.');
        }

        return $next($request);
    }

    /**
     * Mendukung nama grup (backoffice, pos, supervisor, table_staff) atau nama role langsung.
     *
     * @param  list<string>  $roles
     * @return list<string>
     */
    private function resolveRoles(array $roles): array
    {
        $resolved = [];

        foreach ($roles as $entry) {
            foreach (explode(',', $entry) as $token) {
                $key = strtolower(trim($token));
                $mapped = match ($key) {
                    'backoffice'  => User::BACKOFFICE_ROLES,
                    'pos'         => User::POS_ROLES,
                    'supervisor'  => User::SUPERVISOR_ROLES,
                    'table_staff' => User::TABLE_STAFF_ROLES,
                    default       => [strtoupper($key)],
                };

                $resolved = [...$resolved, ...$mapped];
            }
        }

        return array_values(array_unique($resolved));
    }
}