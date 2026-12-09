# 1.1: Ajustes

Porte: médio · Cumpre: arquitetura.md §2 (`user_settings`), §4 (Dados do servidor, Formulários),
§6 (Server functions) · Protótipo: `design/telas/textos-login-ajustes.html` (Ajustes e Ajustes · estados)

## Objetivo

Tela de Ajustes que salva sozinha: idiomas padrão, meta diária, tema e conta. Estabelece o modelo
das próximas features: tabela, server functions, `queries.ts`, loader e tela.

## Fora

Desconto do toque (1.5), velocidade padrão (1.7), fuso (1.9), limites de cards (2.1). Cálculo da
ofensiva (3.2). Troca de senha pela tela (continua no terminal, §6).

## Decisões

- **`user_settings`:** `user_id` (chave), `default_text_language`, `default_translation_language`,
  `daily_goal_minutes`, `created_at`, `updated_at`. Sem linha, valem os padrões (`en`, `pt-BR`, 20);
  a linha nasce no primeiro salvamento.
- **`daily_goal_change`:** `id`, `user_id`, `from_minutes`, `to_minutes`, `changed_at`. Gravada na
  mesma transação do ajuste, só quando o valor muda; por isso, reenviar não duplica. ID e horário
  são do servidor.
- **Idiomas:** lista fixa em `src/domain`: `en`, `es`, `fr`, `it`, `de`, `pt-BR`. Texto e tradução
  não podem ser iguais: a opção fica desabilitada na tela e o servidor recusa, comparando também
  com o valor já gravado.
- **Meta:** de 5 a 180, múltiplos de 5, validada no cliente e no servidor.
- **Server functions:** ler e salvar, com `authed` e Zod. O salvamento recebe só os campos alterados,
  exceto os idiomas: texto e tradução vão sempre juntos, como estão na tela. Com a tela desatualizada (outra aba mudou
  o par), enviar só o campo tocado montaria um par que o servidor recusa e a última escolha não valeria. O servidor
  continua recusando pares iguais.
- **Query:** um `QueryClient` por requisição no SSR, integrado ao router. Loader com
  `ensureQueryData` e tela com `useSuspenseQuery`.
- **Salvamento:** otimista, após 500 ms sem mudança. Um envio por vez; mudanças feitas durante o
  envio vão no seguinte. Não usa TanStack Form, porque não há envio de formulário.
- **Saída:** navegar, esconder a aba ou clicar em "Sair" envia na hora o que estiver pendente;
  "Sair" espera o envio antes de encerrar a sessão.
- **Falha:** o valor continua na tela, com "Não foi possível salvar" e "Tentar de novo". Uma nova
  mudança também reenvia o que falhou.
- **Tema:** cookie do aparelho, aplicado na hora, com o mesmo aviso de salvo. `Sistema` acompanha o aparelho
  também com o app aberto, em qualquer tela; `Claro` e `Escuro` não mudam sozinhos.

## Versões (exatas, ≥ 7 dias em 09/12/2026)

| Pacote | Versão |
|---|---|
| @tanstack/react-query | 5.108.4 |
| @tanstack/react-router-ssr-query | 1.167.3 |

## Critérios

- **C-01** Conta sem linha lê os padrões. Salvar um campo grava só ele e mantém os demais (teste de banco).
- **C-02** O servidor recusa idioma fora da lista, idiomas iguais (inclusive contra o valor gravado)
  e meta 0, 7 ou 185, sem gravar nada (teste de banco).
- **C-03** Mudar a meta de 20 para 30 gera um `daily_goal_change` 20→30; salvar 30 de novo ou mudar
  só o idioma não gera outro. Se a transação falha, nada é gravado (teste de banco).
- **C-04** Um usuário não lê nem altera os ajustes de outro; sem sessão, as duas funções respondem
  401 (teste de banco).
- **C-05** Vários cliques em menos de 500 ms geram um envio com o valor final; mudança durante um
  envio sai no seguinte, e o último valor vence (teste DOM).
- **C-06** Aviso: nada ao abrir; salvo aparece e some em 3 s; falha mantém o valor e "Tentar de
  novo" salva (teste DOM).
- **C-07** Mudar a meta e navegar ou sair antes de 500 ms não perde a mudança (e2e: ao voltar, o
  valor está lá).
- **C-08** O tema aplica na hora e continua após navegar e recarregar, sem piscar (e2e).
- **C-09** O HTML do servidor já traz os valores salvos, sem nova busca na hidratação e sem erro de
  CSP no build (e2e).
- **C-10** Botões desabilitam em 5 e 180; o idioma do outro campo fica desabilitado; tudo funciona
  por teclado; axe sem violações no claro e no escuro (teste DOM).
- **C-11** Capturas em 1280/390, claro/escuro, conferem com o protótipo.
- **C-12** `pnpm gate:all` e e2e verdes; gate dentro de 60 s.

## Limites aceitos

- Se o envio falhar depois que eu saí da tela, não há aviso; ao voltar, aparece o valor gravado.
- Fechar o navegador antes do envio terminar pode perder a última mudança.
- Se o envio falhar ao clicar em "Sair", a sessão encerra mesmo assim e a mudança se perde: falha de rede não prende
  ninguém na conta.
