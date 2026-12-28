// A janela do carimbo novo (spec 3.2, D14): uma vez por conta, uma só para vários. Só com a aba à vista, depois da faixa
// da meta, sem outra janela na tela e sem playlist tocando; bloqueada, fica para a próxima vez que a Hoje abrir.
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ACHIEVEMENTS, type EarnedAchievement, lastAchievement } from '@/domain/achievements';
import { usePlayerState } from '@/shared/audio/use-player';
import { MAIN_CONTENT_ID } from '@/shared/components/mini-player';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { claimAchievements } from './achievements.server';
import { STAMPS } from './catalog';
import { achievementsQueryOptions } from './queries';
import { StampSeal } from './stamp-seal';

// O que já foi marcado como visto e ainda não chegou à tela. Fora do componente: montagem dupla ou sair da Hoje no meio
// não perdem o carimbo.
let held: { userId: string; claim: Promise<EarnedAchievement[]> } | null = null;

async function claimStamps(client: QueryClient, unseen: EarnedAchievement[]) {
  const keys = unseen.map((item) => item.key);
  const { claimed } = await claimAchievements({
    // A leitura só devolve chaves do catálogo.
    data: { keys: keys as Parameters<typeof claimAchievements>[0]['data']['keys'] },
  });
  // O que outro aparelho levou também já foi mostrado: o ponto sai e ninguém pede de novo.
  client.setQueryData(achievementsQueryOptions().queryKey, (data) =>
    data
      ? { ...data, earned: data.earned.map((item) => (keys.includes(item.key) ? { ...item, seen: true } : item)) }
      : data,
  );
  return unseen.filter((item) => claimed.includes(item.key));
}

const otherDialog = () => document.querySelector('[role=dialog], [role=alertdialog]') !== null;

export function StampWindow({ userId, bandClear }: { userId: string; bandClear: boolean }) {
  const client = useQueryClient();
  const { data, isFetchedAfterMount } = useQuery(achievementsQueryOptions());
  const player = usePlayerState();
  const playing = player.playlist !== null && (player.status === 'playing' || player.status === 'loading');
  const [shown, setShown] = useState<EarnedAchievement[] | null>(null);
  // Uma vez por montagem: mostrada, bloqueada ou com o pedido falho.
  const over = useRef(false);
  const unseen = data?.earned.filter((item) => !item.seen);
  const pending = isFetchedAfterMount && (held?.userId === userId || (unseen?.length ?? 0) > 0);

  useEffect(() => {
    if (!pending || !bandClear || over.current) return;
    let alive = true;
    let frame = 0;
    const open = () => {
      if (document.visibilityState !== 'visible' || over.current) return;
      if (playing || otherDialog()) {
        over.current = true;
        return;
      }
      if (held?.userId !== userId) {
        const fresh = client.getQueryData(achievementsQueryOptions().queryKey)?.earned.filter((item) => !item.seen);
        if (!fresh?.length) return;
        held = { userId, claim: claimStamps(client, fresh) };
      }
      const mine = held;
      mine.claim.then(
        (claimed) => {
          if (!alive || held !== mine) return;
          if (otherDialog()) {
            over.current = true;
            return;
          }
          held = null;
          over.current = true;
          if (claimed.length > 0) setShown(claimed);
        },
        () => {
          // Sem rede: não abre; os carimbos seguem por ver.
          if (held === mine) held = null;
          over.current = true;
        },
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(open);
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [pending, bandClear, playing, userId, client]);

  const last = shown && lastAchievement(shown);
  const item = last && ACHIEVEMENTS.find((entry) => entry.key === last.key);
  const more = (shown?.length ?? 0) - 1;
  const close = () => setShown(null);
  return (
    <Dialog open={item !== null && item !== undefined} onOpenChange={(open) => !open && close()}>
      {item && (
        // Sem quem a tenha aberto, o foco volta ao conteúdo, não ao `body`. Devolvido à mão: entregue o elemento, a
        // janela focaria o primeiro link dentro dele.
        <DialogContent
          finalFocus={() => {
            document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
            return false;
          }}
          className="max-w-[320px] justify-items-center gap-0 rounded-[20px] px-[22px] pt-[22px] pb-3 text-center"
        >
          <p
            aria-hidden="true"
            className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
          >
            Carimbo novo
          </p>
          <StampSeal item={item} earned ring className="animate-stamp mt-3 mb-2 size-[150px]" />
          <DialogTitle className="mt-1 mb-1.5 text-2xl leading-[1.2]">
            <span className="sr-only">Carimbo novo: </span>
            {STAMPS[item.key].name}
          </DialogTitle>
          <p className="m-0 text-[13.5px] text-muted-foreground">{STAMPS[item.key].description}</p>
          {more > 0 && (
            <p className="mt-2.5 mb-0 font-mono text-[12.5px] font-semibold">
              e mais {more} {more === 1 ? 'carimbo' : 'carimbos'}
            </p>
          )}
          <Button type="button" className="mt-3.5 min-h-11 w-full" onClick={close}>
            Continuar
          </Button>
          <Link
            to="/conquistas"
            state={{ achievementsFrom: 'hoje' }}
            className={buttonVariants({
              variant: 'ghost',
              className: 'mt-1 min-h-11 gap-1 underline underline-offset-[3px]',
            })}
          >
            Ver conquistas
            <ChevronRight aria-hidden className="size-3.5" />
          </Link>
        </DialogContent>
      )}
    </Dialog>
  );
}
