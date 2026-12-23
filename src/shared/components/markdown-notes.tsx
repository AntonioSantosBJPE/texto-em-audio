import { memo, Suspense, use } from 'react';
import { cn } from '@/shared/lib/utils';
import type { HeadingLevel, MarkdownBody } from './markdown-body';

// O `react-markdown` só desce quando há nota a mostrar (spec 1.11c, D1). Nem `React.lazy` nem o componente preguiçoso do
// roteador: a falha do primeiro subiria para a rota e o segundo recarrega a página. Enquanto o código não chega, e se ele
// não chegar, a nota fica em texto simples.
type Body = typeof MarkdownBody;
type Attempt = { body: Promise<Body>; settled: Promise<void>; failed: boolean };

let loaded: Body | undefined;
let attempt: Attempt | undefined;

function start(): Attempt {
  let deliver: (body: Body) => void = () => undefined;
  // Na falha esta promessa fica pendente: o `use()` segue no texto simples, sem erro na tela.
  const body = new Promise<Body>((resolve) => {
    deliver = resolve;
  });
  const next: Attempt = {
    body,
    failed: false,
    settled: import('./markdown-body').then(
      (module) => {
        loaded = module.MarkdownBody;
        deliver(loaded);
      },
      () => {
        next.failed = true;
      },
    ),
  };
  return next;
}

// Para os loaders: com o código na memória, o servidor renderiza o Markdown pronto e a troca de tela não salta. Nunca
// rejeita; depois de uma falha, a chamada seguinte tenta de novo.
export function preloadNotes(): Promise<void> {
  if (loaded !== undefined) return Promise.resolve();
  if (attempt === undefined || attempt.failed) attempt = start();
  return attempt.settled;
}

function Loaded({ children, firstHeadingLevel }: { children: string; firstHeadingLevel: HeadingLevel }) {
  if (loaded === undefined) attempt ??= start();
  // `attempt` existe quando `loaded` não: a mesma promessa a cada renderização.
  const Component = loaded ?? use((attempt as Attempt).body);
  return <Component firstHeadingLevel={firstHeadingLevel}>{children}</Component>;
}

// As notas do texto, em Markdown, sem HTML cru (`react-markdown` sem plugins). `firstHeadingLevel` é o nível do
// título `#`: rebaixado para não quebrar a ordem dos títulos da página (o `#` do texto nunca vira `h1`).
//
// `memo` não é otimização: numa carga direta o HTML do servidor só fica enquanto a fronteira ainda por hidratar não recebe
// atualização. Sem ele, abrir as notas antes de o código chegar trocava o Markdown pelo texto simples.
export const MarkdownNotes = memo(function MarkdownNotes({
  children,
  firstHeadingLevel = 3,
  className,
}: {
  children: string;
  firstHeadingLevel?: HeadingLevel;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-2 text-[14px] leading-normal wrap-anywhere text-muted-foreground [&_ol_ol]:mt-1 [&_ul_ul]:mt-1',
        className,
      )}
    >
      <Suspense fallback={<p className="whitespace-pre-line">{children}</p>}>
        <Loaded firstHeadingLevel={firstHeadingLevel}>{children}</Loaded>
      </Suspense>
    </div>
  );
});
