import React, { useState, useEffect } from 'react';
import {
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
import { AppTooltip } from '../ui/Tooltip';
import OrbitalRing from '../hud/OrbitalRing';
import { apiFetch, IS_STATIC_MODE } from '../../api/client';
import { cn } from '../../lib/cn';

const PROVIDER_OPTIONS = [
  { value: 'none', label: 'Zero AI 순수 사실 모드' },
  { value: 'ollama', label: 'Ollama (127.0.0.1:11434)' },
  { value: 'openai_compat', label: 'LM Studio / OpenAI 호환' },
];

const MCP_SNIPPET = `{
  "mcpServers": {
    "k-epass": {
      "command": "python",
      "args": ["backend/mcp_server.py"]
    }
  }
}`;

const SAMPLE_QUESTIONS = [
  'AI 디지털교과서 최신 교육부·시도교육청 정책 정리',
  '늘봄학교와 유보통합 추진 동향',
  '수능 및 대입 개편 주요 정책 근거 요약',
];

/**
 * Policy AI Core & MCP Command Terminal (Option A Tactical HUD)
 * - 상단 회전 AI 코어 링 (질의 중 가속) + 설정/MCP는 우측 2개 미니 아이콘으로 수납
 */
export default function AiAssistantModal({
  isOpen,
  onClose,
  onOpenPolicyById,
  onConfigChanged,
  onNotify,
}) {
  const [tab, setTab] = useState('ask');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState([]);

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

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClass="max-w-[640px]"
      ariaLabel="정책 AI 코어 & MCP 터미널"
    >
      {/* 헤더: 회전 AI 코어 링 + 미니 아이콘 탭 */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-void)]/75 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <OrbitalRing size={32} active={asking} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="hud-mono-label text-[var(--accent)]">K-EPASS AI CORE</span>
              <Badge
                variant={enabled && !strictMode && provider !== 'none' ? 'ok' : 'neutral'}
                size="xs"
                className="font-mono"
              >
                {strictMode
                  ? 'FACT ONLY'
                  : enabled && provider !== 'none'
                    ? modelName
                    : 'ZERO AI'}
              </Badge>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <AppTooltip content="정책 Q&A 터미널">
            <Button
              variant={tab === 'ask' ? 'active' : 'ghost'}
              size="iconXs"
              onClick={() => setTab('ask')}
              aria-label="정책 Q&A"
            >
              <Sparkles size={13.5} />
            </Button>
          </AppTooltip>
          <AppTooltip content="로컬 AI 설정">
            <Button
              variant={tab === 'settings' ? 'active' : 'ghost'}
              size="iconXs"
              onClick={() => setTab('settings')}
              aria-label="로컬 AI 설정"
            >
              <Settings2 size={13.5} />
            </Button>
          </AppTooltip>
          <AppTooltip content="MCP 서버 연동">
            <Button
              variant={tab === 'mcp' ? 'active' : 'ghost'}
              size="iconXs"
              onClick={() => setTab('mcp')}
              aria-label="MCP 연동"
            >
              <Terminal size={13.5} />
            </Button>
          </AppTooltip>
          <Button variant="ghost" size="iconXs" onClick={onClose} aria-label="닫기">
            <X size={15} />
          </Button>
        </div>
      </div>

      {/* 본문 */}
      <div className="max-h-[490px] overflow-y-auto p-4 flex flex-col gap-3.5">
        {tab === 'ask' && (
          <>
            <form onSubmit={handleAsk} className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="42개 채널 정책 DB 근거 질의..."
                className="h-9.5 flex-1 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <Button type="submit" variant="primary" size="sm" disabled={asking || question.trim().length < 2}>
                <Send size={13} />
                <span>{asking ? '분석 중' : '질의'}</span>
              </Button>
            </form>

            {qaHistory.length === 0 ? (
              <div className="flex flex-col gap-1.5">
                <span className="hud-mono-label text-[var(--text-dim)]">QUICK QUERIES</span>
                {SAMPLE_QUESTIONS.map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => setQuestion(sq)}
                    className="hud-row rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 px-3 py-2 text-left text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {qaHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-canvas)]/85 p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-bold text-[var(--text-primary)]">
                        {item.question}
                      </span>
                      <Badge variant={item.mode === 'local_llm' ? 'accent' : 'ok'} size="xs" className="font-mono">
                        {item.mode === 'local_llm' ? item.provider : 'FACT'}
                      </Badge>
                    </div>
                    <div className="whitespace-pre-wrap text-[12.5px] leading-[1.7] text-[var(--text-secondary)]">
                      {item.answer}
                    </div>
                    {Array.isArray(item.citations) && item.citations.length > 0 && (
                      <div className="flex flex-wrap gap-1 border-t border-[var(--border-subtle)] pt-2">
                        {item.citations.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              onClose();
                              if (onOpenPolicyById) onOpenPolicyById(c.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--text-inverse)] transition-colors"
                          >
                            <span className="font-mono">#{c.id}</span>
                            <span className="max-w-[160px] truncate">{c.title}</span>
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
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
                <ShieldCheck size={14} className="text-[var(--signal)]" />
                <span>순수 사실 모드 (Zero AI Strict)</span>
              </div>
              <AppSwitch checked={strictMode} onCheckedChange={setStrictMode} ariaLabel="순수 사실 모드" size="sm" />
            </div>

            {!IS_STATIC_MODE && (
              <>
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

                {provider !== 'none' && (
                  <>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        placeholder="http://127.0.0.1:11434"
                        className="h-8.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      <input
                        type="text"
                        value={modelName}
                        onChange={(e) => setModelName(e.target.value)}
                        placeholder="qwen2.5:7b"
                        className="h-8.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2">
                      <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                        로컬 AI 번역 · 요약 · RAG 활성
                      </span>
                      <AppSwitch checked={enabled} onCheckedChange={setEnabled} ariaLabel="로컬 AI 활성" size="sm" />
                    </div>
                  </>
                )}

                {testResult && (
                  <div
                    className={cn(
                      'rounded-[9px] border px-3 py-2 text-[11.5px] flex items-center gap-2',
                      testResult.connected
                        ? 'border-[var(--signal)]/40 bg-[var(--signal-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--status-alert)]/40 bg-[var(--status-alert-soft)] text-[var(--text-primary)]'
                    )}
                  >
                    {testResult.connected ? (
                      <CheckCircle2 size={13.5} className="text-[var(--signal)] shrink-0" />
                    ) : (
                      <AlertCircle size={13.5} className="text-[var(--status-alert)] shrink-0" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  {provider !== 'none' && (
                    <Button variant="secondary" size="xs" onClick={handleTest} disabled={testing}>
                      {testing ? '점검 중' : '연결 테스트'}
                    </Button>
                  )}
                  <Button variant="primary" size="xs" onClick={handleSaveConfig} disabled={saving}>
                    {saving ? '저장 중' : '저장'}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'mcp' && (
          <div className="flex flex-col gap-3">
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
            <div className="relative rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-void)] p-3.5">
              <pre className="overflow-x-auto font-mono text-[11.5px] text-[var(--text-primary)]">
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
