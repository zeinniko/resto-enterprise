<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\WorkShift;
use App\Support\BranchAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;

class WorkShiftController extends Controller
{
    public function index(Request $request)
    {
        $filterBranchIds = BranchAccess::resolveFilterBranchIds($request, 'branch_id');
        $allowedBranchIds = BranchAccess::allowedBranchIds($request->user());

        $shifts = WorkShift::with('branch')
            ->when($filterBranchIds !== null, function ($q) use ($filterBranchIds) {
                $q->where(function ($sub) use ($filterBranchIds) {
                    $sub->whereIn('branch_id', $filterBranchIds)
                        ->orWhereNull('branch_id');
                });
            })
            ->when($request->search, function ($q) use ($request) {
                $q->where('name', 'like', "%{$request->search}%");
            })
            ->latest()
            ->paginate(10)
            ->withQueryString();

        $branches = Branch::where('is_active', true)
            ->when($allowedBranchIds !== null, fn ($q) => $q->whereIn('id', $allowedBranchIds))
            ->select('id', 'name', 'code')
            ->orderBy('name', 'asc')
            ->get();

        return Inertia::render('WorkShifts/Index', [
            'shifts' => $shifts,
            'branches' => $branches,
            'filters' => $request->only(['search']),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => 'nullable|exists:branches,id',
            'name' => 'required|string|max:100',
            'start_time' => 'required',
            'end_time' => 'required',
            'is_overnight' => 'nullable|boolean',
        ]);

        if (!empty($validated['branch_id'])) {
            BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);
        }

        // Otomatisasi deteksi shift malam lintas hari (contoh: 22:00 s/d 06:00)
        if (!isset($validated['is_overnight'])) {
            $validated['is_overnight'] = $validated['end_time'] <= $validated['start_time'];
        }

        WorkShift::create($validated);

        return redirect()->back()->with('success', 'Master jam shift kerja berhasil dibuat.');
    }

    public function update(Request $request, WorkShift $workShift)
    {
        if ($workShift->branch_id !== null) {
            BranchAccess::assertBranchAllowed($request->user(), (int) $workShift->branch_id);
        }

        $validated = $request->validate([
            'branch_id' => 'nullable|exists:branches,id',
            'name' => 'required|string|max:100',
            'start_time' => 'required',
            'end_time' => 'required',
            'is_overnight' => 'nullable|boolean',
        ]);

        if (!isset($validated['is_overnight'])) {
            $validated['is_overnight'] = $validated['end_time'] <= $validated['start_time'];
        }

        if (!empty($validated['branch_id'])) {
            BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);
        }

        $workShift->update($validated);

        return redirect()->back()->with('success', 'Master jam shift kerja berhasil diperbarui.');
    }

    public function destroy(WorkShift $workShift)
    {
        if ($workShift->branch_id !== null) {
            BranchAccess::assertBranchAllowed(request()->user(), (int) $workShift->branch_id);
        }

        $workShift->delete();

        return redirect()->back()->with('success', 'Shift kerja berhasil dihapus.');
    }
}