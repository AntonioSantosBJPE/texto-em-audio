# 2.1f · Foco do "Tentar de novo" e folga de tamanho

Porte pequeno: sem tarefas; aqui ficam o comportamento e os limites.

## Foco

- Só age quando o foco estava no botão; quem saiu dele (outro foco, toque, voltar do navegador) não é puxado.
- Falhando outra vez, o foco fica no botão; dando certo, vai para a região da tela. Um acionamento por vez.
- Falha ao tocar é a exceção: o foco vai para o botão de tocar (no Detalhe, para a frase) e ali fica se falhar outra vez.
  Na tela Tocando do Ouvir e no mini-player, onde os dois botões dividem o lugar, ele volta a "Tentar de novo".

## Limites aceitos

- **Sessão vencida durante a tentativa:** o app vai ao login e o foco fica na região da tela.
- **Aviso trocado durante a tentativa:** se a falha de outra ação ocupar a mesma região de aviso, o foco sai do botão
  e, no fim da tentativa, vai para o botão do aviso novo, que repete a outra ação.
