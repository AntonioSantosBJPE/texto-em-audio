# 0.7: Autenticação

Porte: médio · Cumpre: arquitetura.md §6 (Conta e sessão, Server functions, Navegador),
§4 (Formulários) · Protótipo: `design/telas/textos-login-ajustes.html` (Login celular e desktop)

## Objetivo

Só eu entro no app: conta criada por comando, login por e-mail e senha, sessão longa, todas as
rotas e server functions protegidas, e os cabeçalhos de segurança do navegador.

## Fora

Tela de Ajustes completa (1.1; aqui só um "Sair" provisório na página de Ajustes); HSTS (Traefik,
1.12); servidor de produção (1.12); "esqueci a senha" (não existe, §6).

## Decisões

- Better Auth 1.7.29 já configurado na 0.4 (`src/server/auth/`): e-mail e senha,
  `disableSignUp: true`, `generateId: newId`, sessão de 30 dias renovada uma vez por dia
  (`expiresIn`, `updateAge`), cookies `httpOnly`, `Secure` fora do dev, `SameSite=Lax`,
  `trustedOrigins` só `APP_URL`, rate limit do próprio Better Auth em memória. Handler montado
  em `/api/auth/$` (rota de servidor do TanStack Start) e plugin de cookies do TanStack Start.
- Env novo: `BETTER_AUTH_SECRET` (≥ 32 caracteres), validado no `env-schema.ts`.
- `pnpm user:create` e `pnpm user:reset-password`: scripts de terminal que pedem e-mail (e nome,
  no create) por argumento e a senha por prompt sem eco (ou stdin, para teste). Senha com
  ≥ 12 caracteres. Criam/alteram pelo contexto interno do Better Auth (mesmo hash do login).
  O reset revoga todas as sessões do usuário.
- `authed`: middleware de função do TanStack Start em `src/server/auth/middleware.ts`; confere a
  sessão e injeta `userId` no contexto; sem sessão → erro 401. O `scripts/check-server-fns.ts`
  passa a exigir que `authed` venha desse módulo (limite registrado na 0.5).
- Layout `_authed`: `beforeLoad` consulta a sessão; sem sessão → redireciona a
  `/login?redirect=<caminho>`. A consulta é uma server function sem `authed` (precisa responder
  "sem sessão"), registrada como exceção no script com o motivo.
- `/login`: fora do `_authed`; com sessão → redireciona a `/`. Formulário com TanStack Form +
  Zod (mesmo schema no cliente e no servidor); erro genérico "E-mail ou senha incorretos";
  rate limit → "Muitas tentativas. Tente de novo em alguns minutos." Depois do login, vai para o
  `redirect` só se for caminho interno (começa com `/` e não com `//`), senão `/`.
- "Sair" provisório em `/ajustes`: encerra a sessão e volta ao `/login`.
- Cabeçalhos em toda resposta HTML (middleware global de requisição do TanStack Start), fora do
  dev: CSP (`default-src 'self'`; `script-src 'self'` + hash do script de tema da 0.6;
  `media-src` e `connect-src` com `'self'` e a origem do `S3_ENDPOINT`; `img-src 'self' data:`;
  `style-src 'self'`; `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
  Se o SSR do TanStack Start exigir script inline além do tema, usar nonce por requisição
  em vez de `'unsafe-inline'`.

## Versões (exatas, ≥ 7 dias em 09/12/2026)

| Pacote | Versão |
|---|---|
| @tanstack/react-form | 1.33.6 |

## Critérios

- **C-01** `pnpm user:create` cria a conta; repetir com o mesmo e-mail falha com mensagem;
  senha curta é recusada. `POST /api/auth/sign-up/email` responde erro (cadastro desligado).
- **C-02** Login certo cria sessão (cookie `httpOnly`, `SameSite=Lax`, validade de 30 dias) e
  leva ao `redirect`; login errado mostra o erro genérico sem dizer qual campo; `redirect`
  externo (`//evil.com`, `https://evil.com`) é ignorado. Teste de banco do fluxo de login pela
  API do Better Auth e teste DOM do formulário.
- **C-03** Sem sessão, `/`, `/textos`, `/ouvir` e `/ajustes` redirecionam a `/login?redirect=…`
  (`curl` mostra 307/302 com `Location`); com sessão, abrem. Com sessão, `/login` vai a `/`.
- **C-04** Uma server function de prova com `authed` responde 401 sem sessão e o `userId` certo
  com sessão (teste de banco). O check do gate reprova `authed` importado de outro módulo.
- **C-05** `pnpm user:reset-password` troca a senha: a antiga deixa de funcionar, a nova
  funciona e as sessões abertas caem.
- **C-06** Rate limit: após o limite de tentativas erradas, a resposta é 429 e a tela mostra a
  mensagem de muitas tentativas.
- **C-07** Em `pnpm build && pnpm start`, a resposta de `/login` traz CSP, `nosniff`,
  `Referrer-Policy` e `frame-ancestors 'none'`; o app funciona com o CSP (tema aplica, login
  funciona, nenhum erro de CSP no console — conferido pelo verificador com navegador headless
  se disponível, senão pela ausência de script inline sem hash/nonce no HTML).
- **C-08** "Sair" encerra a sessão (cookie removido e sessão apagada no banco).
- **C-09** `pnpm gate` e `pnpm gate:all` verdes, dentro do orçamento.

## Limites aceitos

- O rate limit do login confia em `X-Forwarded-For`; hoje dá para escapar forjando o cabeçalho. A correção é na 1.12: o Traefik sobrescreve o XFF e o Better Auth passa a usar `advanced.ipAddress.ipAddressHeaders`.
- O erro 403 de origem (CSRF) aparece na tela como a mensagem genérica de login.
- O rótulo "Mostrar/Ocultar senha" e a mensagem genérica para campos inválidos não vêm de protótipo.
- `disabledPaths` compara caminho exato: `/callback/:id` e `/reset-password/:token` não podem ser desligados. Sem provedor social nem envio de e-mail, ficam inertes (302 para a página de erro e 400).
