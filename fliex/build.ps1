$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
# Requires a populated upstream dist and the original local runtime.
$w=Split-Path (Get-Location).Path
node build-custom.mjs
if ($LASTEXITCODE) {throw "Frontend failed"}
foreach ($name in 'weg','media-popup','context-menu','fancy-toolbar'){
 Copy-Item "dist-custom/$name/index.*" "dist/svelte/$name/" -Force
 foreach($l in 'zh-CN','en'){
  $f="src/ui/svelte/$name/i18n/translations/$l.yml"
  if(Test-Path $f){Copy-Item $f "dist/svelte/$name/translations/$l.yml" -Force}
 }
}
foreach($l in 'zh-CN','en'){Copy-Item "src/ui/react/settings/i18n/translations/$l.yml" "dist/react/settings/translations/$l.yml" -Force}
New-Item -ItemType Directory -Force target/release | Out-Null
foreach($f in 'slu.exe','slu-service.exe','sluhk.dll'){Copy-Item "D:/Software/Seelen UI-FLIEX/$f" target/release/ -Force}
$ErrorActionPreference='Continue'
$env:RUSTUP_HOME="$w\rust-toolchain\rustup"
$env:CARGO_HOME="$w\rust-toolchain\cargo"
$env:Path="$env:CARGO_HOME\bin;$env:Path"
$env:CARGO_PROFILE_RELEASE_LTO='false'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS='16'
$env:CARGO_PROFILE_RELEASE_DEBUG='0'
cargo build --release --locked -j 8 -p seelen-ui --bin seelen-ui --features custom-protocol,fliex-local *> "$w/release.log"
exit $LASTEXITCODE
