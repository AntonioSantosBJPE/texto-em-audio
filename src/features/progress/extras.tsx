import type { ProgressSummary } from '@/domain/progress/summary';
import { CardAnswers } from './card-answers';
import { KnownWords } from './known-words';
import { TopTexts } from './top-texts';

// Os três blocos da fase 2, na grade da tela: palavras e cards lado a lado, os mais ouvidos na largura toda.
export function ProgressExtras({ summary, tagged }: { summary: ProgressSummary; tagged: boolean }) {
  return (
    <>
      <KnownWords words={summary.words} />
      <CardAnswers cards={summary.cards} tagged={tagged} />
      <div className="min-w-0 desk:col-span-2">
        <TopTexts texts={summary.top} />
      </div>
    </>
  );
}
