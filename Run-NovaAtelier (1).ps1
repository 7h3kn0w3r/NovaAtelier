# Nova Atelier - one-click Windows launcher (SQLite demo mode)
# Save this file in the extracted ECommerce_Final_Updated_Project folder.
# Run from PowerShell:  powershell -ExecutionPolicy Bypass -File .\Run-NovaAtelier.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ApiDir = Join-Path $Root "apps\api"
$EnvExample = Join-Path $Root ".env.example"
$EnvFile = Join-Path $Root ".env"

function Require-Command([string]$Name, [string]$InstallHint) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "$Name was not found. $InstallHint"
    }
}

function Test-PortFree([int]$Port) {
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return ($null -eq $listener)
}

Write-Host "`n=== Nova Atelier launcher ===" -ForegroundColor Cyan
Write-Host "Project: $Root"

if (-not (Test-Path (Join-Path $Root "package.json")) -or
    -not (Test-Path (Join-Path $Root "prisma\schema.prisma")) -or
    -not (Test-Path $ApiDir)) {
    throw "The script must be placed in the extracted ECommerce_Final_Updated_Project root folder."
}

Require-Command "bun" "Install Bun from https://bun.sh/ and reopen PowerShell."
Require-Command "node" "Install Node.js 20 or newer from https://nodejs.org/."

$nodeMajor = [int]((& node -p "process.versions.node.split('.')[0]") | Out-String).Trim()
if ($nodeMajor -lt 20) {
    throw "This API package requires Node.js 20 or newer. Detected major version: $nodeMajor"
}

foreach ($port in @(3000, 3001)) {
    if (-not (Test-PortFree $port)) {
        throw "Port $port is already in use. Stop the process using it, then run this script again."
    }
}

if (-not (Test-Path $EnvFile)) {
    if (-not (Test-Path $EnvExample)) { throw ".env.example is missing." }
    Copy-Item $EnvExample $EnvFile
    Write-Host "Created .env from .env.example"
}

Write-Host "`n[1/5] Installing root dependencies..." -ForegroundColor Yellow
Push-Location $Root
try {
    & bun install
    if ($LASTEXITCODE -ne 0) { throw "Root bun install failed." }

    Write-Host "`n[2/5] Installing API dependencies..." -ForegroundColor Yellow
    Push-Location $ApiDir
    try {
        & bun install
        if ($LASTEXITCODE -ne 0) { throw "API bun install failed." }
    }
    finally { Pop-Location }

    Write-Host "`n[3/5] Generating Prisma client and creating SQLite schema..." -ForegroundColor Yellow
    & bun run db:generate
    if ($LASTEXITCODE -ne 0) { throw "Prisma generate failed." }

    & bun run db:push
    if ($LASTEXITCODE -ne 0) { throw "Prisma db push failed." }

    Write-Host "`n[4/5] Seeding demo data..." -ForegroundColor Yellow
    & bun run db:seed
    if ($LASTEXITCODE -ne 0) { throw "Database seeding failed." }
}
finally { Pop-Location }

Write-Host "`n[5/5] Starting API and web app..." -ForegroundColor Yellow

$apiCommand = "Set-Location -LiteralPath '$ApiDir'; node src/server.js"
Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $apiCommand)

Start-Sleep -Seconds 2

$webCommand = "Set-Location -LiteralPath '$Root'; bunx next dev -p 3000"
Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $webCommand)

Start-Sleep -Seconds 2

$caddy = Get-Command "caddy" -ErrorAction SilentlyContinue
if ($caddy) {
    $caddyCommand = "Set-Location -LiteralPath '$Root'; caddy run --config Caddyfile"
    Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $caddyCommand)
    Start-Sleep -Seconds 3
    $url = "http://localhost:81"
    Write-Host "`nCaddy gateway started on port 81." -ForegroundColor Green
}
else {
    $url = "http://localhost:3000"
    Write-Warning "Caddy was not found. The web server will start, but browser-side /api requests need the included Caddy gateway on port 81. Install Caddy, then run: caddy run --config Caddyfile"
}

Write-Host "`nNova Atelier is starting." -ForegroundColor Green
Write-Host "Open: $url" -ForegroundColor Cyan
Write-Host "API:  http://localhost:3001"
Write-Host "`nDemo accounts:"
Write-Host "  Admin: admin@novaatelier.test / Admin123!"
Write-Host "  Sofia: sofia@novaatelier.test / Demo123!"
Write-Host "  Maya:  maya@novaatelier.test / Demo123!"
Write-Host "  Omar:  omar@novaatelier.test / Demo123!"

Start-Process $url
