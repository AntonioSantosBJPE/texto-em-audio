import { Link, useNavigate } from '@tanstack/react-router';
import { memo } from 'react';
import type { TextSummary } from '@/domain/texts';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';
import { PHASE_INFO } from './phases';

const BAR_COLORS = ['bg-phase-desvendar', 'bg-phase-praticar', 'bg-phase-dominar', 'bg-phase-concluido'] as const;

export const cardLinkId = (id: string) => `text-link-${id}`;
export const cardActionsId = (id: string) => `text-actions-${id}`;

const INCOMPLETE_LABEL = {
  sentences: 'Incompleto · faltam frases',
  audio: 'Incompleto · falta áudio',
  marking: 'Incompleto · falta marcação',
} as const;

export function sentencesLabel(count: number): string {
  if (count === 0) return 'sem frases';
  return count === 1 ? '1 frase' : `${count} frases`;
}

function PhaseBars({ filled }: { filled: number }) {
  return (
    <div aria-hidden className="flex gap-[3px] max-desk:hidden">
      {BAR_COLORS.map((color, index) => (
        <i key={color} className={cn('h-[5px] w-[18px] rounded-[2px] bg-muted', index < filled && color)} />
      ))}
    </div>
  );
}

export type CardActions = {
  archive: (text: TextSummary) => void;
  unarchive: (text: TextSummary) => void;
  remove: (text: TextSummary) => void;
};

function ActionsMenu({ text, actions }: { text: TextSummary; actions: CardActions }) {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={cardActionsId(text.id)}
        aria-label={`Ações do texto ${text.title}`}
        // Acima do link que cobre o cartão.
        className="relative z-10 grid size-[34px] cursor-pointer place-items-center rounded-lg text-[17px] leading-none font-bold text-muted-foreground hover:bg-muted hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground max-desk:-m-2 max-desk:size-11"
      >
        <span aria-hidden>⋯</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => void navigate({ to: '/textos/$textId/editar', params: { textId: text.id } })}>
          Editar
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            void navigate({ to: '/textos/$textId/editar', params: { textId: text.id }, search: { passo: 2 } })
          }
        >
          Traduções e notas
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            void navigate({ to: '/textos/$textId/editar', params: { textId: text.id }, search: { passo: 3 } })
          }
        >
          Áudio e marcação
        </DropdownMenuItem>
        {text.archived ? (
          <DropdownMenuItem onClick={() => actions.unarchive(text)}>Desarquivar</DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => actions.archive(text)}>Arquivar</DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onClick={() => actions.remove(text)}>
          Apagar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const TextCard = memo(function TextCard({ text, actions }: { text: TextSummary; actions: CardActions }) {
  const phase = PHASE_INFO[text.phase];
  return (
    <li className="relative grid grid-cols-[30px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 rounded-xl border border-border bg-card p-3 transition-colors hover:border-foreground/30 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring desk:grid-cols-[34px_minmax(0,1fr)_auto] desk:gap-x-3 desk:rounded-[14px] desk:px-4 desk:py-3.5">
      <span className="pt-[3px] font-mono text-xs font-semibold text-muted-foreground desk:pt-[5px] desk:text-[15px]">
        {String(text.number).padStart(3, '0')}
      </span>
      <h2 className="m-0 min-w-0 font-read [overflow-wrap:anywhere] text-[17px] leading-[1.2] font-medium desk:pt-[3px] desk:text-[19px] desk:leading-[1.25]">
        <Link
          id={cardLinkId(text.id)}
          to="/textos/$textId/editar"
          params={{ textId: text.id }}
          className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
        >
          {text.title}
        </Link>
      </h2>
      <div className="flex items-center gap-2 desk:pt-[3px]">
        <PhaseBars filled={phase.filled} />
        <ActionsMenu text={text} actions={actions} />
      </div>
      <div className="col-start-2 col-end-4 flex min-w-0 flex-wrap items-center gap-1.5 desk:col-[2/4]">
        <Badge variant={phase.variant}>{phase.label}</Badge>
        {text.incompleteReason !== null && (
          <span className="inline-flex items-center rounded-full border border-dashed border-[color-mix(in_oklab,var(--phase-praticar)_60%,transparent)] px-2 py-1 text-[11px] leading-none font-semibold text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))] desk:px-[9px] desk:py-[5px] desk:text-xs">
            {INCOMPLETE_LABEL[text.incompleteReason]}
          </span>
        )}
        {text.tags.map((tag) => (
          <Badge key={tag}>{tag}</Badge>
        ))}
        {text.incompleteReason !== 'sentences' && (
          <span className="font-mono text-[11px] font-medium text-muted-foreground desk:ml-auto desk:text-xs">
            {sentencesLabel(text.sentenceCount)}
          </span>
        )}
      </div>
    </li>
  );
});
