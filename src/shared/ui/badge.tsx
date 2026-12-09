import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/shared/lib/utils';

// `tag`: etiqueta tracejada com "#" (.tag). Fases: pílula colorida com ponto (.badge); o texto
// da fase vai sempre junto, a cor sozinha não basta (daltonismo).
const badgeVariants = cva('inline-flex w-fit shrink-0 items-center whitespace-nowrap', {
  variants: {
    variant: {
      tag: "rounded-[6px] border border-dashed border-border px-2 py-[5px] font-mono text-xs leading-none font-medium text-muted-foreground before:opacity-55 before:content-['#']",
      novo: 'phase-badge [--c:var(--phase-novo)]',
      desvendar: 'phase-badge [--c:var(--phase-desvendar)]',
      praticar: 'phase-badge [--c:var(--phase-praticar)]',
      dominar: 'phase-badge [--c:var(--phase-dominar)]',
      concluido: 'phase-badge [--c:var(--phase-concluido)]',
    },
  },
  defaultVariants: { variant: 'tag' },
});

function Badge({
  className,
  variant = 'tag',
  render,
  ...props
}: useRender.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>({ className: cn(badgeVariants({ variant }), className) }, props),
    render,
    state: { slot: 'badge', variant },
  });
}

export { Badge, badgeVariants };
