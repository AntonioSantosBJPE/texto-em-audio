# 4.3: Marcação sugerida pelas pausas

Porte: grande · Cumpre: arquitetura.md §3 (Upload, Marcação), §4 (Cadastro em etapas) · Base: [poc.md](poc.md), `specs/1.5/spec.md`
· Protótipo: `design/telas/marcacao.html` (seção 4.3)

Situação: o dono pediu a entrega até o merge em 2026-12-29 e delegou a aprovação do protótipo. As decisões abaixo foram tomadas
pelo orquestrador nessa delegação.

## Objetivo

No passo 3, o navegador propõe os tempos das frases pelas pausas do áudio e pelo tamanho de cada frase. O usuário confere,
ajusta o que ficou errado e salva. Marcar tocando continua como está.

## Fora

- Reconhecimento de fala, serviço externo e cálculo no servidor. Copiar tempos entre variantes.
- Guardar no banco quais tempos vieram da sugestão. Sem migração.
- Sugerir sozinho depois do envio: só quando o usuário pede.

## Decisões

### Sugerir

- **"Sugerir tempos"** fica ao lado de "Marcar frases", de contorno: a ação principal da tela não muda. Aparece nas mesmas condições
  de "Marcar frases" (há áudio pronto, há frases e falta marcar) e desliga nas mesmas (trocando o áudio).
- **Só preenche buracos** (regra da 1.5): nenhum tempo que já existe muda. Cada buraco é calculado no seu próprio trecho.
  Para refazer tudo, "Recomeçar" e sugerir de novo.
- **Divisa:** o fim de uma frase é o início da seguinte, como na 1.5, e cai no fim da pausa, um pouco antes da fala seguinte. A primeira
  frase do áudio começa em 0 e a última do buraco fecha no fim dele. O desconto do toque não entra.
- **Nada é gravado:** os tempos entram no formulário e valem pelo Salvar de sempre, com a pergunta ao sair sem salvar.
- **Quando não dá:** com pausas de menos para a maior parte das divisas, ou com pouco contraste entre fala e fundo e quase todas
  as divisas em dúvida, nada é preenchido e a tela diz para marcar tocando.
- **Enquanto calcula**, o botão mostra o andamento e a tela segue usável. Se as frases, os tempos ou o áudio da variante mudarem no
  meio, o resultado é descartado e a tela avisa. Sair da tela cancela.

### Conferir

- Depois de sugerir, um aviso diz quantas frases ganharam tempo e **quantas pedem conferência**, com "Desfazer sugestão".
- **"Conferir"** marca, na lista, a frase cujo fim é duvidoso: pausa curta, divisa sem pausa clara ou duração muito diferente da
  esperada. Marca com rótulo, não só com cor.
- **"Próxima para conferir"** leva à próxima frase marcada, com o ajuste aberto e o foco nele.
- Ouvir o trecho inteiro ou ajustar o tempo da frase tira a marca. Salvar com marcas pendentes é permitido.
- **"Desfazer sugestão"** apaga os tempos das frases que a sugestão preencheu, mesmo os ajustados depois, e nenhum outro.
- Marcas de conferência e o desfazer valem enquanto o editor está aberto; recarregar os perde, os tempos salvos ficam.
- Dividir, juntar ou apagar uma frase sugerida segue a tabela da 1.5, e a marca dela sai.

### Acertos da implementação

- Sugestão sem dúvidas: o aviso diz só quantas frases ganharam tempo, sem "Próxima para conferir". Uma frase só sai no singular.
- Trocar o áudio nesta aba ou entrar na marcação cancela o cálculo sem aviso.
- Ajuste que bate no limite, sem mudar o tempo, também tira a marca.
- O passo 3 não ganha a faixa do protótipo.
- "Salve para guardar os tempos." aparece só enquanto há mudança não salva.
- Cada resultado é anunciado uma vez: quem já ouviu não ouve de novo ao voltar ao passo 3.
- Carregar a versão salva tira os avisos anteriores; o de descarte, que nasce ali, fica.
- Depois de falha, recusa ou descarte, o aviso não diz "Sugestão pronta": diz "N frases têm tempo sugerido." e quantas pedem
  conferência. "Desfazer sugestão" e "Próxima para conferir" continuam.

### Falhas

- Sem rede ou com o download recusado: aviso com "Tentar de novo"; nada muda. Áudio que não decodifica: aviso para marcar tocando.

## Critérios

- **C-01** Regra em `src/domain`: pausas, tamanho esperado, escolha das divisas, dúvida e recusa, com sinais sintéticos (unitário, com mutação).
  Resultado sempre passa em `findTimingProblem`; nenhum tempo existente muda; vários buracos; 1 frase; frases sem letras.
- **C-02** Acerto medido com fala real de domínio público, fora do repositório: curto (até 1 min) e longo (10 min ou mais). Meta: 90% dos
  inícios a até 0,3 s no curto e 80% no longo; das divisas erradas, pelo menos 80% saem com "Conferir". Números na spec, com os
  casos ruins (ruído de fundo, música, diálogo).
- **C-03** Cálculo, sem download e decodificação: até 1 s com 30 min de áudio e 500 frases, sem travar a tela por mais de 100 ms seguidos.
- **C-04** Sugerir, conferir, ajustar, salvar e recarregar mostra os tempos; o texto deixa de estar incompleto (e2e com áudio de blocos
  conhecidos, divisas a até 0,1 s).
- **C-05** Buraco no meio e marcas feitas à mão ficam intactos; desfazer apaga só o sugerido (DOM).
- **C-06** Mudar frase, tempo ou áudio durante o cálculo descarta o resultado; clique duplo calcula uma vez; sair cancela (DOM, com a
  primeira chamada pendente, por mutação).
- **C-07** Sem rede de verdade, download recusado e áudio ilegível avisam e deixam tentar de novo ou marcar tocando; também depois de o
  mesmo áudio ter tocado na tela (e2e).
- **C-08** "Conferir" some ao ouvir inteiro e ao ajustar; "Próxima para conferir" leva o foco; fim do cálculo e falhas são anunciados
  (DOM e e2e).
- **C-09** Axe claro e escuro, alvo de 44 px, sem rolagem horizontal em 390 px, capturas em 1280 e 390 conferem com o protótipo;
  `/login` até 220 KB. `gate:all` e CI verdes.

## Limites aceitos

- **"Conferir" abaixo da meta no curto e longo:** 9 de 12 divisas erradas (75%, meta 80%). Aceito pelo dono em 30/12/2026, com os
  números da seção Medição: 3 divisas em 610 ficam erradas sem aviso.
- **Falas muito curtas e coladas:** um dos cinco diálogos da prova acerta só 9 de 50. Quase tudo sai com "Conferir".
- **"Conferir" em excesso:** de uma em cada cinco a metade das frases certas é marcada. Preferimos marcar a mais a deixar passar.
- **Ajustar uma frase sugerida** pode mover o início da vizinha marcada à mão, e "Desfazer sugestão" não devolve esse tempo.
- **Juntar ou dividir** tira a frase também do "Desfazer sugestão".
- **Áudio baixado de novo a cada sugestão**, até 50 MB, sem usar o cache.

## Medição (C-02 e C-03)

Feita em 30/12/2026, fora do repositório, com `measureLoudness` e `suggestTimings` do app e todas as frases sem tempo.
Fala real do LibriVox (domínio público); nenhum áudio entra no repositório. Acerto: início proposto a até 0,3 s do real, da
2ª frase em diante. A regra foi calibrada só no conjunto de ajuste (curtos, longos, diálogos, frases curtas, ruído e
música), deixando um item de fora. "Visto": item da prova já olhado em rodada anterior; "inédito": olhado só com a regra final.
Histórico: a primeira calibração, só com capítulo lido, caiu para 16% num par de diálogos.

| Classe (prova) | Itens | Acerto antes | Acerto | Erro mediano / máximo | Erradas com "Conferir" | Certas com "Conferir" |
|---|---|---|---|---|---|---|
| Curto, visto | 7 | 95% | **93%** (55 de 59) | 0,09 / 2,7 s | 2 de 4 | 25% |
| Longo (13 a 30 min), visto | 4 | 93% | **99%** (543 de 551) | 0,09 / 3,0 s | 7 de 8 | 33% |
| Diálogo, inédito | 3 | 98% | **99%** (87 de 88) | 0,09 / 0,3 s | 0 de 1 | 34% |
| Diálogo, visto | 2 | 16% | **30%** (19 de 64) | 2,9 / 5,8 s | 42 de 45 | 47% |
| Frases curtas, inédito | 3 | 95% | **95%** (42 de 44) | 0,12 / 1,1 s | 1 de 2 | 19% |
| Outras línguas (fr, es, pt), visto | 3 | 91% | 95% (21 de 22) | 0,10 / 1,3 s | 1 de 1 | 38% |
| Ruído 20 dB, visto | 2 | 96% | 97% (106 de 109) | 0,09 / 1,8 s | 2 de 3 | 31% |
| Ruído 10 dB, visto | 2 | recusa | 93% (101 de 109) | 0,10 / 3,5 s | 7 de 8 | 51% |
| Música 15 dB abaixo, visto | 2 | 15% | 96% (152 de 158) | 0,07 / 2,5 s | 6 de 6 | 45% |

- **Acerto:** metas atingidas no curto e no longo.
- **"Conferir" nas erradas: meta de 80% não atingida no curto e longo**, 9 de 12 (75%): curto 2 de 4, longo 7 de 8. São poucas
  erradas, e não se ajustou olhando a prova. No conjunto todo são 68 de 78 (87%), mas 45 delas vêm de um par de diálogos.
  A primeira calibração marcava 34 de 41 (83%): sobravam 7 erradas sem marca; agora sobram 3.
- **Diálogo:** a regra anterior já fazia 98% nos inéditos, e dois deles são da mesma gravação, muito limpa. A melhora provada na
  prova é a do par ruim, de 16% para 30%, que continua ruim.
- **O que piorou:** curto de 95% para 93%; certas com "Conferir" de 21% para 25% no curto, de 29% para 33% no longo e de 16% para
  31% com ruído de 20 dB.
- **Ajuste:** curto 96%, longo 85%, diálogo 96%, frases curtas 95%; "Conferir" em 34 de 41 erradas e em metade das certas (62% no longo).
- **Casos ruins:** um diálogo de falas curtas acerta 9 de 50 e o outro 10 de 14, quase tudo marcado. Com ruído ou música, o
  longo do ajuste é recusado (e a música curta), e os da prova são preenchidos.
- **Gabarito:** alinhamento forçado MMS_FA. Contra wav2vec2, diferença mediana de 14 ms, p90 de 52 ms, nenhuma de 44 acima de
  0,3 s. Francês, espanhol e português só foram conferidos por Whisper.
- **Limites:** poucos narradores, leitura em voz alta, ruído e música sintéticos. O alarme falso é alto: de uma em cada cinco a
  metade das certas pede conferência. A recusa por ruído depende de dois números (contraste e dúvidas) vistos em poucos áudios.
  Áudio mudo com uma frase só não é recusado: a frase ocupa o áudio inteiro.
- **C-03:** 30 min e 500 frases (sinal sintético, 5 execuções, máquina carregada). Node 24: 0,51 a 0,53 s, maior trecho sem
  devolver o controle de 43 ms. Chromium: 0,50 a 0,56 s, nenhuma tarefa longa (acima de 50 ms).
