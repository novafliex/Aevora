; Aevora installer (independently maintained derivative of Seelen UI),
; forked from the Tauri NSIS template:
; https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi
; Last synced with upstream commit: bca4ca58da02f182ef00ef1165e40e400a3cd8dd (2026-09-15)
; Aevora-specific changes: install dir under ${MANUFACTURER}, dark colors, finish page (upstream attribution +
; start aevora-service instead of the app). On each tauri-bundler update, diff the upstream file from the
; commit above to `dev` and port the changes here.
Unicode true
ManifestDPIAware true
; Add in `dpiAwareness` `PerMonitorV2` to manifest for Windows 10 1607+ (note this should not affect lower versions since they should be able to ignore this and pick up `dpiAware` `true` set by `ManifestDPIAware true`)
; Currently undocumented on NSIS's website but is in the Docs folder of source tree, see
; https://github.com/kichik/nsis/blob/5fc0b87b819a9eec006df4967d08e522ddd651c9/Docs/src/attributes.but#L286-L300
; https://github.com/tauri-apps/tauri/pull/10106
ManifestDPIAwareness PerMonitorV2

!if "{{compression}}" == "none"
  SetCompress off
!else
  ; Set the compression algorithm. We default to LZMA.
  SetCompressor /SOLID "{{compression}}"
!endif

; Keep above !include to stay ahead of any plugin command
; see https://github.com/tauri-apps/tauri/pull/15422#discussion_r3289239624
{{#if signed_plugins_path}}
!addplugindir "{{signed_plugins_path}}"
{{/if}}

!include MUI2.nsh
!include FileFunc.nsh
!include x64.nsh
!include WordFunc.nsh
!include "utils.nsh"
!include "FileAssociation.nsh"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!include "Win\RestartManager.nsh"
!include "StrFunc.nsh"
${StrCase}
${StrLoc}

{{#if installer_hooks}}
!include "{{installer_hooks}}"
{{/if}}

!define WEBVIEW2APPGUID "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

!define MANUFACTURER "{{manufacturer}}"
!define PRODUCTNAME "Aevora Desktop"
!define VERSION "{{version}}"
!define VERSIONWITHBUILD "{{version_with_build}}"
!define HOMEPAGE "{{homepage}}"
!define INSTALLMODE "{{install_mode}}"
!define LICENSE "{{license}}"
!define INSTALLERICON "{{installer_icon}}"
!define SIDEBARIMAGE "{{sidebar_image}}"
!define HEADERIMAGE "{{header_image}}"
!define UNINSTALLERICON "{{uninstaller_icon}}"
!define UNINSTALLERHEADERIMAGE "{{uninstaller_header_image}}"
!define MAINBINARYNAME "{{main_binary_name}}"
!define MAINBINARYSRCPATH "{{main_binary_path}}"
!define BUNDLEID "{{bundle_id}}"
!define COPYRIGHT "{{copyright}}"
!define OUTFILE "{{out_file}}"
!define ARCH "{{arch}}"
!define ADDITIONALPLUGINSPATH "{{additional_plugins_path}}"
!define ALLOWDOWNGRADES "{{allow_downgrades}}"
!define DISPLAYLANGUAGESELECTOR "{{display_language_selector}}"
!define INSTALLWEBVIEW2MODE "{{install_webview2_mode}}"
!define WEBVIEW2INSTALLERARGS "{{webview2_installer_args}}"
!define WEBVIEW2BOOTSTRAPPERPATH "{{webview2_bootstrapper_path}}"
!define WEBVIEW2INSTALLERPATH "{{webview2_installer_path}}"
!define MINIMUMWEBVIEW2VERSION "{{minimum_webview2_version}}"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${BUNDLEID}"
!define MANUKEY "Software\${MANUFACTURER}"
!define MANUPRODUCTKEY "${MANUKEY}\${BUNDLEID}"
!define UNINSTALLERSIGNCOMMAND "{{uninstaller_sign_cmd}}"
!define ESTIMATEDSIZE "{{estimated_size}}"
!define STARTMENUFOLDER "{{start_menu_folder}}"

Var PassiveMode
Var UpdateMode
Var NoShortcutMode
Var WixMode
Var OldMainBinaryName
Var AppStartMenuFolder
Var AevoraMode
Var AevoraRegistered
Var AevoraPrevVersion
Var AevoraPrevMainBinary
Var AevoraStageFailed
Var AevoraStageFailedName
Var AevoraStagedCount
Var AevoraRecoveryFailed
Var AevoraFindHandle
Var AevoraFindName
Var AevoraDestDir
Var AevoraUnknownFound

; The maintenance helpers below call nsis_tauri_utils, so register the plugin
; directory before they are parsed. (The bundled template registers it later.)
!addplugindir "${ADDITIONALPLUGINSPATH}"

; Aevora in-place maintenance helpers.
; Updates never invoke a legacy uninstaller. The confirmed Aevora-owned entries of
; the previous installation are renamed aside first and restored on any failure, so
; the old version stays complete until the new files and the service registration
; have succeeded. Unknown files and user profiles are never touched.

!macro AevoraRemovePath path
  RMDir /r "${path}"
  Delete "${path}"
!macroend

!macro AevoraStageEntry name
  ${If} ${FileExists} "$INSTDIR\${name}"
    ClearErrors
    Rename "$INSTDIR\${name}" "$INSTDIR\${name}.aevora-old"
    ${If} ${Errors}
      StrCpy $AevoraStageFailed "1"
      StrCpy $AevoraStageFailedName "${name}"
    ${Else}
      IntOp $AevoraStagedCount $AevoraStagedCount + 1
    ${EndIf}
  ${EndIf}
!macroend

!macro AevoraRestoreEntry name
  ${If} ${FileExists} "$INSTDIR\${name}.aevora-old"
    !insertmacro AevoraRemovePath "$INSTDIR\${name}"
    ClearErrors
    Rename "$INSTDIR\${name}.aevora-old" "$INSTDIR\${name}"
    ${If} ${Errors}
      StrCpy $AevoraRecoveryFailed "1"
      DetailPrint "Aevora could not restore $INSTDIR\${name}"
    ${EndIf}
  ${EndIf}
!macroend

!macro AevoraDeleteOwnedCurrent
  !insertmacro AevoraRemovePath "$INSTDIR\static"
  !insertmacro AevoraRemovePath "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora-cli.exe"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora-service.exe"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora_hook.dll"
  !insertmacro AevoraRemovePath "$INSTDIR\SHA256SUMS"
  !insertmacro AevoraRemovePath "$INSTDIR\LICENSE"
  !insertmacro AevoraRemovePath "$INSTDIR\NOTICE"
  !insertmacro AevoraRemovePath "$INSTDIR\THIRD_PARTY_NOTICES.md"
  !insertmacro AevoraRemovePath "$INSTDIR\license-inventory.json"
  !insertmacro AevoraRemovePath "$INSTDIR\THIRD_PARTY_LICENSES.txt"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora.pdb"
  !insertmacro AevoraRemovePath "$INSTDIR\uninstall.exe"
!macroend

!macro AevoraDeleteOwnedBackups
  !insertmacro AevoraRemovePath "$INSTDIR\static.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\${MAINBINARYNAME}.exe.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora-cli.exe.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora-service.exe.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora_hook.dll.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\SHA256SUMS.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\LICENSE.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\NOTICE.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\THIRD_PARTY_NOTICES.md.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\license-inventory.json.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\THIRD_PARTY_LICENSES.txt.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\aevora.pdb.aevora-old"
  !insertmacro AevoraRemovePath "$INSTDIR\uninstall.exe.aevora-old"
!macroend

Function AevoraUnquotePath
  StrCpy $R1 "$R0"
  StrCpy $R2 "$R1" 1
  ${If} $R2 == '"'
    StrCpy $R1 "$R1" "" 1
    StrCpy $R2 "$R1" 1 -1
    ${If} $R2 == '"'
      StrCpy $R1 "$R1" -1
    ${EndIf}
  ${EndIf}
  aevora_unquote_loop:
    StrLen $R2 "$R1"
    ${If} $R2 <= 3
      Goto aevora_unquote_done
    ${EndIf}
    StrCpy $R3 "$R1" 1 -1
    ${If} $R3 != '\'
      Goto aevora_unquote_done
    ${EndIf}
    StrCpy $R1 "$R1" -1
    Goto aevora_unquote_loop
  aevora_unquote_done:
  StrCpy $R0 "$R1"
FunctionEnd

Function AevoraNormalizePath
  Call AevoraUnquotePath
  ${StrCase} $R0 "$R0" "L"
FunctionEnd

Function AevoraIsOwnedName
  ${StrCase} $R1 "$R0" "L"
  ${If} $R1 == "${MAINBINARYNAME}.exe"
  ${OrIf} $R1 == "aevora-cli.exe"
  ${OrIf} $R1 == "aevora-service.exe"
  ${OrIf} $R1 == "aevora_hook.dll"
  ${OrIf} $R1 == "sha256sums"
  ${OrIf} $R1 == "license"
  ${OrIf} $R1 == "notice"
  ${OrIf} $R1 == "third_party_notices.md"
  ${OrIf} $R1 == "license-inventory.json"
  ${OrIf} $R1 == "third_party_licenses.txt"
  ${OrIf} $R1 == "aevora.pdb"
  ${OrIf} $R1 == "uninstall.exe"
  ${OrIf} $R1 == "static"
    StrCpy $R0 "1"
  ${Else}
    StrCpy $R0 "0"
  ${EndIf}
FunctionEnd

Function AevoraHasOwnMarker
  StrCpy $R0 "0"
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
  ${OrIf} ${FileExists} "$INSTDIR\aevora-service.exe"
  ${OrIf} ${FileExists} "$INSTDIR\aevora-cli.exe"
  ${OrIf} ${FileExists} "$INSTDIR\aevora_hook.dll"
  ${OrIf} ${FileExists} "$INSTDIR\THIRD_PARTY_NOTICES.md"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-workspace\metadata.yml"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-workspace\index.html"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-workspace\index.js"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-workspace\index.css"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-calendar\metadata.yml"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-notes\metadata.yml"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-todo\metadata.yml"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-focus\metadata.yml"
  ${OrIf} ${FileExists} "$INSTDIR\static\widgets\aevora-performance\metadata.yml"
  ${OrIf} ${FileExists} "$INSTDIR\static\fliex\qrc2lrc-LICENSE"
    StrCpy $R0 "1"
  ${EndIf}
FunctionEnd

Function AevoraClearPending
  DeleteRegValue SHCTX "${MANUPRODUCTKEY}" "AevoraPendingMode"
  DeleteRegValue SHCTX "${MANUPRODUCTKEY}" "AevoraPendingRegistered"
  DeleteRegValue SHCTX "${MANUPRODUCTKEY}" "AevoraPendingVersion"
  DeleteRegValue SHCTX "${MANUPRODUCTKEY}" "AevoraPendingMainBinary"
  DeleteRegValue SHCTX "${MANUPRODUCTKEY}" "AevoraPendingPath"
FunctionEnd

Function AevoraRemoveDeepLink
  ReadRegStr $R7 SHCTX "Software\Classes\aevora\shell\open\command" ""
  ${If} $R7 == "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
    DeleteRegKey SHCTX "Software\Classes\aevora"
  ${EndIf}
FunctionEnd

Function AevoraRemoveOwnedShortcuts
  !insertmacro IsShortcutTarget "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    Delete "$DESKTOP\${PRODUCTNAME}.lnk"
  ${EndIf}
  !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  ${EndIf}
  ${If} $AppStartMenuFolder != ""
    !insertmacro IsShortcutTarget "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      Delete "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}
FunctionEnd

Function AevoraRestoreStaged
  !insertmacro AevoraRestoreEntry "static"
  !insertmacro AevoraRestoreEntry "${MAINBINARYNAME}.exe"
  !insertmacro AevoraRestoreEntry "aevora-cli.exe"
  !insertmacro AevoraRestoreEntry "aevora-service.exe"
  !insertmacro AevoraRestoreEntry "aevora_hook.dll"
  !insertmacro AevoraRestoreEntry "SHA256SUMS"
  !insertmacro AevoraRestoreEntry "LICENSE"
  !insertmacro AevoraRestoreEntry "NOTICE"
  !insertmacro AevoraRestoreEntry "THIRD_PARTY_NOTICES.md"
  !insertmacro AevoraRestoreEntry "license-inventory.json"
  !insertmacro AevoraRestoreEntry "THIRD_PARTY_LICENSES.txt"
  !insertmacro AevoraRestoreEntry "aevora.pdb"
  !insertmacro AevoraRestoreEntry "uninstall.exe"
FunctionEnd

Function AevoraRecoverInterrupted
  StrCpy $AevoraRecoveryFailed "0"
  ReadRegStr $R8 SHCTX "${MANUPRODUCTKEY}" "AevoraPendingMode"
  ${If} $R8 == ""
    ; No maintenance in progress. Leave all files alone here; cleanup of stale
    ; backups happens only after the destination has been validated as Aevora's.
    Return
  ${EndIf}
  ; The pending record belongs to the directory where it was started. Never recover
  ; or run anything in a different directory than the recorded one.
  ReadRegStr $R4 SHCTX "${MANUPRODUCTKEY}" "AevoraPendingPath"
  ${If} $R4 != ""
    StrCpy $R0 "$R4"
    Call AevoraNormalizePath
    StrCpy $R4 "$R0"
    StrCpy $R0 "$INSTDIR"
    Call AevoraNormalizePath
    ${If} $R4 != $R0
      Abort "An interrupted Aevora installation was found at $R4. Run this installer for that directory first."
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\aevora-service.exe"
    nsExec::Exec '"$INSTDIR\aevora-service.exe" stop'
    Pop $R0
    nsExec::Exec '"$INSTDIR\aevora-service.exe" uninstall'
    Pop $R0
  ${EndIf}
  ${If} $R8 == "fresh"
    ; A first install was interrupted: remove only Aevora-owned partial files.
    !insertmacro AevoraDeleteOwnedBackups
    !insertmacro AevoraDeleteOwnedCurrent
    Call AevoraClearPending
    DeleteRegKey SHCTX "${UNINSTKEY}"
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    Call AevoraRemoveDeepLink
    Call AevoraRemoveOwnedShortcuts
    DetailPrint "Aevora removed partial files from an interrupted first installation."
    Return
  ${EndIf}
  ; An upgrade, repair or residue install was interrupted: restore every staged previous
  ; entry. This loop is re-entrant: entries already restored simply have no backup left.
  Call AevoraRestoreStaged
  ${If} $AevoraRecoveryFailed == "1"
    Abort "Aevora found files from an interrupted installation that could not be restored automatically. Close Aevora and run this installer again; no new files were installed."
  ${EndIf}
  ReadRegStr $R9 SHCTX "${MANUPRODUCTKEY}" "AevoraPendingRegistered"
  ${If} $R9 == "1"
    ReadRegStr $R1 SHCTX "${MANUPRODUCTKEY}" "AevoraPendingVersion"
    ReadRegStr $R2 SHCTX "${MANUPRODUCTKEY}" "AevoraPendingMainBinary"
    ${If} $R1 != ""
      WriteRegStr SHCTX "${UNINSTKEY}" "DisplayVersion" "$R1"
    ${EndIf}
    ${If} $R2 != ""
      WriteRegStr SHCTX "${UNINSTKEY}" "MainBinaryName" "$R2"
    ${EndIf}
    Call AevoraClearPending
    DetailPrint "Aevora recovered the previous installation after an interrupted update."
  ${Else}
    ; The previous state was an unregistered Aevora residue; drop partial registration.
    Call AevoraClearPending
    DeleteRegKey SHCTX "${UNINSTKEY}"
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    Call AevoraRemoveDeepLink
    Call AevoraRemoveOwnedShortcuts
    DetailPrint "Aevora recovered its own residue after an interrupted installation."
  ${EndIf}
FunctionEnd

Function AevoraValidateDestination
  StrCpy $AevoraMode ""
  StrCpy $AevoraRegistered "0"
  StrCpy $AevoraPrevVersion ""
  StrCpy $AevoraPrevMainBinary ""
  ${If} ${FileExists} "$INSTDIR\seelen-ui.exe"
  ${OrIf} ${FileExists} "$INSTDIR\slu-service.exe"
    Abort "Choose an empty folder separate from Seelen UI or legacy Aevora."
  ${EndIf}
  StrCpy $R0 "$INSTDIR"
  Call AevoraNormalizePath
  StrCpy $R9 "$R0"
  ReadRegStr $R4 SHCTX "${UNINSTKEY}" ""
  ReadRegStr $R5 SHCTX "${UNINSTKEY}" "UninstallString"
  ReadRegStr $R6 SHCTX "${UNINSTKEY}" "InstallLocation"
  ReadRegStr $R7 SHCTX "${MANUPRODUCTKEY}" ""
  StrCpy $R8 "0"
  ${If} $R4 != ""
  ${OrIf} $R5 != ""
  ${OrIf} $R6 != ""
    StrCpy $R8 "1"
  ${EndIf}
  ${If} $R7 != ""
    StrCpy $R8 "1"
    ${If} $R6 == ""
      StrCpy $R0 "$R7"
      Call AevoraNormalizePath
      StrCpy $R6 "$R0"
    ${EndIf}
  ${EndIf}
  ${If} $R6 != ""
    StrCpy $R0 "$R6"
    Call AevoraNormalizePath
    StrCpy $R6 "$R0"
  ${EndIf}
  ${If} $R8 == "1"
    ReadRegStr $R1 SHCTX "${UNINSTKEY}" "DisplayName"
    ${If} $R1 != ""
    ${AndIf} $R1 != "${PRODUCTNAME}"
      Abort "The registered installation is not ${PRODUCTNAME}. Use a separate empty folder for Aevora."
    ${EndIf}
    ${If} $R6 == ""
      Call AevoraHasOwnMarker
      ${If} $R0 != "1"
        Abort "Use the registered Aevora installation directory."
      ${EndIf}
      StrCpy $R6 "$R9"
    ${EndIf}
    ${If} $R6 != $R9
      Abort "Use the registered Aevora installation directory."
    ${EndIf}
    StrCpy $AevoraRegistered "1"
    ReadRegStr $AevoraPrevVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
    ReadRegStr $AevoraPrevMainBinary SHCTX "${UNINSTKEY}" "MainBinaryName"
    ${If} $AevoraPrevVersion == ""
      StrCpy $AevoraMode "upgrade"
    ${Else}
      nsis_tauri_utils::SemverCompare "${VERSION}" "$AevoraPrevVersion"
      Pop $R0
      ${If} $R0 = 0
        StrCpy $AevoraMode "repair"
      ${ElseIf} $R0 = 1
        StrCpy $AevoraMode "upgrade"
      ${ElseIf} $R0 = -1
        StrCpy $AevoraMode "downgrade"
      ${Else}
        StrCpy $AevoraMode "upgrade"
      ${EndIf}
    ${EndIf}
    !if "${ALLOWDOWNGRADES}" == "false"
      ${If} $AevoraMode == "downgrade"
        ${If} ${Silent}
          System::Call 'kernel32::AttachConsole(i -1)i.r0'
          ${If} $0 <> 0
            System::Call 'kernel32::GetStdHandle(i -11)i.r0'
            System::call 'kernel32::SetConsoleTextAttribute(i r0, i 0x0004)'
            FileWrite $0 "$(silentDowngrades)"
          ${EndIf}
        ${EndIf}
        Abort "Downgrading ${PRODUCTNAME} is disabled for this installer."
      ${EndIf}
    !endif
    DetailPrint "Aevora in-place $AevoraMode at $INSTDIR (installed version: $AevoraPrevVersion)"
    Return
  ${EndIf}
  StrCpy $AevoraMode "fresh"
  ClearErrors
  FindFirst $AevoraFindHandle $AevoraFindName "$INSTDIR\*"
  ${If} ${Errors}
    DetailPrint "Aevora fresh install at $INSTDIR"
    Return
  ${EndIf}
  StrCpy $AevoraDestDir "0"
  StrCpy $AevoraUnknownFound "0"
  aevora_scan_loop:
    StrCmp $AevoraFindName "" aevora_scan_done
    StrCmp $AevoraFindName "." aevora_scan_next
    StrCmp $AevoraFindName ".." aevora_scan_next
    StrCpy $AevoraDestDir "1"
    StrCpy $R0 "$AevoraFindName"
    Call AevoraIsOwnedName
    ${If} $R0 != "1"
      StrCpy $AevoraUnknownFound "1"
    ${EndIf}
  aevora_scan_next:
    ClearErrors
    FindNext $AevoraFindHandle $AevoraFindName
    ${If} ${Errors}
      StrCpy $AevoraFindName ""
    ${EndIf}
    Goto aevora_scan_loop
  aevora_scan_done:
    FindClose $AevoraFindHandle
  ${If} $AevoraDestDir != "1"
    StrCpy $AevoraMode "fresh"
    DetailPrint "Aevora fresh install at $INSTDIR"
    Return
  ${EndIf}
  ${If} $AevoraUnknownFound == "1"
    Abort "Choose an empty folder for Aevora."
  ${EndIf}
  Call AevoraHasOwnMarker
  ${If} $R0 != "1"
    Abort "Choose an empty folder for Aevora."
  ${EndIf}
  StrCpy $AevoraMode "residual"
  DetailPrint "Aevora confirmed its own previous residue at $INSTDIR and will replace it in place."
FunctionEnd

Function AevoraPrepareInPlace
  StrCpy $AevoraStagedCount "0"
  StrCpy $AevoraStageFailed "0"
  StrCpy $AevoraStageFailedName ""
  ; Record the previous identity before any file is moved.
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "AevoraPendingMode" "$AevoraMode"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "AevoraPendingRegistered" "$AevoraRegistered"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "AevoraPendingVersion" "$AevoraPrevVersion"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "AevoraPendingMainBinary" "$AevoraPrevMainBinary"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "AevoraPendingPath" "$INSTDIR"
  !insertmacro AevoraStageEntry "static"
  !insertmacro AevoraStageEntry "${MAINBINARYNAME}.exe"
  !insertmacro AevoraStageEntry "aevora-cli.exe"
  !insertmacro AevoraStageEntry "aevora-service.exe"
  !insertmacro AevoraStageEntry "aevora_hook.dll"
  !insertmacro AevoraStageEntry "SHA256SUMS"
  !insertmacro AevoraStageEntry "LICENSE"
  !insertmacro AevoraStageEntry "NOTICE"
  !insertmacro AevoraStageEntry "THIRD_PARTY_NOTICES.md"
  !insertmacro AevoraStageEntry "license-inventory.json"
  !insertmacro AevoraStageEntry "THIRD_PARTY_LICENSES.txt"
  !insertmacro AevoraStageEntry "aevora.pdb"
  !insertmacro AevoraStageEntry "uninstall.exe"
  ${If} $AevoraStageFailed == "1"
    StrCpy $AevoraRecoveryFailed "0"
    Call AevoraRestoreStaged
    ${If} $AevoraRegistered == "1"
      Call AevoraClearPending
    ${Else}
      DeleteRegKey SHCTX "${UNINSTKEY}"
      DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    ${EndIf}
    ${If} $AevoraRecoveryFailed == "1"
      Abort "Aevora could not prepare $AevoraStageFailedName and could not fully restore the previous files. Close Aevora and run this installer again to recover; old files remain as *.aevora-old."
    ${Else}
      Abort "Aevora could not prepare the existing files because $AevoraStageFailedName is in use. The previous installation was left unchanged; close Aevora and retry."
    ${EndIf}
  ${EndIf}
  DetailPrint "Aevora staged $AevoraStagedCount existing entries for in-place $AevoraMode."
FunctionEnd

Function AevoraRollbackInstall
  StrCpy $AevoraRecoveryFailed "0"
  nsExec::Exec '"$INSTDIR\aevora-service.exe" stop'
  Pop $R0
  nsExec::Exec '"$INSTDIR\aevora-service.exe" uninstall'
  Pop $R0
  !insertmacro AevoraDeleteOwnedCurrent
  Call AevoraRestoreStaged
  ${If} $AevoraRecoveryFailed == "1"
    Return
  ${EndIf}
  ${If} $AevoraRegistered == "1"
    WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${PRODUCTNAME}"
    WriteRegStr SHCTX "${UNINSTKEY}" "DisplayIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
    WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "${MANUFACTURER}"
    WriteRegStr SHCTX "${UNINSTKEY}" "InstallLocation" "$\"$INSTDIR$\""
    WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
    ${If} $AevoraPrevVersion != ""
      WriteRegStr SHCTX "${UNINSTKEY}" "DisplayVersion" "$AevoraPrevVersion"
    ${EndIf}
    ${If} $AevoraPrevMainBinary != ""
      WriteRegStr SHCTX "${UNINSTKEY}" "MainBinaryName" "$AevoraPrevMainBinary"
    ${EndIf}
    WriteRegStr SHCTX "${MANUPRODUCTKEY}" "" "$INSTDIR"
    Call AevoraClearPending
    ${If} ${FileExists} "$INSTDIR\aevora-service.exe"
      nsExec::Exec '"$INSTDIR\aevora-service.exe" install'
      Pop $R0
      DetailPrint "Previous Aevora service re-registration exit code: $R0"
    ${EndIf}
  ${Else}
    Call AevoraClearPending
    DeleteRegKey SHCTX "${UNINSTKEY}"
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    Call AevoraRemoveDeepLink
    Call AevoraRemoveOwnedShortcuts
  ${EndIf}
FunctionEnd

Function AevoraCommitInstall
  ; Clear the marker before deleting backups so an interrupted cleanup never rolls back a
  ; completed installation.
  Call AevoraClearPending
  !insertmacro AevoraDeleteOwnedBackups
FunctionEnd

Function un.AevoraCleanupBackups
  !insertmacro AevoraDeleteOwnedBackups
FunctionEnd

Name "${PRODUCTNAME}"
BrandingText "${COPYRIGHT}"
OutFile "${OUTFILE}"

; We don't actually use this value as default install path,
; it's just for nsis to append the product name folder in the directory selector
; https://nsis.sourceforge.io/Reference/InstallDir
!define PLACEHOLDER_INSTALL_DIR "placeholder\${MANUFACTURER}\Aevora Desktop"
InstallDir "${PLACEHOLDER_INSTALL_DIR}"

VIProductVersion "${VERSIONWITHBUILD}"
VIAddVersionKey "ProductName" "${PRODUCTNAME}"
VIAddVersionKey "CompanyName" "Fliex"
VIAddVersionKey "FileDescription" "${PRODUCTNAME}"
VIAddVersionKey "LegalCopyright" "${COPYRIGHT}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

# additional plugins (registered above before the maintenance helpers)
; !addplugindir "${ADDITIONALPLUGINSPATH}"

; Uninstaller signing command
!if "${UNINSTALLERSIGNCOMMAND}" != ""
  !uninstfinalize '${UNINSTALLERSIGNCOMMAND}'
!endif

; Handle install mode, `perUser`, `perMachine` or `both`
!if "${INSTALLMODE}" == "perMachine"
  RequestExecutionLevel admin
!endif

!if "${INSTALLMODE}" == "currentUser"
  RequestExecutionLevel user
!endif

!if "${INSTALLMODE}" == "both"
  !define MULTIUSER_MUI
  !define MULTIUSER_INSTALLMODE_INSTDIR "${MANUFACTURER}\${PRODUCTNAME}" ;slu
  !define MULTIUSER_INSTALLMODE_COMMANDLINE
  !if "${ARCH}" == "x64"
    !define MULTIUSER_USE_PROGRAMFILES64
  !else if "${ARCH}" == "arm64"
    !define MULTIUSER_USE_PROGRAMFILES64
  !endif
  !define MULTIUSER_INSTALLMODE_DEFAULT_REGISTRY_KEY "${UNINSTKEY}"
  !define MULTIUSER_INSTALLMODE_DEFAULT_REGISTRY_VALUENAME "CurrentUser"
  !define MULTIUSER_INSTALLMODEPAGE_SHOWUSERNAME
  !define MULTIUSER_INSTALLMODE_FUNCTION RestorePreviousInstallLocation
  !define MULTIUSER_EXECUTIONLEVEL Highest
  !include MultiUser.nsh
!endif

; Installer icon
!if "${INSTALLERICON}" != ""
  !define MUI_ICON "${INSTALLERICON}"
!endif

; Installer sidebar image
!if "${SIDEBARIMAGE}" != ""
  !define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDEBARIMAGE}"
!endif

; Enable header images for installer and uninstaller pages when either image is configured.
!if "${HEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE
!else if "${UNINSTALLERHEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE
!endif

; Installer header image
!if "${HEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE_BITMAP "${HEADERIMAGE}"
!endif

; Uninstaller header image
!if "${UNINSTALLERHEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE_UNBITMAP "${UNINSTALLERHEADERIMAGE}"
!endif

; Uninstaller icon
!if "${UNINSTALLERICON}" != ""
  !define MUI_UNICON "${UNINSTALLERICON}"
!endif

; Define registry key to store installer language
!define MUI_LANGDLL_REGISTRY_ROOT "HKCU"
!define MUI_LANGDLL_REGISTRY_KEY "${MANUPRODUCTKEY}"
!define MUI_LANGDLL_REGISTRY_VALUENAME "Installer Language"

; Installer pages, must be ordered as they appear
!define MUI_BGCOLOR 222228
!define MUI_TEXTCOLOR fdfdfd
!define MUI_FINISHPAGE_TEXT_COLOR fdfdfd

; 1. Welcome Page
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_WELCOME

; 2. License Page (if defined)
!if "${LICENSE}" != ""
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
  !insertmacro MUI_PAGE_LICENSE "${LICENSE}"
!endif

; 3. Install mode (if it is set to `both`)
!if "${INSTALLMODE}" == "both"
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
  !insertmacro MULTIUSER_PAGE_INSTALLMODE
!endif

; 4. Custom page to ask user if he wants to reinstall/uninstall
;    only if a previous installation was detected
Var ReinstallPageCheck
Page custom PageReinstall PageLeaveReinstall
Function PageReinstall
  ; Aevora only upgrades its own NSIS registration, never a display-name match.
  StrCpy $WixMode 0
  ; Check if there is an existing installation, if not, abort the reinstall page
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" ""
  ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"
  ${IfThen} "$R0$R1" == "" ${|} Abort ${|}

  ; Compare this installer version with the existing installation and present the
  ; safe in-place upgrade path. The legacy uninstaller is never run before an upgrade.
  StrCpy $R4 "$(older)"
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${IfThen} $R0 == "" ${|} StrCpy $R4 "$(unknown)" ${|}

  nsis_tauri_utils::SemverCompare "${VERSION}" $R0
  Pop $R0
  ; Reinstalling/repairing the same version
  ${If} $R0 = 0
    StrCpy $R1 "$(alreadyInstalledLong)"
    StrCpy $R2 "$(addOrReinstall)"
    StrCpy $R3 "$(uninstallApp)"
    !insertmacro MUI_HEADER_TEXT "$(alreadyInstalled)" "$(chooseMaintenanceOption)"
  ; Upgrading
  ${ElseIf} $R0 = 1
    StrCpy $R1 "Aevora will upgrade the existing installation in place and keep your settings.$\n将原地覆盖升级现有 Aevora 安装，保留全部用户配置、壁纸、Dock、组件与工作区。"
    StrCpy $R2 "Upgrade/Repair in place / 原地升级或修复（保留配置）"
    StrCpy $R3 ""
    !insertmacro MUI_HEADER_TEXT "$(alreadyInstalled)" "$(chooseHowToInstall)"
  ; Downgrading
  ${ElseIf} $R0 = -1
    StrCpy $R1 "$(newerVersionInstalled)"
    !if "${ALLOWDOWNGRADES}" == "true"
      StrCpy $R2 "Downgrade in place / 原地降级（保留配置）"
      StrCpy $R3 ""
      !insertmacro MUI_HEADER_TEXT "$(alreadyInstalled)" "$(chooseHowToInstall)"
    !else
      Abort
    !endif
  ${Else}
    Abort
  ${EndIf}

  ; Skip showing the page if passive: in-place install proceeds without user input.
  ${If} $PassiveMode = 1
    Call PageLeaveReinstall
  ${Else}
    nsDialogs::Create 1018
    Pop $R4
    ${IfThen} $(^RTL) = 1 ${|} nsDialogs::SetRTL $(^RTL) ${|}

    ${NSD_CreateLabel} 0 0 100% 36u $R1
    Pop $R1

    ${If} $R0 = 0
      ${NSD_CreateRadioButton} 30u 50u -30u 8u $R2
      Pop $R2
      ${NSD_OnClick} $R2 PageReinstallUpdateSelection

      ${NSD_CreateRadioButton} 30u 70u -30u 8u $R3
      Pop $R3
      ${NSD_OnClick} $R3 PageReinstallUpdateSelection

      ; Check the first radio button if this the first time
      ; we enter this page or if the second button wasn't
      ; selected the last time we were on this page
      ${If} $ReinstallPageCheck <> 2
        SendMessage $R2 ${BM_SETCHECK} ${BST_CHECKED} 0
      ${Else}
        SendMessage $R3 ${BM_SETCHECK} ${BST_CHECKED} 0
      ${EndIf}
      ${NSD_SetFocus} $R2
    ${Else}
      ; Upgrade and allowed downgrade only offer the safe in-place path.
      ${NSD_CreateRadioButton} 30u 50u -30u 8u $R2
      Pop $R2
      SendMessage $R2 ${BM_SETCHECK} ${BST_CHECKED} 0
      ${NSD_SetFocus} $R2
    ${EndIf}

    nsDialogs::Show
  ${EndIf}
FunctionEnd
Function PageReinstallUpdateSelection
  ${NSD_GetState} $R2 $R1
  ${If} $R1 == ${BST_CHECKED}
    StrCpy $ReinstallPageCheck 1
  ${Else}
    StrCpy $ReinstallPageCheck 2
  ${EndIf}
FunctionEnd
Function PageLeaveReinstall
  ; Updates, repairs, upgrades and allowed downgrades always replace files in place.
  ; Only an explicit same-version uninstall choice runs the existing uninstaller.
  ${If} $UpdateMode = 1
    Goto reinst_done
  ${EndIf}
  ${If} $PassiveMode = 1
    Goto reinst_done
  ${EndIf}

  ${NSD_GetState} $R2 $R1
  ${If} $R0 = 0 ; Same version, proceed
    ${If} $R1 = 1              ; User chose to add/reinstall
      Goto reinst_done
    ${Else}                    ; User chose to uninstall
      Goto reinst_uninstall
    ${EndIf}
  ${EndIf}
  ; Every upgrade, downgrade and repair proceeds in place without the legacy uninstaller.
  Goto reinst_done

  reinst_uninstall:
    HideWindow
    ClearErrors

    ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
    ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"
    ${IfThen} $UpdateMode = 1 ${|} StrCpy $R1 "$R1 /UPDATE" ${|} ; append /UPDATE
    ${IfThen} $PassiveMode = 1 ${|} StrCpy $R1 "$R1 /P" ${|} ; append /P
    StrCpy $R1 "$R1 _?=$4" ; append uninstall directory
    ExecWait '$R1' $0

    BringToFront

    ${IfThen} ${Errors} ${|} StrCpy $0 2 ${|} ; ExecWait failed, set fake exit code

    ${If} $0 <> 0
    ${OrIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      ; User cancelled NSIS uninstaller? return to select un/reinstall page
      ${If} $0 = 1
        Abort
      ${EndIf}

      ; Other errors? show generic error message and return to select un/reinstall page
      MessageBox MB_ICONEXCLAMATION "$(unableToUninstall)"
      Abort
    ${EndIf}
  reinst_done:
FunctionEnd

; 5. Choose install directory page
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_DIRECTORY

; 6. Start menu shortcut page
!if "${STARTMENUFOLDER}" != ""
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
  !define MUI_STARTMENUPAGE_DEFAULTFOLDER "${STARTMENUFOLDER}"
!else
  !define MUI_PAGE_CUSTOMFUNCTION_PRE Skip
!endif
!insertmacro MUI_PAGE_STARTMENU Application $AppStartMenuFolder

; 7. Installation page
!insertmacro MUI_PAGE_INSTFILES

; 8. Finish page
;
; Don't auto jump to finish page after installation page,
; because the installation page has useful info that can be used debug any issues with the installer.
!define MUI_FINISHPAGE_NOAUTOCLOSE
; Show upstream project attribution link
!define MUI_FINISHPAGE_LINK_COLOR 59a7f6
!define MUI_FINISHPAGE_LINK "Based on Seelen UI (upstream)"
!define MUI_FINISHPAGE_LINK_LOCATION "https://github.com/eythaann/Seelen-UI"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE RunMainBinary
!insertmacro MUI_PAGE_FINISH

Function RunMainBinary
  ; Start the service
  DetailPrint 'Exec: aevora-service.exe'
  Exec '"$INSTDIR\aevora-service.exe"'
  ; nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
FunctionEnd

; Uninstaller Pages
; 1. Confirm uninstall page
; Always retain user profiles.
!define MUI_PAGE_CUSTOMFUNCTION_PRE un.SkipIfPassive
!insertmacro MUI_UNPAGE_CONFIRM

; 2. Uninstalling Page
!insertmacro MUI_UNPAGE_INSTFILES

;Languages
{{#each languages}}
!insertmacro MUI_LANGUAGE "{{this}}"
{{/each}}
!insertmacro MUI_RESERVEFILE_LANGDLL
{{#each language_files}}
  !include "{{this}}"
{{/each}}

Function .onInit
  ${GetOptions} $CMDLINE "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}

  ${GetOptions} $CMDLINE "/NS" $NoShortcutMode
  ${IfNot} ${Errors}
    StrCpy $NoShortcutMode 1
  ${EndIf}

  ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}

  !if "${DISPLAYLANGUAGESELECTOR}" == "true"
    !insertmacro MUI_LANGDLL_DISPLAY
  !endif

  !insertmacro SetContext

  ${If} $INSTDIR == "${PLACEHOLDER_INSTALL_DIR}"
    ; Set default install location
    !if "${INSTALLMODE}" == "perMachine"
      ${If} ${RunningX64}
        !if "${ARCH}" == "x64"
          StrCpy $INSTDIR "$PROGRAMFILES64\${MANUFACTURER}\Aevora Desktop"
        !else if "${ARCH}" == "arm64"
          StrCpy $INSTDIR "$PROGRAMFILES64\${MANUFACTURER}\Aevora Desktop"
        !else
          StrCpy $INSTDIR "$PROGRAMFILES\${MANUFACTURER}\Aevora Desktop"
        !endif
      ${Else}
        StrCpy $INSTDIR "$PROGRAMFILES\${MANUFACTURER}\Aevora Desktop"
      ${EndIf}
    !else if "${INSTALLMODE}" == "currentUser"
      StrCpy $INSTDIR "$LOCALAPPDATA\${MANUFACTURER}\Aevora Desktop"
    !endif

    Call RestorePreviousInstallLocation
  ${EndIf}


  !if "${INSTALLMODE}" == "both"
    !insertmacro MULTIUSER_INIT
  !endif
FunctionEnd


Section EarlyChecks
  ; Abort silent installer if downgrades is disabled
  !if "${ALLOWDOWNGRADES}" == "false"
  ${If} ${Silent}
    ; If downgrading
    ${If} $R0 = -1
      System::Call 'kernel32::AttachConsole(i -1)i.r0'
      ${If} $0 <> 0
        System::Call 'kernel32::GetStdHandle(i -11)i.r0'
        System::call 'kernel32::SetConsoleTextAttribute(i r0, i 0x0004)' ; set red color
        FileWrite $0 "$(silentDowngrades)"
      ${EndIf}
      Abort
    ${EndIf}
  ${EndIf}
  !endif

SectionEnd

Section WebView2
  ; Check if Webview2 is already installed and skip this section
  ${If} ${RunningX64}
    ReadRegStr $4 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${Else}
    ReadRegStr $4 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${EndIf}
  ${If} $4 == ""
    ReadRegStr $4 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2APPGUID}" "pv"
  ${EndIf}

  ${If} $4 == ""
    ; Webview2 installation
    ;
    ; Skip if updating
    ${If} $UpdateMode <> 1
      !if "${INSTALLWEBVIEW2MODE}" == "downloadBootstrapper"
        Delete "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        DetailPrint "$(webview2Downloading)"
        NSISdl::download "https://go.microsoft.com/fwlink/p/?LinkId=2124703" "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        Pop $0
        ${If} $0 == "success"
          DetailPrint "$(webview2DownloadSuccess)"
        ${Else}
          DetailPrint "$(webview2DownloadError)"
          Abort "$(webview2AbortError)"
        ${EndIf}
        StrCpy $6 "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        Goto install_webview2
      !endif

      !if "${INSTALLWEBVIEW2MODE}" == "embedBootstrapper"
        Delete "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        File "/oname=$TEMP\MicrosoftEdgeWebview2Setup.exe" "${WEBVIEW2BOOTSTRAPPERPATH}"
        DetailPrint "$(installingWebview2)"
        StrCpy $6 "$TEMP\MicrosoftEdgeWebview2Setup.exe"
        Goto install_webview2
      !endif

      !if "${INSTALLWEBVIEW2MODE}" == "offlineInstaller"
        Delete "$TEMP\MicrosoftEdgeWebView2RuntimeInstaller.exe"
        File "/oname=$TEMP\MicrosoftEdgeWebView2RuntimeInstaller.exe" "${WEBVIEW2INSTALLERPATH}"
        DetailPrint "$(installingWebview2)"
        StrCpy $6 "$TEMP\MicrosoftEdgeWebView2RuntimeInstaller.exe"
        Goto install_webview2
      !endif

      Goto webview2_done

      install_webview2:
        DetailPrint "$(installingWebview2)"
        ; $6 holds the path to the webview2 installer
        ExecWait "$6 ${WEBVIEW2INSTALLERARGS} /install" $1
        ${If} $1 = 0
          DetailPrint "$(webview2InstallSuccess)"
        ${Else}
          DetailPrint "$(webview2InstallError)"
          Abort "$(webview2AbortError)"
        ${EndIf}
      webview2_done:
    ${EndIf}
  ${Else}
    !if "${MINIMUMWEBVIEW2VERSION}" != ""
      ${VersionCompare} "${MINIMUMWEBVIEW2VERSION}" "$4" $R0
      ${If} $R0 = 1
        update_webview:
          DetailPrint "$(installingWebview2)"
          ${If} ${RunningX64}
            ReadRegStr $R1 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate" "path"
          ${Else}
            ReadRegStr $R1 HKLM "SOFTWARE\Microsoft\EdgeUpdate" "path"
          ${EndIf}
          ${If} $R1 == ""
            ReadRegStr $R1 HKCU "SOFTWARE\Microsoft\EdgeUpdate" "path"
          ${EndIf}
          ${If} $R1 != ""
            ; Chromium updater docs: https://source.chromium.org/chromium/chromium/src/+/main:docs/updater/user_manual.md
            ; Modified from "HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Microsoft EdgeWebView\ModifyPath"
            ExecWait `"$R1" /install appguid=${WEBVIEW2APPGUID}&needsadmin=true` $1
            ${If} $1 = 0
              DetailPrint "$(webview2InstallSuccess)"
            ${Else}
              MessageBox MB_ICONEXCLAMATION|MB_ABORTRETRYIGNORE "$(webview2InstallError)" IDIGNORE ignore IDRETRY update_webview
              Quit
              ignore:
            ${EndIf}
          ${EndIf}
      ${EndIf}
    !endif
  ${EndIf}
SectionEnd

Section Install
  SetOutPath $INSTDIR

  !ifmacrodef NSIS_HOOK_PREINSTALL
    !insertmacro NSIS_HOOK_PREINSTALL
  !endif

  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"

  !ifmacrodef NSIS_HOOK_PREPARE_INPLACE
    !insertmacro NSIS_HOOK_PREPARE_INPLACE
  !endif

  ; Copy main executable
  File "${MAINBINARYSRCPATH}"

  ; Copy resources
  {{#each resources_dirs}}
    CreateDirectory "$INSTDIR\\{{this}}"
  {{/each}}
  {{#each resources}}
    File /a "/oname={{this.[1]}}" "{{no-escape @key}}"
  {{/each}}

  ; Copy external binaries
  {{#each binaries}}
    File /a "/oname={{this}}" "{{no-escape @key}}"
  {{/each}}

  ; Create file associations
  {{#each file_associations as |association| ~}}
    {{#each association.ext as |ext| ~}}
       !insertmacro APP_ASSOCIATE "{{ext}}" "{{or association.name ext}}" "{{association-description association.description ext}}" "$INSTDIR\${MAINBINARYNAME}.exe,0" "Open with ${PRODUCTNAME}" "$INSTDIR\${MAINBINARYNAME}.exe $\"%1$\""
    {{/each}}
  {{/each}}

  ; Register deep links
  {{#each deep_link_protocols as |protocol| ~}}
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}" "URL Protocol" ""
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}" "" "URL:${BUNDLEID} protocol"
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  {{/each}}

  ; Create uninstaller
  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; Save $INSTDIR in registry for future installations
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "" $INSTDIR

  !if "${INSTALLMODE}" == "both"
    ; Save install mode to be selected by default for the next installation such as updating
    ; or when uninstalling
    WriteRegStr SHCTX "${UNINSTKEY}" $MultiUser.InstallMode 1
  !endif

  ; Remove old main binary if it doesn't match new main binary name
  ReadRegStr $OldMainBinaryName SHCTX "${UNINSTKEY}" "MainBinaryName"
  ; Save current MAINBINARYNAME for future updates
  WriteRegStr SHCTX "${UNINSTKEY}" "MainBinaryName" "${MAINBINARYNAME}.exe"

  ; Registry information for add/remove programs
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "${MANUFACTURER}"
  WriteRegStr SHCTX "${UNINSTKEY}" "InstallLocation" "$\"$INSTDIR$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
  WriteRegDWORD SHCTX "${UNINSTKEY}" "NoModify" "1"
  WriteRegDWORD SHCTX "${UNINSTKEY}" "NoRepair" "1"

  ${GetSize} "$INSTDIR" "/M=uninstall.exe /S=0K /G=0" $0 $1 $2
  IntOp $0 $0 + ${ESTIMATEDSIZE}
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD SHCTX "${UNINSTKEY}" "EstimatedSize" "$0"

  !if "${HOMEPAGE}" != ""
    WriteRegStr SHCTX "${UNINSTKEY}" "URLInfoAbout" "${HOMEPAGE}"
    WriteRegStr SHCTX "${UNINSTKEY}" "URLUpdateInfo" "${HOMEPAGE}"
    WriteRegStr SHCTX "${UNINSTKEY}" "HelpLink" "${HOMEPAGE}"
  !endif

  ; Create start menu shortcut
  !insertmacro MUI_STARTMENU_WRITE_BEGIN Application
    Call CreateOrUpdateStartMenuShortcut
  !insertmacro MUI_STARTMENU_WRITE_END

  ; Create desktop shortcut for silent and passive installers
  ; because finish page will be skipped
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    Call CreateOrUpdateDesktopShortcut
  ${EndIf}

  !ifmacrodef NSIS_HOOK_POSTINSTALL
    !insertmacro NSIS_HOOK_POSTINSTALL
  !endif

  ; Auto close this page for passive mode
  ${If} $PassiveMode = 1
    SetAutoClose true
  ${EndIf}
SectionEnd

Function .onInstSuccess
  ; Check for `/R` flag only in silent and passive installers because
  ; GUI installer has a toggle for the user to (re)start the app
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    ${GetOptions} $CMDLINE "/R" $R0
    ${IfNot} ${Errors}
      ${GetOptions} $CMDLINE "/ARGS" $R0
      nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" "$R0"
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.onInit
  !insertmacro SetContext

  !if "${INSTALLMODE}" == "both"
    !insertmacro MULTIUSER_UNINIT
  !endif

  !insertmacro MUI_UNGETLANGUAGE

  ${GetOptions} $CMDLINE "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}

  ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}
FunctionEnd

Section Uninstall

  !ifmacrodef NSIS_HOOK_PREUNINSTALL
    !insertmacro NSIS_HOOK_PREUNINSTALL
  !endif

  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"

  ; Delete the app directory and its content from disk
  ; Copy main executable
  Delete "$INSTDIR\${MAINBINARYNAME}.exe"

  ; Delete resources
  {{#each resources}}
    Delete "$INSTDIR\\{{this.[1]}}"
  {{/each}}

  ; Delete external binaries
  {{#each binaries}}
    Delete "$INSTDIR\\{{this}}"
  {{/each}}

  ; Delete app associations
  {{#each file_associations as |association| ~}}
    {{#each association.ext as |ext| ~}}
      !insertmacro APP_UNASSOCIATE "{{ext}}" "{{or association.name ext}}"
    {{/each}}
  {{/each}}

  ; Delete deep links
  {{#each deep_link_protocols as |protocol| ~}}
    ReadRegStr $R7 SHCTX "Software\Classes\\{{protocol}}\shell\open\command" ""
    ${If} $R7 == "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
      DeleteRegKey SHCTX "Software\Classes\\{{protocol}}"
    ${EndIf}
  {{/each}}


  ; Delete uninstaller
  Delete "$INSTDIR\uninstall.exe"

  {{#each resources_ancestors}}
  RMDir /REBOOTOK "$INSTDIR\\{{this}}"
  {{/each}}

  ; Remove shortcuts if not updating
  ${If} $UpdateMode <> 1
    !insertmacro DeleteAppUserModelId

    ; Remove start menu shortcut
    !insertmacro MUI_STARTMENU_GETFOLDER Application $AppStartMenuFolder
    !insertmacro IsShortcutTarget "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      !insertmacro UnpinShortcut "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
      Delete "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
      RMDir "$SMPROGRAMS\$AppStartMenuFolder"
    ${EndIf}
    !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      !insertmacro UnpinShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    ${EndIf}

    ; Remove desktop shortcuts
    !insertmacro IsShortcutTarget "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      !insertmacro UnpinShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
      Delete "$DESKTOP\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}

  ; Remove registry information for add/remove programs
  !if "${INSTALLMODE}" == "both"
    DeleteRegKey SHCTX "${UNINSTKEY}"
  !else if "${INSTALLMODE}" == "perMachine"
    DeleteRegKey HKLM "${UNINSTKEY}"
  !else
    DeleteRegKey HKCU "${UNINSTKEY}"
  !endif

  ; Removes the Autostart entry for ${PRODUCTNAME} from the HKCU Run key if it exists.
  ; This ensures the program does not launch automatically after uninstallation if it exists.
  ; If it doesn't exist, it does nothing.
  ; We do this when not updating (to preserve the registry value on updates)
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
  ${EndIf}

  ; Only clean up this installer registration. Never remove either product's profile.
  ${If} $UpdateMode <> 1
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"
  ${EndIf}

  !ifmacrodef NSIS_HOOK_POSTUNINSTALL
    !insertmacro NSIS_HOOK_POSTUNINSTALL
  !endif
  RMDir "$INSTDIR"

  ; Auto close if passive mode or updating
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    SetAutoClose true
  ${EndIf}
SectionEnd

Function RestorePreviousInstallLocation
  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
  ${If} $4 == ""
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "InstallLocation"
    ${If} $0 != ""
      StrCpy $R0 "$0"
      Call AevoraUnquotePath
      StrCpy $4 "$R0"
    ${EndIf}
  ${EndIf}
  ${If} $4 != ""
    StrCpy $INSTDIR "$4"
  ${EndIf}
FunctionEnd

Function Skip
  Abort
FunctionEnd

Function SkipIfPassive
  ${IfThen} $PassiveMode = 1  ${|} Abort ${|}
FunctionEnd
Function un.SkipIfPassive
  ${IfThen} $PassiveMode = 1  ${|} Abort ${|}
FunctionEnd

Function CreateOrUpdateStartMenuShortcut
  ; We used to use product name as MAINBINARYNAME
  ; migrate old shortcuts to target the new MAINBINARYNAME
  StrCpy $R0 0

  !insertmacro IsShortcutTarget "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$INSTDIR\$OldMainBinaryName"
  Pop $0
  ${If} $0 = 1
    !insertmacro SetShortcutTarget "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    StrCpy $R0 1
  ${EndIf}

  !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\$OldMainBinaryName"
  Pop $0
  ${If} $0 = 1
    !insertmacro SetShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    StrCpy $R0 1
  ${EndIf}

  ${If} $R0 = 1
    Return
  ${EndIf}

  ; Skip creating shortcut if in update mode or no shortcut mode
  ; but always create if migrating from wix
  ${If} $WixMode = 0
    ${If} $UpdateMode = 1
    ${OrIf} $NoShortcutMode = 1
      Return
    ${EndIf}
  ${EndIf}

  !if "${STARTMENUFOLDER}" != ""
    CreateDirectory "$SMPROGRAMS\$AppStartMenuFolder"
    CreateShortcut "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
  !else
    CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  !endif
FunctionEnd

Function CreateOrUpdateDesktopShortcut
  ; We used to use product name as MAINBINARYNAME
  ; migrate old shortcuts to target the new MAINBINARYNAME
  !insertmacro IsShortcutTarget "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\$OldMainBinaryName"
  Pop $0
  ${If} $0 = 1
    !insertmacro SetShortcutTarget "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Return
  ${EndIf}

  ; Skip creating shortcut if in update mode or no shortcut mode
  ; but always create if migrating from wix
  ${If} $WixMode = 0
    ${If} $UpdateMode = 1
    ${OrIf} $NoShortcutMode = 1
      Return
    ${EndIf}
  ${EndIf}

  CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
FunctionEnd