!macro NSIS_HOOK_PREINSTALL
  ; Refuse occupied destinations. Never invoke a legacy uninstaller or erase a directory tree.
  ReadRegStr $0 SHCTX "${UNINSTKEY}" "InstallLocation"
  ${If} $0 != ""
  ${AndIf} $0 != '$\"$INSTDIR$\"'
    Abort "Use the registered Aevora installation directory."
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\seelen-ui.exe"
  ${OrIf} ${FileExists} "$INSTDIR\slu-service.exe"
    Abort "Choose an empty folder separate from Seelen UI or legacy Aevora."
  ${EndIf}
  ${If} $0 == ""
    FindFirst $1 $2 "$INSTDIR\*"
    aevora_check_dir:
      StrCmp $2 "" aevora_dir_done
      StrCmp $2 "." aevora_dir_next
      StrCmp $2 ".." aevora_dir_next
      FindClose $1
      Abort "Choose an empty folder for Aevora."
    aevora_dir_next:
      FindNext $1 $2
      Goto aevora_check_dir
    aevora_dir_done:
    FindClose $1
  ${Else}
    nsExec::Exec '"$INSTDIR\aevora-service.exe" stop'
    Pop $0
  ${EndIf}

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
    Abort "Aevora task registration failed. Repair or uninstall before use."
  ${EndIf}
  !insertmacro UPDATEFILEASSOC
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

  ; Refresh file associations icons
  !insertmacro UPDATEFILEASSOC
!macroend
