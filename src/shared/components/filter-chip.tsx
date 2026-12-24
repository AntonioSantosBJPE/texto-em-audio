import type { Phase } from '@/domain/texts';

// Classes do chip de filtro (lista de textos e montagem da playlist). Literais: o Tailwind só gera o que lê no texto, e o CSP
// barra `style=` inline.
export const PHASE_COLOR: Record<Phase, string> = {
  new: '[--c:var(--phase-novo)]',
  unraveling: '[--c:var(--phase-desvendar)]',
  practicing: '[--c:var(--phase-praticar)]',
  mastering: '[--c:var(--phase-dominar)]',
  done: '[--c:var(--phase-concluido)]',
};
export const FOREGROUND_COLOR = '[--c:var(--foreground)]';

// A etiqueta tem 32 px; no celular a área de toque chega a 44 px por uma área invisível (a linha em volta dá o
// espaço, para a rolagem horizontal não cortá-la).
export const CHIP =
  "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-[7px] rounded-full border border-border bg-card px-3 text-[13px] font-semibold whitespace-nowrap text-muted-foreground after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] desk:after:hidden";
// A fileira de chips que rola de lado no celular, até a borda da tela (a margem negativa é a da casca, `px-4`).
export const CHIP_ROW =
  '-mx-4 flex gap-1.5 overflow-x-auto px-4 py-2 [-ms-overflow-style:none] [scrollbar-width:none] max-desk:-my-2 [&::-webkit-scrollbar]:hidden';
export const CHIP_ON =
  'border-[color-mix(in_oklab,var(--c)_55%,var(--border))] bg-[color-mix(in_oklab,var(--c)_12%,var(--card))] text-foreground';
// Contagem sobre o fundo tingido: 70% da cor e 30% do texto (design/README.md, Tokens).
export const COUNT_ON = 'text-[color-mix(in_oklab,var(--c)_70%,var(--foreground))]';
