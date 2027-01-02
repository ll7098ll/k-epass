import React, { useState, useEffect } from 'react';
import {
  Bot,
  Send,
  Settings2,
  X,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect } from '../ui/Select';
import { AppSwitch } from '../ui/Controls';
import { apiFetch, IS_STATIC_MODE } from '../../api/client';
import { cn } from '../../lib/cn';

const PROVIDER_OPTIONS = [
  { value: 'none', label: '사용 안 함 (Zero API Key 순수 사실 모드)' },
  { value: 'ollama', label: 'Ollama 로컬 서버 (127.0.0.1:11434)' },
  { value: 'openai_compat', label: 'LM Studio / OpenAI 호환 로컬 서버' },
];

const MCP_SNIPPET = `{
  "mcpServers": {
    "k-epass": {
      "command": "python",
      "args": ["backend/mcp_server.py"]
    }
  }
}`;

export default function AiAssistantModal({
  isOpen,
  onClose,
  onOpenPolicyById,
  onConfigChanged,
  onNotify,
  initialQuestion = '',
}) {
  const [tab, setTab] = useState('ask'); // 'ask' | 'settings' | 'mcp'
  const [question, setQuestion] = useState(() => initialQuestion || '');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState([]);

  // 로컬 AI 설정 상태
  const [provider, setProvider] = useState('none');
  const [baseUrl, setBaseUrl] = useState('http://127.0.0.1:11434');
  const [modelName, setModelName] = useState('qwen2.5:7b');
  const [enabled, setEnabled] = useState(false);
  const [strictMode, setStrictMode] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedMcp, setCopiedMcp] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    apiFetch('/api/ai/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (!cfg) return;
        setProvider(cfg.provider || 'none');
        setBaseUrl(cfg.base_url || 'http://127.0.0.1:11434');
        setModelName(cfg.model_name || 'qwen2.5:7b');
        setEnabled(Boolean(cfg.enabled));
        setStrictMode(Boolean(cfg.zero_ai_strict_mode));
      })
      .catch(() => {});
  }, [isOpen]);

  const handleAsk = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 2 || asking) return;
    setAsking(true);
    try {
      const res = await apiFetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      if (res.ok) {
        const data = await res.json();
        setQaHistory((prev) => [data, ...prev]);
        setQuestion('');
      } else if (onNotify) {
        onNotify('질의응답 처리 중 오류가 발생했습니다.', 'error');
      }
    } finally {
      setAsking(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          base_url: baseUrl,
          model_name: modelName,
          enabled,
          zero_ai_strict_mode: strictMode,
        }),
      });
      if (res.ok) {
        const result = await res.json();
        setTestResult(result);
        if (result.models?.length > 0 && !result.models.includes(modelName)) {
          setModelName(result.models[0]);
        }
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const res = await apiFetch('/api/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          base_url: baseUrl,
          model_name: modelName,
          enabled: enabled && provider !== 'none',
          zero_ai_strict_mode: strictMode,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        if (onConfigChanged) onConfigChanged(updated);
        if (onNotify) onNotify('로컬 AI 설정을 저장했습니다.', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopyMcp = async () => {
    try {
      await navigator.clipboard.writeText(MCP_SNIPPET);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 2000);
    } catch {}
  };

  const SAMPLE_QUESTIONS = [
    'AI 디지털교과서 관련 최신 교육부·시도교육청 정책 정리해줘',
    '늘봄학교와 유보통합 추진 동향은?',
    '수능 및 대입 개편 주요 정책을 근거와 함께 알려줘',
  ];

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClass="max-w-[680px]"
      ariaLabel="정책 어시스턴트 및 로컬 AI · MCP 설정"
    >
      {/* 헤더 */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Bot size={16} />
          </span>
          <div>
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)] leading-tight">
              정책 인텔리전스 어시스턴트 · 로컬 AI & MCP
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              근거 문서([#ID]) 인용 기반 Q&A · 선택형 Ollama/LM Studio · K-EPASS Local MCP Server
            </p>
          </div>
        </div>
        <Button variant="ghost" size="iconSm" onClick={onClose} aria-label="닫기">
          <X size={17} />
        </Button>
      </div>

      {/* 탭 */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-2.5">
        <div className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
          {[
            { id: 'ask', label: '정책 Q&A', icon: Sparkles },
            { id: 'settings', label: '로컬 AI 설정', icon: Settings2 },
            { id: 'mcp', label: 'MCP 서버 연동', icon: Terminal },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'inline-flex h-7.5 items-center gap-1.5 rounded-[7px] px-3 text-[12px] font-medium transition-all',
                  tab === t.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                <Icon size={12.5} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <Badge variant={enabled && !strictMode && provider !== 'none' ? 'ok' : 'neutral'} size="xs">
          {strictMode
            ? '순수 사실 모드 (Strict)'
            : enabled && provider !== 'none'
              ? `${provider} (${modelName})`
              : 'Zero AI 사실 추출'}
        </Badge>
      </div>

      {/* 본문 */}
      <div className="max-h-[480px] overflow-y-auto px-5 py-4 flex flex-col gap-4">
        {tab === 'ask' && (
          <>
            <form onSubmit={handleAsk} className="flex items-center gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="수집된 42개 채널 정책 DB를 바탕으로 질문하세요..."
                className="h-10 flex-1 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <Button type="submit" variant="primary" size="md" disabled={asking || question.trim().length < 2}>
                <Send size={13.5} />
                <span>{asking ? '분석 중...' : '질문'}</span>
              </Button>
            </form>

            {qaHistory.length === 0 ? (
              <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex flex-col gap-2">
                <span className="text-[12px] font-bold text-[var(--text-secondary)]">예시 질문</span>
                <div className="flex flex-col gap-1.5">
                  {SAMPLE_QUESTIONS.map((sq) => (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => setQuestion(sq)}
                      className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left text-[12.5px] text-[var(--text-primary)] hover:border-[var(--accent-border)]"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {qaHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-[var(--text-primary)]">Q. {item.question}</span>
                      <Badge variant={item.mode === 'local_llm' ? 'accent' : 'ok'} size="xs">
                        {item.mode === 'local_llm' ? `로컬 AI · ${item.provider}` : '100% 원문 사실 추출'}
                      </Badge>
                    </div>
                    <div className="whitespace-pre-wrap text-[12.5px] leading-[1.7] text-[var(--text-secondary)]">
                      {item.answer}
                    </div>
                    {Array.isArray(item.citations) && item.citations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                        {item.citations.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              onClose();
                              if (onOpenPolicyById) onOpenPolicyById(c.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                          >
                            <span>[#{c.id}]</span>
                            <span className="max-w-[180px] truncate">{c.source_name} · {c.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'settings' && (
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3">
              <div>
                <div className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--text-primary)]">
                  <ShieldCheck size={14} className="text-[var(--status-ok)]" />
                  <span>순수 사실 모드 (Zero AI Strict Mode)</span>
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  켜두면 모든 AI 호출을 차단하고 100% 원문 발췌·통계만 표시합니다.
                </p>
              </div>
              <AppSwitch checked={strictMode} onCheckedChange={setStrictMode} ariaLabel="순수 사실 모드" />
            </div>

            {!IS_STATIC_MODE && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-bold text-[var(--text-secondary)]">로컬 AI 프로바이더</span>
                  <AppSelect
                    value={provider}
                    onValueChange={(v) => {
                      setProvider(v);
                      if (v === 'ollama') setBaseUrl('http://127.0.0.1:11434');
                      else if (v === 'openai_compat') setBaseUrl('http://127.0.0.1:1234/v1');
                      if (v === 'none') setEnabled(false);
                    }}
                    options={PROVIDER_OPTIONS}
                    ariaLabel="로컬 AI 프로바이더"
                    fullWidth
                  />
                </div>

                {provider !== 'none' && (
                  <>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <span className="text-[11.5px] font-bold text-[var(--text-secondary)]">로컬 서버 주소</span>
                        <input
                          type="text"
                          value={baseUrl}
                          onChange={(e) => setBaseUrl(e.target.value)}
                          className="h-9 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[11.5px] font-bold text-[var(--text-secondary)]">모델명</span>
                        <input
                          type="text"
                          value={modelName}
                          onChange={(e) => setModelName(e.target.value)}
                          placeholder="qwen2.5:7b 또는 exaone3.5"
                          className="h-9 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5">
                      <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        로컬 AI 번역 · 4요소 요약 · RAG 활성화
                      </span>
                      <AppSwitch checked={enabled} onCheckedChange={setEnabled} ariaLabel="로컬 AI 활성화" />
                    </div>
                  </>
                )}

                {testResult && (
                  <div
                    className={cn(
                      'rounded-[10px] border px-3.5 py-2.5 text-[12px] flex items-center gap-2',
                      testResult.connected
                        ? 'border-[var(--status-ok)]/40 bg-[var(--status-ok)]/10 text-[var(--text-primary)]'
                        : 'border-[var(--status-alert)]/40 bg-[var(--status-alert)]/10 text-[var(--text-primary)]'
                    )}
                  >
                    {testResult.connected ? (
                      <CheckCircle2 size={14} className="text-[var(--status-ok)] shrink-0" />
                    ) : (
                      <AlertCircle size={14} className="text-[var(--status-alert)] shrink-0" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  {provider !== 'none' && (
                    <Button variant="secondary" size="sm" onClick={handleTest} disabled={testing}>
                      {testing ? '연결 점검 중...' : '연결 테스트'}
                    </Button>
                  )}
                  <Button variant="primary" size="sm" onClick={handleSaveConfig} disabled={saving}>
                    {saving ? '저장 중...' : '설정 저장'}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'mcp' && (
          <div className="flex flex-col gap-3">
            <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              <strong>K-EPASS Local MCP Server</strong>(<code className="font-mono">backend/mcp_server.py</code>)를 연결하면
              Claude Desktop, Cursor, Gemini CLI, Antigravity에서 로컬 42개 채널 교육정책 DB를 직접 검색·비교·브리핑할 수 있습니다.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                'search_policies',
                'get_policy_detail',
                'get_burst_trends',
                'compare_regions',
                'compare_global',
                'generate_policy_brief',
              ].map((tool) => (
                <Badge key={tool} variant="accent" size="xs" className="font-mono">
                  {tool}
                </Badge>
              ))}
            </div>
            <div className="relative rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
              <pre className="overflow-x-auto font-mono text-[12px] text-[var(--text-primary)]">
                {MCP_SNIPPET}
              </pre>
              <Button
                variant="secondary"
                size="xs"
                onClick={handleCopyMcp}
                className="absolute top-2.5 right-2.5"
              >
                {copiedMcp ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedMcp ? '복사됨' : '복사'}</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppDialog>
  );
}
