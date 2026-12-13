@echo off
setlocal
node "%~dp0connect-usb.mjs" %*
if errorlevel 1 pause
