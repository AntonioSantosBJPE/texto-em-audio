import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router';
import { TextEditorPage } from '@/features/texts/text-editor-page';
import { isCadastroPath, resolvedPath } from '@/shared/components/app-shell/nav-items';

// Casca de /textos: a lista é o filho "index"; o cadastro (novo, editar) é montado aqui, numa instância só (ver
// TextEditorPage), e as rotas dele só carregam os dados.
export const Route = createFileRoute('/_authed/textos')({
  component: TextosLayout,
});

function TextosLayout() {
  // Só monta o cadastro quando o loader dele terminou (ver TextEditorPage).
  const cadastro = useRouterState({ select: (state) => isCadastroPath(resolvedPath(state)) });
  // Se o loader do cadastro falhou, o filho mostra o próprio erro (errorComponent) em vez da tela.
  const failed = useRouterState({ select: (state) => state.matches.some((match) => match.status === 'error') });
  return cadastro && !failed ? <TextEditorPage /> : <Outlet />;
}
