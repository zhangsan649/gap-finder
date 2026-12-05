@echo off
chcp 65001 >nul
cd /d "%~dp0"
where gh >nul 2>nul
if errorlevel 1 (
  echo [提示] 未检测到 gh CLI，请先到 https://cli.github.com/ 安装
  pause
  exit /b 1
)
if not exist ".git" (
  git init -q
  git add -A
  git commit -q -m "gap-finder full delivery"
)
gh auth status >nul 2>nul
if errorlevel 1 (
  echo [提示] 需要先登录 GitHub（浏览器会弹出，仅一次）...
  gh auth login
)
gh repo create gap-finder --public --source=. --push
echo.
echo ================================================
echo 完成！上方显示的仓库网址，复制后发回给我即可
echo ================================================
pause
