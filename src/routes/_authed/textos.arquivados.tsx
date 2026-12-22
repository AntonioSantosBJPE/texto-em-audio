import { createFileRoute, useRouter } from '@tanstack/react-router';
import { ArchivedList } from '@/features/texts/archived-list';
import { textsQueryOptions } from '@/features/texts/queries';
import { ArchivedListError, TextListSkeleton } from '@/features/texts/text-states';

export const Route = createFileRoute('/_authed/textos/arquivados')({
  loader: ({ context }) => context.queryClient.fetchQuery({ ...textsQueryOptions(), staleTime: 0 }),
  gcTime: 0,
  component: ArchivedList,
  pendingComponent: TextListSkeleton,
  errorComponent: ArchivedError,
});

function ArchivedError() {
  const router = useRouter();
  return <ArchivedListError onRetry={() => void router.invalidate()} />;
}
