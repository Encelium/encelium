@echo off
setlocal
set "ENCELIUM_REPO=%~dp0"
where node.exe >nul 2>nul || set "PATH=%ProgramFiles%\nodejs;%PATH%"
if not exist "%ENCELIUM_REPO%apps\cli\dist\encelium.mjs" (
  pushd "%ENCELIUM_REPO%" || exit /b 1
  call npm.cmd run build -w @encelium/cli
  if errorlevel 1 (
    popd
    exit /b 1
  )
  popd
)
node "%ENCELIUM_REPO%apps\cli\dist\encelium.mjs" %*
