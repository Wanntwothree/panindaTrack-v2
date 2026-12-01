@echo off
title PanindaTrack Server
color 0A
echo.
echo =========================================
echo   PanindaTrack - Local Server Launcher
echo =========================================
echo.
echo Starting server...
echo.
echo Once you see "Server running on http://localhost:3000"
echo Open your browser and go to: http://localhost:3000
echo.
echo Press Ctrl+C to stop the server
echo =========================================
echo.

cd /d "%~dp0"
npm run dev

echo.
echo Server stopped.
pause