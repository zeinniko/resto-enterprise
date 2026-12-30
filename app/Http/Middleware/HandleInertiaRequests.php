<?php

namespace App\Http\Middleware;

use App\Models\Branch;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that is loaded on the first page visit.
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determine the current asset version.
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $user = $request->user();
        $allowedBranchIds = $user ? $user->allowedBranchIds() : [];

        $sharedBranches = $user
            ? Branch::query()
                ->select('id', 'name', 'code')
                ->when(!$user->isSuperAdmin(), fn ($q) => $q->whereIn('id', $allowedBranchIds))
                ->orderBy('name')
                ->get()
            : collect();

        return [
            ...parent::share($request),
            'auth' => [
                'user' => $user ? [
                    'id'                 => $user->id,
                    'name'               => $user->name,
                    'username'           => $user->username,
                    'email'              => $user->email,
                    'role'               => $user->role,
                    'is_super_admin'     => $user->isSuperAdmin(),
                    'allowed_modules'    => $user->allowedModules(),
                    'allowed_branch_ids' => $allowedBranchIds,
                    'default_route'      => $user->defaultBackofficeRoute(),
                ] : null,
            ],
            'branches' => $sharedBranches,
        ];
    }
}
