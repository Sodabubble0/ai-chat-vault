@echo off
chcp 65001 >nul
echo.
python "%~dp0native-host\install_host.py" %*
echo.
pause
