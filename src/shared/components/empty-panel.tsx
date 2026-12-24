import type { ReactNode } from 'react';

export function EmptyPanel({
  icon,
  title,
  note,
  children,
}: {
  icon?: ReactNode;
  title: string;
  note?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-border p-[22px] text-center">
      {icon !== undefined && (
        <span className="grid size-[42px] place-items-center rounded-full bg-muted text-muted-foreground">{icon}</span>
      )}
      <b className="font-read text-lg font-medium">{title}</b>
      {note !== undefined && <p className="text-[13px] text-muted-foreground">{note}</p>}
      {children}
    </div>
  );
}
