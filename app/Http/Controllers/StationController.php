<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Station;
use App\Support\BranchAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;

class StationController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $branchIds = BranchAccess::resolveFilterBranchIds($request, 'branch_id');

        $query = Station::with('branch')
            ->when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds));

        if ($request->search) {
            $query->where('name', 'like', "%{$request->search}%");
        }

        $stations = $query->latest()->paginate(10)->withQueryString();
        $branches = Branch::where('is_active', true)
            ->when(!$user->isSuperAdmin(), fn ($q) => $q->whereIn('id', $user->allowedBranchIds()))
            ->select('id', 'name', 'code')
            ->get();

        return Inertia::render('Stations/Index', [
            'stations' => $stations,
            'branches' => $branches,
            'filters' => $request->only(['search']),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => 'required|exists:branches,id',
            'name' => 'required|string|max:100',
            'printer_ip' => 'nullable|string|max:50',
            'is_active' => 'required|boolean',
        ]);

        BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);
        Station::create($validated);

        return redirect()->back()->with('success', 'Station Dapur berhasil ditambahkan.');
    }

    public function update(Request $request, Station $station)
    {
        BranchAccess::assertBranchAllowed($request->user(), (int) $station->branch_id);
        $validated = $request->validate([
            'branch_id' => 'required|exists:branches,id',
            'name' => 'required|string|max:100',
            'printer_ip' => 'nullable|string|max:50',
            'is_active' => 'required|boolean',
        ]);

        BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);
        $station->update($validated);

        return redirect()->back()->with('success', 'Station Dapur berhasil diperbarui.');
    }

    public function destroy(Station $station)
    {
        BranchAccess::assertBranchAllowed(request()->user(), (int) $station->branch_id);
        $station->delete();

        return redirect()->back()->with('success', 'Station Dapur berhasil dihapus.');
    }
}