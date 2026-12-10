import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  Save, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  ShieldCheck, 
  Eye, 
  EyeOff, 
  ExternalLink, 
  Trash2, 
  Cpu, 
  Activity, 
  Layers, 
  Sliders, 
  Database, 
  Check, 
  Clock,
  Zap,
  Server
} from 'lucide-react';

import { API_BASE } from '../../api/client';

const AVAILABLE_MODELS = [
  { 
    id: "gemini-3.8-flash", 
    name: "Gemini 3.8 Flash", 
    badge: "기본 권장", 
    tier: "최신 표준",
    speed: "약 0.6s", 
    desc: "최신 고성능 Flash 모델(1M 컨텍스트). 공문서 4대 핵심 요약, 번역, 정밀 분류에 최적화된 기본 엔진",
    recommended: true
  },
  { 
    id: "gemini-3.5-flash-lite", 
    name: "Gemini 3.5 Flash-Lite", 
    badge: "초고속 경량", 
    tier: "대량 배치",
    speed: "약 0.4s", 
    desc: "전국 16개 시도교육청 및 해외 대량 보도자료의 초고속·저비용 일괄 처리에 최적화"
  },
  { 
    id: "gemini-3.6-flash", 
    name: "Gemini 3.6 Flash", 
    badge: "토큰 효율", 
    tier: "균형형",
    speed: "약 0.5s", 
    desc: "간결한 출력과 높은 토큰 효율로 안정적인 정책 요약 및 다차원 분류를 제공하는 모델"
  },
  { 
    id: "gemini-4-hydrogen", 
    name: "Gemini 4 Hydrogen", 
    badge: "Gemini 4 고속", 
    tier: "차세대 고속",
    speed: "약 0.7s", 
    desc: "실시간 지식·문서 분석에 특화된 빠르고 비용 효율적인 Gemini 4 세대 모델"
  },
  { 
    id: "gemini-4-neon", 
    name: "Gemini 4 Neon", 
    badge: "심층 추론", 
    tier: "프론티어",
    speed: "약 1.5s", 
    desc: "복합 교육정책 비교 분석 및 공문서형 4대 챕터 종합 동향 보고서 작성에 특화"
  },
  { 
    id: "gemini-2.5-flash-lite", 
    name: "Gemini 2.5 Flash-Lite", 
    badge: "레거시 호환", 
    tier: "경량 폴백",
    speed: "약 0.6s", 
    desc: "기존 2.5 세대 경량 모델 호환용 (고처리량 단순 분류)"
  },
  { 
    id: "custom", 
    name: "사용자 지정 모델 (Custom)", 
    badge: "직접 입력", 
    tier: "고급",
    speed: "가변", 
    desc: "Google AI Studio에서 제공하는 신규 모델 식별자를 직접 지정하여 구동"
  }
];

const CHANNELS_OVERVIEW = [
  { category: "중앙 행정기관", name: "대한민국 교육부 (moe.go.kr)", type: "공식 웹 스크래퍼 + HWPX/PDF 파서", status: "정상" },
  { category: "지방 교육자치", name: "서울시교육청 등 전국 16개 시도교육청", type: "실시간 정책 보도자료 RSS 채널", status: "정상" },
  { category: "해외 교육기관", name: "미국 ED, 영국 DfE 등 주요 11개국", type: "국제 표준 RSS / Atom 피드", status: "정상" },
  { category: "국제기구", name: "OECD 교육국, UNESCO 교육연구원", type: "글로벌 교육의제 공식 리포트 피드", status: "정상" }
];

export default function EngineSettingsPage({
  apiKey,
  setApiKey,
  model,
  setModel,
  onBack,
  onSaveSuccess,
  bookmarksCount = 0,
  onClearAllBookmarks
}) {
  // 1. 상태 관리
  const [activeTab, setActiveTab] = useState('auth'); // 'auth' | 'models' | 'params' | 'channels'
  const [inputKey, setInputKey] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-3.8-flash');
  const [customModelName, setCustomModelName] = useState('');
  const [showKey, setShowKey] = useState(false);
  
  // 연결 테스트 상태
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // { valid: boolean, message: string, latency_ms?: number, model?: string }

  // 분석 파라미터 (로컬스토리지 보관)
  const [sensitivity, setSensitivity] = useState(() => localStorage.getItem('kepass_sensitivity') || 'normal');
  const [autoTranslate, setAutoTranslate] = useState(() => localStorage.getItem('kepass_auto_translate') !== 'false');
  const [defaultTheme, setDefaultTheme] = useState(() => localStorage.getItem('kepass_default_theme') || '전체 종합');

  useEffect(() => {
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
  }, [apiKey, model]);

  const currentResolvedModel = selectedModel === 'custom' ? customModelName.trim() || 'gemini-3.8-flash' : selectedModel;

  // 2. 연결 테스트 실행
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
      setTestResult({ valid: false, message: '서버와 통신할 수 없습니다. 백엔드 서버 구동 여부를 확인하세요.' });
    } finally {
      setIsTesting(false);
    }
  };

  // 3. 전체 설정 저장
  const handleSave = () => {
    const trimmed = inputKey.trim();
    setApiKey(trimmed);
    setModel(currentResolvedModel);
    
    // 로컬 스토리지에 저장
    localStorage.setItem('eduradar_gemini_api_key', trimmed);
    localStorage.setItem('eduradar_gemini_model', currentResolvedModel);
    localStorage.setItem('kepass_sensitivity', sensitivity);
    localStorage.setItem('kepass_auto_translate', autoTranslate ? 'true' : 'false');
    localStorage.setItem('kepass_default_theme', defaultTheme);

    if (onSaveSuccess) {
      onSaveSuccess('분석 엔진 설정이 성공적으로 저장 및 적용되었습니다.');
    }
    if (onBack) {
      onBack();
    }
  };

  // 4. API 키 안전 삭제
  const handleClearKey = () => {
    if (window.confirm('등록된 Gemini API 키를 삭제하시겠습니까?\n삭제 시 기본 내장 스마트 룰 모드로 자동 전환됩니다.')) {
      setInputKey('');
      setApiKey('');
      localStorage.removeItem('eduradar_gemini_api_key');
      setTestResult(null);
      if (onSaveSuccess) {
        onSaveSuccess('API 키가 삭제되었습니다. 내장 스마트 룰 엔진으로 동작합니다.');
      }
    }
  };

  // 5. 기본값으로 복원
  const handleResetDefaults = () => {
    if (window.confirm('모든 분석 엔진 설정을 시스템 기본값으로 복원하시겠습니까?')) {
      setSelectedModel('gemini-3.8-flash');
      setCustomModelName('');
      setSensitivity('normal');
      setAutoTranslate(true);
      setDefaultTheme('전체 종합');
      setTestResult(null);
    }
  };

  return (
    <div className="engine-settings-page" style={{ maxWidth: '1080px', margin: '0 auto', paddingBottom: '60px' }}>
      {/* 1. 상단 브레드크럼 & 헤더 */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--save-text-muted)' }}>
            <span style={{ cursor: 'pointer', color: 'var(--save-primary-blue)' }} onClick={onBack}>홈 대시보드</span>
            <span>&gt;</span>
            <span>시스템 환경설정</span>
            <span>&gt;</span>
            <span style={{ fontWeight: 600, color: 'var(--save-text-primary)' }}>분석 엔진 관리 센터</span>
          </div>

          <button
            type="button"
            className="btn-gov-outline"
            onClick={onBack}
            style={{ height: '34px', padding: '0 14px', fontSize: '12.5px' }}
            title="홈 대시보드로 복귀"
          >
            <ArrowLeft size={14} />
            <span>대시보드로 복귀</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ 
                width: '36px', 
                height: '36px', 
                borderRadius: '9px', 
                backgroundColor: 'var(--save-gov-navy, #0b2545)', 
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 6px rgba(11, 37, 69, 0.25)'
              }}>
                <Cpu size={20} />
              </div>
              <div>
                <h1 style={{ fontSize: '21px', fontWeight: 800, color: 'var(--save-text-primary)', letterSpacing: '-0.02em', margin: 0 }}>
                  분석 엔진 관리 센터
                </h1>
                <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', margin: '3px 0 0 0' }}>
                  K-EPASS 자연어 처리 엔진(NLP) 파이프라인 및 다계층 폴백(Fallback) 체계 설정
                </p>
              </div>
            </div>
          </div>

          {/* 헤더 우측 저장 액션 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="btn-gov-outline"
              onClick={handleResetDefaults}
              style={{ height: '38px', padding: '0 16px', fontSize: '13px' }}
              title="설정을 기본값으로 복원"
            >
              기본값 복원
            </button>
            <button
              type="button"
              className="btn-gov-solid"
              onClick={handleSave}
              style={{ height: '38px', padding: '0 20px', fontSize: '13.5px' }}
              title="설정을 저장하고 즉시 반영"
            >
              <Save size={15} />
              <span>설정 저장 및 즉시 반영</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. 실시간 상태 지표 요약 카드 (KPI 4종) */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
        gap: '14px', 
        marginBottom: '24px' 
      }}>
        {/* 상태 1: 엔진 연동 */}
        <div style={{ 
          padding: '16px', 
          backgroundColor: 'var(--save-bg-card)', 
          borderRadius: '10px', 
          border: '1px solid var(--save-border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--save-text-muted)', fontWeight: 600 }}>엔진 가동 상태</span>
            <Activity size={16} color="var(--save-primary-blue)" />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ 
              width: '10px', 
              height: '10px', 
              borderRadius: '50%', 
              backgroundColor: apiKey ? 'var(--save-semantic-green)' : 'var(--save-semantic-orange)',
              display: 'inline-block' 
            }} />
            <span style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
              {apiKey ? 'API 연동 모드' : '스마트 룰 대체 모드'}
            </span>
          </div>
          <p style={{ fontSize: '11px', color: 'var(--save-text-muted)', marginTop: '6px', margin: 0 }}>
            {apiKey ? '사용자 등록 Gemini API 정규 분석' : 'API 키 부재 시 자동 가동되는 룰 엔진'}
          </p>
        </div>

        {/* 상태 2: 지연 시간 */}
        <div style={{ 
          padding: '16px', 
          backgroundColor: 'var(--save-bg-card)', 
          borderRadius: '10px', 
          border: '1px solid var(--save-border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--save-text-muted)', fontWeight: 600 }}>응답 지연(Ping)</span>
            <Clock size={16} color="var(--save-semantic-green)" />
          </div>
          <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
            {testResult?.latency_ms ? `${testResult.latency_ms} ms` : '측정 대기 중'}
          </div>
          <p style={{ fontSize: '11px', color: 'var(--save-text-muted)', marginTop: '6px', margin: 0 }}>
            {testResult?.latency_ms ? '실시간 핑 측정 완료 (양호)' : '[연결 상태 및 Ping 진단] 클릭'}
          </p>
        </div>

        {/* 상태 3: 운영 모델 */}
        <div style={{ 
          padding: '16px', 
          backgroundColor: 'var(--save-bg-card)', 
          borderRadius: '10px', 
          border: '1px solid var(--save-border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--save-text-muted)', fontWeight: 600 }}>운영 주력 모델</span>
            <Zap size={16} color="var(--save-semantic-yellow)" />
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--save-text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {currentResolvedModel}
          </div>
          <p style={{ fontSize: '11px', color: 'var(--save-text-muted)', marginTop: '6px', margin: 0 }}>
            다계층 무중단 폴백 1차 주력 엔진
          </p>
        </div>

        {/* 상태 4: 보안 준수 */}
        <div style={{ 
          padding: '16px', 
          backgroundColor: 'var(--save-bg-card)', 
          borderRadius: '10px', 
          border: '1px solid var(--save-border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--save-text-muted)', fontWeight: 600 }}>데이터 보안 등급</span>
            <ShieldCheck size={16} color="var(--save-semantic-green)" />
          </div>
          <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--save-semantic-green)' }}>
            로컬 격리 준수
          </div>
          <p style={{ fontSize: '11px', color: 'var(--save-text-muted)', marginTop: '6px', margin: 0 }}>
            서버 DB 미저장 · 브라우저 전용 격리
          </p>
        </div>
      </div>

      {/* 3. 4대 탭 메뉴 바 */}
      <div style={{ 
        display: 'flex', 
        gap: '4px', 
        borderBottom: '1px solid var(--save-border)', 
        marginBottom: '20px',
        overflowX: 'auto',
        paddingBottom: '2px'
      }}>
        <button
          type="button"
          className={`settings-nav-tab ${activeTab === 'auth' ? 'active' : ''}`}
          onClick={() => setActiveTab('auth')}
        >
          <Server size={16} />
          <span>인증 및 연결 검증</span>
        </button>

        <button
          type="button"
          className={`settings-nav-tab ${activeTab === 'models' ? 'active' : ''}`}
          onClick={() => setActiveTab('models')}
        >
          <Layers size={16} />
          <span>모델 구성 및 폴백 체계</span>
        </button>

        <button
          type="button"
          className={`settings-nav-tab ${activeTab === 'params' ? 'active' : ''}`}
          onClick={() => setActiveTab('params')}
        >
          <Sliders size={16} />
          <span>분석 파라미터 및 서식</span>
        </button>

        <button
          type="button"
          className={`settings-nav-tab ${activeTab === 'channels' ? 'active' : ''}`}
          onClick={() => setActiveTab('channels')}
        >
          <Database size={16} />
          <span>수집 채널 및 데이터 거버넌스</span>
        </button>
      </div>

      {/* 4. 탭 콘텐츠 영역 */}

      {/* TAB 1: 인증 및 연결 검증 */}
      {activeTab === 'auth' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* 보안 알림 안내 상자 */}
          <div style={{ 
            padding: '14px 18px', 
            borderRadius: '10px', 
            backgroundColor: 'var(--save-primary-blue-soft)', 
            border: '1px solid var(--save-border)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px'
          }}>
            <ShieldCheck size={20} color="var(--save-primary-blue)" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--save-text-primary)', marginBottom: '3px' }}>
                공공데이터 보안 및 BYOK(Bring Your Own Key) 원칙 준수
              </div>
              <div style={{ fontSize: '12.5px', lineHeight: 1.5, color: 'var(--save-text-secondary)' }}>
                등록하신 Gemini API 키는 백엔드 데이터베이스에 저장되지 않으며, 로컬 브라우저 저장소(<code style={{ padding: '1px 5px', background: 'rgba(0,0,0,0.06)', borderRadius: '4px' }}>localStorage</code>)에만 보관됩니다. 로컬 전용 서버(127.0.0.1)로 요청 시 일회성 헤더로 전달됩니다.
              </div>
            </div>
          </div>

          {/* API 키 입력 섹션 */}
          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 8px 0' }}>
              Google Gemini API 키 등록
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', margin: '0 0 16px 0' }}>
              공식 Google AI Studio에서 발급받은 API 키를 입력하세요. 미등록 시에도 내장 스마트 룰 엔진을 통해 기본 요약 기능이 무중단 제공됩니다.
            </p>

            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', marginBottom: '10px' }}>
              <input
                type={showKey ? 'text' : 'password'}
                placeholder="AIzaSy로 시작하는 API 키를 입력하세요..."
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                style={{
                  width: '100%',
                  height: '46px',
                  padding: '0 46px 0 14px',
                  fontSize: '14px',
                  borderRadius: '8px',
                  border: '1px solid var(--save-border)',
                  backgroundColor: 'var(--save-bg-input)',
                  color: 'var(--save-text-primary)',
                  fontFamily: showKey ? 'inherit' : 'monospace',
                  letterSpacing: showKey ? 'normal' : '0.05em'
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                style={{
                  position: 'absolute',
                  right: '12px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--save-text-muted)',
                  padding: '4px'
                }}
                title={showKey ? '키 가리기' : '키 표시'}
              >
                {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {/* 하단 부가 링크 및 삭제 버튼 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: '12.5px',
                  color: 'var(--save-primary-blue)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  textDecoration: 'none',
                  fontWeight: 600
                }}
              >
                <span>Google AI Studio에서 무료 API 키 발급받기 (분당 15회 무료)</span>
                <ExternalLink size={13} />
              </a>

              {apiKey && (
                <button
                  type="button"
                  className="btn-gov-danger"
                  onClick={handleClearKey}
                  title="저장된 API 키 삭제"
                >
                  <Trash2 size={13} />
                  <span>등록된 키 삭제</span>
                </button>
              )}
            </div>

            {/* 연결 테스트 버튼 및 진단 피드백 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-gov-outline"
                onClick={handleTestKey}
                disabled={isTesting || !inputKey.trim()}
                style={{
                  height: '40px',
                  padding: '0 20px',
                  fontSize: '13px',
                  fontWeight: 600
                }}
              >
                <RefreshCw size={14} className={isTesting ? 'icon-spin' : ''} />
                <span>{isTesting ? '연결 및 지연시간(Ping) 진단 중...' : '연결 상태 및 Ping 진단'}</span>
              </button>
            </div>

            {/* 테스트 결과 피드백 패널 */}
            {testResult && (
              <div style={{
                marginTop: '16px',
                padding: '14px 18px',
                borderRadius: '8px',
                backgroundColor: testResult.valid ? 'rgba(34, 197, 94, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                border: `1px solid ${testResult.valid ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}>
                {testResult.valid ? (
                  <CheckCircle2 size={18} color="var(--save-semantic-green)" style={{ flexShrink: 0, marginTop: '2px' }} />
                ) : (
                  <AlertCircle size={18} color="var(--save-semantic-red)" style={{ flexShrink: 0, marginTop: '2px' }} />
                )}
                <div>
                  <div style={{ 
                    fontSize: '13.5px', 
                    fontWeight: 700, 
                    color: testResult.valid ? 'var(--save-semantic-green)' : 'var(--save-semantic-red)' 
                  }}>
                    {testResult.valid ? '엔진 연동 성공' : '연동 실패'}
                  </div>
                  <div style={{ fontSize: '12.5px', color: 'var(--save-text-secondary)', marginTop: '2px' }}>
                    {testResult.message}
                  </div>
                  {testResult.latency_ms && (
                    <div style={{ fontSize: '11.5px', color: 'var(--save-text-muted)', marginTop: '4px' }}>
                      측정된 왕복 지연 시간: <strong>{testResult.latency_ms} ms</strong> | 대상 모델: <code>{testResult.active_model || testResult.model}</code>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: 모델 구성 및 다계층 폴백 체계 */}
      {activeTab === 'models' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* 주력 모델 선택 섹션 */}
          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 6px 0' }}>
              주력 자연어 처리(NLP) 모델 선택
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', margin: '0 0 16px 0' }}>
              교육정책 문서 요약 및 동향 보고서 생성 시 1차로 호출할 주력 모델을 선택합니다.
            </p>

            {/* 모델 카드 그리드 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
              {AVAILABLE_MODELS.map((m) => {
                const isSelected = selectedModel === m.id;
                return (
                  <div
                    key={m.id}
                    className={`model-select-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedModel(m.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
                          {m.name}
                        </span>
                        {m.recommended && (
                          <span style={{ 
                            fontSize: '10px', 
                            fontWeight: 700, 
                            padding: '1px 5px', 
                            borderRadius: '3px', 
                            backgroundColor: 'var(--save-primary-blue)', 
                            color: '#fff' 
                          }}>
                            기본권장
                          </span>
                        )}
                      </div>
                      {isSelected && <Check size={16} color="var(--save-primary-blue)" />}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--save-text-muted)', marginBottom: '8px' }}>
                      <span>티어: <strong>{m.tier}</strong></span>
                      <span>·</span>
                      <span>응답속도: <strong>{m.speed}</strong></span>
                    </div>

                    <p style={{ fontSize: '12px', lineHeight: 1.45, color: 'var(--save-text-secondary)', margin: 0 }}>
                      {m.desc}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* 직접 모델명 입력 시 */}
            {selectedModel === 'custom' && (
              <div style={{ marginTop: '16px', padding: '14px', backgroundColor: 'var(--save-bg-subtle)', borderRadius: '8px', border: '1px solid var(--save-border)' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--save-text-primary)', marginBottom: '6px' }}>
                  사용할 커스텀 Gemini 모델 식별자 (예: gemini-4-carbon, gemini-4-argon, gemini-3.1-pro-preview)
                </label>
                <input
                  type="text"
                  placeholder="gemini-4-carbon"
                  value={customModelName}
                  onChange={(e) => setCustomModelName(e.target.value)}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 12px',
                    fontSize: '13px',
                    borderRadius: '6px',
                    border: '1px solid var(--save-border)',
                    backgroundColor: 'var(--save-bg-card)',
                    color: 'var(--save-text-primary)'
                  }}
                />
              </div>
            )}
          </div>

          {/* 다계층 무중단 폴백(Fallback) 구조도 시각화 */}
          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 6px 0' }}>
              다계층 무중단 폴백(Fallback) 운영 아키텍처
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', margin: '0 0 18px 0' }}>
              트래픽 급증, 외부 API 할당량 초과(HTTP 429), 네트워크 장애 발생 시에도 서비스가 중단되지 않고 순차적으로 대체 엔진이 가동됩니다.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* 계층 1 */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '14px', 
                padding: '12px 16px', 
                backgroundColor: 'var(--save-bg-base)', 
                borderRadius: '8px',
                borderLeft: '4px solid var(--save-primary-blue)'
              }}>
                <div style={{ minWidth: '80px', fontSize: '12px', fontWeight: 700, color: 'var(--save-primary-blue)' }}>
                  1차 주력 엔진
                </div>
                <div style={{ flex: 1, fontSize: '13px', color: 'var(--save-text-primary)', fontWeight: 600 }}>
                  {currentResolvedModel}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--save-text-muted)' }}>
                  최우선 호출
                </div>
              </div>

              {/* 연결 화살표 */}
              <div style={{ textAlign: 'center', fontSize: '11px', color: 'var(--save-text-muted)', paddingLeft: '40px' }}>
                ▼ 한도 초과 또는 일시적 오류 시 자동 전환
              </div>

              {/* 계층 2 */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '14px', 
                padding: '12px 16px', 
                backgroundColor: 'var(--save-bg-base)', 
                borderRadius: '8px',
                borderLeft: '4px solid var(--save-semantic-orange)'
              }}>
                <div style={{ minWidth: '80px', fontSize: '12px', fontWeight: 700, color: 'var(--save-semantic-orange)' }}>
                  2차 폴백 엔진
                </div>
                <div style={{ flex: 1, fontSize: '13px', color: 'var(--save-text-primary)', fontWeight: 600 }}>
                  Gemini 2.5 / 2.0 Flash Lite 계열
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--save-text-muted)' }}>
                  경량화 모델 대체 가동
                </div>
              </div>

              {/* 연결 화살표 */}
              <div style={{ textAlign: 'center', fontSize: '11px', color: 'var(--save-text-muted)', paddingLeft: '40px' }}>
                ▼ API 장애 또는 Key 미등록 시 100% 로컬 무중단 가동
              </div>

              {/* 계층 3 */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '14px', 
                padding: '12px 16px', 
                backgroundColor: 'var(--save-bg-base)', 
                borderRadius: '8px',
                borderLeft: '4px solid var(--save-semantic-green)'
              }}>
                <div style={{ minWidth: '80px', fontSize: '12px', fontWeight: 700, color: 'var(--save-semantic-green)' }}>
                  3차 스마트 룰
                </div>
                <div style={{ flex: 1, fontSize: '13px', color: 'var(--save-text-primary)', fontWeight: 600 }}>
                  정부 행정 공문서 규칙 기반 정규식/사전 추출 엔진
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--save-semantic-green-text)', fontWeight: 600 }}>
                  365일 무중단 보장
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 분석 파라미터 및 서식 */}
      {activeTab === 'params' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 16px 0' }}>
              정책 중요도 판정 기준 설정
            </h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {[
                { id: 'strict', label: '엄격 (Strict)', desc: '국가 단위 주요 법령 개정, 1,000억 이상 대규모 국책 예산 사업만 중요도 \'상(중점과제)\'로 지정' },
                { id: 'normal', label: '표준 (권장)', desc: '교육부 핵심 발표 과제 및 시도 교육청 단위 주요 중점 정책 사업을 중요도 \'상(중점과제)\'로 지정' },
                { id: 'lenient', label: '포괄적 (Comprehensive)', desc: '단순 안내성 보도자료를 제외한 대다수 정책 사업을 적극적으로 \'상(중점과제)\'로 지정' }
              ].map((item) => (
                <label
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    padding: '14px',
                    borderRadius: '8px',
                    backgroundColor: sensitivity === item.id ? 'var(--save-primary-blue-soft)' : 'var(--save-bg-base)',
                    border: sensitivity === item.id ? '1px solid var(--save-primary-blue)' : '1px solid var(--save-border)',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="radio"
                    name="sensitivity"
                    checked={sensitivity === item.id}
                    onChange={() => setSensitivity(item.id)}
                    style={{ marginTop: '3px' }}
                  />
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--save-text-muted)', marginTop: '2px' }}>
                      {item.desc}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 16px 0' }}>
              해외 정책 문서 국문 번역 및 키워드 추출
            </h3>

            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
                  글로벌 교육정책 수집 시 국문 자동 번역 활성화
                </div>
                <div style={{ fontSize: '12px', color: 'var(--save-text-muted)', marginTop: '3px' }}>
                  미국, 영국, OECD, UNESCO 등 영문 보도자료 수집 시 한국어로 정밀 번역 및 핵심 키워드 5개 자동 추출
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoTranslate}
                onChange={(e) => setAutoTranslate(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
            </label>
          </div>

          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 16px 0' }}>
              동향 보고서 기본 생성 테마
            </h3>

            <select
              value={defaultTheme}
              onChange={(e) => setDefaultTheme(e.target.value)}
              style={{
                width: '100%',
                maxWidth: '400px',
                height: '42px',
                padding: '0 12px',
                fontSize: '13.5px',
                borderRadius: '8px',
                border: '1px solid var(--save-border)',
                backgroundColor: 'var(--save-bg-input)',
                color: 'var(--save-text-primary)'
              }}
            >
              <option value="전체 종합">전체 종합 (국내외 전반적 정책 동향)</option>
              <option value="AI·디지털 교육">AI·디지털 교육 (디지털 교과서, 에듀테크)</option>
              <option value="교육복지·늘봄학교">교육복지·늘봄학교 (돌봄, 유보통합, 장학지원)</option>
              <option value="교권 및 학생안전">교권 및 학생안전 (교권보호, 학교폭력 예방)</option>
              <option value="고등·직업교육">고등·직업교육 (대학 구조개혁, RISE 사업)</option>
            </select>
          </div>
        </div>
      )}

      {/* TAB 4: 수집 채널 및 데이터 거버넌스 */}
      {activeTab === 'channels' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* 수집 채널 현황 테이블 */}
          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 6px 0' }}>
              공식 연동 수집 채널 현황 (총 28개 채널)
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', margin: '0 0 16px 0' }}>
              K-EPASS가 실시간으로 데이터를 수집·가공하는 정부 부처, 시도교육청 및 국제기구 채널 목록입니다.
            </p>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--save-border)', textAlign: 'left', backgroundColor: 'var(--save-bg-subtle)' }}>
                    <th style={{ padding: '10px 12px', color: 'var(--save-text-secondary)', fontWeight: 600 }}>구분</th>
                    <th style={{ padding: '10px 12px', color: 'var(--save-text-secondary)', fontWeight: 600 }}>기관명</th>
                    <th style={{ padding: '10px 12px', color: 'var(--save-text-secondary)', fontWeight: 600 }}>수집 프로토콜</th>
                    <th style={{ padding: '10px 12px', color: 'var(--save-text-secondary)', fontWeight: 600, textAlign: 'center' }}>상태</th>
                  </tr>
                </thead>
                <tbody>
                  {CHANNELS_OVERVIEW.map((ch, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--save-border)' }}>
                      <td style={{ padding: '12px', fontWeight: 600, color: 'var(--save-text-primary)' }}>{ch.category}</td>
                      <td style={{ padding: '12px', color: 'var(--save-text-secondary)' }}>{ch.name}</td>
                      <td style={{ padding: '12px', color: 'var(--save-text-muted)', fontSize: '12px' }}>{ch.type}</td>
                      <td style={{ padding: '12px', textAlign: 'center' }}>
                        <span style={{ 
                          padding: '2px 8px', 
                          borderRadius: '4px', 
                          fontSize: '11px', 
                          fontWeight: 700, 
                          backgroundColor: 'var(--save-semantic-green-soft)', 
                          color: 'var(--save-semantic-green-text)' 
                        }}>
                          {ch.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 데이터 캐시 관리 섹션 */}
          <div style={{ 
            backgroundColor: 'var(--save-bg-card)', 
            borderRadius: '10px', 
            border: '1px solid var(--save-border)', 
            padding: '22px' 
          }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)', margin: '0 0 6px 0' }}>
              브라우저 보관함 및 로컬 캐시 관리
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', margin: '0 0 16px 0' }}>
              사용자 브라우저에 임시 저장된 보관 정책 및 설정 데이터를 관리합니다.
            </p>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px', backgroundColor: 'var(--save-bg-base)', borderRadius: '8px', border: '1px solid var(--save-border)' }}>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--save-text-primary)' }}>
                  현재 보관된 주요 정책: <strong>{bookmarksCount} 건</strong>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--save-text-muted)', marginTop: '2px' }}>
                  스크랩 보관함 데이터를 모두 비우거나 초기화할 수 있습니다.
                </div>
              </div>

              {bookmarksCount > 0 && (
                <button
                  type="button"
                  className="btn-gov-danger"
                  onClick={onClearAllBookmarks}
                  style={{ height: '34px', padding: '0 14px', fontSize: '12.5px' }}
                >
                  보관함 비우기
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. 하단 고정형 플로팅 저장 바 */}
      <div style={{ 
        marginTop: '32px', 
        paddingTop: '20px', 
        borderTop: '1px solid var(--save-border)', 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <button
          type="button"
          className="btn-gov-outline"
          onClick={onBack}
          style={{ height: '40px', padding: '0 18px', fontSize: '13.5px' }}
          title="홈 대시보드로 복귀"
        >
          <ArrowLeft size={15} />
          <span>대시보드로 돌아가기</span>
        </button>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            className="btn-gov-outline"
            onClick={handleResetDefaults}
            style={{ height: '40px', padding: '0 18px', fontSize: '13.5px' }}
            title="설정을 기본값으로 복원"
          >
            기본값 복원
          </button>
          <button
            type="button"
            className="btn-gov-solid"
            onClick={handleSave}
            style={{ height: '40px', padding: '0 24px', fontSize: '14px' }}
            title="설정을 저장하고 즉시 반영"
          >
            <Save size={16} />
            <span>설정 저장 및 즉시 반영</span>
          </button>
        </div>
      </div>
    </div>
  );
}
