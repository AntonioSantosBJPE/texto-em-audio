import { Check, Headphones, Pause } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { goalProgress, isAtRisk, modeOf, type TodayData } from '@/domain/today';
import { MAIN_CONTENT_ID } from '@/shared/components/mini-player';
import { ModeLink } from '@/shared/components/mode-link';
import { NO_ORIGIN } from '@/shared/lib/history-state';
import { plural, pluralWord } from '@/shared/lib/labels';
import { MODE_LABEL } from '@/shared/lib/phases';
import { Button, buttonVariants } from '@/shared/ui/button';
import { isDayMarked, markDay } from './device-day';
import { useReviewPlayback } from './use-review-playback';

// Os avisos da Hoje (spec 3.2, D5 e D7). Baixados à parte: dependem do aparelho (relógio e armazenamento) e nada deles
// sai no HTML do servidor.

const BAND_MS = 4000;
// Sem releitura: só o relógio do aparelho anda (D7).
const TICK_MS = 10_000;

const ACTION = 'h-11 gap-2 px-4';

// D5: desce do topo por cima da página (não a empurra), não toma o foco e some sozinha. A região já está montada antes
// de o texto entrar, para o leitor de tela anunciar. A marca do dia só é gasta com a aba à vista (quem toca em ouvir e
// bloqueia o celular ainda a vê na volta); escondida depois disso, conta como vista.
type OnBand = ((busy: boolean) => void) | undefined;

function GoalBand({ data, userId, onBand }: { data: TodayData; userId: string; onBand: OnBand }) {
  const [band, setBand] = useState<{ goal: number; streak: number } | null>(null);
  const { done } = goalProgress(data.minutes, data.goalMinutes);

  useEffect(() => {
    if (!done) return;
    let frame = 0;
    const show = () => {
      if (document.visibilityState !== 'visible' || isDayMarked('goal-banner', userId, data.today)) return;
      markDay('goal-banner', userId, data.today);
      setBand({ goal: data.goalMinutes, streak: data.streak.current });
    };
    // Dois quadros: a região vazia chega a ser pintada antes do texto, e o leitor de tela só anuncia o que muda nela.
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(show);
      });
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [done, userId, data.today, data.goalMinutes, data.streak.current]);

  // Em efeito à parte: uma releitura no meio dos 4 s não reinicia nem segura o tempo.
  useEffect(() => {
    if (!band) return;
    const timer = setTimeout(() => setBand(null), BAND_MS);
    return () => clearTimeout(timer);
  }, [band]);

  // Ainda por mostrar ou na tela: quem vem depois dela espera.
  const busy = done && (band !== null || !isDayMarked('goal-banner', userId, data.today));
  useEffect(() => onBand?.(busy), [busy, onBand]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 top-3 z-50 desk:top-5 desk:right-6 desk:left-auto desk:w-[380px]"
    >
      {band && (
        <div className="animate-goal-band flex items-center gap-3 rounded-[14px] bg-foreground px-3.5 py-3 text-background shadow-card">
          <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check aria-hidden className="size-4 stroke-3" />
          </span>
          <p className="m-0 text-sm font-semibold">
            Meta de hoje batida
            <span className="block font-mono text-[11.5px] font-medium opacity-85">
              {band.goal} min · ofensiva: {plural(band.streak, 'dia', 'dias')}
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

function ListenButton({ review, minutes }: { review: NonNullable<TodayData['review']>; minutes: number }) {
  const { playing, toggle, button } = useReviewPlayback(review);
  return (
    <Button
      type="button"
      data-player-toggle=""
      ref={button}
      className={`${ACTION} scroll-mb-40 desk:scroll-mb-0`}
      onClick={toggle}
    >
      {playing ? <Pause aria-hidden /> : <Headphones aria-hidden />}
      {playing ? 'Pausar' : `Ouvir ${minutes} min`}
    </Button>
  );
}

// D7: com concluídos, a revisão; senão, o destaque com áudio; sem os dois, só o texto.
function RiskAction({ data, minutes }: { data: TodayData; minutes: number }) {
  if (data.review) return <ListenButton review={data.review} minutes={minutes} />;
  const text = data.focus?.text;
  if (!text || text.durationMs === null) return null;
  const mode = modeOf(text.phase);
  return (
    <ModeLink
      mode={mode}
      textId={text.textId}
      variante={undefined}
      origin={NO_ORIGIN}
      playIcon
      className={buttonVariants({ className: ACTION })}
    >
      {MODE_LABEL[mode]}
    </ModeLink>
  );
}

function RiskNotice({ data, userId }: { data: TodayData; userId: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState<string | null>(null);
  // O aviso some com o foco dentro ("Hoje não", meta batida): o foco vai para o conteúdo, não para o `body`. A limpeza do
  // `ref` roda antes de o nó sair da página.
  const keepFocus = useCallback((section: HTMLElement | null) => {
    return () => {
      if (section?.contains(document.activeElement)) document.getElementById(MAIN_CONTENT_ID)?.focus();
    };
  }, []);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, TICK_MS);
    // O intervalo para com a aba escondida: ao voltar, confere na hora.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const goal = goalProgress(data.minutes, data.goalMinutes);
  const atRisk = isAtRisk({
    nowMs: now,
    today: data.today,
    timezone: data.timezone,
    current: data.streak.current,
    done: goal.done,
  });
  if (!atRisk || dismissed === data.today || isDayMarked('risk-hidden', userId, data.today)) return null;

  const dismiss = () => {
    markDay('risk-hidden', userId, data.today);
    setDismissed(data.today);
  };

  return (
    <section
      ref={keepFocus}
      aria-label="Ofensiva em risco"
      className="mb-3 rounded-[14px] border border-[color-mix(in_oklab,var(--phase-praticar)_60%,var(--border))] bg-[color-mix(in_oklab,var(--phase-praticar)_8%,var(--card))] px-4 py-3.5 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-5"
    >
      <div>
        <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.08em] text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))] uppercase">
          Ofensiva de {data.streak.current} dias
        </p>
        <h2 className="mt-1.5 mb-1 font-read text-xl leading-[1.3] font-medium">
          {pluralWord(goal.remaining, 'Falta', 'Faltam')} {plural(goal.remaining, 'minuto', 'minutos')} para manter a
          sequência.
        </h2>
        <p className="m-0 text-[13.5px] text-muted-foreground">
          Se não der, tudo bem: a ofensiva recomeça quando você voltar.
        </p>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2 lg:mt-0">
        <RiskAction data={data} minutes={goal.remaining} />
        <Button type="button" variant="ghost" className={ACTION} onClick={dismiss}>
          Hoje não
        </Button>
      </div>
    </section>
  );
}

export function TodayNotices({ data, userId, onBand }: { data: TodayData; userId: string; onBand?: OnBand }) {
  return (
    <>
      <GoalBand data={data} userId={userId} onBand={onBand} />
      <RiskNotice data={data} userId={userId} />
    </>
  );
}
