import React from 'react';
import { Bookmark, Trash2 } from 'lucide-react';

export default function ScrapBookmarksPanel({
  bookmarks = [],
  onOpenDetail,
  onRemoveBookmark,
  onClearAll
}) {
  if (bookmarks.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--save-text-muted)' }}>
        <Bookmark size={36} style={{ marginBottom: '8px', opacity: 0.5 }} />
        <p style={{ fontSize: '13px', fontWeight: 500 }}>
          아직 스크랩한 정책이 없습니다.
        </p>
        <p style={{ fontSize: '11.5px', marginTop: '4px' }}>
          정책 카드의 북마크(★) 아이콘을 눌러 중요한 정책 공문을 보관해 보세요.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', color: 'var(--save-text-muted)' }}>
        <span>보관된 관심 정책 ({bookmarks.length}건)</span>
        <button
          onClick={onClearAll}
          style={{ background: 'transparent', border: 'none', color: 'var(--save-semantic-red-text)', cursor: 'pointer', fontSize: '11px' }}
        >
          전체 비우기
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {bookmarks.map((doc) => (
          <div
            key={doc.id}
            className="keyword-rank-item"
            style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}
            onClick={() => onOpenDetail(doc)}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span className="ticker-badge moe" style={{ fontSize: '10px' }}>
                {doc.source_name}
              </span>
              <button
                className="btn-bookmark"
                style={{ padding: '2px' }}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveBookmark(doc.id);
                }}
                title="스크랩 제거"
              >
                <Trash2 size={13} />
              </button>
            </div>

            <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--save-text-primary)', lineHeight: 1.35 }}>
              {doc.translated_title || doc.title}
            </div>

            <div style={{ fontSize: '11px', color: 'var(--save-text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>{new Date(doc.published_at).toLocaleDateString('ko-KR')}</span>
              {doc.school_level && <span>· {doc.school_level}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
