import { createFileRoute } from '@tanstack/react-router';
import { WordDetailPage } from '@/features/words/word-detail';

export const Route = createFileRoute('/_authed/palavras/$term')({ component: PalavraRoute });

function PalavraRoute() {
  const { term } = Route.useParams();
  return <WordDetailPage term={term} />;
}
