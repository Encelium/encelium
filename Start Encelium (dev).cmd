@echo off
setlocal
rem Double-click to start Encelium in development mode.
rem Uses npm.cmd, so it works even when PowerShell blocks scripts, and finds
rem Node.js even in windows opened before Node.js was installed.
cd /d "%~dp0"
rem Keep this preview separate from the installed app's session and files.
if not defined ENCELIUM_PROFILE_DIR set "ENCELIUM_PROFILE_DIR=%APPDATA%\Encelium Dev"
if not exist "%ENCELIUM_PROFILE_DIR%\." (
  mkdir "%ENCELIUM_PROFILE_DIR%" || (pause & exit /b 1)
)
where npm.cmd >nul 2>nul || (
  if exist "%ProgramFiles%\nodejs\npm.cmd" (
    set "PATH=%ProgramFiles%\nodejs;%PATH%"
  ) else (
    echo Node.js was not found. Install it, then open this file again.
    pause
    exit /b 1
  )
)
if not exist node_modules (
  echo First run: installing packages...
  call npm.cmd install || (pause & exit /b 1)
)
echo Opening Encelium Dev from "%~dp0".
call npm.cmd run app
if errorlevel 1 pause
