import { useStore } from '@tanstack/react-form';
import { Check, ChevronLeft } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { VariantAudio } from '@/domain/audio';
import { currentGap, isMarked, markedCount } from '@/domain/marking';
import { formatTenths } from '@/shared/lib/format-duration';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useIsPhone } from '@/shared/lib/use-phone';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { STATUS_DOT, TOUCH } from './form-parts';
import { MainLabel, MarkButton, MarkClock, MarkTools } from './marking-controls';
import { FineAdjust, MarkingList } from './marking-list';
import { MarkStrip, MarkWave } from './marking-wave';
import { RestartDialog } from './restart-dialog';
import { useFineActions } from './use-fine-actions';
import { focusMain, MARK_MAIN_ID, useMarkingSession } from './use-marking';
import { type SaveStatus, STATUS_LABELS, type useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

export type MarkingScreenProps = {
  editor: Editor;
  variantKey: string;
  variantId: string;
  audio: VariantAudio;
  language: string;
  offsetMs: number;
  status: SaveStatus;
  saveDisabled: boolean;
  // Os avisos do documento (apagado, conflito, tempos descartados): a tela de marcar também os mostra.
  banners: ReactNode;
  // Grava como o Salvar do rodapé: devolve se gravou. `then` roda quando gravar, mesmo que só depois do aviso de cards.
  onSave: (then?: () => void) => Promise<boolean>;
  onExit: () => void;
};

const MESSAGE = 'flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 text-sm font-medium';

// O que a tela diz do momento. Só estes avisos são anunciados: as marcas não, para não falar por cima do áudio.
function Note({
  failed,
  missing,
  over,
  left,
  next,
  full,
}: {
  failed: boolean;
  missing: boolean;
  over: boolean;
  left: number;
  next: number;
  full: boolean;
}) {
  if (failed) {
    return (
      <div role="alert" className={MESSAGE}>
        <span>
          {missing ? (
            <b>Este áudio não existe mais.</b>
          ) : (
            <>
              <b>Não foi possível tocar o áudio.</b> As marcações continuam aqui.
            </>
          )}
        </span>
      </div>
    );
  }
  if (over) {
    return (
      <div role="alert" className={MESSAGE}>
        <span>
          <b>
            O áudio acabou e {left} {left === 1 ? 'frase ficou' : 'frases ficaram'} sem marcar.
          </b>{' '}
          Continue da frase {next + 1} ou desfaça as últimas.
        </span>
      </div>
    );
  }
  if (full) {
    return (
      <div role="status" className={MESSAGE}>
        <Check aria-hidden className="size-[18px] shrink-0 text-phase-dominar" />
        <span>Todas as frases marcadas. Ouça alguns trechos para conferir e salve.</span>
      </div>
    );
  }
  return null;
}

// A tela de marcar: no computador dentro da página, no celular em tela cheia (sem barra de baixo).
export function MarkingScreen(props: MarkingScreenProps) {
  const { editor, variantKey, variantId, audio, language, offsetMs, status, saveDisabled, banners, onSave, onExit } =
    props;
  const phone = useIsPhone();
  const variant = useStore(editor.form.store, (state) => state.values.variants.find((item) => item.key === variantKey));
  const title = useStore(editor.form.store, (state) => state.values.title);
  const [asking, setAsking] = useState(false);
  const durationMs = audio.durationMs;
  const saveAndLeave = () => onSave(onExit);
  const session = useMarkingSession({ editor, variantKey, variantId, durationMs, offsetMs, onSave: saveAndLeave });
  // Espaço faz o mesmo que o botão principal; Z desfaz.
  useFocusKeys({ Space: session.main, z: session.undo });
  const sentences = variant?.sentences ?? [];
  const fine = useFineActions(editor, variant ?? emptyVariant(variantKey), durationMs);

  // Abre com o foco no botão principal.
  useEffect(() => {
    document.getElementById(MARK_MAIN_ID)?.focus();
  }, []);

  const total = sentences.length;
  const marked = markedCount(sentences);
  const full = total > 0 && marked === total;
  const gap = currentGap(sentences, durationMs);
  const current = gap?.first ?? -1;
  const left = gap === null ? 0 : gap.last - gap.first + 1;
  const missing = session.state.status === 'missing';

  // A frase atual fica à vista na lista, sem rolar a página.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = list.current;
    const row = current < 0 ? undefined : box?.querySelectorAll<HTMLElement>('[data-row]')[current];
    if (box && row) box.scrollTop = row.offsetTop - box.clientHeight / 2 + 24;
  }, [current]);

  if (variant === undefined) return null;

  const main = (
    <MarkButton
      onMark={session.main}
      marks={session.running && !full && !session.failed}
      disabled={full && saveDisabled}
      focusableWhenDisabled
      className={cn(phone ? 'h-20 rounded-[18px] text-lg' : 'h-14 rounded-[14px] gap-3 text-base')}
    >
      <MainLabel
        full={full}
        failed={session.failed}
        running={session.running}
        marked={marked}
        current={current}
        phone={phone}
      />
    </MarkButton>
  );
  const tools = (
    <MarkTools
      canUndo={marked > 0}
      running={session.running}
      rate={session.state.rate}
      stacked={phone}
      onUndo={session.undo}
      onPause={session.pause}
      onRestart={() => setAsking(true)}
      onRate={session.setRate}
    />
  );
  const note = (
    <Note
      failed={session.failed}
      missing={missing}
      over={session.over}
      left={left}
      next={current}
      full={full && !session.failed}
    />
  );
  const dialog = (
    <RestartDialog
      open={asking}
      count={marked}
      onOpenChange={setAsking}
      onConfirm={() => {
        setAsking(false);
        session.restartAll();
        focusMain();
      }}
    />
  );

  if (phone) {
    const previousIndex = session.over || session.failed ? -1 : full ? total - 1 : current - 1;
    const previous = previousIndex >= 0 ? sentences[previousIndex] : undefined;
    const next = current >= 0 ? sentences[current + 1] : undefined;
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-background">
        <div className="flex items-center justify-between gap-2 py-1 pr-3.5 pl-1.5">
          <Button variant="ghost" size="icon" className="size-11" aria-label="Voltar ao passo 3" onClick={onExit}>
            <ChevronLeft aria-hidden />
          </Button>
          <div className="min-w-0 flex-1 truncate text-center font-read text-base leading-tight font-medium">
            <small className="block font-mono text-[11px] font-medium text-muted-foreground">
              {variant.label === '' ? 'Marcação' : `Marcação · ${variant.label}`}
            </small>
            {title}
          </div>
          <span className="min-w-11 text-right font-mono text-xs font-medium text-muted-foreground">
            {marked}/{total}
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-4 pt-1.5 pb-3">
          <div>
            <MarkWave peaks={audio.peaks} durationMs={durationMs} className="h-11" />
            <MarkStrip sentences={sentences} durationMs={durationMs} />
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-center gap-5 overflow-auto">
            {banners}
            {status === 'failed' && (
              <div role="alert" className={MESSAGE}>
                <span>
                  <b>{STATUS_LABELS.failed}.</b> As marcações continuam aqui.
                </span>
              </div>
            )}
            {note}
            {previous !== undefined && isMarked(previous) && (
              <div className="grid gap-1.5 rounded-[14px] border border-border bg-card px-3 py-2.5">
                <div className="flex justify-between font-mono text-[11.5px] font-medium text-muted-foreground">
                  <span>Frase {previousIndex + 1} · marcada</span>
                  <span>
                    {formatTenths(previous.startMs)} – {formatTenths(previous.endMs)}
                  </span>
                </div>
                <p lang={language} className="m-0 font-read text-[15px] leading-[1.4] text-muted-foreground">
                  {previous.original}
                </p>
                <FineAdjust item={previous} startAdjustable={false} short actions={fine.actions} />
              </div>
            )}
            {!full && current >= 0 && (
              <>
                <div>
                  <div className="mb-2 font-mono text-xs font-semibold text-muted-foreground">
                    Frase {current + 1} de {total}
                  </div>
                  <p
                    lang={language}
                    className="m-0 font-read text-[26px] leading-[1.35] font-medium tracking-[-0.01em]"
                  >
                    <mark className="rounded px-1 text-inherit shadow-[inset_0_-2px_0_var(--foreground)] bg-highlight-soft">
                      {sentences[current]?.original}
                    </mark>
                  </p>
                </div>
                <div className="font-read text-base leading-[1.4] text-muted-foreground">
                  {next === undefined ? (
                    'Última frase: fecha sozinha no fim do áudio.'
                  ) : (
                    <>
                      Depois: <span lang={language}>{next.original}</span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="rounded-t-[22px] border-t border-border bg-card px-4 pt-3 pb-5">
          <div className="flex justify-between font-mono text-xs font-medium text-muted-foreground">
            <span>
              <MarkClock /> de {formatTenths(durationMs)}
            </span>
            <span>{full ? '' : 'toque no fim da frase'}</span>
          </div>
          <div className="my-2.5">{main}</div>
          <div className="flex items-center justify-between gap-1">{tools}</div>
        </div>
        {dialog}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[18px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" className="-ml-2.5" onClick={onExit}>
            <ChevronLeft aria-hidden />
            Voltar ao passo 3
          </Button>
          <h1 className="t-display mt-1 [overflow-wrap:anywhere]">{title}</h1>
        </div>
        <span className="font-mono text-xs font-medium text-muted-foreground">
          {marked}/{total} frases marcadas
        </span>
      </header>
      {banners}
      <div className="grid gap-3.5 rounded-2xl border border-border bg-card px-5 py-[18px]">
        <div className="grid grid-cols-[150px_minmax(0,380px)_150px] items-center justify-between gap-3.5">
          <div className="font-mono text-[30px] leading-none font-medium tracking-[-0.02em] tabular-nums">
            <MarkClock />
            <small className="mt-1.5 block text-xs font-medium tracking-normal text-muted-foreground">
              de {formatTenths(durationMs)}
            </small>
          </div>
          {main}
          <span />
        </div>
        <div className="flex flex-wrap items-center gap-1 border-t border-border pt-3">{tools}</div>
      </div>
      {note}
      <p className="m-0 text-[13px] leading-[1.7] text-muted-foreground">
        Aperte <KeyHint>espaço</KeyHint> quando a frase destacada terminar. <KeyHint>Z</KeyHint> desfaz a última marca.
        A última frase fecha sozinha no fim do áudio.
      </p>
      <div>
        <MarkWave peaks={audio.peaks} durationMs={durationMs} />
        <MarkStrip sentences={sentences} durationMs={durationMs} />
      </div>
      <div ref={list} className="relative max-h-[372px] overflow-auto rounded-[14px]">
        <MarkingList
          sentences={sentences}
          lang={language}
          currentIndex={full ? -1 : current}
          openKey={fine.openKey}
          actions={fine.actions}
        />
      </div>
      <div className="sticky bottom-0 z-10 mt-auto -mx-4 desk:-mx-8">
        <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-background px-4 py-3.5 desk:px-8">
          <span
            role="status"
            className={cn(
              'flex items-center gap-[7px] font-mono text-xs font-medium text-muted-foreground before:size-[7px] before:rounded-full',
              STATUS_DOT[status],
              status === 'failed' && 'text-destructive',
            )}
          >
            {STATUS_LABELS[status]}
          </span>
          <Button
            id="text-save"
            variant="outline"
            className={TOUCH}
            disabled={saveDisabled}
            onClick={() => void onSave()}
          >
            Salvar
          </Button>
        </footer>
      </div>
      {dialog}
    </div>
  );
}

// A dica de tecla do texto corrido (a do botão tem o fundo do botão).
function KeyHint({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-[5px] border border-b-2 border-border bg-card px-1.5 py-[3px] font-mono text-[11px] leading-none font-semibold text-muted-foreground">
      {children}
    </kbd>
  );
}

function emptyVariant(key: string) {
  return { key, label: '', fullTranslation: '', audioFileId: null, mode: 'list' as const, text: '', sentences: [] };
}
