@echo off
setlocal
pushd "%~dp0" || exit /b 1
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; try { Add-Type -Path (Join-Path (Get-Location).Path 'LanceurWindows.cs'); $types=@{}; (Get-Content -Raw -Encoding UTF8 -LiteralPath 'dist/offline-assets.json' | ConvertFrom-Json).files | ForEach-Object { $types[$_.path]=$_.mime }; exit [HimeServer]::Run((Get-Location).Path,$types) } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }"
set "hime_result=%errorlevel%"
popd
if not "%hime_result%"=="0" if not "%HIME_NO_BROWSER%"=="1" pause
exit /b %hime_result%
