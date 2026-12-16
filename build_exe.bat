@echo off
setlocal
cd /d "%~dp0"

echo [1/3] Frontend build...
where npm >nul 2>&1
if errorlevel 1 (
    if not exist "frontend\dist\index.html" (
        echo [ERROR] npm not found and frontend\dist missing. Install Node.js first.
        pause
        exit /b 1
    )
    echo       npm not found - using existing frontend\dist
) else (
    pushd frontend
    if not exist node_modules call npm install
    call npm run build
    if errorlevel 1 (
        popd
        echo [ERROR] Frontend build failed.
        pause
        exit /b 1
    )
    popd
)

echo [2/3] Installing build tools...
uv pip install --python .venv\Scripts\python.exe -r backend\requirements.txt pyinstaller -q

echo [3/3] Building executable...
.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean --onefile --console ^
  --name K-EPASS ^
  --paths "%~dp0backend" ^
  --add-data "%~dp0frontend\dist;frontend_dist" ^
  --collect-submodules agents --collect-submodules scrapers --collect-submodules parsers --collect-submodules exporters ^
  --collect-submodules uvicorn --collect-submodules apscheduler ^
  --exclude-module playwright ^
  --distpath release --workpath build\pyinstaller --specpath build ^
  "%~dp0backend\launcher.py"
if errorlevel 1 (
    echo [ERROR] PyInstaller build failed.
    pause
    exit /b 1
)

echo.
echo Done: release\K-EPASS.exe
pause
