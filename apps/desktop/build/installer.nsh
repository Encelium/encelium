# Install for everyone on the computer (in Program Files) when Windows gives permission;
# if the person says No, or can't give it, install just for them instead (no admin needed).
# electron-builder's one-click installer only does one or the other, so these hooks add the switch.

# Close ${APP_EXECUTABLE_FILENAME} and wait until it is really gone: a running app keeps its
# files locked (the exe, the dlls, the .pak files), so neither an update nor an uninstall can
# replace or remove them while it lives. The app runs elevated (it offers admin rights at
# launch), so a machine-wide uninstall must elevate before trying to close it.
# taskkill: 0 = killed this round, 128 = no such process (gone). Retry until it reports gone.
!macro WaitForAppGone
  StrCpy $R8 0
  ${Do}
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
    Pop $R9
    ${If} $R9 == 0
      Sleep 400   # killed something; give Windows a moment, then confirm nothing is left
    ${ElseIf} $R9 == 128
      ${ExitDo}   # no process answers any more: really gone
    ${Else}
      Sleep 400   # couldn't ask (not elevated, another user): keep trying a few times
    ${EndIf}
    IntOp $R8 $R8 + 1
    ${If} $R8 >= 24
      ${ExitDo}   # ~10 s: whatever still holds the files is scheduled away by /REBOOTOK
    ${EndIf}
  ${Loop}
!macroend

!ifndef BUILD_UNINSTALLER
  # Runs first in .onInit, before the one-installer-at-a-time lock, so the elevated copy can take the lock.
  !macro preInit
    ${IfNot} ${UAC_IsInnerInstance}
    ${AndIfNot} ${UAC_IsAdmin}
      !insertmacro UAC_RunElevated
      ${If} $0 == 0
      ${AndIf} $1 == 1
        # The elevated copy did the install (or showed its own error). Nothing left to do here.
        SetErrorLevel $2
        Quit
      ${EndIf}
      # Refused (1223), not possible, or failed: carry on as a per-user install.
    ${EndIf}
  !macroend

  # Runs after the per-user setup; switches to "everyone" when we have admin rights.
  !macro customInit
    ${If} ${UAC_IsAdmin}
      # A running copy (this install or an older one, Program Files or per-user) would keep
      # its files locked, and half the update would silently fail. Close it first.
      !insertmacro WaitForAppGone

      StrCpy $installMode all
      SetShellVarContext all
      ReadRegStr $0 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $0 != ""
        StrCpy $INSTDIR $0
      ${Else}
        StrCpy $INSTDIR "$PROGRAMFILES64\${PRODUCT_FILENAME}"
      ${EndIf}

      # An older "just for me" copy would leave a second Encelium behind: remove it quietly
      # (its settings and chats are kept: they live in the user's AppData, not next to the app).
      ReadRegStr $0 HKCU "${UNINSTALL_REGISTRY_KEY}" QuietUninstallString
      ReadRegStr $1 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $0 != ""
      ${AndIf} $1 != ""
      ${AndIf} ${FileExists} "$1\${APP_EXECUTABLE_FILENAME}"
        ExecWait '$0 _?=$1'
        RMDir /r "$1"
        DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
        DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
      ${EndIf}
    ${Else}
      # Just for this user: a folder named "Encelium", not the package name "@enceliumdesktop"
      # (an existing install keeps its folder).
      ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $0 == ""
        StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${PRODUCT_FILENAME}"
      ${EndIf}
    ${EndIf}
  !macroend
!else
  Var UninstallDirectory
  Var MachineUninstall

  # NSIS passes the original directory to its temporary copy. Save it before
  # electron-builder's one-click initMultiUser switches to per-user mode.
  !macro customCheckAppRunning
    StrCpy $UninstallDirectory $INSTDIR
    ReadRegStr $R2 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R2 != ""
    ${AndIf} $R2 == $UninstallDirectory
      StrCpy $MachineUninstall 1
      ${IfNot} ${UAC_IsAdmin}
        # Start the installed executable and let NSIS create an elevated temporary copy.
        ${GetParameters} $R0
        ClearErrors
        ExecShell "runas" "$R2\${UNINSTALL_FILENAME}" '/S $R0'
        ${If} ${Errors}
          MessageBox MB_OK|MB_ICONSTOP "Encelium needs administrator permission to uninstall." /SD IDOK
          SetErrorLevel 1
        ${EndIf}
        Quit
      ${EndIf}
    ${EndIf}
    !insertmacro WaitForAppGone
  !macroend

  !macro customUnInit
    StrCpy $INSTDIR $UninstallDirectory
    ${If} $MachineUninstall == 1
      StrCpy $installMode all
      SetShellVarContext all
    ${EndIf}
    # Release the working directory before removing the installation directory.
    SetOutPath "$TEMP"
  !macroend

  !macro customUnInstall
    ${IfNot} ${isUpdated}
      RMDir /r "$INSTDIR"
      ${If} ${FileExists} "$INSTDIR"
        Sleep 1000
        RMDir /REBOOTOK /r "$INSTDIR"
      ${EndIf}
    ${EndIf}
  !macroend
!endif
