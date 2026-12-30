<?php

namespace App\Http\Controllers;

use App\Models\Supplier;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class SupplierController extends Controller
{
    private const CODE_PREFIX = 'SUP-';
    private const CODE_PAD = 3;

    public function index(Request $request)
    {
        $query = Supplier::query();

        if ($request->search) {
            $query->where(function ($q) use ($request) {
                $q->where('name', 'like', "%{$request->search}%")
                  ->orWhere('code', 'like', "%{$request->search}%")
                  ->orWhere('contact_person', 'like', "%{$request->search}%");
            });
        }

        $suppliers = $query->latest()->paginate(10)->withQueryString();

        return Inertia::render('Suppliers/Index', [
            'suppliers' => $suppliers,
            'filters' => $request->only(['search']),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'contact_person' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'email' => 'nullable|email|max:255',
            'address' => 'nullable|string',
            'lead_time_days' => 'required|integer|min:0',
        ]);

        unset($validated['code']);

        DB::transaction(function () use ($validated) {
            $validated['code'] = $this->generateNextCode();
            Supplier::create($validated);
        });

        return redirect()->back()->with('success', 'Supplier berhasil ditambahkan.');
    }

    public function update(Request $request, Supplier $supplier)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'contact_person' => 'nullable|string|max:255',
            'phone' => 'nullable|string|max:20',
            'email' => 'nullable|email|max:255',
            'address' => 'nullable|string',
            'lead_time_days' => 'required|integer|min:0',
        ]);

        unset($validated['code']);

        $supplier->update($validated);

        return redirect()->back()->with('success', 'Supplier berhasil diperbarui.');
    }

    public function destroy(Supplier $supplier)
    {
        if ($supplier->purchaseOrders()->exists()) {
            return redirect()->back()->withErrors([
                'message' => 'Supplier tidak dapat dihapus karena memiliki riwayat Purchase Order.'
            ]);
        }

        $supplier->delete();

        return redirect()->back()->with('success', 'Supplier berhasil dihapus.');
    }

    private function generateNextCode(): string
    {
        $codes = Supplier::query()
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
        } while (Supplier::query()->where('code', $candidate)->exists());

        return $candidate;
    }
}
