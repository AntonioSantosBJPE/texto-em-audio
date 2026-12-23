import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { MouseEventHandler } from 'react';

export function BackToTexts({ onClick }: { onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <Link
      to="/textos"
      {...(onClick === undefined ? {} : { onClick })}
      className="-ml-1 flex w-fit items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground max-desk:min-h-11"
    >
      <ChevronLeft aria-hidden className="size-4" />
      Textos
    </Link>
  );
}
