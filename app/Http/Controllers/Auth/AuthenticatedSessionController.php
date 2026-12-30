<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class AuthenticatedSessionController extends Controller
{
    public function create(): Response
    {
        return Inertia::render('Auth/Login', [
            'canResetPassword' => Route::has('password.request'),
            'status' => session('status'),
        ]);
    }

    public function store(LoginRequest $request): RedirectResponse
    {
        $request->authenticate();

        $request->session()->regenerate();

        $user = $request->user();

        if (!$user || !$user->canAccessWebBackoffice()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            throw ValidationException::withMessages([
                'email' => 'Akun Kasir dan Waiter tidak memiliki akses ke panel web backoffice.',
            ]);
        }

        $request->session()->forget('url.intended');

        return redirect()->route($user->defaultBackofficeRoute());
    }

    /**
     * Handle quick PIN login for POS Cashiers
     */
    public function pinLogin(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'login' => 'required|string',
            'pin'   => 'required|string|min:4|max:6',
        ]);

        $user = User::where('is_active', true)
            ->where(function ($q) use ($validated) {
                $q->where('username', $validated['login'])
                  ->orWhere('email', $validated['login']);
            })
            ->first();

        if (!$user || !$user->pin || !Hash::check($validated['pin'], $user->pin)) {
            throw ValidationException::withMessages([
                'login' => 'Username/Email atau PIN POS tidak valid.',
            ]);
        }

        Auth::login($user, true);
        $request->session()->regenerate();
        $request->session()->forget('url.intended');

        return redirect()->route('platforms.pos-app');
    }

    public function destroy(Request $request): RedirectResponse
    {
        Auth::guard('web')->logout();

        $request->session()->invalidate();

        $request->session()->regenerateToken();

        return redirect('/');
    }
}