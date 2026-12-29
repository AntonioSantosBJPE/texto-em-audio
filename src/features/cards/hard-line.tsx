import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { useOnReviewDelivered } from '@/shared/review/review-queue';
import { hardCountQueryOptions } from './queries';

// A linha que abre as frases difíceis. A quantidade vem à parte: enquanto não chega, ou se falhar, fica só o link, e a tela
// dos Cards segue inteira (spec 4.4, C-08).
export function HardLine() {
  const queryClient = useQueryClient();
  const { data, isError } = useQuery(hardCountQueryOptions());
  useOnReviewDelivered(() => void queryClient.invalidateQueries({ queryKey: cardEntityKeys.hardCount }));
  return (
    <Link
      to="/cards/dificeis"
      className="mt-3.5 flex min-h-12 items-center gap-2.5 rounded-[14px] border border-border bg-card px-4 py-2.5 font-sans text-[14.5px] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex-1">Frases difíceis</span>
      {data && !isError && (
        <span className="font-mono text-[12.5px] font-medium text-muted-foreground">
          {data.count === 0 ? 'nenhuma agora' : data.count}
        </span>
      )}
      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
    </Link>
  );
}
