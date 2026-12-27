@echo off
setlocal
cd /d "%~dp0"
if not exist "tools\vocal_server.py" goto missing
where ffmpeg >nul 2>nul || goto missing
where ffprobe >nul 2>nul || goto missing
where deno >nul 2>nul || echo YouTube peut limiter la qualite sans Deno. Consulte LIENS-VIDEO.md.
set "PYTHON=.venv\Scripts\python.exe"
if exist "%PYTHON%" (
    "%PYTHON%" -c "import yt_dlp" >nul 2>nul && goto launch
)
echo Pour lire les liens, Hime doit installer yt-dlp dans le dossier .venv du studio.
choice /C ON /N /M "Installer maintenant depuis PyPI ? [O/N] "
if errorlevel 2 exit /b
if errorlevel 1 goto setup
exit /b
:setup
if not exist "%PYTHON%" (
    py -3 -m venv .venv || goto missing
)
"%PYTHON%" -m pip install -U "yt-dlp[default]" || goto missing
:launch
echo Garde cette fenetre ouverte pendant le montage. Ctrl+C pour arreter.
"%PYTHON%" tools\vocal_server.py --open
if errorlevel 1 pause
exit /b
:missing
echo Verifie que le dossier est extrait, que Python et FFmpeg avec ffprobe sont installes et accessibles.
echo Voir le guide LIENS-VIDEO.md dans le dossier du studio.
pause
exit /b 1
