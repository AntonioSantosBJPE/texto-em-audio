import { cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkdownNotes, preloadNotes } from './markdown-notes';

// Aqui o código já chegou, como no loader; o antes e a falha estão em `markdown-notes-late.dom.test.tsx`.
// No topo, não em `beforeAll`: o `renderToString` de um dos blocos roda na coleta dos testes.
await preloadNotes();
afterEach(cleanup);

function html(markdown: string, firstHeadingLevel?: 2 | 3 | 4 | 5): HTMLElement {
  const { container } = render(
    <MarkdownNotes {...(firstHeadingLevel ? { firstHeadingLevel } : {})}>{markdown}</MarkdownNotes>,
  );
  return container;
}

// O que nenhuma nota pode ter no DOM, venha do navegador ou do HTML que o servidor enviou.
function expectSafe(root: HTMLElement) {
  expect(root.querySelector('script, iframe, img, object, embed, svg, form, input, style, link')).toBeNull();
  for (const element of root.querySelectorAll('*')) {
    for (const name of element.getAttributeNames()) {
      expect(name.startsWith('on'), `${element.tagName} tem ${name}`).toBe(false);
      expect(name, `${element.tagName} tem style`).not.toBe('style');
      expect(name, `${element.tagName} tem src`).not.toBe('src');
    }
  }
  const anchors = [...root.querySelectorAll('a')];
  expect(anchors.length).toBeGreaterThan(0);
  for (const anchor of anchors) {
    expect(anchor.getAttribute('href') ?? '').toMatch(/^(https?:\/\/|mailto:)/);
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
  }
}

function parse(serverHtml: string): HTMLElement {
  const holder = document.createElement('div');
  holder.innerHTML = serverHtml;
  return holder;
}

describe('C-05: o que as notas aceitam', () => {
  it('negrito, itálico, código em linha, lista, lista numerada, citação e bloco de código', () => {
    const root = html(
      [
        'Um **forte** e um *suave* e `código`.',
        '',
        '- um',
        '- dois',
        '',
        '1. primeiro',
        '2. segundo',
        '',
        '> citação',
        '',
        '```',
        'bloco',
        '```',
      ].join('\n'),
    );
    expect(root.querySelector('strong')?.textContent).toBe('forte');
    expect(root.querySelector('em')?.textContent).toBe('suave');
    expect(root.querySelector('p code')?.textContent).toBe('código');
    expect([...root.querySelectorAll('ul > li')].map((li) => li.textContent)).toEqual(['um', 'dois']);
    expect([...root.querySelectorAll('ol > li')].map((li) => li.textContent)).toEqual(['primeiro', 'segundo']);
    expect(root.querySelector('blockquote')?.textContent?.trim()).toBe('citação');
    expect(root.querySelector('pre > code')?.textContent).toBe('bloco\n');
  });

  it('link abre em outra aba e não passa a origem', () => {
    const link = html('[exemplo](https://exemplo.com/a?b=1)').querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://exemplo.com/a?b=1');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')?.split(' ').sort()).toEqual(['noopener', 'noreferrer']);
  });

  it('mailto vale; endereço solto e sem colchetes não vira link', () => {
    const root = html('[escreva](mailto:a@exemplo.com) e https://solto.com');
    expect(root.querySelectorAll('a')).toHaveLength(1);
    expect(root.querySelector('a')?.getAttribute('href')).toBe('mailto:a@exemplo.com');
  });

  it('uma quebra de linha simples é mantida no texto e no estilo', () => {
    const paragraph = html('linha um\nlinha dois').querySelector('p');
    expect(paragraph?.textContent).toBe('linha um\nlinha dois');
    expect(paragraph?.className).toContain('whitespace-pre-line');
  });

  it('item de lista também mantém a quebra simples', () => {
    expect(html('- a\n  b').querySelector('li')?.className).toContain('whitespace-pre-line');
  });
});

describe('C-05: títulos rebaixados', () => {
  const doc = '# um\n## dois\n### três\n#### quatro\n##### cinco\n###### seis';
  const levels = (root: HTMLElement) => [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => h.tagName);

  it('por padrão o # vira h3, e nunca h1 nem h2', () => {
    expect(levels(html(doc))).toEqual(['H3', 'H4', 'H5', 'H6', 'H6', 'H6']);
  });
  it('o nível inicial é escolhido por quem usa', () => {
    expect(levels(html(doc, 4))).toEqual(['H4', 'H5', 'H6', 'H6', 'H6', 'H6']);
    expect(levels(html(doc, 2))).toEqual(['H2', 'H3', 'H4', 'H5', 'H6', 'H6']);
  });
  it('título em Setext também é rebaixado', () => {
    expect(levels(html('Título\n======'))).toEqual(['H3']);
  });
});

const HOSTILE = [
  '<script>alert(1)</script>',
  '<img src="x" onerror="alert(1)">',
  '<a href="javascript:alert(1)">html</a>',
  '<b style="color:red">negrito html</b>',
  '<iframe src="https://mau.exemplo"></iframe>',
  '[js](javascript:alert(1))',
  '[js maiúsculo](JAVASCRIPT:alert(1))',
  '[js codificado](&#106;avascript:alert(1))',
  '[js com tab](java&#9;script:alert(1))',
  '[js com espaço]( javascript:alert(1))',
  '[dados](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  '[vb](vbscript:msgbox(1))',
  '[relativo](/textos/x)',
  '[âncora](#x)',
  '![imagem](https://externo.exemplo/a.png)',
  '![dados](data:image/png;base64,AAAA)',
  '![js](javascript:alert(1))',
  '[![dentro de link](https://externo.exemplo/b.png)](https://exemplo.com)',
  '[ref][r]\n\n[r]: javascript:alert(1)',
].join('\n\n');

describe('C-05: o que nunca vira elemento perigoso', () => {
  it('HTML cru aparece como texto, sem elemento nenhum', () => {
    const root = html('<script>alert(1)</script> e <b>x</b>\n\n<img src="x" onerror="alert(1)">');
    expect(root.querySelector('script, b, img, iframe')).toBeNull();
    expect(root.textContent).toContain('<script>alert(1)</script>');
    expect(root.textContent).toContain('<img src="x" onerror="alert(1)">');
  });

  it('nenhum elemento de risco, atributo de evento, style, nem link fora de http, https e mailto', () => {
    expectSafe(html(HOSTILE));
  });

  it('o texto de um link perigoso fica, sem link', () => {
    const root = html('[clique](javascript:alert(1)) e [dados](data:text/html,x)');
    expect(root.querySelector('a')).toBeNull();
    expect(root.textContent).toBe('clique e dados');
  });

  it('imagem vira link para ela, com o texto alternativo; sem alternativa, o endereço', () => {
    const root = html('![capa do livro](https://exemplo.com/capa.png) e ![](https://exemplo.com/b.png)');
    expect(root.querySelector('img')).toBeNull();
    const links = [...root.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['capa do livro', 'https://exemplo.com/capa.png'],
      ['https://exemplo.com/b.png', 'https://exemplo.com/b.png'],
    ]);
  });

  it('imagem com endereço perigoso não vira link, e dentro de um link não aninha outro link', () => {
    const root = html('![x](data:image/png;base64,AAAA) [![dentro](https://e.com/i.png)](https://exemplo.com)');
    expect(root.querySelector('a a')).toBeNull();
    expect([...root.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://exemplo.com']);
    expect(root.querySelector('a')?.textContent).toBe('dentro');
  });

  it('só tokens do tema: nenhum valor de cor solto nas classes', () => {
    const classes = [...html(`${HOSTILE}\n\n# t\n\n- a\n\n> c\n\n\`\`\`\nx\n\`\`\``).querySelectorAll('[class]')]
      .map((element) => element.className)
      .join(' ');
    expect(classes).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl|oklch/i);
  });
});

describe('C-05: no servidor (renderToString)', () => {
  const server = renderToString(<MarkdownNotes>{HOSTILE}</MarkdownNotes>);

  it('mesma saída do navegador, para não dar erro de hidratação', () => {
    const { container } = render(<MarkdownNotes>{HOSTILE}</MarkdownNotes>);
    expect(parse(server.replaceAll(/<!--( |\/?\$)-->/g, '')).innerHTML).toBe(container.innerHTML);
  });

  it('o HTML que o servidor envia não tem nada perigoso', () => {
    expectSafe(parse(server));
  });

  it('HTML cru sai escapado', () => {
    const out = renderToString(<MarkdownNotes>{'<script>alert(1)</script>'}</MarkdownNotes>);
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(out).not.toContain('<script');
  });
});
