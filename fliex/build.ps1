param([switch]$SkipUi, [switch]$LowPriority, [switch]$Bundle, [switch]$InternalTest)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $source

if (!(Test-Path (Join-Path $source 'node_modules'))) {
    throw "Missing node_modules in $source. Run 'npm ci' there first."
}
if (!(Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js is required to build the Aevora UI.'
}

$logDir = Join-Path $source 'target'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'aevora-build.log'
if ($LowPriority) {
    try { (Get-Process -Id $PID).PriorityClass = 'BelowNormal' } catch { }
}

function Invoke-Logged([string]$label, [string]$commandLine) {
    # Run through cmd with file redirection. Piping native build output through a
    # PowerShell pipeline throttled rustc drastically on Windows PowerShell 5.1.
    $quotedLog = '"' + $log + '"'
    cmd.exe /d /s /c "$commandLine >> $quotedLog 2>&1"
    $code = $LASTEXITCODE
    if ($code -ne 0) {
        Get-Content $log -Tail 50
        throw "$label failed with exit code $code"
    }
}

# Prefer an explicit local/workspace toolchain when present, otherwise use cargo from PATH.
# Resolve this before any npm build step (the widget SDK runs `cargo test`).
$cargo = $null
$toolchainCandidates = @()
if ($env:AEVORA_RUST_TOOLCHAIN) {
    $toolchainCandidates += $env:AEVORA_RUST_TOOLCHAIN
}
$toolchainCandidates += (Join-Path (Split-Path $source -Parent) 'toolchain/rust-toolchain')

foreach ($toolchain in $toolchainCandidates) {
    $candidate = Join-Path $toolchain 'cargo/bin/cargo.exe'
    if (Test-Path $candidate) {
        $env:RUSTUP_HOME = Join-Path $toolchain 'rustup'
        $env:CARGO_HOME = Join-Path $toolchain 'cargo'
        $env:Path = (Join-Path $env:CARGO_HOME 'bin') + ';' + $env:Path
        $cargo = $candidate
        break
    }
}
if (!$cargo) {
    $cmd = Get-Command cargo.exe -ErrorAction SilentlyContinue
    if ($cmd) { $cargo = $cmd.Source }
}
if (!$cargo) {
    throw 'Rust toolchain not found. Install Rust nightly-2026-05-22 (see rust-toolchain.toml) and ensure cargo is on PATH, or set AEVORA_RUST_TOOLCHAIN to a rustup toolchain directory.'
}

if ($Bundle -and $SkipUi) { throw 'Packaging requires a fresh UI build.' }
if ($Bundle) {
    Invoke-Logged 'Widget SDK' 'npm.cmd run build:lib'
    foreach ($name in 'notes','todo','calendar','performance','focus','workspace') {
        Invoke-Logged "Widget $name" "node fliex/desktop-widget-source/$name/build.mjs"
    }
}

if ($SkipUi -and (Test-Path (Join-Path $source 'dist/svelte')) -and (Test-Path (Join-Path $source 'dist/react/settings'))) {
    "=== UI build skipped (existing dist) $(Get-Date -Format o) ===" | Add-Content -Encoding utf8 $log
} else {
    "=== UI build $(Get-Date -Format o) ===" | Add-Content -Encoding utf8 $log
    Invoke-Logged 'Frontend build' 'npm.cmd run build:ui -- --production'
    Invoke-Logged 'Custom widget build' 'node build-custom.mjs'

    # Keep the custom widget bundles and every translation catalogue in sync with source.
    foreach ($name in 'weg', 'media-popup', 'context-menu', 'fancy-toolbar') {
        Copy-Item "dist-custom/$name/index.*" "dist/svelte/$name/" -Force
        foreach ($l in 'zh-CN', 'en') {
            $f = "src/ui/svelte/$name/i18n/translations/$l.yml"
            if (Test-Path $f) {
                $dest = "dist/svelte/$name/translations"
                New-Item -ItemType Directory -Force -Path $dest | Out-Null
                Copy-Item $f (Join-Path $dest "$l.yml") -Force
            }
        }
    }
    $settingsTrans = Join-Path $source 'src/ui/react/settings/i18n/translations'
    $settingsDest = Join-Path $source 'dist/react/settings/translations'
    if (Test-Path $settingsTrans) {
        New-Item -ItemType Directory -Force -Path $settingsDest | Out-Null
        Copy-Item (Join-Path $settingsTrans '*.yml') $settingsDest -Force
    }
}

$env:CARGO_PROFILE_RELEASE_LTO = 'false'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$env:CARGO_PROFILE_RELEASE_DEBUG = '0'
# The build runs at normal priority by default. Pass -LowPriority to lower it
# when you need the interactive desktop to stay responsive during a long compile.

"=== Cargo release (aevora, aevora-cli, aevora-service) $(Get-Date -Format o) ===" | Out-File -Encoding utf8 -Append $log
Invoke-Logged 'Cargo build (Aevora binaries)' ('"' + $cargo + '" build --release --locked -j 2 -p seelen-ui --bins --features custom-protocol,fliex-local')
"=== Cargo release (sluhk taskbar guard) $(Get-Date -Format o) ===" | Out-File -Encoding utf8 -Append $log
Invoke-Logged 'Cargo build (sluhk)' ('"' + $cargo + '" build --release --locked -j 2 -p sluhk')

$outputs = 'aevora.exe', 'aevora-cli.exe', 'aevora-service.exe', 'aevora_hook.dll', 'SHA256SUMS', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md'
foreach ($file in $outputs) {
    $p = Join-Path $source "target/release/$file"
    if (!(Test-Path $p)) {
        throw "Expected release artifact missing: $p"
    }
}
if (!(Test-Path (Join-Path $source 'target/release/static'))) {
    throw 'Expected embedded static resources are missing in target/release/static'
}
if ($Bundle) {
    $mode = if ($InternalTest) { '' } else { '--strict' }
    Invoke-Logged 'Dependency notices' "node scripts/license-bundle.mjs $mode"
    Invoke-Logged 'Resource verification' 'node scripts/verify-release.mjs'
    Invoke-Logged 'Unsigned NSIS bundle' 'node_modules\.bin\tauri.cmd bundle --bundles nsis --features custom-protocol,fliex-local --no-sign --no-binary-patching --ci'
}
"=== Build finished $(Get-Date -Format o) ===" | Out-File -Encoding utf8 -Append $log
Get-Content $log -Tail 8
exit 0
