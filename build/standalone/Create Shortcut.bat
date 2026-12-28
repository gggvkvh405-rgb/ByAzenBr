@echo off
rem ByAzen - создать ярлык на рабочем столе с нашей чёрно-белой иконкой
setlocal
set "TARGET=%~dp0ByAzen.exe"
set "ICON=%~dp0ByAzen.ico"
set "WORKDIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $lnk = $ws.CreateShortcut((Join-Path $desk 'ByAzen.lnk')); $lnk.TargetPath = '%TARGET%'; $lnk.WorkingDirectory = '%WORKDIR%'; $lnk.IconLocation = '%ICON%,0'; $lnk.Description = 'ByAzen'; $lnk.Save(); Write-Host ('shortcut: ' + (Join-Path $desk 'ByAzen.lnk'))"
if errorlevel 1 (
  echo Could not create the shortcut. Run ByAzen.exe directly instead.
) else (
  echo Done. Look for "ByAzen" on your Desktop.
)
endlocal
pause
