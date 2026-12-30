<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Floor;
use App\Models\Table;
use App\Support\BranchAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

class FloorTableController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $branchIds = BranchAccess::resolveFilterBranchIds($request, 'branch_id');

        // Auto-isi barcode_code untuk meja lama yang masih kosong
        Table::whereNull('barcode_code')->each(function (Table $t) {
            $t->update(['barcode_code' => 'TBL-' . strtoupper(Str::random(6))]);
        });

        $query = Floor::with(['branch', 'tables'])
            ->when($branchIds !== null, fn ($q) => $q->whereIn('branch_id', $branchIds));

        $floors = $query->orderBy('id')->get();
        $branches = Branch::where('is_active', true)
            ->when(!$user->isSuperAdmin(), fn ($q) => $q->whereIn('id', $user->allowedBranchIds()))
            ->select('id', 'name', 'code')
            ->get();

        return Inertia::render('FloorsTables/Index', [
            'floors' => $floors,
            'branches' => $branches,
            'filters' => $request->only(['branch_id']),
        ]);
    }

    public function storeFloor(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => 'required|exists:branches,id',
            'name' => 'required|string|max:255',
            'layout_image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:5120',
        ]);
        BranchAccess::assertBranchAllowed($request->user(), (int) $validated['branch_id']);

        $imagePath = null;
        if ($request->hasFile('layout_image')) {
            $imagePath = $request->file('layout_image')->store('floor-layouts', 'public');
        }

        Floor::create([
            'branch_id' => $validated['branch_id'],
            'name' => $validated['name'],
            'layout_image' => $imagePath,
        ]);

        return redirect()->back()->with('success', 'Lantai/Denah area berhasil ditambahkan.');
    }

    public function updateFloorLayout(Request $request, Floor $floor)
    {
        BranchAccess::assertBranchAllowed($request->user(), (int) $floor->branch_id);
        $request->validate([
            'layout_image' => 'required|image|mimes:jpg,jpeg,png,webp|max:5120',
        ]);

        if ($floor->layout_image && Storage::disk('public')->exists($floor->layout_image)) {
            Storage::disk('public')->delete($floor->layout_image);
        }

        $path = $request->file('layout_image')->store('floor-layouts', 'public');
        $floor->update(['layout_image' => $path]);

        return redirect()->back()->with('success', 'Foto template denah lantai berhasil diperbarui.');
    }

    public function removeFloorLayout(Floor $floor)
    {
        BranchAccess::assertBranchAllowed(request()->user(), (int) $floor->branch_id);
        if ($floor->layout_image && Storage::disk('public')->exists($floor->layout_image)) {
            Storage::disk('public')->delete($floor->layout_image);
        }

        $floor->update(['layout_image' => null]);

        return redirect()->back()->with('success', 'Foto template denah berhasil dihapus.');
    }

    public function storeTable(Request $request)
    {
        $validated = $request->validate([
            'floor_id' => 'required|exists:floors,id',
            'number' => [
                'required',
                'string',
                'max:20',
                Rule::unique('tables')->where(fn ($q) => $q->where('floor_id', $request->floor_id)),
            ],
            'barcode_code' => 'nullable|string|max:64|unique:tables,barcode_code',
            'capacity' => 'required|integer|min:1',
        ], [
            'number.unique' => 'Nomor meja ini sudah terdaftar pada lantai/area yang dipilih.',
            'barcode_code.unique' => 'Kode barcode meja ini sudah digunakan.',
        ]);

        // Hitung posisi default otomatis agar meja baru langsung muncul rapi di denah
        $existingCount = Table::where('floor_id', $validated['floor_id'])->count();
        $col = $existingCount % 5;
        $row = intdiv($existingCount, 5);
        $defaultX = min(90, 15 + ($col * 17));
        $defaultY = min(88, 20 + ($row * 18));

        Table::create([
            'floor_id' => $validated['floor_id'],
            'number' => $validated['number'],
            'barcode_code' => !empty($validated['barcode_code'])
                ? strtoupper(trim($validated['barcode_code']))
                : 'TBL-' . strtoupper(Str::random(6)),
            'capacity' => $validated['capacity'],
            'status' => 'AVAILABLE',
            'pos_x' => $defaultX,
            'pos_y' => $defaultY,
            'shape' => 'ROUNDED',
        ]);

        return redirect()->back()->with('success', 'Meja & Barcode berhasil ditambahkan.');
    }

    public function updateTableStatus(Request $request, Table $table)
    {
        $validated = $request->validate([
            'status' => 'required|in:AVAILABLE,OCCUPIED,RESERVED,CLEANING',
        ]);

        $table->update(['status' => $validated['status']]);

        return redirect()->back()->with('success', 'Status meja berhasil diperbarui.');
    }

    public function syncTablePositions(Request $request, Floor $floor)
    {
        $validated = $request->validate([
            'positions' => 'required|array',
            'positions.*.id' => 'required|integer|exists:tables,id',
            'positions.*.pos_x' => 'nullable|numeric|min:0|max:100',
            'positions.*.pos_y' => 'nullable|numeric|min:0|max:100',
            'positions.*.shape' => 'nullable|in:ROUNDED,CIRCLE,RECTANGLE',
        ]);

        foreach ($validated['positions'] as $item) {
            Table::where('id', $item['id'])
                ->where('floor_id', $floor->id)
                ->update([
                    'pos_x' => $item['pos_x'],
                    'pos_y' => $item['pos_y'],
                    'shape' => $item['shape'] ?? 'ROUNDED',
                ]);
        }

        return redirect()->back()->with('success', "Tata letak semua meja pada {$floor->name} berhasil disimpan.");
    }

    public function regenerateBarcode(Table $table)
    {
        $table->update([
            'barcode_code' => 'TBL-' . strtoupper(Str::random(6)),
        ]);

        return redirect()->back()->with('success', "Barcode baru untuk Meja {$table->number} berhasil dibuat.");
    }

    public function destroyFloor(Floor $floor)
    {
        if ($floor->layout_image && Storage::disk('public')->exists($floor->layout_image)) {
            Storage::disk('public')->delete($floor->layout_image);
        }
        $floor->tables()->delete();
        $floor->delete();

        return redirect()->back()->with('success', 'Area lantai dan meja di dalamnya berhasil dihapus.');
    }

    public function destroyTable(Table $table)
    {
        $table->delete();

        return redirect()->back()->with('success', 'Meja berhasil dihapus.');
    }
}