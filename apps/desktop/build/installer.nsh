# Install for everyone on the computer (in Program Files) when Windows gives permission;
# if the person says No, or can't give it, install just for them instead (no admin needed).
# electron-builder's one-click installer only does one or the other, so these hooks add the switch.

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
!endif

# The uninstaller. Two things used to leave the folder behind in Program Files:
#  1. A running app keeps its files locked (the exe, the dlls, the .pak files), so deleting
#     them fails. The app is closed first, whatever kind of uninstall this is.
#  2. The uninstaller exe itself sits in the install folder and can't delete its own file
#     while running. The elevated pass therefore hands the work to a temporary copy and
#     quits; the folder is then free to be removed completely.
!macro customUnInit
  # Close the app first. /T takes its child processes with it; failing quietly (it wasn't
  # running) is fine. A moment's wait for Windows to let go of the files.
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $R9
  Sleep 800

  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/allusers" $R1
  ${IfNot} ${Errors}
    ${If} $EXEDIR == $INSTDIR
      # Still the copy inside the install folder (re-launched by the elevation step below):
      # hand the work to a temporary copy and stop. That copy finishes the removal, and the
      # folder — this file included — can be deleted completely.
      StrCpy $R2 "$TEMP\enc-uninstall.exe"
      ClearErrors
      CopyFiles /SILENT "$EXEPATH" "$R2"
      ${IfNot} ${Errors}
        Exec '"$R2" /allusers /S _?=$INSTDIR'
        Quit
      ${EndIf}
      # (A failed copy falls through and uninstalls from here; the folder is left behind.)
    ${EndIf}
    ${IfNot} ${UAC_IsAdmin}
      # Rare: an everyone-uninstall without admin rights. Ask once; the elevated copy hops
      # out to a temporary file above and does the work.
      ExecShell "runas" "$EXEPATH" '/allusers /S _?=$INSTDIR'
      ${If} $0 <= 32
        MessageBox MB_OK "Encelium needs your permission to remove itself. Run the uninstaller again and allow it."
      ${EndIf}
      Quit
    ${EndIf}
    StrCpy $installMode all
    SetShellVarContext all
  ${Else}
    # No /allusers: this is the one a person launches (Apps & features, Start menu).
    ReadRegStr $R2 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R2 != ""
    ${AndIf} $INSTDIR == $R2
      # Installed for everyone: removing it needs admin rights.
      ${IfNot} ${UAC_IsAdmin}
        # Run an elevated copy of this uninstaller from a temporary file (not from the
        # install folder, which would keep it alive), then stop. The copy does everything
        # quietly; the original quits so its file can be deleted too.
        StrCpy $R2 "$TEMP\enc-uninstall.exe"
        ClearErrors
        CopyFiles /SILENT "$EXEPATH" "$R2"
        ExecShell "runas" "$R2" '/allusers /S _?=$INSTDIR'
        ${If} ${Errors}
        ${OrIf} $0 <= 32
          MessageBox MB_OK "Encelium needs your permission to remove itself. Run the uninstaller again and allow it."
        ${EndIf}
        Quit
      ${EndIf}
      StrCpy $installMode all
      SetShellVarContext all
    ${EndIf}
  ${EndIf}
!macroend

# After the removal: nothing of the app should be left in its folder.
!macro customUnInstall
  # The elevated pass runs from a temporary copy of the uninstaller; it can't delete its own
  # file while running, so Windows removes it at the next restart (the ordinary uninstaller
  # handles its copy the same way).
  Delete /REBOOTOK "$EXEPATH"
  # If a locked file survived anyway, try the folder once more now that the app is closed.
  RMDir /r "$INSTDIR"
!macroend
