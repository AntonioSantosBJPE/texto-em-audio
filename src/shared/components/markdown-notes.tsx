import { type ComponentProps, createContext, createElement, type ReactNode, use } from 'react';
import Markdown, { type Components } from 'react-markdown';
import { cn } from '@/shared/lib/utils';

// Só estes protocolos viram link. O que for relativo, `javascript:`, `data:` e o resto fica como texto.
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function safeUrl(url: string): string {
  try {
    return LINK_PROTOCOLS.has(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

// Link dentro de link não existe em HTML; a imagem dentro de um link vira só o texto dela.
const InsideLink = createContext(false);

function Link({ href, children }: ComponentProps<'a'>) {
  if (!href) return <span>{children}</span>;
  return (
    <InsideLink value>
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-3">
        {children}
      </a>
    </InsideLink>
  );
}

// A imagem nunca é carregada (a CSP também não deixa): vira um link para ela, com o texto alternativo.
function ImageAsLink({ src, alt }: ComponentProps<'img'>) {
  const insideLink = use(InsideLink);
  const label = alt && alt.trim() !== '' ? alt : (src ?? '');
  if (insideLink || typeof src !== 'string' || src === '') return <span>{alt}</span>;
  return <Link href={src}>{label}</Link>;
}

function Heading({ level, children }: { level: number; children?: ReactNode }) {
  return createElement(
    `h${Math.min(level, 6)}`,
    { className: 'text-[15px] leading-[1.3] font-semibold text-foreground' },
    children,
  );
}

const BLOCK = 'whitespace-pre-line';

function buildComponents(firstHeadingLevel: number): Components {
  return {
    h1: ({ children }) => <Heading level={firstHeadingLevel}>{children}</Heading>,
    h2: ({ children }) => <Heading level={1 + firstHeadingLevel}>{children}</Heading>,
    h3: ({ children }) => <Heading level={2 + firstHeadingLevel}>{children}</Heading>,
    h4: ({ children }) => <Heading level={3 + firstHeadingLevel}>{children}</Heading>,
    h5: ({ children }) => <Heading level={4 + firstHeadingLevel}>{children}</Heading>,
    h6: ({ children }) => <Heading level={5 + firstHeadingLevel}>{children}</Heading>,
    // A quebra de linha simples do texto é mantida.
    p: ({ children }) => <p className={BLOCK}>{children}</p>,
    li: ({ children }) => <li className={BLOCK}>{children}</li>,
    strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
    ul: ({ children }) => <ul className="list-disc pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="list-decimal pl-5">{children}</ol>,
    blockquote: ({ children }) => <blockquote className="border-l-[3px] border-border pl-2.5">{children}</blockquote>,
    code: ({ children }) => (
      <code className="rounded-[4px] bg-muted px-[5px] py-px font-mono text-[12.5px] font-medium [pre_&]:bg-transparent [pre_&]:p-0">
        {children}
      </code>
    ),
    pre: ({ children }) => (
      <pre className="overflow-x-auto rounded-lg bg-muted p-2.5 font-mono text-[12.5px]">{children}</pre>
    ),
    hr: () => <hr className="border-border" />,
    a: Link,
    img: ImageAsLink,
  };
}

// Prontos de antemão: componentes novos a cada renderização remontariam as notas.
const COMPONENTS = { 2: buildComponents(2), 3: buildComponents(3), 4: buildComponents(4), 5: buildComponents(5) };

// As notas do texto, em Markdown, sem HTML cru (`react-markdown` sem plugins). `firstHeadingLevel` é o nível do
// título `#`: rebaixado para não quebrar a ordem dos títulos da página (o `#` do texto nunca vira `h1`).
export function MarkdownNotes({
  children,
  firstHeadingLevel = 3,
  className,
}: {
  children: string;
  firstHeadingLevel?: 2 | 3 | 4 | 5;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-2 text-[14px] leading-normal wrap-anywhere text-muted-foreground [&_ol_ol]:mt-1 [&_ul_ul]:mt-1',
        className,
      )}
    >
      <Markdown urlTransform={safeUrl} components={COMPONENTS[firstHeadingLevel]}>
        {children}
      </Markdown>
    </div>
  );
}
