import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { TextDocument } from '@/domain/texts';
import { editTextId, resolvedPath } from '@/shared/components/app-shell/nav-items';
import { BackToTexts } from '@/shared/components/back-to-texts';
import { newId } from '@/shared/lib/id';
import type { EditorSource, Step } from './editor-model';
import { editorSearch } from './editor-search';
import { LeaveGuard } from './leave-guard';
import { editorSourceQueryOptions, type TextForEdit } from './queries';
import { TextEditor } from './text-editor';
import type { UploadGuard } from './use-audio-uploads';
import type { SavedOptions } from './use-text-editor';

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
  // Da localização já resolvida, não da pendente: enquanto o loader roda, a pendente é a nova e a tela abriria com o
  // cache (texto velho) ou como "novo" e remontaria quando a resposta chegasse, descartando o que foi digitado.
  const textId = useRouterState({ select: (state) => editTextId(resolvedPath(state)) });
  const step: Step = useRouterState({
    select: (state) => editorSearch.parse((state.resolvedLocation ?? state.location).search).passo ?? 1,
  });
  const modo = useRouterState({
    select: (state) => editorSearch.parse((state.resolvedLocation ?? state.location).search).modo,
  });
  const variante = useRouterState({
    select: (state) => editorSearch.parse((state.resolvedLocation ?? state.location).search).variante,
  });
  const marking = step === 3 && modo === 'marcar';
  const navigate = useNavigate();
  const router = useRouter();
  // Esta abertura do modo empilhou uma entrada no histórico: sair volta uma. Recarregar dentro do modo não empilha, e aí
  // sair troca a entrada, para o Voltar não cair no mesmo modo de novo.
  const markingPushed = useRef(false);
  if (!marking) markingPushed.current = false;
  // ID do texto desta abertura: nasce aqui para "Novo texto" e vale até sair da tela (o UUID v7 é do navegador).
  // `born`: o texto nasceu nesta abertura (é o que decide para onde o "Concluir" leva).
  const [session, setSession] = useState(() => ({ id: textId ?? newId(), from: textId, born: textId === undefined }));
  if (session.from !== textId) {
    // Novo → editar do mesmo texto é o primeiro Salvar: segue o mesmo formulário. Qualquer outro caminho começa outro.
    setSession(
      textId !== undefined && textId === session.id
        ? { id: textId, from: textId, born: session.born }
        : { id: textId ?? newId(), from: textId, born: textId === undefined },
    );
  }
  const { data: fetched } = useSuspenseQuery(editorSourceQueryOptions(textId));
  // O último texto lido nesta abertura: se uma releitura disser que ele foi apagado, a tela segue com ele.
  const lastFound = useRef<{ id: string; data: Extract<TextForEdit, { status: 'found' }> } | null>(null);
  if ('status' in fetched && fetched.status === 'found') lastFound.current = { id: session.id, data: fetched };
  const kept =
    'status' in fetched && fetched.status === 'not-found' && lastFound.current?.id === session.id
      ? lastFound.current.data
      : undefined;
  const data = kept ?? fetched;
  // A abertura que está na tela; `null` depois que ela desmonta. Em efeito de layout: os efeitos dos filhos (a limpeza da
  // URL, ao montar) rodam antes dos do pai, e já precisam encontrar a abertura registrada.
  const openSession = useRef<string | null>(null);
  useLayoutEffect(() => {
    openSession.current = session.id;
    return () => {
      openSession.current = null;
    };
  }, [session.id]);
  const dirty = useRef(false);
  // A última entrada que a escolha de um passo empilhou (a posição dela no histórico) e o passo que ficou por baixo.
  const pushedStep = useRef<{ index: number; below: Step } | null>(null);
  // O passo para onde um recuo pedido e ainda não chegado leva (no navegador o `back` é assíncrono).
  const steppingBack = useRef<Step | null>(null);
  // Envio de áudio em andamento: quem manda é o editor, que guarda os envios acima dos passos.
  const uploads = useRef<UploadGuard>({ busy: false, cancelAll: () => undefined });
  const trackDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  // A resposta de um Salvar pode chegar depois de a pessoa sair: só quem ainda está nesta tela é levado a outra. A URL
  // vale também antes de a tela desmontar, com a nova ainda carregando.
  const stillHere = useCallback(() => {
    const path = router.history.location.pathname;
    return (
      openSession.current === session.id &&
      (path === `/textos/${session.id}/editar` || (textId === undefined && path === '/textos/novo'))
    );
  }, [router, session.id, textId]);

  // A aba de variante aberta na tela vai para a URL, no mesmo passo e modo, sem empilhar no histórico.
  const changeVariant = useCallback(
    (next: string | undefined) => {
      if (textId === undefined || !stillHere()) return;
      void navigate({
        to: '/textos/$textId/editar',
        params: { textId },
        search: (previous: Record<string, unknown>) => {
          const { variante: _old, ...rest } = previous;
          return next === undefined ? rest : { ...rest, variante: next };
        },
        replace: true,
      });
    },
    [navigate, textId, stillHere],
  );

  if ('status' in data && data.status === 'not-found') return <NotFound />;
  const source: EditorSource =
    'status' in data && data.status === 'found'
      ? { kind: 'edit', text: data.text }
      : 'language' in data
        ? { kind: 'new', id: session.id, language: data.language, translationLanguage: data.translationLanguage }
        : { kind: 'new', id: session.id, language: 'en', translationLanguage: 'pt-BR' };

  function goStep(next: Step, options: { replace?: boolean; textId?: string } = {}): Promise<void> {
    // Entre o primeiro Salvar e a chegada da edição a tela ainda é a de "novo", mas a URL já é a do texto gravado.
    const saved = router.history.location.pathname === `/textos/${session.id}/editar` ? session.id : undefined;
    const target = options.textId ?? textId ?? saved;
    if (target === undefined) return Promise.resolve();
    return navigate({
      to: '/textos/$textId/editar',
      params: { textId: target },
      search: { ...(next === 1 ? {} : { passo: next }), ...(variante === undefined ? {} : { variante }) },
      replace: options.replace === true,
    });
  }

  // A escolha vale sobre o destino, não sobre o que está na tela. Com a entrada que empilhamos ainda carregando, a nova
  // escolha a substitui, ou volta uma, quando é a de baixo: nada se repete no histórico.
  function chooseStep(next: Step, options: { replace?: boolean } = {}) {
    // Saindo do editor, o clique num passo não cancela a saída.
    if (!stillHere() || next === steppingBack.current) return;
    const { location, resolvedLocation } = router.state;
    const destination = editorSearch.parse(location.search).passo ?? 1;
    if (next === destination) return;
    const index = router.history.location.state.__TSR_index;
    const pending = resolvedLocation !== undefined && resolvedLocation.href !== location.href;
    const pushed = pending && pushedStep.current?.index === index ? pushedStep.current : null;
    if (pushed === null) {
      if (options.replace !== true) pushedStep.current = { index: index + 1, below: destination };
      void goStep(next, options);
    } else if (next === pushed.below) {
      steppingBack.current = next;
      const arrived = router.history.subscribe(() => {
        arrived();
        steppingBack.current = null;
      });
      router.history.back();
    } else void goStep(next, { replace: true });
  }

  // O primeiro Salvar leva à URL de edição, no lugar da de "novo". Por "Próximo", o passo 2 vem numa entrada própria
  // do histórico, e voltar leva ao passo 1 do texto salvo.
  function afterSave(text: TextDocument, options: SavedOptions) {
    const { next, stillWanted = () => true } = options;
    if (!stillHere()) return;
    if (textId === undefined) {
      void goStep(1, { replace: true, textId: text.id }).then(() =>
        next === null || !stillWanted() || !stillHere() ? undefined : goStep(next, { textId: text.id }),
      );
    } else if (next !== null && stillWanted()) void goStep(next);
  }

  function changeMarking(on: boolean, options: { replace?: boolean } = {}) {
    if (textId === undefined || !stillHere()) return;
    const params = { textId };
    if (on) {
      markingPushed.current = true;
      void navigate({
        to: '/textos/$textId/editar',
        params,
        search: { passo: 3, modo: 'marcar', ...(variante === undefined ? {} : { variante }) },
      });
    } else if (markingPushed.current && options.replace !== true) {
      markingPushed.current = false;
      router.history.back();
    } else {
      void navigate({
        to: '/textos/$textId/editar',
        params,
        search: { passo: 3, ...(variante === undefined ? {} : { variante }) },
        replace: true,
      });
    }
  }

  // "Concluir": o que foi gravado já não pede aviso ao sair. No texto novo vem o passo do vocabulário (spec 2.2, D16),
  // que não é obrigatório; quem edita um texto que já existia vai direto ao Detalhe.
  function finish() {
    if (!stillHere()) return;
    dirty.current = false;
    void navigate({
      to: session.born ? '/textos/$textId/vocabulario' : '/textos/$textId',
      params: { textId: textId ?? session.id },
    });
  }

  return (
    <>
      <LeaveGuard dirty={dirty} uploads={uploads} textId={session.id} />
      <TextEditor
        key={session.id}
        source={source}
        userTags={data.userTags}
        crumb={<BackToTexts />}
        onSaved={afterSave}
        onFinish={finish}
        step={step}
        onStepChange={chooseStep}
        marking={marking}
        onMarkingChange={changeMarking}
        markOffsetMs={'status' in data && data.status === 'found' ? data.markOffsetMs : undefined}
        variantId={variante}
        onVariantChange={changeVariant}
        onDirtyChange={trackDirty}
        uploadGuard={uploads}
        removed={kept !== undefined}
      />
    </>
  );
}
