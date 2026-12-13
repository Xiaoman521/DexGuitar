@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (python -I install.py) else (py -3 -I install.py)
pause
