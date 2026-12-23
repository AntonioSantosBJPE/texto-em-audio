import { createFileRoute, Outlet, useRouterState } from '@tanstack/react-router';
import { EditorScreen } from '@/features/texts/editor-code';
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
  // "Tentar de novo" põe a própria tela que falhou em carregamento: é o filho (esqueleto) que aparece, e a troca de volta
  // para o editor redesenha a casca. Na troca de "novo" para "editar" o caminho é outro, e o editor segue montado.
  const reopening = useRouterState({
    select: (state) => {
      const leaf = state.matches.at(-1);
      return leaf?.status === 'pending' && leaf.pathname === resolvedPath(state);
    },
  });
  return cadastro && !failed && !reopening ? <EditorScreen /> : <Outlet />;
}
