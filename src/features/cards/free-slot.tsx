import { useRef } from 'react';
import type { DeckText } from '@/domain/review-queue';
import { useFocusRescue } from '@/shared/audio/use-focus-rescue';
import { SkeletonBlock } from '@/shared/components/skeleton';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { NumbersError } from './numbers-error';

const importFree = () => import('./free-panel');

// O estudo livre chega à parte, como os números (a primeira carga da tela não o leva). Até lá, um bloco da altura dele, para
// nada pular: uma linha por texto à vista (até 5), o "Ver todos", o aviso e o botão.
export function FreeSlot({ texts, className }: { texts: readonly DeckText[]; className: string }) {
  const { module, failed, loading, load } = useLazyModule(importFree);
  const box = useRef<HTMLDivElement>(null);
  // O "Tentar de novo" some quando o bloco chega: o foco que era dele vai para o bloco.
  useFocusRescue(box, module ? 'loaded' : null, () => box.current?.querySelector('section') ?? null);
  const ready = texts.filter((text) => text.free > 0);
  return (
    <div ref={box}>
      {module ? (
        <module.FreePanel texts={texts} className={className} />
      ) : (
        <section className={className} aria-label="Estudo livre" aria-busy={!failed}>
          <h2 className="m-0 mb-2.5 font-sans text-[15px] font-semibold">Estudo livre</h2>
          {failed ? (
            <NumbersError message="Não foi possível carregar o estudo livre." retrying={loading} onRetry={load} />
          ) : ready.length === 0 ? (
            <SkeletonBlock size="h-5 w-full" />
          ) : (
            <>
              <SkeletonBlock size="hidden h-10 w-full desk:block" />
              <div className="mb-2.5 grid gap-1.5">
                {ready.slice(0, 5).map((text) => (
                  <SkeletonBlock key={text.textId} size="mb-0! h-11 w-full" />
                ))}
                {ready.length > 5 && <SkeletonBlock size="mb-0! h-11 w-full" />}
              </div>
              <SkeletonBlock size="h-[60px] w-full desk:h-[55px]" />
              <SkeletonBlock size="mb-0! h-11 w-full" />
            </>
          )}
        </section>
      )}
    </div>
  );
}
