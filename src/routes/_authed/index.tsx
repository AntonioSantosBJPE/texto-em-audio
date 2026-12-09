import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_authed/')({
  component: HojePage,
});

function HojePage() {
  return <h1 className="t-display">Hoje</h1>;
}
