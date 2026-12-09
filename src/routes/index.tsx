import { createFileRoute } from '@tanstack/react-router';
import { setTheme, type Theme } from '@/shared/lib/theme';

export const Route = createFileRoute('/')({
  component: Home,
});

const OPTIONS: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' },
];

function Home() {
  return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <h1 className="t-display">Texto em Áudio</h1>
      <p className="t-read">Leitura em Literata, a fonte do texto de estudo.</p>
      <p className="t-ui">Interface em Instrument Sans.</p>
      <p className="t-mono">00:42 / 03:10 · 1234567890</p>
      <div className="flex gap-2">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="rounded-lg border border-border bg-card px-3 py-1.5 t-ui"
            onClick={() => setTheme(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </main>
  );
}
