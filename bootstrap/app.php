<?php

use App\Http\Middleware\EnsureKdsAccess;
use App\Http\Middleware\EnsureModuleAccess;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\NoIndexHeader;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();

        $middleware->alias([
            'role' => EnsureRole::class,
            'module' => EnsureModuleAccess::class,
            'kds' => EnsureKdsAccess::class,
            'noindex' => NoIndexHeader::class,
        ]);

        // Saat testing lokal boleh pakai 'api/*' sementara jika axios belum kirim XSRF token.
        // Untuk produksi, batasi hanya ke endpoint webhook eksternal seperti Midtrans.
        $middleware->validateCsrfTokens(except: [
            'api/payments/midtrans/webhook',
        ]);

        $middleware->web(append: [
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();