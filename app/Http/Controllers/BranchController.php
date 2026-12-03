<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use Illuminate\Http\Request;
use Inertia\Inertia;

class BranchController extends Controller
{
    public function index(Request $request)
    {
        $allowedSorts = ['code', 'name', 'type', 'is_active', 'created_at'];
        $sortBy = in_array($request->sort_by, $allowedSorts) ?$request->sort_by : 'created_at';
        $sortDir =$request->sort_dir === 'asc' ? 'asc' : 'desc';

        $branches = Branch::query()
            ->when($request->search, function ($query, $search) {$query->where(function ($q) use ($search) {
                    $q->where('name', 'like', "\%{$search}%")
                      ->orWhere('code', 'like', "%{$search}%")
                      ->orWhere('phone', 'like', "%{$search}%");
                });
            })
            ->when($request->type, fn($q,$type) => $q->where('type',$type))
            ->when($request->filled('is_active'), fn($q) => $q->where('is_active',$request->boolean('is_active')))
            ->orderBy($sortBy,$sortDir)
            ->paginate(10)
            ->withQueryString();

        return Inertia::render('Branches/Index', [
            'branches' => $branches,
            'filters' => $request->only(['search', 'type', 'is_active', 'sort_by', 'sort_dir']),
        ]);
    }

    public function store(Request $request)
    {
        $this->normalizeTypeInput($request);

        $validated =$request->validate([
            'code' => 'required|string|max:20|unique:branches,code',
            'name' => 'required|string|max:255',
            'type' => 'required|in:headquarter,central_kitchen,outlet',
            'address' => 'nullable|string',
            'phone' => 'nullable|string|max:30',
            'is_active' => 'required|boolean',
        ]);

        Branch::create($validated);

        return redirect()->back()->with('success', 'Cabang baru berhasil ditambahkan.');
    }

    public function update(Request $request, Branch$branch)
    {
        $this->normalizeTypeInput($request);

        $validated =$request->validate([
            'code' => 'required|string|max:20|unique:branches,code,' . $branch->id,
            'name' => 'required|string|max:255',
            'type' => 'required|in:headquarter,central_kitchen,outlet',
            'address' => 'nullable|string',
            'phone' => 'nullable|string|max:30',
            'is_active' => 'required|boolean',
        ]);

        $branch->update($validated);

        return redirect()->back()->with('success', 'Data cabang berhasil diperbarui.');
    }

    public function destroy(Branch $branch)
    {
        $branch->delete();
        return redirect()->back()->with('success', 'Cabang berhasil dihapus.');
    }

    private function normalizeTypeInput(Request $request): void
    {
        $typeMap = [
            'HQ' => 'headquarter',
            'CENTRAL_KITCHEN' => 'central_kitchen',
            'OUTLET' => 'outlet',
        ];

        if ($request->has('type') && isset($typeMap[$request->type])) {$request->merge(['type' => $typeMap[$request->type]]);
        }
    }
}