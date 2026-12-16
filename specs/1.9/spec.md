# 1.9: Tempo de estudo

Porte: médio · Cumpre: arquitetura.md §2 (`study_session`, `user_settings.timezone`, apagar só sem eventos), §5 (Tempo de
estudo, Sessão, Gravação) e ideia.md §6 (Histórico: sessões de estudo; Tempo de estudo) · Protótipo:
`design/telas/textos-login-ajustes.html`, bloco "Entrega 1.9 · Fuso horário"

Situação: protótipo e recomendações D1 a D12 aprovados pelo dono em 16/12/2026 ("sim").

## Objetivo

O app passa a medir, sem o usuário fazer nada, quanto tempo ele estuda no Desvendar, no Praticar e no Dominar, e grava cada
sessão de estudo (texto, variante, modo, início, fim, segundos ativos). O fuso entra em Ajustes e decide em que dia cai cada
sessão. Sessão de estudo, como escuta e mudança de fase, trava o "Apagar". Os números (minutos do dia, meta, ofensiva)
aparecem na Hoje (1.11) e no Progresso (3.1); aqui só se mede e grava.

## Fora

- Mostrar tempo de estudo e meta em alguma tela: Hoje (1.11) e Progresso (3.1).
- Sessão da playlist (modo `playlist`): 1.10. Cards: Fase 2.
- Cadastro e marcação não contam (arquitetura §5).
- Fusos fora do Brasil (D9): quando o dono pedir.

## Dúvidas e recomendações (decididas pelo dono em 16/12/2026: todas as recomendações)

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | Porte | Médio, uma fase: tabela e migração, regra pura do relógio, rastreio nas três telas de estudo, batida e último envio ao fechar a aba, fuso em Ajustes, regra do "Apagar" |
| D2 | O que é "interação" | Toque, clique, tecla e rolagem na tela de estudo, com a aba visível. Mover o mouse não conta (ficaria contando com o computador parado e o mouse esbarrado) |
| D3 | Contar com a aba escondida | Só se o áudio estiver tocando (Dominar com tela apagada conta). Áudio pausado e aba escondida: para de contar na hora, sem esperar os 3 min |
| D4 | Desvendar sem áudio | Conta pelas interações, com o teto de 3 min da §5: ler uma frase longa sem tocar em nada por mais de 3 min perde o excedente. Aceitar, como está na arquitetura |
| D5 | Trocar de variante | Abre outra sessão (a tabela guarda `variant_id`). A §5 fala em "(texto, modo) contínuo"; isto é só uma leitura mais fina dela, sem mudar a regra |
| D6 | Sessão mínima | A sessão só é gravada quando passa de 30 s ativos (a primeira batida). Abaixo disso não conta tempo nem trava o "Apagar": abrir o Desvendar por engano num texto novo não o prende para sempre |
| D7 | Fim da sessão | Fecha ao sair da tela, trocar de texto, modo ou variante, ou ao ficar 30 min sem contar (§5). `ended_at` é o horário do último instante ativo, enviado em cada batida; voltar depois de 30 min abre outra |
| D8 | Sem rede | Batida que falha não se perde: a próxima leva o total (o servidor guarda o maior). A última de cada sessão vai para a fila do aparelho da 1.7 (D6 da 1.7), por conta, e é reenviada ao voltar a rede ou abrir o app |
| D9 | Fuso em Ajustes | Só os quatro fusos oficiais do Brasil, por cidade: Fernando de Noronha (UTC−2), Recife (UTC−3), Manaus (UTC−4), Rio Branco (UTC−5), sem busca (decisão do dono na revisão do design). "Usar o do aparelho" no topo quando o do aparelho é um desses e é outro. Padrão `America/Recife`. Salva sozinho, como os outros ajustes. Protótipo no bloco "Entrega 1.9" |
| D10 | Mudar o fuso | Vale para tudo, inclusive o passado: o dia de cada sessão é calculado na leitura com o fuso atual, sem coluna de dia gravada. Viajar e trocar o fuso pode mudar o dia de sessões antigas perto da meia-noite; aceitável para um usuário só |
| D11 | Datas que já aparecem | O histórico de fases do Detalhe (hoje com `America/Recife` fixo, combinado na 1.8) passa a usar o fuso de Ajustes |
| D12 | "Apagar" | Sessão gravada trava como escuta e mudança de fase, com o mesmo motivo ("Tem histórico de estudo. Dá para arquivar."), conferido no servidor na mesma transação. Batida que chega para texto já apagado é descartada sem erro e sai da fila |

## Decisões

- Regra pura em `src/domain`: dada a lista de mudanças de estado com horário (tocou, pausou, interagiu, escondeu, mostrou),
  soma os segundos ativos pelo relógio, com teto de 3 min por interação e a quebra de sessão aos 30 min (§5). Nada de contar
  ticks.
- `study_session` como na §2, `mode` em `unravel` | `practice` | `master` (playlist entra na 1.10), ID UUID v7 do aparelho,
  `ON CONFLICT` que só sobe `active_seconds` e `ended_at` (exceção da §5), horário além de 5 min no futuro recusado,
  `received_at` do servidor. Server function com `authed` e Zod, resultado em `{ status }` (1.7b).
- O rastreio é um hook comum às três telas de estudo, não copiado em cada uma; o áudio vem do motor da 1.4.
- `user_settings.timezone` com migração e validação do nome IANA no servidor.

## Design técnico (médio e grande)

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos (registrados na verificação)

- Duas abas estudando ao mesmo tempo contam o tempo em dobro (aceito pelo dono em 16/12/2026, na revisão do design).
- `ended_at` da sessão aberta sobe junto com `active_seconds`: a exceção da arquitetura §5 passou a citar os dois campos
  (autorizado pelo dono em 16/12/2026, achado da conformance).
- No celular, a linha "Fuso horário" não mostra o texto de apoio que o protótipo mostra, como as outras linhas de Ajustes no
  celular (decisão do orquestrador na verificação, para seguir o padrão da tela).
- O `keepalive` só é distinguível de um `fetch` comum pelo teste que intercepta o envio do `pagehide`
  (`e2e/tempo-estudo.e2e.ts`): o Chromium entrega o envio ao fechar a aba mesmo sem a flag.

## Critérios

- **C-01** Relógio: áudio tocando conta todo o tempo; parado, conta até 3 min depois da última interação; aba escondida sem áudio
  não conta; 30 min sem contar abre sessão nova. Prova: testes de unidade da regra com relógio falso.
- **C-02** Sessão: Desvendar, Praticar e Dominar gravam uma sessão por texto, modo e variante, com os segundos ativos; a batida de
  30 s sobe o total e o servidor guarda o maior; reenviar não duplica. Prova: DOM e banco.
- **C-03** Fechar ou esconder a aba manda um último envio que sobrevive ao fechamento (`fetch` com `keepalive`, decisão do dono na revisão do design), aceito pelo servidor com a sessão do usuário. Prova:
  banco e e2e.
- **C-04** Sem rede, o tempo não se perde: volta a rede e o total chega uma vez só. Prova: DOM e e2e.
- **C-05** Sessão abaixo de 30 s não é gravada (D6). Prova: DOM.
- **C-06** Fuso em Ajustes conforme o protótipo, salva sozinho, recusa nome inválido no servidor; o histórico do Detalhe usa o
  fuso. Prova: DOM, banco e capturas 1280/390 claro/escuro.
- **C-07** Texto com sessão gravada não pode ser apagado: menu desligado com o motivo e servidor recusa. Prova: DOM e banco.
- **C-08** Batida de outra conta ou de texto apagado é recusada ou descartada sem erro. Prova: banco.
