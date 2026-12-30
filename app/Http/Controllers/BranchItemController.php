<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\BranchItem;
use App\Models\Item;
use App\Support\BranchAccess;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

class BranchItemController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $branchIds = BranchAccess::resolveFilterBranchIds($request, 'branch_id');

        $query = BranchItem::with(['branch', 'item.primaryUnit'])
            ->when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds));

        if ($request->search) {
            $search = $request->search;
            $query->whereHas('item', function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('sku', 'like', "%{$search}%");
            });
        }

        $branchItems = $query->latest()->paginate(10)->withQueryString();

        $branches = Branch::where('is_active', true)
            ->when(!$user->isSuperAdmin(), fn ($q) => $q->whereIn('id', $user->allowedBranchIds()))
            ->select('id', 'name', 'code')
            ->get();

        return Inertia::render('BranchItems/Index', [
            'branchItems' => $branchItems,
            'branches' => $branches,
            'items' => Item::where('is_active', true)->select('id', 'name', 'sku')->get(),
            'filters' => [
                'search' => $request->search,
                'branch_id' => $branchIds !== null && count($branchIds) === 1 ? (string) $branchIds[0] : null,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => 'required|exists:branches,id',
            'item_id' => [
                'required',
                'exists:items,id',
                Rule::unique('branch_items')->where(fn ($query) => $query->where('branch_id', $request->branch_id)),
            ],
            'min_stock' => 'required|numeric|min:0',
            'reorder_point' => 'required|numeric|min:0',
            'purchase_price' => 'required|numeric|min:0',
            'is_active' => 'required|boolean',
        ], [
            'item_id.unique' => 'SKU Item ini sudah dialokasikan pada cabang yang dipilih.',
        ]);

        BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);
        BranchItem::create($validated);

        return redirect()->back()->with('success', 'Setting item cabang berhasil disimpan.');
    }

    public function update(Request $request, BranchItem $branchItem)
    {
        BranchAccess::assertBranchAllowed($request->user(), (int) $branchItem->branch_id);

        $validated = $request->validate([
            'branch_id' => 'required|exists:branches,id',
            'item_id' => [
                'required',
                'exists:items,id',
                Rule::unique('branch_items')
                    ->where(fn ($query) => $query->where('branch_id', $request->branch_id))
                    ->ignore($branchItem->id),
            ],
            'min_stock' => 'required|numeric|min:0',
            'reorder_point' => 'required|numeric|min:0',
            'purchase_price' => 'required|numeric|min:0',
            'is_active' => 'required|boolean',
        ], [
            'item_id.unique' => 'SKU Item ini sudah dialokasikan pada cabang yang dipilih.',
        ]);

        BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);
        $branchItem->update($validated);

        return redirect()->back()->with('success', 'Setting item cabang berhasil diperbarui.');
    }

    public function destroy(Request $request, BranchItem $branchItem)
    {
        BranchAccess::assertBranchAllowed($request->user(), (int) $branchItem->branch_id);
        $branchItem->delete();

        return redirect()->back()->with('success', 'Setting item cabang berhasil dihapus.');
    }
}
