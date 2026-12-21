@echo off
setlocal
cd /d "%~dp0"
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" exit /b 1
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSROOT=%%i"
if not defined VSROOT exit /b 2
call "%VSROOT%\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 exit /b 3
set "OUT=build"
if not "%~1"=="" set "OUT=%~1"
if not exist "%OUT%" mkdir "%OUT%"
cl /nologo /std:c++20 /O2 /W4 /EHsc /MT /utf-8 /c file_shelf.cpp /Fo:"%OUT%\file_shelf.obj"
if errorlevel 1 exit /b 4
link /nologo /subsystem:console /out:"%OUT%\file-shelf-test.exe" "%OUT%\file_shelf.obj" ole32.lib shell32.lib shlwapi.lib comctl32.lib dwmapi.lib user32.lib gdi32.lib uuid.lib
if errorlevel 1 exit /b 5
link /nologo /subsystem:windows /entry:wmainCRTStartup /out:"%OUT%\file-shelf-lab.exe" "%OUT%\file_shelf.obj" ole32.lib shell32.lib shlwapi.lib comctl32.lib dwmapi.lib user32.lib gdi32.lib uuid.lib
exit /b %errorlevel%

