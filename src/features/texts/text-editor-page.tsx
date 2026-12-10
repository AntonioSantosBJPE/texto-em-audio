import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import type { EditorSource, Step } from './editor-model';
import { LeaveGuard } from './leave-guard';
import { editorSourceQueryOptions } from './queries';
import { TextEditor } from './text-editor';

function readTextId(params: unknown): string | undefined {
  if (typeof params !== 'object' || params === null || !('textId' in params)) return undefined;
  return typeof params.textId === 'string' ? params.textId : undefined;
}

// O passo vem de `?passo=2`; qualquer outro valor abre o passo 1.
function readStep(search: unknown): Step {
  if (typeof search !== 'object' || search === null || !('passo' in search)) return 1;
  return search.passo === 2 || search.passo === '2' ? 2 : 1;
}

function Crumb() {
  return (
    <Link
      to="/textos"
      className="-ml-1 flex w-fit items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground max-desk:min-h-11"
    >
      <ChevronLeft aria-hidden className="size-4" />
      Textos
    </Link>
  );
}

function NotFound() {
  return (
    <div className="grid content-start gap-3">
      <h1 className="t-display max-desk:text-[28px]">Texto não encontrado</h1>
      <Link to="/textos" className="w-fit text-sm font-semibold underline underline-offset-4">
        Voltar para Textos
      </Link>
    </div>
  );
}

// A casca de /textos monta esta tela para "novo" e "editar" (as duas rotas só têm loader). Num componente de cada
// rota, o divisor de código do roteador daria um componente diferente a cada uma e a tela remontaria na troca; aqui
// a instância é uma só: depois do primeiro Salvar a URL muda e o formulário continua o mesmo, com foco, rolagem e
// o que foi digitado.
export function TextEditorPage() {
  const textId = useRouterState({ select: (state) => readTextId(state.matches.at(-1)?.params) });
  const step = useRouterState({ select: (state) => readStep(state.location.search) });
  const navigate = useNavigate();
  // ID do texto desta abertura: nasce aqui para "Novo texto" e vale até sair da tela (o UUID v7 é do navegador).
  const [session, setSession] = useState(() => ({ id: textId ?? newId(), from: textId }));
  if (session.from !== textId) {
    // Novo → editar do mesmo texto é o primeiro Salvar: segue o mesmo formulário. Qualquer outro caminho começa outro.
    setSession(
      textId !== undefined && textId === session.id
        ? { id: textId, from: textId }
        : { id: textId ?? newId(), from: textId },
    );
  }
  const { data } = useSuspenseQuery(editorSourceQueryOptions(textId));
  const dirty = useRef(false);
  const trackDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  if ('status' in data && data.status === 'not-found') return <NotFound />;
  const source: EditorSource =
    'status' in data && data.status === 'found'
      ? { kind: 'edit', text: data.text }
      : 'language' in data
        ? { kind: 'new', id: session.id, language: data.language, translationLanguage: data.translationLanguage }
        : { kind: 'new', id: session.id, language: 'en', translationLanguage: 'pt-BR' };

  function goStep(next: Step, options: { replace?: boolean; textId?: string } = {}): Promise<void> {
    const target = options.textId ?? textId;
    if (target === undefined) return Promise.resolve();
    return navigate({
      to: '/textos/$textId/editar',
      params: { textId: target },
      search: next === 2 ? { passo: 2 } : {},
      replace: options.replace === true,
    });
  }

  // O primeiro Salvar leva à URL de edição, no lugar da de "novo". Por "Próximo", o passo 2 vem numa entrada própria
  // do histórico, e voltar leva ao passo 1 do texto salvo.
  function afterSave(text: TextDocument, options: { next: boolean }) {
    if (textId === undefined) {
      void goStep(1, { replace: true, textId: text.id }).then(() =>
        options.next ? goStep(2, { textId: text.id }) : undefined,
      );
    } else if (options.next) void goStep(2);
  }

  return (
    <>
      <LeaveGuard dirty={dirty} textId={session.id} />
      <TextEditor
        key={session.id}
        source={source}
        userTags={data.userTags}
        crumb={<Crumb />}
        onSaved={afterSave}
        step={step}
        onStepChange={(next, options) => void goStep(next, options)}
        onDirtyChange={trackDirty}
      />
    </>
  );
}
