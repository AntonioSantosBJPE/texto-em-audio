import type { ReactNode } from 'react';
import type { Settings } from '@/domain/settings';
import { cn } from '@/shared/lib/utils';
import { Card } from '@/shared/ui/card';

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-0 overflow-hidden p-0">
      <h2 className="m-0 px-3.5 pt-3 pb-0.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase desk:px-[18px] desk:pt-3.5 desk:pb-1">
        {title}
      </h2>
      {children}
    </Card>
  );
}

export function SettingsRow({
  children,
  control,
  textOnlyOnDesktop = false,
  setting,
  beside = false,
}: {
  children: ReactNode;
  control?: ReactNode;
  textOnlyOnDesktop?: boolean;
  // O campo salvo que a linha edita, para a tela achar o controle dela.
  setting?: keyof Settings;
  // O texto quebra em linhas e o controle fica ao lado, mesmo no celular.
  beside?: boolean;
}) {
  return (
    <div
      data-setting={setting}
      className="flex flex-wrap items-center justify-between gap-3.5 border-t border-border px-3.5 py-3 desk:px-[18px] desk:py-3.5 [h2+&]:border-t-0"
    >
      <div className={cn(textOnlyOnDesktop ? 'hidden desk:grid' : 'grid', beside && 'min-w-0 flex-1')}>{children}</div>
      {control}
    </div>
  );
}

export function RowTitle({ children }: { children: ReactNode }) {
  return <b className="block text-sm font-semibold desk:text-[14.5px]">{children}</b>;
}

// No celular o apoio some, salvo nas linhas em que o protótipo o mostra (`always`).
export function RowHint({ children, id, always = false }: { children: ReactNode; id?: string; always?: boolean }) {
  return (
    <span id={id} className={cn('text-[13px] text-muted-foreground', always ? 'block' : 'hidden desk:block')}>
      {children}
    </span>
  );
}
