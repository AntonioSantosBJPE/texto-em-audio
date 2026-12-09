import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: Home,
});

function Home() {
  return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <h1 className="t-display">Texto em Áudio</h1>
      <p className="t-read">Leitura em Literata, a fonte do texto de estudo.</p>
      <p className="t-ui">Interface em Instrument Sans.</p>
      <p className="t-mono">00:42 / 03:10 · 1234567890</p>
    </main>
  );
}
