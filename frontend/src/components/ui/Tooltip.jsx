import React from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import { cn } from '../../lib/cn';

export function TooltipProvider({ children }) {
  return (
    <Tooltip.Provider delay={240} closeDelay={80}>
      {children}
    </Tooltip.Provider>
  );
}

export function AppTooltip({ content, shortcut, side = 'bottom', sideOffset = 8, children }) {
  if (!content) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={sideOffset} className="z-[1600]">
          <Tooltip.Popup
            className={cn(
              'ui-popup-scale flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5',
              'bg-[var(--text-primary)] text-[var(--text-inverse)] text-[11.5px] font-medium',
              'shadow-[var(--shadow-md)] pointer-events-none select-none'
            )}
          >
            <span>{content}</span>
            {shortcut && (
              <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] leading-none">
                {shortcut}
              </kbd>
            )}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
