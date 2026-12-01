# PanindaTrack - Local Server Launcher (PowerShell)
# Right-click this file → "Run with PowerShell"

Write-Host "=========================================" -ForegroundColor Green
Write-Host "   PanindaTrack - Local Server Launcher" -ForegroundColor Green
Write-Host "=========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Starting server..." -ForegroundColor Yellow
Write-Host ""
Write-Host "Once you see 'Server running on http://localhost:3000'" -ForegroundColor Cyan
Write-Host "Open your browser and go to: http://localhost:3000" -ForegroundColor Cyan
Write-Host ""
Write-Host "Press Ctrl+C to stop the server" -ForegroundColor Gray
Write-Host "=========================================" -ForegroundColor Green
Write-Host ""

Set-Location $PSScriptRoot
npm run dev

Write-Host ""
Write-Host "Server stopped." -ForegroundColor Red
Read-Host "Press Enter to exit"