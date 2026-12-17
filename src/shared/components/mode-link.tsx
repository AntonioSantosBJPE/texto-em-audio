import { Link } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StudyMode } from '@/domain/phase';
import type { originState } from '@/shared/lib/history-state';

type ModeLinkProps = {
  mode: StudyMode;
  textId: string;
  variante: string | undefined;
  className: string;
  // Desvendar leva de onde se veio; os outros modos não.
  origin: ReturnType<typeof originState>;
  children: ReactNode;
  playIcon?: boolean;
};

// O link para o modo de estudo (Desvendar, Praticar ou Dominar) de um texto, na variante dada.
export function ModeLink({ mode, textId, variante, className, origin, children, playIcon }: ModeLinkProps) {
  const icon = playIcon === true && <Play aria-hidden className="fill-current" />;
  if (mode === 'unravel') {
    return (
      <Link
        to="/textos/$textId/desvendar"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        className={className}
      >
        {icon}
        {children}
      </Link>
    );
  }
  if (mode === 'practice') {
    return (
      <Link to="/textos/$textId/praticar" params={{ textId }} search={{ variante }} className={className}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <Link to="/textos/$textId/dominar" params={{ textId }} search={{ variante }} className={className}>
      {icon}
      {children}
    </Link>
  );
}
