# 1.11b: correções antes do deploy

Porte: médio · Cumpre: arquitetura.md §2 (eventos), §3 (reprodução), §4 (dados do servidor, cadastro), §5 (gravação),
§6 (conta e sessão, server functions)

Situação: escopo e recomendações D1 a D3 aprovados pelo dono em 22/12/2026 ("pode começar […] seguir suas recomendações"),
a partir da revisão geral do sistema. Sem tela nova e sem mudança visual: não há protótipo a alterar.
Entrega verificada em 22/12/2026.

## Objetivo

O app fica pronto para ir à internet: login, entrada de dados e quedas do banco ou do storage tratados, `main` com o CI
verde, e os defeitos de player e editor achados na revisão corrigidos, cada um com teste que falha sem a correção.

## Fora

- Na 1.12: proxy (`X-Forwarded-For`, tamanho do corpo), compressão, cache, imagem, segredos e permissões do Garage, limite de
  uploads pendentes, logs com pino.
- Na entrega seguinte (B da revisão): JavaScript inicial menor, animações dos diálogos, foco do teclado na fila, nas tags e em
  Ajustes, código repetido e exports sem uso.

## Decisões

- **D1 (dono):** a troca de tela não espera mais a conferência da sessão. Com usuário já confirmado nesta aba, a navegação
  segue e a conferência roda ao lado; sessão vencida leva ao login (guardando para onde voltar) e conta trocada em outra aba
  refaz a tela para a conta nova. A primeira carga continua conferindo antes. Toda server function segue com `authed` (§6).
- **D2 (dono):** a URL assinada de áudio continua valendo 12 h (§3).
- **D3 (dono):** a escuta guarda a fase que o texto tinha quando foi ouvida, não quando chegou. O servidor deriva a fase de
  `phase_change` por `listened_at`; o contrato e a fila do aparelho não mudam. Sem mudança registrada que diga outra coisa,
  vale a fase atual do texto.
- **D4:** entrada tem o tamanho cru limitado antes de qualquer normalização, com folga para os espaços que ela remove; as
  mensagens da tela não mudam.
- **D5:** falha inesperada de server function chega ao navegador com mensagem genérica; o erro real vai ao log do servidor sem
  os valores dos parâmetros. Redirecionamento, "não encontrado" e erros de validação seguem como hoje.
- **D6:** "Editar frase" com texto alterado e não aplicado conta como mudança: Salvar inclui, abrir outra frase aplica, e sair
  sem salvar pergunta. Cancelar continua descartando.
- **D7:** navegar para fora com "Sair sem salvar" durante um salvamento não cancela o que já foi enviado (o servidor pode ter
  gravado), mas a resposta não navega nem mexe na tela onde a pessoa está.

## Design técnico (médio e grande)

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos (registrados na verificação)

- As telas fora do menu (Detalhe, estudo, edição) ainda esperam a sessão na primeira ida, enquanto o código delas não chegou:
  sem isso, com a rede fora o roteador recarregaria para a página de erro do navegador.
- Sessão que vence entre a conferência e a leitura pode mostrar a falha da tela até a troca seguinte.
- Conta trocada em outra aba no caminho que espera: a recarga não interrompe a troca de tela, e ela segue até a página recarregar.
- Escutas já gravadas ficam com a fase que têm.
- Banco mudo no meio de uma transação pode prender uma conexão por mais um prazo de 20 s.

## Critérios

- **C-01** Login enviado antes de a página hidratar não põe e-mail nem senha na URL, e o botão só liga quando a página está
  pronta; valores preenchidos antes disso (gerenciador de senhas) valem no envio. Prova: e2e com o JavaScript retido.
- **C-02** Tradução, notas, títulos, tags e endereço acima do limite cru são recusados sem normalizar; 1 MB de espaços numa
  tradução é avaliado em menos de 100 ms; as normalizações dão o mesmo resultado de antes. Prova: unidade.
- **C-03** Conexão ociosa derrubada pelo Postgres não encerra o processo, e a consulta seguinte funciona. Prova: teste de banco
  com `pg_terminate_backend`, que falha sem o ouvinte.
- **C-04** Banco ou storage que não responde falha em tempo limitado. Prova: teste com um servidor TCP que aceita e não responde.
- **C-05** Erro de banco numa server function não leva SQL nem parâmetros ao cliente e aparece no log do servidor sem os
  valores. Prova: teste do middleware com `DrizzleQueryError`; redirecionamento e "não encontrado" passam intactos.
- **C-06** O e2e "sair da tela com a resposta pendente" espera a tela nova de fato; os outros testes com a mesma espera ambígua
  também. Prova: a causa reproduzida (saída retida de propósito) e o teste verde; CI verde.
- **C-07** Pausar durante a renovação de uma URL vencida deixa o áudio pausado quando a resposta chega; buscar outra posição
  nesse intervalo vale. Prova: unidade do motor, com a resposta retida.
- **C-08** Pausa vinda de fora durante o carregamento deixa o player pausado, e um toque volta a tocar. Prova: unidade.
- **C-09** Com a faixa sem URL (carregando ou falha), "próximo" e "anterior" funcionam. Prova: unidade.
- **C-10** Texto apagado em outra aba com o editor aberto: o que foi digitado fica na tela, com o aviso de texto apagado que já
  existe. Prova: e2e com releitura ao voltar o foco.
- **C-11** "Sair sem salvar" durante um salvamento lento: a resposta não puxa de volta nem mexe no histórico. Prova: e2e com a
  resposta retida, no primeiro Salvar e no "Concluir".
- **C-12** "Editar frase" não perde texto em silêncio (D6). Prova: teste de tela para salvar, trocar de frase, sair e cancelar.
- **C-13** Escuta enviada depois de uma mudança de fase guarda a fase da hora em que foi ouvida (D3); reenvio não altera.
  Prova: teste de banco com escuta antes, entre e depois de mudanças, e texto sem mudança.
- **C-14** Com a conferência da sessão retida, a troca de tela acontece; sessão vencida leva ao login e volta à tela pedida;
  conta trocada em outra aba não deixa dados da anterior na tela. Prova: e2e.
