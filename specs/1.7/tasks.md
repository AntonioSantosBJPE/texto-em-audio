# 1.7: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Cada fase termina com o verificador (Sonnet, contexto novo, em primeiro plano, com tudo commitado). A fase seguinte só começa com os
achados resolvidos e reverificados.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só dos
arquivos afetados (`.claude/rules/testing.md`). Antes de mutar, commit ou cópia do arquivo; nunca `git checkout` sobre trabalho não
commitado. Nenhum texto de terceiros nem dado pessoal. Tela nova tem e2e com o console vigiado desde a primeira tarefa de tela
(lição da 1.6).

Situação: plano aprovado pelo dono em 14/12/2026; fase 1 em andamento.

## Fase 1: escuta e Praticar

- [x] **T01** Regra pura da passada em `src/domain` (trechos tocados, duração, 80%).
  · feito quando: casos de borda cobertos e mutação manual derruba os testes · prova: C-01
- [x] **T02** Migração (`listen`, `default_playback_rate`), server function de gravar escuta e leitura das escutas no texto.
  · feito quando: banco cobre duplicada, outra conta, apagado e futuro · prova: C-02
- [x] **T03** Fila de escutas no aparelho: envio, reenvio, por conta, contador otimista.
  · feito quando: DOM cobre rede fora, recarregar e troca de conta · prova: C-03
- [x] **T04** Tela Praticar: texto, karaokê, clique, barra de frases, laço, velocidade, teclado, seletor de modos (também no Desvendar).
  · feito quando: confere com o protótipo e o e2e vigia o console · prova: C-05 a C-08, C-10
- [x] **T05** Passada e escuta na tela: medir pelo elemento de áudio, contar no fim, tela bloqueada, estados incompletos, falha e demora.
  · feito quando: mutações derrubam os testes de contagem · prova: C-04, C-09, C-11, C-12
- [x] **T06** E2E do Praticar (`praticar*.e2e.ts`): dois usuários, rede fora, aba escondida, 200 frases; tabela dos e2e. PR em
  rascunho.
  · feito quando: CI do rascunho verde · prova: C-03 a C-12
- [x] **T07** Verificação da fase 1, com mutação.

## Fase 2: o que lê as escutas e Ajustes

Autorizada pelo dono em 15/12/2026.

- [x] **T08** Detalhe: "Praticar" e contador. Lista: contador, "Estudados recentemente". Seed com escutas.
  · feito quando: confere com o protótipo · prova: C-13, C-14, C-17
- [x] **T09** Apagar só sem escuta: servidor na transação, menu desligado com o motivo.
  · feito quando: banco e e2e de duas abas · prova: C-15
- [x] **T10** Ajustes: velocidade padrão.
  · feito quando: salva sozinha e vale no Praticar · prova: C-16
- [x] **T11** E2E da fase 2 e capturas.
  · feito quando: CI do PR verde · prova: C-13 a C-19
- [x] **T12** Verificação da fase 2, com mutação.

## Fechamento

- [x] **T13** Conformance (Haiku) e percurso no navegador sobre o build (orquestrador): 1280 e 390 px, claro e escuro, teclado, falha
  de rede, aba escondida e console.
  · feito quando: achados corrigidos e reverificados, ou em "Limites" · prova: C-20
- [ ] **T14** Lições, backlog, `pnpm gate:all`, `gitleaks git --redact` e PR com CI verde. Merge só com o "sim" do dono; depois, apagar a
  branch local e a remota.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-12 | unitário, banco, DOM e `e2e/praticar*.e2e.ts`; verificação da fase 1 com mutação | ok |
| C-13 a C-19 | banco, DOM e e2e da lista, do Detalhe e de Ajustes; verificação da fase 2 com mutação | ok |
| C-20 | gate em cada commit; `gate:all` (15/12, verde); CI do PR; percurso no build (T13) | ok |

## Despachos

- 14/12: T01 a T03 ao implementer (Sonnet): `2892fd1`, `e53e893`, `b9ecbc1`
- 14/12: T04 e T05 ao implementer (Sonnet): `38f1fb8`, `d7606eb`, `f4b0072`
- 14/12: correções da conferência (ponto salvo do outro áudio, seletor no Desvendar, C-12 do áudio no e2e, aviso da fila) e T06 ao implementer (Sonnet): `7137e5e` a `d134ab8`. PR #24 em rascunho, CI verde
- 14/12: T07 ao verifier (Sonnet): sem bloqueio; 1 "deveria corrigir" (escuta perdida na troca de conta por outra aba) e
  observações da fila e do motor de volta ao implementer. Apagar com escuta antes da T09, C-09 simulado e o teto de 2,5 s em "Limites"
- 14/12: correções da T07: `b276d74`, CI verde; reverificação ao verifier (Sonnet): sem bloqueio; o teste
  enganoso da server function corrigido pelo Haiku em `7e79406`. Fase 1 fechada; fase 2 aguarda o dono
- 15/12: fase 2 autorizada pelo dono; T08 a T11 ao implementer (Sonnet)
- 15/12: T08 a T11: `206bf17`, `900fa87`, `9ecceca`, `7df96b7`, CI verde. Alvos abaixo de 44 px de antes (casca, filtros, Ajustes) ficam fora; T12 ao verifier (Sonnet)
- 15/12: T12: 1 bloqueio (corrida do apagar sem prova determinística) e 1 observação, corrigidos em `57cf7f4` e `cad5f49`;
  reverificado pelo orquestrador por mutação (3 de 3 caem sem a proteção). T13: conformance (Haiku) e percurso no build
- 15/12: T13, correções ao implementer (Sonnet): `useAfter` em `src/shared/lib/use-after.ts` (`a4bc6c8`) e guarda de teclado em
  `src/shared/lib/keys-blocked.ts` (`310548a`). Mini-player depois de sair do Praticar: comportamento já aceito (`player-practice.test.ts`, e2e `praticar-audio`),
  agora também em "Limites conhecidos" da spec. Percurso no build: 1280 escuro e 390 claro, karaokê, contagem 3→4 ao fim, `-`/`+`,
  "Praticar" abaixo no celular, console limpo; capturas do app em `captures/2026-12-15/praticar-*` e `detalhe-app-*`. Rede fora e aba
  escondida ficam com os e2e `praticar-fila` e `praticar-escuta`
