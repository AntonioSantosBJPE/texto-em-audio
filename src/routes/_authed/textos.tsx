import { createFileRoute, Outlet, useLocation, useRouterState } from '@tanstack/react-router';
import { TextEditorPage } from '@/features/texts/text-editor-page';
import { isCadastroPath } from '@/shared/components/app-shell/nav-items';

// Casca de /textos: a lista é o filho "index"; o cadastro (novo, editar) é montado aqui, numa instância só (ver
// TextEditorPage), e as rotas dele só carregam os dados.
export const Route = createFileRoute('/_authed/textos')({
  component: TextosLayout,
});

function TextosLayout() {
  const cadastro = useLocation({ select: (location) => isCadastroPath(location.pathname) });
  // Se o loader do cadastro falhou, o filho mostra o próprio erro (errorComponent) em vez da tela.
  const failed = useRouterState({ select: (state) => state.matches.some((match) => match.status === 'error') });
  return cadastro && !failed ? <TextEditorPage /> : <Outlet />;
}
