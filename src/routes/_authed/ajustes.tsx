import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_authed/ajustes')({
  component: AjustesPage,
});

function AjustesPage() {
  return <h1 className="t-display">Ajustes</h1>;
}
