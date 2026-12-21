import type { ReactNode } from 'react';
import { cn } from '../ui/cn.ts';

export interface MainContentProps {
  children: ReactNode;
  className?: string;
}

export function MainContent({ children, className }: MainContentProps) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={cn('flex-1 px-4 py-6 sm:px-6 lg:px-8 focus:outline-none', className)}
    >
      <div className="mx-auto w-full max-w-[var(--ng-content-max-width)] space-y-6">
        {children}
      </div>
    </main>
  );
}
