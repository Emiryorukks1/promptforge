# PromptForge CLI (pf) — Windows One-Line Installer
# Usage: irm https://raw.githubusercontent.com/Emiryorukks1/promptforge/main/install.ps1 | iex

$ErrorActionPreference = "Stop"

$Repo = "Emiryorukks1/promptforge"
$InstallDir = Join-Path $env:USERPROFILE ".promptforge\app"
$BinDir = Join-Path $env:USERPROFILE ".promptforge\bin"

Write-Host ""
Write-Host "  PromptForge CLI (pf) Kurulumu Baslatiliyor..." -ForegroundColor Cyan
Write-Host ""

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "  [HATA] Node.js 18+ bulunamadi. Lutfen https://nodejs.org adresinden yukleyin." -ForegroundColor Red
    exit 1
}

$nodeMajor = [int]((node -v).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 18) {
    Write-Host "  [HATA] Node.js 18+ gerekiyor (mevcut: $(node -v))." -ForegroundColor Red
    exit 1
}

# Try fast pre-built GitHub Release bundle first
$installedFromRelease = $false
try {
    $releaseApi = "https://api.github.com/repos/$Repo/releases/latest"
    $release = Invoke-RestMethod -Uri $releaseApi -Headers @{ "User-Agent" = "promptforge-installer" } -ErrorAction Stop
    $asset = $release.assets | Where-Object { $_.name -eq "promptforge-bundle.zip" } | Select-Object -First 1

    if ($asset) {
        Write-Host "  -> GitHub Release indiriliyor ($($release.tag_name))..." -ForegroundColor Gray
        $zipPath = Join-Path $env:TEMP "promptforge-bundle.zip"
        Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -UseBasicParsing

        if (Test-Path $InstallDir) { Remove-Item -Recurse -Force $InstallDir }
        New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
        New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

        Expand-Archive -Path $zipPath -DestinationPath $InstallDir -Force
        Remove-Item -Force $zipPath -ErrorAction SilentlyContinue

        $cmdShim = "@echo off`r`nnode `"$InstallDir\dist\cli.js`" %*`r`n"
        Set-Content -Path (Join-Path $BinDir "pf.cmd") -Value $cmdShim -Encoding ASCII
        Set-Content -Path (Join-Path $BinDir "promptforge.cmd") -Value $cmdShim -Encoding ASCII

        # Add ~/.promptforge/bin to User PATH if missing
        $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
        if ($userPath -notlike "*$BinDir*") {
            $newPath = if ($userPath) { "$userPath;$BinDir" } else { $BinDir }
            [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
            $env:Path = "$env:Path;$BinDir"
        }

        $installedFromRelease = $true
    }
} catch {
    # Fallback cleanly to direct npm GitHub install
}

if (-not $installedFromRelease) {
    Write-Host "  -> Dogrudan GitHub reposundan npm ile kuruluyor (github:$Repo)..." -ForegroundColor Gray
    npm install -g "github:$Repo"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  [HATA] Kurulum basarisiz oldu." -ForegroundColor Red
        exit 1
    }
}

Write-Host ""
Write-Host "  [OK] PromptForge basariyla kuruldu!" -ForegroundColor Green
Write-Host "  Yeni bir terminal acip asagidaki komutlari deneyebilirsiniz:" -ForegroundColor White
Write-Host "    pf --demo          # Hemen demo modunda calistir" -ForegroundColor Cyan
Write-Host "    pf config          # Ucretsiz Gemini API anahtari veya Ollama ayarla" -ForegroundColor Cyan
Write-Host "    pf verify prisma   # Paket dogrulama testi" -ForegroundColor Cyan
Write-Host ""
