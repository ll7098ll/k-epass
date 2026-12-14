import asyncio
import datetime
import json
import threading
from typing import Any, AsyncGenerator


class RealtimeEventBus:
    """
    백그라운드 수집 스레드(동기)에서 발생한 실시간 이벤트를
    FastAPI SSE 스트림(비동기) 클라이언트들에게 안전하게 브로드캐스트하는 경량 이벤트 버스.
    """

    def __init__(self, max_queue_size: int = 100):
        self._lock = threading.Lock()
        self._subscribers: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue]] = []
        self._max_queue_size = max_queue_size

    def subscribe(self, loop: asyncio.AbstractEventLoop) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=self._max_queue_size)
        with self._lock:
            self._subscribers.append((loop, queue))
        return queue

    def unsubscribe(self, queue: asyncio.Queue) -> None:
        with self._lock:
            self._subscribers = [(lp, q) for (lp, q) in self._subscribers if q is not queue]

    def subscriber_count(self) -> int:
        with self._lock:
            return len(self._subscribers)

    def publish(self, event_type: str, payload: dict[str, Any]) -> None:
        """어느 스레드에서 호출해도 안전하게 모든 SSE 구독자에게 이벤트 전달"""
        envelope = {
            "event": event_type,
            "ts": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "data": payload,
        }
        with self._lock:
            targets = list(self._subscribers)

        for loop, queue in targets:
            if loop.is_closed():
                continue
            try:
                loop.call_soon_threadsafe(self._enqueue_nowait, queue, envelope)
            except RuntimeError:
                # 이벤트 루프가 종료 중인 경우 무시
                continue

    @staticmethod
    def _enqueue_nowait(queue: asyncio.Queue, item: dict[str, Any]) -> None:
        if queue.full():
            try:
                queue.get_nowait()  # 가장 오래된 이벤트 drop하여 백프레셔 방지
            except asyncio.QueueEmpty:
                pass
        try:
            queue.put_nowait(item)
        except asyncio.QueueFull:
            pass

    async def stream(self, request, initial_payload: dict[str, Any]) -> AsyncGenerator[str, None]:
        """FastAPI StreamingResponse용 SSE 제너레이터"""
        loop = asyncio.get_running_loop()
        queue = self.subscribe(loop)
        try:
            # 최초 연결 확인 이벤트 즉시 송신
            init_msg = json.dumps(initial_payload, ensure_ascii=False, default=str)
            yield f"event: connected\ndata: {init_msg}\n\n"

            while True:
                if await request.is_disconnected():
                    break
                try:
                    envelope = await asyncio.wait_for(queue.get(), timeout=25.0)
                    event_name = envelope["event"]
                    data_str = json.dumps(envelope["data"], ensure_ascii=False, default=str)
                    yield f"event: {event_name}\ndata: {data_str}\n\n"
                except asyncio.TimeoutError:
                    # 연결 유지용 SSE heartbeat
                    yield ": ping\n\n"
        finally:
            self.unsubscribe(queue)


# 전역 싱글톤 이벤트 버스
event_bus = RealtimeEventBus()
