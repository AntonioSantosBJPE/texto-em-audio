import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { sortTexts } from '@/domain/text-list';
import { LoadFailure } from '@/shared/components/load-failure';
import { NoticeRegion, useNotice } from '@/shared/components/notice-region';
import { type DeleteTarget, DeleteTextDialog } from './delete-text-dialog';
import { textsQueryOptions } from './queries';
import type { CardActions } from './text-card';
import { CardList, EmptyPanel, TITLE_ID, useFocusAfterLeave, useRefreshOnDelivery } from './text-list';
import { useTextActions } from './use-text-actions';

// Os arquivados: a mesma lista, do cadastro mais novo para o mais antigo, sem busca nem filtros.
export function ArchivedList() {
  const { data: all } = useSuspenseQuery(textsQueryOptions());
  useRefreshOnDelivery();
  const archived = useMemo(
    () =>
      sortTexts(
        all.filter((text) => text.archived),
        'recent',
      ),
    [all],
  );
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const { notice, show } = useNotice();
  const onLeave = useFocusAfterLeave(archived, deleting !== null);
  const actions = useTextActions({ show, onLeave });
  const cardActions = useMemo<CardActions>(
    () => ({
      archive: actions.archive,
      unarchive: actions.unarchive,
      remove: (text) => setDeleting({ id: text.id, title: text.title, archived: text.archived }),
    }),
    [actions.archive, actions.unarchive],
  );

  return (
    <div className="grid content-start gap-[18px]">
      <div>
        <Link
          to="/textos"
          className="-ml-1 flex w-fit items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground max-desk:min-h-11"
        >
          <ChevronLeft aria-hidden className="size-4" />
          Textos
        </Link>
        <h1 id={TITLE_ID} tabIndex={-1} className="t-page mt-1 outline-none">
          Arquivados
        </h1>
      </div>
      {archived.length === 0 ? (
        <EmptyPanel title="Nenhum texto arquivado" />
      ) : (
        <CardList texts={archived} actions={cardActions} />
      )}
      <NoticeRegion notice={notice} />
      <DeleteTextDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        onConfirm={actions.remove}
        onArchive={(id) => actions.archive({ id })}
      />
    </div>
  );
}

export function ArchivedListError({ onRetry }: { onRetry: () => void }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Arquivados</h1>
    </LoadFailure>
  );
}
