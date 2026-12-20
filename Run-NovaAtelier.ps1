<#
.SYNOPSIS
  Nova Atelier E-Commerce — One-Command Windows PowerShell Launcher.
.DESCRIPTION
  Checks prerequisites, ports 3000 & 3001, and starts the Express API (port 3001)
  and Next.js frontend (port 3000) in separate PowerShell windows.
  NEVER runs destructive database operations (no reset, no data-loss push, no overwrite).
.PARAMETER Prod
  Start Next.js in production mode (requires a prior production build).
.PARAMETER NoBrowser
  Do not open the browser automatically after startup.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\Run-NovaAtelier.ps1
#>
param(
    [switch]$Prod,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ApiDir = Join-Path $Root "apps\api"
$EnvExample = Join-Path $Root ".env.example"
$EnvFile = Join-Path $Root ".env"
$DbFile = Join-Path $Root "db\custom.db"

function Test-CommandExists([string]$Name) {
    return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

function Test-PortFree([int]$Port) {
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return ($null -eq $listener)
}

function Wait-HttpOk([string]$Url, [int]$TimeoutSeconds = 30) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 800
        }
    }
    return $false
}

Write-Host "`n=== Nova Atelier Launcher ===" -ForegroundColor Cyan
Write-Host "Project: $Root"

# 1. Verify project structure
if (-not (Test-Path (Join-Path $Root "package.json")) -or
    -not (Test-Path (Join-Path $Root "prisma\schema.prisma")) -or
    -not (Test-Path $ApiDir)) {
    throw "Required project files were not found. Run this script from the Nova Atelier root folder."
}

# 2. Verify runtime prerequisites
if (-not (Test-CommandExists "node")) {
    throw "Node.js 20+ is required. Install from https://nodejs.org/ and reopen PowerShell."
}
$nodeMajor = [int]((& node -p "process.versions.node.split('.')[0]") | Out-String).Trim()
if ($nodeMajor -lt 20) {
    throw "Node.js 20 or newer is required. Detected major version: $nodeMajor"
}
$PkgMgr = if (Test-CommandExists "bun") { "bun" } elseif (Test-CommandExists "npm") { "npm" } else { throw "Neither bun nor npm was found on PATH." }
Write-Host "Runtime: Node.js v$((& node -v).Trim()) | Package manager: $PkgMgr" -ForegroundColor DarkGray

# 3. Check ports 3000 and 3001
foreach ($port in @(3000, 3001)) {
    if (-not (Test-PortFree $port)) {
        throw "Port $port is already in use. Stop the process using port $port (Get-NetTCPConnection -LocalPort $port -State Listen) and retry."
    }
}

# 4. Ensure .env exists (never overwrite)
if (-not (Test-Path $EnvFile)) {
    if (-not (Test-Path $EnvExample)) { throw ".env.example is missing." }
    Copy-Item $EnvExample $EnvFile
    Write-Host "Created .env from .env.example" -ForegroundColor Yellow
}

# 5. Install dependencies only when missing
if (-not (Test-Path (Join-Path $Root "node_modules"))) {
    Write-Host "`nInstalling root dependencies ($PkgMgr)..." -ForegroundColor Yellow
    Push-Location $Root
    try {
        & $PkgMgr install
        if ($LASTEXITCODE -ne 0) { throw "Root dependency install failed." }
    } finally { Pop-Location }
}

if (-not (Test-Path (Join-Path $ApiDir "node_modules"))) {
    Write-Host "`nInstalling API dependencies ($PkgMgr)..." -ForegroundColor Yellow
    Push-Location $ApiDir
    try {
        & $PkgMgr install
        if ($LASTEXITCODE -ne 0) { throw "API dependency install failed." }
    } finally { Pop-Location }
}

# 6. Check Prisma client (non-destructive)
$PrismaClientDir = Join-Path $Root "node_modules\.prisma\client"
if (-not (Test-Path $PrismaClientDir)) {
    Write-Host "`nGenerating Prisma client..." -ForegroundColor Yellow
    Push-Location $Root
    try {
        & npx prisma generate
        if ($LASTEXITCODE -ne 0) { throw "Prisma client generation failed." }
    } finally { Pop-Location }
}

# 7. Warn (never destroy) if SQLite DB is missing
if (-not (Test-Path $DbFile)) {
    Write-Warning "Database file db\custom.db was not found. To initialize without overwriting data, run: npx prisma migrate deploy ; node prisma\seed.js"
}

# 8. Start Express API on port 3001
Write-Host "`nStarting Express API on http://localhost:3001 ..." -ForegroundColor Yellow
$apiTitle = "Nova Atelier API (3001)"
$apiCmd = "`$Host.UI.RawUI.WindowTitle = '$apiTitle'; Set-Location -LiteralPath '$ApiDir'; node src/server.js"
$apiProc = Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $apiCmd) -PassThru

Write-Host "Waiting for API health check..." -ForegroundColor DarkGray
if (-not (Wait-HttpOk "http://127.0.0.1:3001/api/health" 25)) {
    Write-Warning "API did not respond healthy on http://127.0.0.1:3001/api/health within 25s. Check the API PowerShell window for errors."
} else {
    Write-Host "API is healthy (http://127.0.0.1:3001/api/health)" -ForegroundColor Green
}

# 9. Start Next.js frontend on port 3000
Write-Host "`nStarting Next.js frontend on http://localhost:3000 ..." -ForegroundColor Yellow
$webTitle = "Nova Atelier Web (3000)"
if ($Prod) {
    $standalone = Join-Path $Root ".next\standalone\server.js"
    if (Test-Path $standalone) {
        $webCmd = "`$Host.UI.RawUI.WindowTitle = '$webTitle'; Set-Location -LiteralPath '$Root'; `$env:NODE_ENV='production'; `$env:PORT='3000'; node .next/standalone/server.js"
    } else {
        $webCmd = "`$Host.UI.RawUI.WindowTitle = '$webTitle'; Set-Location -LiteralPath '$Root'; `$env:NODE_ENV='production'; npx next start -p 3000"
    }
} else {
    $webCmd = "`$Host.UI.RawUI.WindowTitle = '$webTitle'; Set-Location -LiteralPath '$Root'; npx next dev -p 3000"
}
$webProc = Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $webCmd) -PassThru

Write-Host "Waiting for frontend to become ready..." -ForegroundColor DarkGray
if (-not (Wait-HttpOk "http://127.0.0.1:3000" 45)) {
    Write-Warning "Frontend did not respond on http://127.0.0.1:3000 within 45s. Check the Web PowerShell window for errors."
} else {
    Write-Host "Frontend is ready (http://localhost:3000)" -ForegroundColor Green
}

Write-Host "`n=== Nova Atelier is running ===" -ForegroundColor Green
Write-Host "  Storefront: http://localhost:3000" -ForegroundColor Cyan
Write-Host "  API Health: http://localhost:3001/api/health"
Write-Host "  API PID:    $($apiProc.Id)  |  Web PID: $($webProc.Id)" -ForegroundColor DarkGray
Write-Host "`nDemo accounts:" -ForegroundColor White
Write-Host "  Admin: admin@novaatelier.test / Admin123!"
Write-Host "  Sofia: sofia@novaatelier.test / Demo123!  (streetwear + sporty)"
Write-Host "  Maya:  maya@novaatelier.test  / Demo123!  (minimalist + luxury)"
Write-Host "  Omar:  omar@novaatelier.test  / Demo123!  (menswear streetwear)"
Write-Host "`nTo stop servers:" -ForegroundColor Yellow
Write-Host "  Close the two spawned PowerShell windows, or press Ctrl+C in each."
Write-Host "  Or run: Stop-Process -Id $($apiProc.Id), $($webProc.Id) -Force`n"

if (-not $NoBrowser) {
    Start-Process "http://localhost:3000"
}
