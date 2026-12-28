import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';

// A casca do aviso de falha dentro da tela: a mensagem de um lado, o "Tentar de novo" do outro.
export function RetryNotice({
  role,
  className,
  children,
}: {
  // Sem papel quando a região viva é de quem a usa.
  role?: 'alert' | 'status' | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      className={cn(
        'mb-2 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-destructive/45 px-3 py-[9px] text-[13.5px]',
        className,
      )}
    >
      {children}
    </div>
  );
}
