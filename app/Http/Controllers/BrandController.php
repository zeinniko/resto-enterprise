<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class BrandController extends Controller
{
    private const CODE_PREFIX = 'BR-';
    private const CODE_PAD = 3;

    public function index(Request $request)
    {
        $brands = Brand::when($request->search, function ($q) use ($request) {
            $q->where('name', 'like', "%{$request->search}%")
              ->orWhere('code', 'like', "%{$request->search}%");
        })->latest()->paginate(10)->withQueryString();

        return Inertia::render('Brands/Index', [
            'brands' => $brands,
            'filters' => $request->only(['search']),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'logo_path' => 'nullable|string|max:255',
            'is_active' => 'required|boolean',
        ]);

        unset($validated['code']);

        DB::transaction(function () use ($validated) {
            $validated['code'] = $this->generateNextCode();
            Brand::create($validated);
        });

        return redirect()->back()->with('success', 'Brand baru berhasil ditambahkan.');
    }

    public function update(Request $request, Brand $brand)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'logo_path' => 'nullable|string|max:255',
            'is_active' => 'required|boolean',
        ]);

        unset($validated['code']);

        $brand->update($validated);

        return redirect()->back()->with('success', 'Data brand berhasil diperbarui.');
    }

    public function destroy(Brand $brand)
    {
        $brand->delete();
        return redirect()->back()->with('success', 'Brand berhasil dihapus.');
    }

    private function generateNextCode(): string
    {
        $codes = Brand::query()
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
        } while (Brand::query()->where('code', $candidate)->exists());

        return $candidate;
    }
}
