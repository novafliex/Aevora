!macro NSIS_HOOK_PREINSTALL
  ; Never invoke a legacy uninstaller. Recover any interrupted update first, then
  ; verify whether this is a first install, an Aevora residue, or a registered
  ; Aevora installation upgrade/repair. Unknown folders and Seelen UI stay protected.
  Call AevoraRecoverInterrupted
  Call AevoraValidateDestination
  ${If} $AevoraMode != "fresh"
    ; Only after validation confirms this directory is Aevora's own installation
    ; or confirmed residue: remove stale backups left by an already committed update.
    !insertmacro AevoraDeleteOwnedBackups
  ${EndIf}

  ${If} ${FileExists} "$INSTDIR\aevora-service.exe"
    DetailPrint 'Exec: aevora-service.exe stop'
    nsExec::Exec '"$INSTDIR\aevora-service.exe" stop'
    Pop $0
    ${If} $0 != 0
      Abort "Aevora could not safely stop the running service. No files were changed. Close Aevora or repair it and retry the upgrade."
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREPARE_INPLACE
  ; Stage confirmed Aevora-owned entries aside and record the pending state before
  ; any new file is written. On failure AevoraPrepareInPlace restores them and aborts.
  Call AevoraPrepareInPlace

  File /a "${__FILEDIR__}\..\..\aevora_hook.dll"
  File /a "${__FILEDIR__}\..\..\SHA256SUMS"
  File /a "${__FILEDIR__}\..\..\LICENSE"
  File /a "${__FILEDIR__}\..\..\NOTICE"
  File /a "${__FILEDIR__}\..\..\THIRD_PARTY_NOTICES.md"
  File /a "${__FILEDIR__}\..\..\license-inventory.json"
  File /a "${__FILEDIR__}\..\..\THIRD_PARTY_LICENSES.txt"

  ; Evaluate at compile time so the release archive omits debug symbols.
  !ifdef AEVORA_INCLUDE_DEBUG_SYMBOLS
    File /a "${__FILEDIR__}\..\..\aevora.pdb"
  !endif
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Install the service
  DetailPrint 'Exec: aevora-service.exe install'
  nsExec::Exec '"$INSTDIR\aevora-service.exe" install'
  Pop $0
  ${If} $0 != 0
    DetailPrint "Aevora task registration failed with code $0; restoring the previous installation."
    Call AevoraRollbackInstall
    ${If} $AevoraRecoveryFailed == "1"
      Abort "Aevora task registration failed and the previous files could not be fully restored. Old files remain as *.aevora-old; close Aevora and run this installer again to recover, or use Apps & Features to repair/uninstall Aevora."
    ${ElseIf} $AevoraRegistered == "1"
      Abort "Aevora task registration failed. The previous installation files and registration were restored; close Aevora and retry or repair Aevora before use."
    ${Else}
      Abort "Aevora task registration failed. Partial files were removed; retry the installation."
    ${EndIf}
  ${EndIf}
  !insertmacro UPDATEFILEASSOC
  ; Only a fully successful installation clears the pending marker and old backups.
  Call AevoraCommitInstall
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Gracefully stop the service
  DetailPrint 'Exec: aevora-service.exe stop'
  nsExec::Exec '"$INSTDIR\aevora-service.exe" stop'
  Pop $0
  ${If} $0 != 0
    Abort "Aevora could not safely stop or restore the desktop. Repair or retry before uninstalling."
  ${EndIf}
  ; Remove the service
  DetailPrint 'Exec: aevora-service.exe uninstall'
  nsExec::Exec '"$INSTDIR\aevora-service.exe" uninstall'
  Pop $0
  ${If} $0 != 0
    Abort "Aevora task removal failed."
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$INSTDIR\aevora_hook.dll"
  Delete "$INSTDIR\SHA256SUMS"
  Delete "$INSTDIR\aevora.pdb"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\NOTICE"
  Delete "$INSTDIR\THIRD_PARTY_NOTICES.md"
  Delete "$INSTDIR\license-inventory.json"
  Delete "$INSTDIR\THIRD_PARTY_LICENSES.txt"

  ; Remove any staged backup left by an interrupted in-place maintenance operation.
  Call un.AevoraCleanupBackups

  ; Refresh file associations icons
  !insertmacro UPDATEFILEASSOC
!macroend
