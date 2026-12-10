import { createFileRoute, useRouter } from '@tanstack/react-router';
import { textsQueryOptions } from '@/features/texts/queries';
import { TextList, TextListError, TextListSkeleton } from '@/features/texts/text-list';

export const Route = createFileRoute('/_authed/textos/')({
  // Sempre a lista atual: outro cadastro ou outra aba pode ter mudado depois do cache.
  loader: ({ context }) => context.queryClient.fetchQuery({ ...textsQueryOptions(), staleTime: 0 }),
  gcTime: 0,
  component: TextList,
  pendingComponent: TextListSkeleton,
  errorComponent: ListError,
});

function ListError() {
  const router = useRouter();
  return <TextListError onRetry={() => void router.invalidate()} />;
}
