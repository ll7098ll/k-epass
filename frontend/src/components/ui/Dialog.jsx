import React from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { cn } from '../../lib/cn';
import { Button } from './Button';

/**
 * 중앙 모달 Dialog (Base UI 포커스 트랩 + ESC 닫기 + @starting-style)
 */
export function AppDialog({
  open,
  onOpenChange,
  maxWidthClass = 'max-w-[580px]',
  children,
  ariaLabel,
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="ui-backdrop fixed inset-0 z-[1000] bg-black/45 backdrop-blur-[4px]" />
        <Dialog.Viewport className="fixed inset-0 z-[1010] flex items-center justify-center p-4">
          <Dialog.Popup
            aria-label={ariaLabel}
            className={cn(
              'ui-popup-scale relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-[16px]',
              'bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)]',
              'outline-none',
              maxWidthClass
            )}
          >
            {children}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * 에디토리얼 우측 슬라이드오버 Sheet (모바일에서는 바텀 시트로 자동 전환)
 */
export function AppSheet({ open, onOpenChange, children, ariaLabel }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="ui-backdrop fixed inset-0 z-[1000] bg-black/45 backdrop-blur-[4px]" />
        <Dialog.Viewport className="fixed inset-0 z-[1010] flex items-end justify-end md:items-stretch md:p-3">
          <Dialog.Popup
            aria-label={ariaLabel}
            className={cn(
              'ui-sheet-right relative flex flex-col overflow-hidden outline-none',
              'w-full max-h-[92vh] rounded-t-[20px] md:max-h-full md:h-full md:max-w-[700px] md:rounded-[16px]',
              'bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)]'
            )}
          >
            {children}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * 위험 확인 AlertDialog (window.confirm 전면 대체)
 */
export function AppAlertDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = '확인',
  cancelLabel = '취소',
  danger = true,
  onConfirm,
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="ui-backdrop fixed inset-0 z-[1100] bg-black/48 backdrop-blur-[4px]" />
        <AlertDialog.Viewport className="fixed inset-0 z-[1110] flex items-center justify-center p-4">
          <AlertDialog.Popup
            className={cn(
              'ui-popup-scale w-full max-w-[400px] rounded-[16px] p-5',
              'bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] outline-none'
            )}
          >
            <AlertDialog.Title className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              {title}
            </AlertDialog.Title>
            {description && (
              <AlertDialog.Description className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                {description}
              </AlertDialog.Description>
            )}
            <div className="mt-5 flex items-center justify-end gap-2">
              <AlertDialog.Close render={<Button variant="secondary" size="sm" />}>
                {cancelLabel}
              </AlertDialog.Close>
              <Button
                variant={danger ? 'dangerSolid' : 'primary'}
                size="sm"
                onClick={() => {
                  if (onConfirm) onConfirm();
                  onOpenChange(false);
                }}
              >
                {confirmLabel}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
