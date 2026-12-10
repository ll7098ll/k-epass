@echo off
chcp 65001 >nul 2>&1
title K-EPASS 교육정책 분석평가 지원시스템

echo ============================================================
echo   K-EPASS 교육정책 분석평가 지원시스템
echo   Korea Educational Policy Analysis ^& Support System
echo ============================================================
echo.

:: 작업 디렉토리를 스크립트 위치로 설정
cd /d "%~dp0"

:: 1. Python 가상환경 확인 및 활성화
if exist ".venv\Scripts\activate.bat" (
    echo [1/4] 가상환경(.venv) 확인 완료.
    call .venv\Scripts\activate.bat
) else if exist "backend\venv\Scripts\activate.bat" (
    echo [1/4] 가상환경(backend\venv) 확인 완료.
    call backend\venv\Scripts\activate.bat
) else (
    echo [1/4] Python 가상환경을 생성합니다...
    where uv >nul 2>&1
    if not errorlevel 1 (
        uv venv .venv
        call .venv\Scripts\activate.bat
        uv pip install -r backend\requirements.txt
    ) else (
        python -m venv .venv
        call .venv\Scripts\activate.bat
    )
)

pip install -r backend\requirements.txt -q >nul 2>&1
if errorlevel 1 (
    echo       의존성 설치 중 오류가 발생했습니다. 수동으로 확인하세요.
) else (
    echo       의존성 확인 완료.
)

:: 3. 프론트엔드 빌드 확인
if not exist "frontend\dist" (
    echo [3/4] 프론트엔드를 빌드합니다 (최초 1회)...
    cd frontend
    if not exist "node_modules" (
        echo       npm 패키지를 설치합니다...
        call npm install
    )
    call npm run build
    if errorlevel 1 (
        echo [오류] 프론트엔드 빌드에 실패했습니다.
        cd ..
        pause
        exit /b 1
    )
    cd ..
    echo       프론트엔드 빌드 완료.
) else (
    echo [3/4] 프론트엔드 빌드 확인 완료.
)

:: 4. FastAPI 서버 시작
echo [4/4] K-EPASS 서버를 시작합니다...
echo.
echo   접속 주소: http://localhost:8000
echo   종료하려면 이 창에서 Ctrl+C를 누르세요.
echo ============================================================
echo.

:: 3초 후 브라우저 열기 (백그라운드)
start /b cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:8000"

:: 서버 실행 (로컬 전용 127.0.0.1 바인딩)
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
