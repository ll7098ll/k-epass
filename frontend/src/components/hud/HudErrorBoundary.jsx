import React from 'react';
import { RotateCcw } from 'lucide-react';

/**
 * 경량 오류 경계 (lazy 청크 실패 또는 런타임 예외 시 전체 콕핏 백화 방지)
 * - 부모에서 key를 변경하면 자동으로 상태가 초기화됩니다.
 */
export default class HudErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      if (this.props.inline) {
        return null;
      }
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="hud-mono-label text-[var(--status-alert)]">MODULE RECOVERY</div>
          <p className="text-[13px] text-[var(--text-secondary)]">
            화면 모듈을 불러오는 중 일시적인 오류가 발생했습니다.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, error: null })}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-semibold text-[var(--text-inverse)] hover:bg-[var(--accent-hover)]"
          >
            <RotateCcw size={12.5} />
            <span>다시 시도</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
