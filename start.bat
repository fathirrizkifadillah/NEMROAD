@echo off
title NEMROAD - AI Road Inspection Launcher
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
if errorlevel 1 (
    echo.
    echo [NEMROAD] Launcher berhenti dengan error. Tekan tombol apa saja untuk menutup...
    pause >nul
)
