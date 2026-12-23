// Um número com o que ele conta: os do fim de uma sessão e os da tela Cards.
export function Figure({ as: Box = 'div', value, label }: { as?: 'div' | 'li'; value: string; label: string }) {
  return (
    <Box className="rounded-xl border border-border bg-card p-2.5">
      <b className="block font-read text-[22px] leading-[1.1] font-medium">{value}</b>{' '}
      <span className="font-mono text-[10.5px] font-medium text-muted-foreground">{label}</span>
    </Box>
  );
}
