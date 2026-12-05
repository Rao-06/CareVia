import type { CSSProperties } from 'react';

import { cn } from '@/utils/cn';

/** Grey placeholder shaped like the content that is loading. Decorative: pair it with a status message. */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" style={style} className={cn('block animate-shimmer rounded-md bg-[#e3ece8]', className)} />;
}
