import { useRef } from 'react';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';

// Uma parte de uma barra dividida, na proporção da contagem.
export function Share({ count, className }: { count: number; className: string }) {
  const ref = useRef<HTMLElement>(null);
  useCssVar(ref, '--share', String(count));
  return <i ref={ref} className={cn('h-full grow-(--share) basis-0', className)} />;
}
