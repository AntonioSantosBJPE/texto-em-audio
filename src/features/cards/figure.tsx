import { cn } from '@/shared/lib/utils';

// Um número com o que ele conta: os do fim de uma sessão e os da tela Cards. `labelClassName`: o peso do rótulo difere
// entre os dois.
export function Figure({
  as: Box = 'div',
  value,
  label,
  labelClassName,
}: {
  as?: 'div' | 'li';
  value: string;
  label: string;
  labelClassName?: string;
}) {
  return (
    <Box className="rounded-xl border border-border bg-card p-2.5">
      <b className="block font-read text-[22px] leading-[1.1] font-medium">{value}</b>{' '}
      <span className={cn('font-mono text-[10.5px] text-muted-foreground', labelClassName)}>{label}</span>
    </Box>
  );
}
