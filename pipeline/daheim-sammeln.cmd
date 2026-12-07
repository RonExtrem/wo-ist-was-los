@echo off
rem Sammelt die Quellen, die GitHub nicht erreicht (NUR_DAHEIM in pipeline/lauf.ts), von Michis PC aus.
rem Läuft wöchentlich über die Windows-Aufgabenplanung („Wo is wos los - Steiermark sammeln“, So 20:00).
rem Protokoll: %LOCALAPPDATA%\WoIsWosLos\steiermark.log
cd /d "%~dp0.."
if not exist "%LOCALAPPDATA%\WoIsWosLos" mkdir "%LOCALAPPDATA%\WoIsWosLos"
"C:\Program Files\nodejs\node.exe" --env-file=.env.local pipeline/lauf.ts --quelle=steiermark-tourismus > "%LOCALAPPDATA%\WoIsWosLos\steiermark.log" 2>&1
