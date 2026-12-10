import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  ExternalLink, 
  Save, 
  ShieldCheck, 
  Trash2,
  RefreshCw
} from 'lucide-react';

import { API_BASE } from '../../api/client';

const AVAILABLE_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (기본 권장 · 최신 표준 Flash)" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (초고속/경량 배치)" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash (토큰 효율 · 균형형)" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (차세대 고속)" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon (심층 추론 · 보고서 특화)" },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (레거시 호환)" },
  { id: "custom", label: "직접 모델명 입력..." }
];

export default function ApiKeyModal({
  isOpen,
  onClose,
  apiKey,
  setApiKey,
  model,
  setModel,
  onSaveSuccess
}) {
  const [inputKey, setInputKey] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-3.8-flash');
  const [customModelName, setCustomModelName] = useState('');
  const [showKey, setShowKey] = useState(false);
  
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // { valid: boolean, message: string }

  useEffect(() => {
    if (isOpen) {
      setInputKey(apiKey || '');
      const matched = AVAILABLE_MODELS.find(m => m.id === model);
      if (matched) {
        setSelectedModel(model);
        setCustomModelName('');
      } else if (model) {
        setSelectedModel('custom');
        setCustomModelName(model);
      } else {
        setSelectedModel('gemini-3.8-flash');
      }
      setTestResult(null);
    }
  }, [isOpen, apiKey, model]);

  if (!isOpen) return null;

  const currentResolvedModel = selectedModel === 'custom' ? customModelName.trim() || 'gemini-3.8-flash' : selectedModel;

  const handleTestKey = async () => {
    if (!inputKey.trim()) {
      setTestResult({ valid: false, message: 'API 키를 먼저 입력해 주세요.' });
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`${API_BASE}/api/settings/validate-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: inputKey.trim(),
          model_name: currentResolvedModel
        })
      });
      const data = await res.json();
      setTestResult(data);
    } catch {
      setTestResult({ valid: false, message: '서버와 통신할 수 없습니다. 백엔드 서버가 켜져 있는지 확인해 주세요.' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = () => {
    const trimmed = inputKey.trim();
    setApiKey(trimmed);
    setModel(currentResolvedModel);
    localStorage.setItem('eduradar_gemini_api_key', trimmed);
    localStorage.setItem('eduradar_gemini_model', currentResolvedModel);
    if (onSaveSuccess) {
      onSaveSuccess(trimmed ? 'Gemini API 설정이 성공적으로 저장되었습니다.' : 'API 키가 초기화되었습니다.');
    }
    onClose();
  };

  const handleClear = () => {
    setInputKey('');
    setApiKey('');
    localStorage.removeItem('eduradar_gemini_api_key');
    setTestResult(null);
    if (onSaveSuccess) {
      onSaveSuccess('API 키가 삭제되었습니다. 기본 스마트 룰 모드로 동작합니다.');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1000 }}>
      <div 
        className="modal-card" 
        onClick={(e) => e.stopPropagation()} 
        style={{ maxWidth: '520px', maxHeight: '90vh', width: '92%' }}
      >
        {/* 모달 헤더 */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ 
              width: '32px', 
              height: '32px', 
              borderRadius: '8px', 
              backgroundColor: 'var(--save-primary-blue-soft)', 
              color: 'var(--save-primary-blue)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center' 
            }}>
              <Settings size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
                분석 엔진 설정
              </h2>
              <p style={{ fontSize: '11.5px', color: 'var(--save-text-muted)' }}>
                Gemini API 키를 등록하면 정책 요약·분류·보고서 기능을 이용할 수 있습니다.
              </p>
            </div>
          </div>
          <button className="drawer-close-btn" onClick={onClose} title="닫기">
            <X size={18} />
          </button>
        </div>

        {/* 모달 본문 */}
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px' }}>
          {/* 보안 알림 안내 */}
          <div style={{ 
            padding: '12px 14px', 
            borderRadius: '8px', 
            backgroundColor: 'var(--save-bg-subtle)', 
            border: '1px solid var(--save-border)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px'
          }}>
            <ShieldCheck size={18} color="var(--save-semantic-green)" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '12px', lineHeight: 1.45, color: 'var(--save-text-secondary)' }}>
              <strong>안심 보안 안내:</strong> 입력하신 API 키는 서버 데이터베이스에 저장되지 않고 사용자 브라우저(<code style={{ fontSize: '11.5px', background: 'rgba(0,0,0,0.06)', padding: '1px 4px', borderRadius: '4px' }}>localStorage</code>)에만 보관됩니다.
            </div>
          </div>

          {/* 1. API 키 입력 필드 */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--save-text-primary)', marginBottom: '6px' }}>
              Google Gemini API Key
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type={showKey ? 'text' : 'password'}
                placeholder="AIzaSy..."
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 40px 0 12px',
                  fontSize: '13.5px',
                  borderRadius: '8px',
                  border: '1px solid var(--save-border)',
                  backgroundColor: 'var(--save-bg-card)',
                  color: 'var(--save-text-primary)',
                  fontFamily: showKey ? 'inherit' : 'monospace'
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                style={{
                  position: 'absolute',
                  right: '10px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--save-text-muted)'
                }}
                title={showKey ? '키 가리기' : '키 보기'}
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: '11.5px',
                  color: 'var(--save-primary-blue)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  textDecoration: 'none'
                }}
              >
                <span>Google AI Studio에서 무료 API 키 발급받기</span>
                <ExternalLink size={11} />
              </a>

              {apiKey && (
                <button
                  type="button"
                  onClick={handleClear}
                  style={{
                    fontSize: '11.5px',
                    color: 'var(--save-semantic-red)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <Trash2 size={11} />
                  <span>키 삭제</span>
                </button>
              )}
            </div>
          </div>

          {/* 2. AI 모델 선택 */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--save-text-primary)', marginBottom: '6px' }}>
              분석 모델 선택
            </label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              style={{
                width: '100%',
                height: '40px',
                padding: '0 10px',
                fontSize: '13px',
                borderRadius: '8px',
                border: '1px solid var(--save-border)',
                backgroundColor: 'var(--save-bg-card)',
                color: 'var(--save-text-primary)'
              }}
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            {selectedModel === 'custom' && (
              <input
                type="text"
                placeholder="사용할 Gemini 모델 식별자 (예: gemini-2.5-flash-preview)"
                value={customModelName}
                onChange={(e) => setCustomModelName(e.target.value)}
                style={{
                  width: '100%',
                  height: '38px',
                  padding: '0 12px',
                  fontSize: '12.5px',
                  borderRadius: '6px',
                  border: '1px solid var(--save-border)',
                  backgroundColor: 'var(--save-bg-card)',
                  color: 'var(--save-text-primary)',
                  marginTop: '8px'
                }}
              />
            )}
          </div>

          {/* 3. 연결 테스트 결과 피드백 */}
          {testResult && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '8px',
              backgroundColor: testResult.valid ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${testResult.valid ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12.5px',
              color: testResult.valid ? 'var(--save-semantic-green)' : 'var(--save-semantic-red)'
            }}>
              {testResult.valid ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        {/* 모달 푸터 액션 */}
        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 20px', borderTop: '1px solid var(--save-border)' }}>
          <button
            type="button"
            className="btn-gov-outline"
            onClick={handleTestKey}
            disabled={isTesting || !inputKey.trim()}
            style={{ height: '36px', padding: '0 14px', fontSize: '13px' }}
          >
            <RefreshCw size={13} className={isTesting ? 'icon-spin' : ''} />
            <span>{isTesting ? '연결 확인 중...' : '연결 테스트'}</span>
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn-gov-outline"
              onClick={onClose}
              style={{ height: '36px', padding: '0 16px', fontSize: '13px' }}
            >
              취소
            </button>
            <button
              type="button"
              className="btn-gov-solid"
              onClick={handleSave}
              style={{ height: '36px', padding: '0 18px', fontSize: '13px' }}
            >
              <Save size={13} />
              <span>설정 저장</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
