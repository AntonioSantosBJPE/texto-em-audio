import { Link, useLocation } from '@tanstack/react-router';
import { Headphones } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { formatRate, PLAYBACK_RATES, type PlaybackRate } from '@/domain/practice';
import { FocusHeading } from '@/shared/components/focus/focus-heading';
import { StorageFullNotice } from '@/shared/components/storage-full-notice';
import { originState } from '@/shared/lib/history-state';
import { cn } from '@/shared/lib/utils';
import { useListenQueueState, useStudyQueueState } from '@/shared/listen/use-listen-queue';
import { buttonVariants } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { ModeSwitch } from './mode-switch';

// Peças que o Praticar e o Dominar dividem.

// O número de escutas do texto. A região viva está sempre montada: o número novo é anunciado, e pulsa quando sobe.
export function ListenCounter({ count }: { count: number }) {
  const initial = useRef(count);
  return (
    <span
      role="status"
      className="inline-flex min-h-11 items-center gap-1.5 px-1 font-mono text-[13px] font-semibold text-muted-foreground"
    >
      <Headphones aria-hidden className="size-4" />
      <b
        key={count}
        className={cn('text-[15px] text-foreground', count > initial.current && 'inline-block animate-bump')}
      >
        {count}
      </b>
      <span className="font-medium max-desk:sr-only">{count === 1 ? 'escuta' : 'escutas'}</span>
    </span>
  );
}

// Voltar, título, modos e contador, do Praticar e do Dominar. No computador os modos ficam no centro; no celular, numa linha abaixo.
export function ListenTopBar({
  mode,
  textId,
  variante,
  number,
  title,
  language,
  variantLabel,
  count,
  action,
}: {
  mode: 'practice' | 'dominate';
  textId: string;
  variante: string | undefined;
  number: number;
  title: string;
  language: string;
  variantLabel: string;
  count: number | null;
  // O que a tela acrescenta ao lado do contador (o botão das cores, no Praticar).
  action?: ReactNode;
}) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b border-border bg-card py-1.5 pr-3 pl-2 desk:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] desk:gap-4 desk:px-[22px] desk:py-3.5">
      <FocusHeading
        textId={textId}
        variant={variante}
        number={number}
        title={title}
        language={language}
        layout="stacked"
        label={variantLabel === '' ? null : variantLabel}
      />
      <div className="flex items-center justify-end gap-2 justify-self-end desk:order-last desk:gap-5">
        {action}
        {count === null ? null : <ListenCounter count={count} />}
      </div>
      <ModeSwitch
        mode={mode}
        textId={textId}
        variante={variante}
        className="col-span-2 mt-1 mb-0.5 ml-2 desk:col-span-1 desk:m-0 desk:w-[360px]"
      />
    </header>
  );
}

export function SpeedMenu({ rate, onChange }: { rate: PlaybackRate; onChange: (rate: PlaybackRate) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Velocidade ${formatRate(rate)}`}
        className="inline-flex h-11 min-w-16 cursor-pointer items-center justify-center rounded-full border border-border bg-card px-3 font-mono text-[13px] font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring data-popup-open:bg-muted"
      >
        {formatRate(rate)}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="min-w-[150px]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Velocidade</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={String(rate)}
            onValueChange={(value) => {
              const chosen = PLAYBACK_RATES.find((option) => String(option) === value);
              if (chosen !== undefined) onChange(chosen);
            }}
          >
            {PLAYBACK_RATES.map((option) => (
              <DropdownMenuRadioItem key={option} value={String(option)} className="font-mono">
                {formatRate(option)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// D6: o aviso só aparece quando a escuta espera há mais de 1 h; antes disso ela sobe no contador e vai sozinha.
export function QueueNotice({ textId }: { textId: string }) {
  const { stale, pendingByText } = useListenQueueState();
  const waiting = pendingByText[textId] ?? 0;
  if (!stale || waiting === 0) return null;
  return (
    <p
      role="status"
      className="mx-5 mt-1.5 text-center text-[12.5px] text-muted-foreground desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]"
    >
      {waiting === 1 ? '1 escuta ainda não foi enviada.' : `${waiting} escutas ainda não foram enviadas.`} Vai quando a
      conexão voltar.
    </p>
  );
}

// O que só está na memória desta aba, para completar o "Não feche esta aba até…"; `null` sem nada assim. Vale para
// qualquer texto: fechar a aba perde tudo.
export function useUnsavedStudy(): string | null {
  const listens = useListenQueueState().unsaved > 0;
  const time = useStudyQueueState().unsaved > 0;
  if (listens && time) return 'as escutas e o tempo de estudo serem enviados';
  if (listens) return 'as escutas serem enviadas';
  return time ? 'o tempo de estudo ser enviado' : null;
}

export function StorageNotice({ className }: { className?: string }) {
  const until = useUnsavedStudy();
  return until === null ? null : <StorageFullNotice until={until} className={className} />;
}

export function NoAudio({
  textId,
  variante,
  message,
  title = 'Este texto ainda não tem áudio',
}: {
  textId: string;
  variante: string | undefined;
  message: string;
  title?: string;
}) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  return (
    <div className="m-auto grid max-w-[340px] justify-items-center gap-2.5 px-6 py-[30px] text-center">
      <h2 className="font-read text-[21px] leading-tight font-medium">{title}</h2>
      <p className="text-[13px] text-muted-foreground">{message}</p>
      <Link
        to="/textos/$textId/editar"
        params={{ textId }}
        search={{ passo: 3, variante }}
        className={cn(buttonVariants(), 'min-h-11 w-full')}
      >
        Enviar áudio
      </Link>
      <Link
        to="/textos/$textId"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 w-full')}
      >
        Voltar ao texto
      </Link>
    </div>
  );
}
