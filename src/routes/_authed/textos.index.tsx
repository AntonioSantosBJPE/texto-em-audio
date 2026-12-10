import { createFileRoute, Link } from '@tanstack/react-router';
import { buttonVariants } from '@/shared/ui/button';

export const Route = createFileRoute('/_authed/textos/')({
  component: TextosPage,
});

function TextosPage() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="t-page">Textos</h1>
      <Link to="/textos/novo" className={buttonVariants()}>
        Novo texto
      </Link>
    </div>
  );
}
