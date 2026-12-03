<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\BranchUser;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;

class BranchUserController extends Controller
{
    public function index(Request $request)
    {
        $allowedSorts = ['name', 'email', 'created_at'];
        $sortBy = in_array($request->sort_by, $allowedSorts) ? $request->sort_by : 'created_at';
        $sortDir = $request->sort_dir === 'asc' ? 'asc' : 'desc';

        $users = User::with(['branchUser.branch'])
            ->when($request->search, function ($query, $search) {
                $query->where(function ($q) use ($search) {
                    $q->where('name', 'like', "%{$search}%")
                      ->orWhere('email', 'like', "%{$search}%");
                });
            })
            ->when($request->branch_id, function ($query, $branchId) {
                $query->whereHas('branchUser', function ($q) use ($branchId) {
                    $q->where('branch_id', $branchId);
                });
            })
            ->orderBy($sortBy, $sortDir)
            ->paginate(10)
            ->withQueryString();

        $branches = Branch::where('is_active', true)
            ->select('id', 'name', 'code')
            ->orderBy('name', 'asc')
            ->get();

        return Inertia::render('BranchUsers/Index', [
            'users' => $users,
            'branches' => $branches,
            'filters' => $request->only(['search', 'branch_id', 'sort_by', 'sort_dir']),
        ]);
    }

    public function update(Request $request, User $user)
    {
        $validated = $request->validate([
            'branch_id' => 'required|exists:branches,id',
            'role' => 'nullable|string',
        ]);

        BranchUser::updateOrCreate(
            ['user_id' => $user->id],
            [
                'branch_id' => $validated['branch_id'],
                'role' => $validated['role'] ?? 'STAFF',
            ]
        );

        if (Schema::hasColumn('users', 'branch_id')) {
            $user->update(['branch_id' => $validated['branch_id']]);
        }

        return redirect()->back()->with('success', 'Hak akses cabang pengguna berhasil diperbarui.');
    }
}