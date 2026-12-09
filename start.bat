@echo off
rem Home Arcade launcher (Windows). Starts a tiny local web server and opens Chrome/Edge full-screen.
cd /d "%~dp0"
where python >nul 2>nul && (start "Home Arcade server" /min python -m http.server 8765) || (start "Home Arcade server" /min py -m http.server 8765)
timeout /t 2 >nul
set "URL=http://localhost:8765/index.html"
set "FLAGS=--kiosk --autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream --no-first-run"
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" %FLAGS% --user-data-dir="%LOCALAPPDATA%\HomeArcadeChrome" %URL%
) else if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
  start "" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" %FLAGS% --user-data-dir="%LOCALAPPDATA%\HomeArcadeChrome" %URL%
) else (
  start "" msedge %FLAGS% --user-data-dir="%LOCALAPPDATA%\HomeArcadeEdge" %URL%
)
