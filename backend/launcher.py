"""K-EPASS 실행파일(.exe) 진입점.

서버를 127.0.0.1 에서 띄우고 브라우저를 자동으로 연다.
콘솔 창을 닫으면 프로그램이 종료된다.
"""
import os
import socket
import sys
import threading
import time
import webbrowser

# PyInstaller onefile 환경에서도 backend 모듈(import main 등)을 찾을 수 있도록 경로 보정
if getattr(sys, "frozen", False):
    sys.path.insert(0, sys._MEIPASS)  # type: ignore[attr-defined]
    os.chdir(os.path.dirname(os.path.abspath(sys.executable)))
else:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def _find_port(preferred: int = 8000) -> int:
    for port in [preferred, *range(8001, 8021)]:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _open_browser_when_ready(url: str, port: int) -> None:
    for _ in range(120):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                webbrowser.open(url)
                return
        time.sleep(0.5)


def main() -> None:
    import uvicorn
    from main import app

    port = _find_port()
    url = f"http://127.0.0.1:{port}"
    print("=" * 60)
    print("  K-EPASS 교육정책 분석평가 지원시스템")
    print(f"  접속 주소: {url}")
    print("  종료하려면 이 창을 닫거나 Ctrl+C 를 누르세요.")
    print("=" * 60)

    threading.Thread(target=_open_browser_when_ready, args=(url, port), daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=port, reload=False, log_level="info")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # 창이 바로 닫혀 오류를 못 보는 일을 방지
        import traceback
        traceback.print_exc()
        input(f"\n[오류] {exc}\n엔터를 누르면 종료합니다...")
