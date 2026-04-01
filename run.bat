@echo off
chcp 65001 >nul
echo === QQ邮箱新闻链接提取器 ===
echo.
cd /d "%~dp0"
node dist\index.js
echo.
pause
