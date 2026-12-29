import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Agrupamento do cliente (spec 1.11c, D1 e D3): sem ele a divisão por tela passa de 30 arquivos por visita. `primitives` é o
// que o login divide com o app; a lista é frágil a atualização do Base UI, e `scripts/check-bundle-size.ts` acusa.
const PRIMITIVES =
  /lucide-react[\\/]dist[\\/]esm[\\/](?!icons[\\/])|@base-ui[\\/].*[\\/](createBaseUIEventDetails|reason-parts|useBaseUiId|useValueChanged|useOnMount|useTimeout|useForcedRerendering|useId)\.m?js$/;
// Os cards (`ts-fsrs`, o agendamento, as filas de respostas e as queries) e o teclado das telas de foco ficam fora do
// pedaço comum, que toda rota baixa (spec 2.1b): as sessões de cards os compartilham, e a tela do Hoje não usa nenhum.
// Também fica fora o que só menu, lista de escolha e toolbar do Base UI usam (backlog 2.1f): nenhum deles aparece na
// primeira carga da Hoje nem dos Cards. O gestor de foco vai para `popups`, junto do diálogo; solto, fecha um ciclo. O
// `dropdown-menu` nosso e os internos de menu fora da pasta dele saem pelo mesmo motivo (spec 2.2).
// O olho também: o login o usa e, no quinto uso, ia para o `common`, que o login passaria a baixar inteiro (spec 4.4).
const NOT_REVIEW =
  /^(?!.*(?:ts-fsrs|srs-kit|[\\/](?:free-)?review-|features[\\/]cards|shared[\\/]words|domain[\\/]words|shared[\\/]ui[\\/]dropdown-menu|shared[\\/]ui[\\/]toggle-group|@base-ui[\\/].*[\\/](?:toggle|toggle-group)[\\/]|useTriggerSwitchTransition|useTriggerFocusGuards|useMixedToggleClickHandler|ContextMenuRootContext|MenubarContext|resolvePopupLabel|use-focus-keys|keys-blocked|@base-ui[\\/].*[\\/](?:menu|select|composite|toolbar)[\\/]|FloatingFocusManager|markOthers|enqueueFocus|lucide-react[\\/].*[\\/]icons[\\/]eye\.)).*$/;
// A casca logada num pedaço só: cada arquivo pequeno custava cola de import e compressão própria (backlog 2.1d). Sem o
// `tooltip` e sem o rastreio da playlist: juntá-los não melhorou a primeira carga. O `useLazyModule` vai junto: solto, é mais
// um arquivo no Praticar, e no pedaço da leitura os Cards baixariam as palavras sem usar (spec 2.2).
const SHELL =
  /shared[\\/]components[\\/](app-shell|mini-player|notice-region|consult-failure)|shared[\\/]lib[\\/]cards-origin|use-focus-rescue|use-lazy-module|domain[\\/](?:listen|words[\\/]count)\./;
// Diálogo e navegação em lista do Base UI, fora do `common`: a tela do Hoje não abre nenhum dos dois. O `dialog` nosso e o
// `alert-dialog` vão juntos: no `common`, eles fecham um ciclo entre os dois pedaços e o app quebra ao carregar.
const POPUPS =
  /[\\/](?:alert-)?dialog[\\/]|shared[\\/]ui[\\/](?:alert-)?dialog\.|useListNavigation|useTypeahead|FloatingFocusManager|markOthers|enqueueFocus/;
// O campo, o rótulo e o quadro do login, que a triagem também usa: no `common`, o login passaria a baixá-lo inteiro; nas
// primitivas, os Cards pagariam por eles sem usar (spec 2.2). Os internos de campo do Base UI vão junto, pelo mesmo motivo.
const FIELDS =
  /shared[\\/]ui[\\/](?:input|label|card)\.|@base-ui[\\/]react[\\/]input[\\/]|@base-ui[\\/].*[\\/]internals[\\/](?:form-context|field-constants|field-root-context|field-register-control|labelable-provider)[\\/]/;
const CLIENT_CHUNKS = {
  includeDependenciesRecursively: false,
  groups: [
    { name: 'base', tags: ['$initial' as const], priority: 4, includeDependenciesRecursively: true },
    { name: 'primitives', test: PRIMITIVES, priority: 3, includeDependenciesRecursively: true },
    // Prioridade inteira e acima do `common`, senão ele leva os módulos primeiro.
    { name: 'shell', test: SHELL, priority: 3 },
    { name: 'popups', test: POPUPS, priority: 3 },
    { name: 'fields', test: FIELDS, priority: 3, includeDependenciesRecursively: true },
    // O que a leitura com cores traz em pedaços miúdos, junto: sem isto o Praticar passa de 30 arquivos (spec 2.2, C-11).
    {
      name: 'reading',
      test: /shared[\\/]words[\\/](queries|words\.server|word-delivery|word-queue|schemas|use-words|word-notices)|domain[\\/]words[\\/](extract|ops)\.|shared[\\/]ui[\\/]switch|useTriggerSwitchTransition/,
      priority: 3,
    },
    // A sessão guardada vai com as queries dos cards: os dois loaders e as duas sessões usam as duas coisas, e um pedaço a
    // mais cresce a lista de pré-carga que o `/login` baixa (spec 4.5).
    { name: 'cards-data', test: /features[\\/]cards[\\/](queries|held-session)\./, priority: 3 },
    { name: 'common', test: NOT_REVIEW, minShareCount: 5, priority: 2 },
    { name: 'icons', test: /lucide-react/, priority: 1 },
  ],
};

export default defineConfig(async ({ command }) => {
  // Só no dev: valida o ambiente já na subida (build e gate:all não precisam do .env).
  if (command === 'serve') {
    if (existsSync('.env')) process.loadEnvFile('.env');
    await import('./src/server/env');
  }
  return {
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      // Fonte pequena virava data: URI e o CSP (default-src 'self') a barra; sempre arquivo próprio.
      assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? false : undefined),
    },
    environments: {
      client: { build: { rolldownOptions: { output: { codeSplitting: CLIENT_CHUNKS } } } },
    },
    plugins: [
      tanstackStart({
        router: {
          routeFileIgnorePattern: '\\.test\\.',
          // O erro do Desvendar vai no pedaço da tela, não no pacote de entrada (o teto do `/login`). Aqui e não na rota:
          // a opção na rota iria para o JavaScript.
          codeSplittingOptions: {
            splitBehavior: ({ routeId }) =>
              routeId === '/_authed/textos/$textId/desvendar' ? [['component', 'errorComponent']] : undefined,
          },
        },
        // A arquitetura (§1) põe as server functions em *.server.ts, que o Start nega no cliente por padrão.
        // O compilador troca o handler por uma chamada RPC e descarta o que só ele usava; o build confere isso.
        importProtection: { client: { excludeFiles: ['**/*.server.ts'] } },
      }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
