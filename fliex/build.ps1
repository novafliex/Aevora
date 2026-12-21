param([switch]$SkipUi)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workspace = Split-Path $source -Parent
$backup = Join-Path $workspace 'backup'
New-Item -ItemType Directory -Force -Path $backup | Out-Null
$log = Join-Path $backup 'release.log'
Set-Location $source

if (!(Test-Path (Join-Path $source 'node_modules'))) {
    throw "Missing node_modules in $source. Run 'npm ci' there first."
}
if (!(Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js is required to build the Aevora UI.'
}
try { (Get-Process -Id $PID).PriorityClass = 'BelowNormal' } catch { }

function Invoke-Logged([string]$label, [scriptblock]$action) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $action *>> $log } finally {
        $code = $LASTEXITCODE
        $ErrorActionPreference = $previous
    }
    if ($code -ne 0) {
        Get-Content $log -Tail 50
        throw "$label failed with exit code $code"
    }
}

if ($SkipUi -and (Test-Path (Join-Path $source 'dist/svelte')) -and (Test-Path (Join-Path $source 'dist/react/settings'))) {
    "=== UI build skipped (existing dist) $(Get-Date -Format o) ===" | Add-Content -Encoding utf8 $log
} else {
    "=== UI build $(Get-Date -Format o) ===" | Add-Content -Encoding utf8 $log
    Invoke-Logged 'Frontend build' { & npm.cmd run build:ui -- --production }
    Invoke-Logged 'Custom widget build' { & node build-custom.mjs }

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

$toolchain = Join-Path $workspace 'toolchain/rust-toolchain'
$cargo = $null
if (Test-Path (Join-Path $toolchain 'cargo/bin/cargo.exe')) {
    $env:RUSTUP_HOME = Join-Path $toolchain 'rustup'
    $env:CARGO_HOME = Join-Path $toolchain 'cargo'
    $env:Path = (Join-Path $env:CARGO_HOME 'bin') + ';' + $env:Path
    $cargo = Join-Path $env:CARGO_HOME 'bin/cargo.exe'
} else {
    $cmd = Get-Command cargo.exe -ErrorAction SilentlyContinue
    if ($cmd) { $cargo = $cmd.Source }
}
if (!$cargo) {
    throw 'Rust toolchain not found. Restore D:\Software\Aevora\toolchain\rust-toolchain or expose cargo in PATH.'
}

$env:CARGO_PROFILE_RELEASE_LTO = 'false'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$env:CARGO_PROFILE_RELEASE_DEBUG = '0'
# Run the compiler in the idle priority class so the interactive desktop and
# foreground apps stay responsive while release artifacts are built.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'

"=== Cargo release (seelen-ui, slu, slu-service) $(Get-Date -Format o) ===" | Out-File -Encoding utf8 -Append $log
Invoke-Logged 'Cargo build (Aevora binaries)' { & $cargo build --release --locked -j 2 -p seelen-ui --bins --features custom-protocol,fliex-local }
"=== Cargo release (sluhk taskbar guard) $(Get-Date -Format o) ===" | Out-File -Encoding utf8 -Append $log
Invoke-Logged 'Cargo build (sluhk)' { & $cargo build --release --locked -j 2 -p sluhk }

$outputs = 'seelen-ui.exe', 'slu.exe', 'slu-service.exe', 'sluhk.dll', 'SHA256SUMS', 'SHA256SUMS.sig'
foreach ($file in $outputs) {
    $p = Join-Path $source "target/release/$file"
    if (!(Test-Path $p)) {
        throw "Expected release artifact missing: $p"
    }
}
if (!(Test-Path (Join-Path $source 'target/release/static'))) {
    throw 'Expected embedded static resources are missing in target/release/static'
}
"=== Build finished $(Get-Date -Format o) ===" | Out-File -Encoding utf8 -Append $log
Get-Content $log -Tail 8
exit 0


