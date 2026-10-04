# Starts the backend in a new window and the app in this one.
#   -Mode test  backend in dev mode, dev app bundle (default)
#   -Mode prod  backend requires real logins, production app bundle
param(
    [ValidateSet("test", "prod")]
    [string]$Mode = "test"
)

$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"

if ($Mode -eq "prod") {
    $backendCommand = "Set-Location '$backend'; `$env:REQUIRE_LOGIN = 'true'; go run ./src"
} else {
    $backendCommand = "Set-Location '$backend'; go run ./src"
}

Write-Host "Starting backend and frontend in $Mode mode..."

Start-Process powershell.exe -ArgumentList @(
    "-NoExit",
    "-Command",
    $backendCommand
)

Set-Location $frontend
if ($Mode -eq "prod") {
    npx expo start --no-dev --minify
} else {
    npx expo start
}
