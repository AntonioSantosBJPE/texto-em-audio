import { Link, useNavigate } from '@tanstack/react-router';
import { Headphones } from 'lucide-react';
import { memo, useId } from 'react';
import type { TextSummary } from '@/domain/texts';
import type { VocabularyCount } from '@/domain/words/count';
import { PhaseBars } from '@/shared/components/phase-bars';
import { FROM_LIST_STATE } from '@/shared/lib/history-state';
import { listensLabel, numberLabel, sentencesLabel, vocabularyLabel, vocabularySpoken } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { STRETCHED_LINK } from '@/shared/lib/row-classes';
import { useListenCount, useStudyQueueState } from '@/shared/listen/use-listen-queue';
import { useReviewQueueState } from '@/shared/review/review-queue';
import { Badge } from '@/shared/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';

export const cardLinkId = (id: string) => `text-link-${id}`;
export const cardActionsId = (id: string) => `text-actions-${id}`;

const INCOMPLETE_LABEL = {
  sentences: 'Incompleto · faltam frases',
  audio: 'Incompleto · falta áudio',
  marking: 'Incompleto · falta marcação',
} as const;

export type CardActions = {
  archive: (text: TextSummary) => void;
  unarchive: (text: TextSummary) => void;
  remove: (text: TextSummary) => void;
};

export const DELETE_BLOCKED_REASON = 'Tem histórico de estudo. Dá para arquivar.';

function ActionsMenu({
  text,
  actions,
  listens,
  studying,
}: {
  text: TextSummary;
  actions: CardActions;
  listens: number;
  studying: number;
}) {
  const navigate = useNavigate();
  const reasonId = useId();
  // `listens` e `studying` contam a fila do aparelho (o que ainda está a caminho); `hasHistory` vem do servidor (escuta,
  // mudança de fase ou sessão de estudo).
  const heard = text.hasHistory || listens > 0 || studying > 0;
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
        {/* Texto com escuta não se apaga (D14): o item continua no menu, desligado, com o motivo. */}
        <DropdownMenuItem
          variant="destructive"
          disabled={heard}
          aria-describedby={heard ? reasonId : undefined}
          className={heard ? 'flex-col items-start gap-0.5 opacity-70' : undefined}
          onClick={() => actions.remove(text)}
        >
          Apagar
          {heard && (
            <small id={reasonId} aria-hidden className="text-[12.5px] leading-[1.35] text-muted-foreground">
              {DELETE_BLOCKED_REASON}
            </small>
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const TextCard = memo(function TextCard({
  text,
  actions,
  fromList = false,
  vocabulary,
}: {
  text: TextSummary;
  actions: CardActions;
  // Aberto pela lista com busca e filtros: o Detalhe sabe voltar a ela (a lista de arquivados não tem filtros).
  fromList?: boolean;
  // `null`: a lista mostra o vocabulário e este texto ainda não tem número (o lugar fica guardado). Sem a propriedade, a
  // lista não o mostra.
  vocabulary?: VocabularyCount | null;
}) {
  const phase = PHASE_INFO[text.phase];
  // O total do servidor mais o que ainda está na fila do aparelho (D6): a escuta recém-feita já aparece.
  const listens = useListenCount(text.id, text.listens);
  // Sessão de estudo ou resposta de card a caminho também trava o "Apagar".
  const studying =
    (useStudyQueueState().pendingByText[text.id] ?? 0) + (useReviewQueueState().pendingByText[text.id] ?? 0);
  const percent = vocabulary?.percent ?? null;
  return (
    <li className="@container relative grid grid-cols-[30px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 rounded-xl border border-border bg-card p-3 transition-colors hover:border-foreground/30 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring desk:grid-cols-[34px_minmax(0,1fr)_auto] desk:gap-x-3 desk:rounded-[14px] desk:px-4 desk:py-3.5">
      <span className="pt-[3px] font-mono text-xs font-semibold text-muted-foreground desk:pt-[5px] desk:text-[15px]">
        {numberLabel(text.number)}
      </span>
      <h2 className="m-0 min-w-0 font-read [overflow-wrap:anywhere] text-[17px] leading-[1.2] font-medium desk:pt-[3px] desk:text-[19px] desk:leading-[1.25]">
        <Link
          id={cardLinkId(text.id)}
          to="/textos/$textId"
          params={{ textId: text.id }}
          {...(fromList ? { state: FROM_LIST_STATE } : {})}
          className={STRETCHED_LINK}
        >
          {text.title}
        </Link>
      </h2>
      <div className="flex items-center gap-2 desk:pt-[3px]">
        <PhaseBars filled={phase.filled} />
        <ActionsMenu text={text} actions={actions} listens={listens} studying={studying} />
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
        {(text.incompleteReason !== 'sentences' || listens > 0 || percent !== null) && (
          // Linha própria. No computador o número chega sem mexer em nada: cartão largo, cabe na linha; estreito, são
          // sempre duas linhas, com a dele guardada.
          <span className="flex basis-full flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] font-medium text-muted-foreground desk:-ml-[46px] desk:basis-[calc(100%+46px)] desk:justify-end desk:text-xs desk:@max-[410px]:flex-col desk:@max-[410px]:items-end">
            <span className="inline-flex items-center gap-4">
              {text.incompleteReason !== 'sentences' && <span>{sentencesLabel(text.sentenceCount)}</span>}
              {listens > 0 && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Headphones aria-hidden className="size-[13px]" />
                  {listensLabel(listens)}
                </span>
              )}
            </span>
            {vocabulary !== undefined && (
              <span className="whitespace-nowrap empty:hidden desk:min-h-[1lh] desk:empty:-ml-4 desk:empty:block desk:@max-[410px]:empty:ml-0">
                {percent !== null && vocabulary !== null && (
                  <>
                    <span aria-hidden>{vocabularyLabel(percent, vocabulary.new)}</span>
                    <span className="sr-only">{vocabularySpoken(percent, vocabulary.new)}</span>
                  </>
                )}
              </span>
            )}
          </span>
        )}
      </div>
    </li>
  );
});
