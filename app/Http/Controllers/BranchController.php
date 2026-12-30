<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class BranchController extends Controller
{
    private const CODE_PREFIX = 'CBG-';
    private const CODE_PAD = 3;

    public function index(Request $request)
    {
        $allowedSorts = ['code', 'name', 'type', 'is_active', 'created_at'];
        $sortBy = in_array($request->sort_by, $allowedSorts, true) ? $request->sort_by : 'created_at';
        $sortDir = $request->sort_dir === 'asc' ? 'asc' : 'desc';

        $branches = Branch::query()
            ->when($request->search, function ($query, $search) {
                $query->where(function ($q) use ($search) {
                    $q->where('name', 'like', "%{$search}%")
                      ->orWhere('code', 'like', "%{$search}%")
                      ->orWhere('phone', 'like', "%{$search}%");
                });
            })
            ->when($request->type, fn ($q, $type) => $q->where('type', $type))
            ->when($request->filled('is_active'), fn ($q) => $q->where('is_active', $request->boolean('is_active')))
            ->orderBy($sortBy, $sortDir)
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

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'type' => 'required|in:headquarter,central_kitchen,outlet',
            'address' => 'nullable|string',
            'phone' => 'nullable|string|max:30',
            'is_active' => 'required|boolean',
        ]);

        // Abaikan kode dari client dan buat otomatis secara berurutan (kompatibel SQLite & MySQL)
        unset($validated['code']);

        DB::transaction(function () use ($validated) {
            $validated['code'] = $this->generateNextCode();
            Branch::create($validated);
        });

        return redirect()->back()->with('success', 'Cabang baru berhasil ditambahkan.');
    }

    public function update(Request $request, Branch $branch)
    {
        $this->normalizeTypeInput($request);

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'type' => 'required|in:headquarter,central_kitchen,outlet',
            'address' => 'nullable|string',
            'phone' => 'nullable|string|max:30',
            'is_active' => 'required|boolean',
        ]);

        // Kunci kode agar tidak pernah berubah saat update
        unset($validated['code']);

        $branch->update($validated);

        return redirect()->back()->with('success', 'Data cabang berhasil diperbarui.');
    }

    public function destroy(Branch $branch)
    {
        $branch->delete();
        return redirect()->back()->with('success', 'Cabang berhasil dihapus.');
    }

    private function generateNextCode(): string
    {
        $codes = Branch::query()
            ->where('code', 'like', self::CODE_PREFIX . '%')
            ->pluck('code');

        $max = 0;
        $pattern = '/^' . preg_quote(self::CODE_PREFIX, '/') . '(\d+)$/';
        foreach ($codes as $code) {
            if (preg_match($pattern, (string) $code, $m)) {
                $num = (int) $m[1];
                if ($num > $max) {
                    $max = $num;
                }
            }
        }

        do {
            $max++;
            $candidate = self::CODE_PREFIX . str_pad((string) $max, self::CODE_PAD, '0', STR_PAD_LEFT);
        } while (Branch::query()->where('code', $candidate)->exists());

        return $candidate;
    }

    private function normalizeTypeInput(Request $request): void
    {
        $typeMap = [
            'HQ' => 'headquarter',
            'CENTRAL_KITCHEN' => 'central_kitchen',
            'OUTLET' => 'outlet',
        ];

        if ($request->has('type') && isset($typeMap[$request->type])) {
            $request->merge(['type' => $typeMap[$request->type]]);
        }
    }
}
