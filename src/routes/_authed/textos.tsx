import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_authed/textos')({
  component: TextosPage,
});

function TextosPage() {
  return <h1 className="t-display">Textos</h1>;
}
