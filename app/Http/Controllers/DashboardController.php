<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Order;
use App\Models\PurchaseOrder;
use App\Models\Shift;
use App\Support\BranchAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;

class DashboardController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $branchIds = BranchAccess::resolveFilterBranchIds($request, 'branch_id');

        $totalSales = Order::when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds))
            ->where('status', 'PAID')
            ->sum('grand_total');

        $totalOrders = Order::when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds))->count();

        $pendingPOs = PurchaseOrder::when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds))
            ->whereIn('status', ['DRAFT', 'SUBMITTED'])
            ->count();

        $activeShifts = Shift::when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds))
            ->where('status', 'OPEN')
            ->count();

        $recentOrders = Order::with(['branch', 'salesMode'])
            ->when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds))
            ->latest()
            ->take(5)
            ->get();

        $branches = Branch::where('is_active', true)
            ->when(!$user->isSuperAdmin(), fn ($q) => $q->whereIn('id', $user->allowedBranchIds()))
            ->select('id', 'name', 'code')
            ->get();

        return Inertia::render('Dashboard', [
            'metrics' => [
                'totalSales' => $totalSales,
                'totalOrders' => $totalOrders,
                'pendingPOs' => $pendingPOs,
                'activeShifts' => $activeShifts,
            ],
            'recentOrders' => $recentOrders,
            'branches' => $branches,
            'filters' => [
                'branch_id' => $branchIds !== null && count($branchIds) === 1 ? (string) $branchIds[0] : null,
            ],
        ]);
    }
}
