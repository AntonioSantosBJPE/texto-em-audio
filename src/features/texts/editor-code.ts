import { createElement } from 'react';
import type { TextEditorPage } from './text-editor-page';

// O editor (com formulário e seletor de idioma) só vai para quem cadastra ou edita (spec 1.11c, D1). O roteador chama o
// `preload` das peças da rota antes de mostrar a tela e antes de hidratar, no servidor e no navegador; a falha do
// `import()` vira o erro da rota, sem recarregar a página (diferente do componente preguiçoso dele).
let Screen: typeof TextEditorPage | undefined;

type Piece = (() => null) & { preload?: () => Promise<void>; failsInPlace: true };

// O `component` das rotas do cadastro. Quem desenha é a casca de /textos, com `EditorScreen`.
export const editorPiece: Piece = Object.assign(() => null, {
  // Falhar sem recarregar libera a troca de tela sem esperar a sessão (`route-chunks.ts`).
  failsInPlace: true as const,
  preload: async () => {
    const page = await import('./text-editor-page');
    Screen = page.TextEditorPage;
    delete editorPiece.preload;
  },
});

export function EditorScreen() {
  return Screen === undefined ? null : createElement(Screen);
}
