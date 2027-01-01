@echo off
title Pejvak - Manager sharing
node "%~dp0pc-preview.cjs" --manager --sign-in
if errorlevel 1 pause
