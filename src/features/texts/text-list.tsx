import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { BookOpen, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TextSummary } from '@/domain/texts';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { Button, buttonVariants } from '@/shared/ui/button';
import { PHASE_INFO } from './phases';
import { textsQueryOptions } from './queries';

const BAR_COLORS = ['bg-phase-desvendar', 'bg-phase-praticar', 'bg-phase-dominar', 'bg-phase-concluido'] as const;

export function sentencesLabel(count: number): string {
  if (count === 0) return 'sem frases';
  return count === 1 ? '1 frase' : `${count} frases`;
}

export function countLabel(total: number, done: number): string {
  const texts = total === 1 ? '1 texto' : `${total} textos`;
  if (done === 0) return texts;
  return `${texts} · ${done === 1 ? '1 concluído' : `${done} concluídos`}`;
}

function NewTextLink({ className }: { className?: string }) {
  return (
    <Link to="/textos/novo" className={cn(buttonVariants(), 'max-desk:h-11', className)}>
      <Plus aria-hidden />
      <span>
        Novo<span className="max-desk:hidden"> texto</span>
      </span>
    </Link>
  );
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

function TextCard({ text }: { text: TextSummary }) {
  const phase = PHASE_INFO[text.phase];
  return (
    <li className="relative grid grid-cols-[30px_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 rounded-xl border border-border bg-card p-3 transition-colors hover:border-foreground/30 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring desk:grid-cols-[34px_minmax(0,1fr)_auto] desk:gap-x-3 desk:rounded-[14px] desk:px-4 desk:py-3.5">
      <span className="pt-[3px] font-mono text-xs font-semibold text-muted-foreground desk:pt-[5px] desk:text-[15px]">
        {String(text.number).padStart(3, '0')}
      </span>
      <h2 className="m-0 min-w-0 font-read [overflow-wrap:anywhere] text-[17px] leading-[1.2] font-medium desk:pt-[3px] desk:text-[19px] desk:leading-[1.25]">
        <Link
          to="/textos/$textId/editar"
          params={{ textId: text.id }}
          className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
        >
          {text.title}
        </Link>
      </h2>
      <div className="desk:pt-[7px]">
        <PhaseBars filled={phase.filled} />
      </div>
      <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-1.5 desk:col-[2/4]">
        <Badge variant={phase.variant}>{phase.label}</Badge>
        {text.tags.map((tag) => (
          <Badge key={tag}>{tag}</Badge>
        ))}
        <span className="font-mono text-[11px] font-medium text-muted-foreground desk:ml-auto desk:text-xs">
          {sentencesLabel(text.sentenceCount)}
        </span>
      </div>
    </li>
  );
}

export function TextList() {
  const { data: texts } = useSuspenseQuery(textsQueryOptions());
  const done = texts.filter((text) => text.phase === 'done').length;

  if (texts.length === 0) {
    return (
      <div className="grid gap-[18px]">
        <h1 className="t-page">Textos</h1>
        <div className="grid justify-items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-border p-[22px] text-center">
          <span className="grid size-[42px] place-items-center rounded-full bg-muted text-muted-foreground">
            <BookOpen className="size-5" aria-hidden />
          </span>
          <b className="font-read text-lg font-medium">Cadastre seu primeiro texto</b>
          <p className="text-[13px] text-muted-foreground">Cole um texto e divida em frases para começar.</p>
          <NewTextLink />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-[18px]">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="t-page">Textos</h1>
          <p className="mt-1.5 font-mono text-xs font-medium text-muted-foreground">{countLabel(texts.length, done)}</p>
        </div>
        <NewTextLink />
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 desk:grid-cols-[repeat(2,minmax(0,1fr))] desk:gap-2.5">
        {texts.map((text) => (
          <TextCard key={text.id} text={text} />
        ))}
      </ul>
    </div>
  );
}

export function TextListSkeleton() {
  return (
    <div className="grid gap-[18px]" aria-busy="true">
      <h1 className="t-page">Textos</h1>
      <div role="status" aria-label="Carregando os textos" className="grid gap-2">
        {[0, 1].map((key) => (
          <div
            key={key}
            className="grid h-[78px] content-center gap-2.5 rounded-[14px] border border-border bg-card p-4"
          >
            <i className="block h-3.5 w-[55%] rounded-md bg-muted" />
            <i className="block h-[11px] w-[32%] rounded-md bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

function LoadFailure({ heading, onRetry, children }: { heading: string; onRetry: () => void; children?: ReactNode }) {
  return (
    <div className="grid gap-[18px]">
      {children}
      <div
        role="alert"
        className="grid justify-items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-border p-[22px] text-center"
      >
        <b className="font-read text-lg font-medium">{heading}</b>
        <p className="text-[13px] text-muted-foreground">Confira a conexão e tente de novo.</p>
        <Button variant="outline" size="sm" className="max-desk:h-11" onClick={onRetry}>
          Tentar de novo
        </Button>
      </div>
    </div>
  );
}

export function TextListError({ onRetry }: { onRetry: () => void }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Textos</h1>
    </LoadFailure>
  );
}

// Falha ao abrir o cadastro (novo ou editar): mesma tela de "Não carregou" da lista.
export function TextEditorLoadError({ onRetry }: { onRetry: () => void }) {
  return <LoadFailure heading="Não foi possível carregar o texto" onRetry={onRetry} />;
}

export function TextEditorRouteError() {
  const router = useRouter();
  return <TextEditorLoadError onRetry={() => void router.invalidate()} />;
}
