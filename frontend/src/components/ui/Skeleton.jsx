import React from 'react';
import { cn } from '../../lib/cn';

export function SkeletonBlock({ className }) {
  return <div className={cn('ke-skeleton rounded-[7px]', className)} aria-hidden="true" />;
}

export function PolicyCardSkeleton({ count = 5 }) {
  return (
    <div className="flex flex-col gap-2.5" aria-busy="true" aria-label="정책 자료 불러오는 중">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SkeletonBlock className="h-5 w-20 rounded-full" />
              <SkeletonBlock className="h-5 w-16 rounded-full" />
              <SkeletonBlock className="h-4 w-12" />
            </div>
            <SkeletonBlock className="h-4 w-16" />
          </div>
          <SkeletonBlock className="mt-3 h-5 w-4/5" />
          <SkeletonBlock className="mt-2 h-4 w-full" />
          <SkeletonBlock className="mt-1.5 h-4 w-2/3" />
          <div className="mt-3.5 flex items-center gap-1.5">
            <SkeletonBlock className="h-5 w-14 rounded-full" />
            <SkeletonBlock className="h-5 w-16 rounded-full" />
            <SkeletonBlock className="h-5 w-12 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="동향 분석 불러오는 중">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
          >
            <SkeletonBlock className="h-3.5 w-20" />
            <SkeletonBlock className="mt-3 h-7 w-24" />
            <SkeletonBlock className="mt-2 h-2 w-full rounded-full" />
          </div>
        ))}
      </div>
      <div className="h-[460px] rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
        <SkeletonBlock className="h-5 w-36" />
        <SkeletonBlock className="mt-4 h-[380px] w-full rounded-[10px]" />
      </div>
    </div>
  );
}
