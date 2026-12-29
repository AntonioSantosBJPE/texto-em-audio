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
- **Quando não dá:** com pausas de menos para a maior parte das divisas, nada é preenchido e a tela diz para marcar tocando.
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
