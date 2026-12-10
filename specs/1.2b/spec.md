# 1.2b: Lista de Textos

Porte: médio · Cumpre: arquitetura.md §2 (`archived_at`, busca), §4 (URL, Dados do servidor), §6 (Server functions) ·
Protótipos: `design/telas/textos-login-ajustes.html` (Textos) e `design/telas/cadastro.html` ("Apagado em outra aba")

## Objetivo

Achar um texto por busca, fase ou tag, ordenar a lista, ver o que está incompleto, arquivar e apagar.

## Fora

- "Falta áudio" (1.3), "falta marcação" (1.5), escutas, "Estudados recentemente" e bloqueio de apagar (1.7), detalhe do
  texto (1.6).
- Depois do MVP: atalho "/" e os itens da lista no `backlog.md`.

## Decisões

### Busca

- Roda no servidor, só em textos não arquivados do usuário, e devolve os IDs. Fase, tags e ordem filtram no navegador.
- Acha um trecho contínuo no título ou dentro de uma frase, em todas as variantes. Ignora acento, maiúscula, tipo de
  apóstrofo e espaço sobrando.
- `#12` e `#012` acham só o texto 12. `12` acha o texto 12 e também título e frase com "12". `%` e `_` são texto
  comum. Máximo de 100 caracteres.
- Título e frase têm uma coluna normalizada, gerada pelo Postgres, com índice de trigramas (`pg_trgm`). O termo passa
  pela mesma normalização.
- A consulta sai 300 ms depois da última tecla, junto com a mudança da URL. Enquanto ela roda, o resultado anterior
  fica esmaecido. Filtrar não recarrega a lista.

### URL

- `/textos?busca=&fase=&tags=&ordem=`, sem os valores padrão. Valor inválido é ignorado. Nenhum filtro cria histórico.
- Exemplo: `/textos?busca=rain&fase=praticando&tags=casa,rotina&ordem=titulo`.
- O Voltar do navegador traz os filtros de volta. O menu e "‹ Textos" abrem a lista limpa.

### Filtros e ordem

- Uma fase por vez e várias tags somadas (E). Os números das fases contam todos os não arquivados.
- O menu só mostra tags de textos não arquivados. Só as tags selecionadas aparecem ao lado do "+ tag".
- Recentes (padrão): cadastro mais novo primeiro. Número: crescente. Título: A a Z, sem diferenciar acento; empate pelo
  número.

### Incompleto

- "Faltam frases" quando alguma variante não tem frase. O cartão incompleto não mostra "sem frases".

### Arquivar e apagar

- `/textos/arquivados` lista os arquivados, do cadastro mais novo para o mais antigo, sem busca nem filtros. O menu tem
  Editar, Desarquivar e Apagar.
- Arquivar não muda a `revision`: salvar em outra aba funciona, e o texto continua arquivado.
- Apagar remove o texto, as variantes, as frases e as tags que ficaram sem texto. Até a 1.7, nada impede apagar.
- O cartão só sai depois da resposta do servidor. Os avisos ficam no rodapé da tela: sucesso some em 3 s, falha fica
  com "Tentar de novo". Falha ao apagar aparece no próprio diálogo, que continua aberto.
- Repetir arquivar, desarquivar ou apagar dá o mesmo resultado, sem erro. Arquivar ou desarquivar um texto que já foi
  apagado mostra "Este texto já foi apagado." e atualiza a lista.
- Salvar um texto apagado em outra aba mostra o aviso do protótipo, mantém o conteúdo e desliga o Salvar.

## Critérios

### Regras e servidor

- **C-01** Incompleto, fase, tags somadas, as três ordens e a leitura da URL, inclusive com valor inválido (unitário).
- **C-02** A busca acha por título, frase do meio do texto e segunda variante, com e sem acento, maiúscula e apóstrofo
  curvo. `12`, `#012`, `%` e `_` seguem a regra (banco).
- **C-03** Arquivado não aparece na busca. Frase corrigida é achada pelo texto novo e não pelo antigo. Texto anterior à
  migração também é achado (banco).
- **C-04** Os dois índices existem, e o plano da consulta consegue usá-los (banco). Tempo com 40 mil frases medido uma
  vez e registrado.
- **C-05** Arquivar e desarquivar não mudam a `revision`, e repetir não dá erro. Salvar um arquivado o mantém arquivado
  (banco).
- **C-06** Apagar remove tudo o que é do texto e a tag sem uso, e mantém a tag usada em outro. Apagar junto com um
  salvamento simultâneo não deixa sobra (banco).
- **C-07** Um usuário não busca, arquiva nem apaga texto de outro. Sem sessão, toda função responde 401 (banco).

### Tela

- **C-08** Digitar rápido gera uma consulta. Resposta atrasada de um termo antigo não aparece. Falha mostra "Tentar de
  novo" e mantém os filtros (DOM e e2e com rede atrasada).
- **C-09** Recarregar e voltar de um texto mantêm busca e filtros, com campo e lista iguais. Voltar e avançar rápido não
  mostra resultado trocado. O menu "Textos" limpa tudo (e2e).
- **C-10** Filtrar não busca a lista de novo, e os números das fases não mudam (DOM).
- **C-11** Menu "⋯", tags e ordenação funcionam por mouse e teclado. Abrir o menu não abre o texto. Depois de arquivar ou
  apagar, o foco vai para o próximo cartão ou, se não houver, para o título da tela (DOM).
- **C-12** Arquivar, desarquivar e apagar com sucesso, falha e texto já apagado. Clique duplo gera um envio. "Cancelar"
  recebe o foco ao abrir a confirmação (DOM).
- **C-13** Nenhum resultado, todos arquivados, nenhum arquivado e primeiro uso (DOM).
- **C-14** Duas abas: apagar numa e salvar na outra; arquivar numa e salvar na outra (e2e).

### Fechamento

- **C-15** Axe sem violações na lista, nos arquivados, nos menus e no diálogo, claro e escuro. Sem rolagem horizontal em
  390 px, e área de toque de 44 px no celular.
- **C-16** Capturas em 1280 e 390 px, claro e escuro, conferem com o protótipo.
- **C-17** `pnpm gate:all` e `pnpm e2e` verdes, com o gate dentro de 60 s.

## Limites aceitos

- O número do último texto apagado é reaproveitado.
- Termo de 1 ou 2 letras não usa o índice.
- Trecho que começa numa frase e termina na seguinte não é achado.
- Apagar vale mesmo se o texto foi alterado em outra aba depois de a lista abrir.
- No celular, o campo de busca mostra o texto longo do desktop, que cabe em 390 px.
- A URL guarda termo que parece número entre aspas (`?busca=%2212%22`), para voltar igual ao recarregar. Num link escrito
  à mão sem aspas, `1e3` vira `1000`.
- Texto novo cuja resposta do primeiro Salvar se perdeu e que foi apagado em outra aba: salvar de novo cria o texto outra
  vez, porque a tela não sabe que ele chegou a existir.
- Dois saltos no histórico antes de a página terminar de carregar geram um aviso de hidratação no console; o React refaz
  a tela no navegador. Só aconteceu em teste automático.
- `dropdown-menu` de `shared/ui` foi escrito sobre o Base UI, como os outros da 1.2.
