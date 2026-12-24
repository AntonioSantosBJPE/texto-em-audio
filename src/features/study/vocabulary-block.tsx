import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import type { Language } from '@/domain/settings';
import { countVocabulary, type VocabularyCount } from '@/domain/words/count';
import { vocabularyOf, type Word } from '@/domain/words/ops';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { StatusBar } from '@/shared/components/status-bar';
import { plural, pluralWord } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { textWordsQueryOptions } from '@/shared/words/queries';
import { useLiveWords } from '@/shared/words/use-words';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { WordNotices } from '@/shared/words/word-notices';
import { VOCABULARY_HEIGHT, VocabularyFrame, VocabularyPlaceholder } from './vocabulary-frame';

const EMPTY: readonly (Word & { inText: boolean })[] = [];

const LEGEND = [
  { key: 'known', one: 'conhecida', many: 'conhecidas', dot: 'bg-foreground', fill: 'fill-foreground' },
  { key: 'learning', one: 'aprendendo', many: 'aprendendo', dot: 'bg-phase-praticar', fill: 'fill-phase-praticar' },
  { key: 'new', one: 'nova', many: 'novas', dot: 'bg-phase-desvendar', fill: 'fill-phase-desvendar' },
] as const;

export function VocabularyCard({ textId, count }: { textId: string; count: VocabularyCount }) {
  return (
    <div className="rounded-[14px] border border-border bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-read text-[40px] leading-none font-medium tracking-[-0.02em]">
          {count.percent === null ? '—' : `${count.percent}%`}
          <span className="ml-1.5 font-sans text-[13px] tracking-normal text-muted-foreground">conhecidas</span>
        </p>
        <span className="font-mono text-xs text-muted-foreground">{plural(count.total, 'palavra', 'palavras')}</span>
      </div>
      <StatusBar
        className="my-2.5"
        total={count.total}
        segments={LEGEND.map(({ key, fill }) => ({ key, value: count[key], className: fill }))}
      />
      <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground">
        {LEGEND.map(({ key, one, many, dot }) => (
          <li key={key} className="flex items-center gap-1.5">
            <i aria-hidden className={cn('size-2.5 rounded-[2px]', dot)} />
            <b className="font-mono text-foreground">{count[key]}</b> {pluralWord(count[key], one, many)}
          </li>
        ))}
        <li>
          <b className="font-mono text-foreground">{count.ignored}</b>{' '}
          {pluralWord(count.ignored, 'ignorada', 'ignoradas')} (fora da conta)
        </li>
      </ul>
      {count.new > 0 && (
        <Link
          to="/textos/$textId/vocabulario"
          params={{ textId }}
          className={cn(buttonVariants({ variant: 'outline' }), 'mt-3.5 h-auto min-h-11 w-full justify-between')}
        >
          <span>{plural(count.new, 'nova', 'novas')} · revisar triagem</span>
          <ArrowRight aria-hidden />
        </Link>
      )}
    </div>
  );
}

// O vocabulário do texto no detalhe (spec 2.2, D29). É um extra: se a leitura falhar, o resto da tela segue.
export function VocabularyBlock({ textId, language, userId }: { textId: string; language: Language; userId: string }) {
  // Liga o envio: sem a conta na fila, o que ainda espera não apareceria nos números.
  useEffect(() => {
    startWordDelivery(userId);
  }, [userId]);
  // O loader da rota já buscou a versão atual; uma entrega da fila a invalida e busca de novo.
  const query = useQuery({ ...textWordsQueryOptions(textId), refetchOnMount: false });
  const data = query.data?.status === 'found' ? query.data : undefined;
  const words = useLiveWords({ mark: data?.mark ?? 0, language, words: data?.words ?? EMPTY });
  const count = useMemo(() => countVocabulary(vocabularyOf(words)), [words]);
  if (data === undefined && !query.isError) return <VocabularyPlaceholder />;
  // Texto sem nenhuma palavra não tem o que mostrar.
  if (data !== undefined && data.words.length === 0) return null;
  return (
    <VocabularyFrame>
      {/* "Marcar restantes" e "Deixar para depois" saem da triagem antes da resposta: a recusa é dita aqui (D28). */}
      <div className="mb-2 empty:hidden">
        <WordNotices />
      </div>
      {data === undefined ? (
        <div className={VOCABULARY_HEIGHT}>
          <RetryNotice role="alert" className="mb-0">
            <span>Não foi possível carregar o vocabulário.</span>
            <RetryButton className="max-desk:h-11" onClick={() => void query.refetch()} />
          </RetryNotice>
        </div>
      ) : (
        <VocabularyCard textId={textId} count={count} />
      )}
    </VocabularyFrame>
  );
}
