import { FileMusic } from 'lucide-react';
import type { ReactNode } from 'react';

export function FileHead({ name, detail, action }: { name: string; detail: string; action?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <FileMusic aria-hidden className="size-[22px] flex-none text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <b className="block truncate text-[15px] leading-[1.35] font-semibold" title={name}>
          {name}
        </b>
        <small className="font-mono text-xs font-medium text-muted-foreground">{detail}</small>
      </div>
      {action}
    </div>
  );
}
