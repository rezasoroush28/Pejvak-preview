@echo off
title Pejvak - PC preview
node "%~dp0pc-preview.cjs"
if errorlevel 1 pause
