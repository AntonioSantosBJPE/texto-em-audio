import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router';
import { TextEditorPage } from '@/features/texts/text-editor-page';
import { isCadastroPath } from '@/shared/components/app-shell/nav-items';

// Casca de /textos: a lista é o filho "index"; o cadastro (novo, editar) é montado aqui, numa instância só (ver
// TextEditorPage), e as rotas dele só carregam os dados.
export const Route = createFileRoute('/_authed/textos')({
  component: TextosLayout,
});

function TextosLayout() {
  const cadastro = useLocation({ select: (location) => isCadastroPath(location.pathname) });
  return cadastro ? <TextEditorPage /> : <Outlet />;
}
