import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_authed/ouvir')({
  component: OuvirPage,
});

function OuvirPage() {
  return <h1 className="t-display">Ouvir</h1>;
}
