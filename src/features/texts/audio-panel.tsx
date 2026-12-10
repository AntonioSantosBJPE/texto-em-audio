import { FileMusic, Upload } from 'lucide-react';
import { type DragEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { VariantAudio } from '@/domain/audio';
import { formatDuration } from '@/shared/lib/format-duration';
import { formatSize } from '@/shared/lib/format-size';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { TOUCH } from './form-parts';
import type { VariantUpload } from './use-audio-uploads';

const WAVE_BARS = 200;

// A onda do arquivo: 1.000 pontos viram 200 barras finas (o maior de cada grupo), como no protótipo.
function Waveform({ peaks, durationMs }: { peaks: readonly number[]; durationMs: number }) {
  const path = useMemo(() => {
    const group = Math.max(1, Math.floor(peaks.length / WAVE_BARS));
    let out = '';
    for (let bar = 0; bar < WAVE_BARS; bar++) {
      const peak = peaks.slice(bar * group, (bar + 1) * group).reduce((top, value) => Math.max(top, value), 0);
      const height = 3 + (peak / 100) * 61;
      out += `M${bar} ${36 - height / 2}h.6v${height}h-.6z`;
    }
    return out;
  }, [peaks]);
  return (
    <div>
      <svg
        aria-hidden
        viewBox={`0 0 ${WAVE_BARS} 72`}
        preserveAspectRatio="none"
        className="block h-[72px] w-full text-[color-mix(in_oklab,var(--foreground)_38%,transparent)]"
      >
        <path d={path} fill="currentColor" />
      </svg>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] font-medium text-muted-foreground">
        <span>0:00</span>
        <span>{formatDuration(durationMs)}</span>
      </div>
    </div>
  );
}

function FileHead({ name, detail, action }: { name: string; detail: string; action?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <FileMusic aria-hidden className="size-[22px] flex-none text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <b className="block truncate text-[15px] leading-[1.35] font-semibold" title={name}>
          {name}
        </b>
        <small className="font-mono text-xs font-medium text-muted-foreground">{detail}</small>
      </div>
      {action}
    </div>
  );
}

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes('Files');

// Anúncio do progresso sem barulho: o leitor de tela ouve de 25 em 25%, não a cada 1%.
const announced = (percent: number) => Math.floor(percent / 25) * 25;

type Kind = 'drop' | 'ready' | 'working' | 'failed';

// Para onde o foco vai quando o botão que o tinha sai da tela (ou desliga).
const FOCUS_ID: Record<Kind, string> = {
  drop: 'audio-pick',
  ready: 'audio-pick',
  working: 'audio-cancel',
  failed: 'audio-retry',
};

export type AudioPanelProps = {
  // O áudio pronto da variante, se houver.
  audio: VariantAudio | undefined;
  entry: VariantUpload | undefined;
  // Texto "um áudio por variante" quando o texto tem mais de uma variante.
  multi: boolean;
  onPick: (file: File) => void;
  onCancel: () => void;
  onRetry: () => void;
};

export function AudioPanel({ audio, entry, multi, onPick, onCancel, onRetry }: AudioPanelProps) {
  const upload = entry?.upload;
  const kind: Kind =
    upload === undefined ? (audio === undefined ? 'drop' : 'ready') : upload.phase === 'failed' ? 'failed' : 'working';
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Quando o botão que tinha o foco sai da tela, o foco vai para o botão do novo estado; quem moveu o foco por conta
  // própria não é puxado de volta.
  const previous = useRef(kind);
  useEffect(() => {
    if (previous.current === kind) return;
    previous.current = kind;
    const active = document.activeElement;
    if (active === null || active === document.body) {
      document.getElementById(FOCUS_ID[kind])?.focus();
    }
  }, [kind]);

  const pick = () => input.current?.click();
  const zone = {
    onDragEnter: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    },
    onDragOver: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      // Mais de um arquivo: usa o primeiro.
      const file = event.dataTransfer.files[0];
      if (file !== undefined) onPick(file);
    },
  };

  const rejection =
    entry?.rejection === undefined ? null : (
      <p role="alert" className="m-0 text-[13.5px] font-medium text-destructive">
        {entry.rejection}
      </p>
    );

  let body: ReactNode;
  if (kind === 'drop') {
    body = (
      <fieldset
        {...zone}
        className={cn(
          'm-0 grid justify-items-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-[color-mix(in_oklab,var(--foreground)_28%,var(--border))] bg-[color-mix(in_oklab,var(--card)_60%,transparent)] px-3.5 py-[30px] text-center desk:px-5 desk:py-11',
          over && 'border-primary bg-card',
        )}
      >
        <legend className="sr-only">Área para soltar o áudio</legend>
        <div className="grid size-[52px] place-items-center rounded-[14px] bg-muted">
          <Upload aria-hidden className="size-[23px]" />
        </div>
        <h2 className="mt-1 font-read text-[22px] leading-tight font-medium max-desk:hidden">Arraste o áudio aqui</h2>
        <span className="font-mono text-xs font-medium text-muted-foreground max-desk:hidden">ou</span>
        <Button id="audio-pick" variant="outline" className={TOUCH} onClick={pick}>
          Escolher arquivo
        </Button>
        <p className="text-[13px] text-muted-foreground">
          MP3 ou M4A · até 50 MB{multi ? ' · um áudio por variante' : ''}
        </p>
        {rejection}
      </fieldset>
    );
  } else if (kind === 'ready' && audio !== undefined) {
    body = (
      <fieldset
        {...zone}
        className={cn(
          'm-0 grid min-w-0 gap-3.5 rounded-2xl border border-border bg-card p-4',
          over && 'border-primary',
        )}
      >
        <legend className="sr-only">Áudio da variante</legend>
        <FileHead
          name={audio.fileName}
          detail={`${formatDuration(audio.durationMs)} · ${formatSize(audio.sizeBytes)}`}
          action={
            <Button id="audio-pick" variant="ghost" size="sm" className={TOUCH} onClick={pick}>
              Trocar
            </Button>
          }
        />
        <Waveform peaks={audio.peaks} durationMs={audio.durationMs} />
        {rejection}
      </fieldset>
    );
  } else if (upload !== undefined) {
    const replacing = audio !== undefined;
    body = (
      <fieldset
        {...zone}
        className={cn(
          'm-0 grid min-w-0 gap-3.5 rounded-2xl border border-border bg-card p-4',
          over && 'border-primary',
        )}
      >
        <legend className="sr-only">Envio do áudio</legend>
        <FileHead name={upload.fileName} detail={formatSize(upload.sizeBytes)} />
        {upload.phase === 'reading' && (
          <span role="status" className="text-[13px] text-muted-foreground">
            Lendo o áudio…
          </span>
        )}
        {(upload.phase === 'sending' || upload.phase === 'confirming') && (
          <>
            <progress
              aria-label="Envio do áudio"
              max={100}
              value={upload.phase === 'confirming' ? 100 : upload.percent}
              className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-foreground [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-foreground"
            />
            {upload.phase === 'confirming' ? (
              <span role="status" className="text-[13px] text-muted-foreground">
                Conferindo…
              </span>
            ) : (
              <>
                <span aria-hidden className="text-[13px] text-muted-foreground">
                  Enviando… {upload.percent}%
                </span>
                <span role="status" className="sr-only">
                  Enviando… {announced(upload.percent)}%
                </span>
              </>
            )}
          </>
        )}
        {replacing && upload.phase !== 'failed' && (
          <span className="text-[13px] text-muted-foreground">O áudio atual continua até este terminar.</span>
        )}
        {upload.phase === 'failed' && (
          <>
            <p role="alert" className="m-0 text-[13.5px] font-medium text-destructive">
              {upload.message}
            </p>
            {replacing && <span className="text-[13px] text-muted-foreground">O áudio atual continua valendo.</span>}
          </>
        )}
        <div className="flex flex-wrap gap-2">
          {upload.phase === 'failed' ? (
            <>
              {upload.retry && (
                <>
                  <Button id="audio-retry" variant="outline" size="sm" className={TOUCH} onClick={onRetry}>
                    Tentar de novo
                  </Button>
                  <Button variant="ghost" size="sm" className={TOUCH} onClick={pick}>
                    Escolher outro arquivo
                  </Button>
                </>
              )}
              {replacing && (
                <Button variant="ghost" size="sm" className={TOUCH} onClick={onCancel}>
                  Cancelar
                </Button>
              )}
            </>
          ) : (
            <Button
              id="audio-cancel"
              variant="outline"
              size="sm"
              className={cn(TOUCH, 'aria-disabled:pointer-events-none aria-disabled:opacity-50')}
              focusableWhenDisabled
              disabled={upload.phase === 'confirming'}
              onClick={onCancel}
            >
              Cancelar
            </Button>
          )}
        </div>
      </fieldset>
    );
  }

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept=".mp3,.m4a,audio/mpeg,audio/mp4"
        aria-label="Arquivo de áudio"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file !== undefined) onPick(file);
        }}
      />
      {body}
      <p className="mt-2.5 text-[12.5px] text-muted-foreground">O áudio é salvo sozinho quando o envio termina.</p>
    </div>
  );
}
