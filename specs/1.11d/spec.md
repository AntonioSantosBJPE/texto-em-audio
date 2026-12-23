# 1.11d: desempenho na entrega de features

Porte: médio · Toca: `arquitetura.md` §7 (só com o ok do dono), `.claude/skills/deliver`, `.claude/agents`, e2e e CI

Situação: em 23/12/2026 o dono aprovou P1, P2, P3, P4 e P6, com a mudança na `arquitetura.md` §7. A P5 fica para depois. A P7 entra só em
observação: o tempo é registrado, e o dono decide as metas com os dados.

## Objetivo

Entregar no mesmo nível de qualidade em bem menos tempo, com meta por porte e aviso quando estourar.

## Diagnóstico

Fonte: registros de 174 agentes desde 09/12 (2.085 min somados), horários dos commits e tempos do CI.

| Para onde vai o tempo dos agentes | Todas as entregas | 1.11b e 1.11c (203 min) |
|---|---|---|
| Modelo lendo, pensando e escrevendo | 43% | 31% |
| E2E | 30% | 44% |
| Comandos de shell | 10% | 11% |
| Gate | 6% | 7% |
| Vitest avulso | 5% | 3% |
| Esperas (`sleep`) | 6% | o resto |

1. **O e2e roda em fila.** Um worker, numa máquina de 16 núcleos, porque banco, bucket e build têm nome fixo.
2. **Os mesmos e2e rodam várias vezes:** no implementador, no verificador, na segunda verificação e no CI. O verificador passa
   44% do tempo neles.
3. **Retrabalho:** 23% do tempo dos implementadores (348 de 1.524 min) é correção depois da verificação. Na 1.11b, verificação,
   correção e segunda verificação levaram 93 min de cerca de 175.
4. **Lotes em sequência:** nenhum lote de implementação roda junto de outro, mesmo em áreas separadas.
5. **CI de 7,4 min:** as durações que dividem os grupos cobrem 29 dos 73 arquivos; os grupos levam de 285 a 370 s.
6. **O gate não é o problema:** cerca de 25 s por commit.

## Experimento

Quatro filas de e2e, cada uma com banco, bucket e porta próprios e um build só; 15 arquivos, 112 testes, `nice -n 19`.

| | Tempo | Resultado |
|---|---|---|
| Em fila (rodada do lote 1 da 1.11c) | 211 s | 111 passaram, 1 falhou (teste novo, corrigido depois) |
| Quatro filas | 75 s, mais 4 s de build | 112 passaram |

CPU média de 49%, pico de 73%. Uma rodada só: a estabilidade ainda precisa ser provada. O protótipo foi desfeito.

## Propostas

- **P1. E2E em quatro filas na máquina.** Um comando divide os arquivos pedidos. Ganho nas rodadas longas: até uns 45 dos 203 min.
- **P2. Cada e2e roda uma vez por etapa.** Durante a tarefa, só o arquivo do teste novo; as áreas, uma vez no fim do lote. PR em
  rascunho desde o primeiro lote, com o CI rodando a suíte inteira enquanto o trabalho segue. O verificador não repete o que
  já passou no mesmo commit: faz o percurso e as mutações.
- **P3. Verificação proporcional ao risco.** Completa para sessão, dados do usuário (digitado, progresso) e
  corrida; só conformance e CI para visual e limpeza. Até 5 mutações. Correção reverificada só no diff dela.
- **P4. Design só quando há decisão a tomar** (estado, concorrência, contrato novo), com até 150 linhas. Quem escreve o design
  implementa o primeiro lote, sem reler tudo.
- **P5. Dois lotes ao mesmo tempo** quando as áreas não se cruzam, cada um na própria pasta de trabalho. Depende da P1.
  É a de maior risco (conflito, mais CPU): entra por último e só se as outras não bastarem.
- **P6. CI mais curto.** Regravar as durações: grupos de cerca de 305 s. Com seis grupos, cerca de 205 s, ou uns 5 min no total.
- **P7. Meta de tempo**, do início ao PR verde: pequeno 20 min, médio 75 min, grande 2 h por fase. Agente com 25 min devolve o que tem.
  Em 1,5 vez a referência, o orquestrador avisa o dono com a causa e as opções, e segue. **Em observação.**

Referência para a P7 (início da T00 ou do mapeamento ao merge): 1.9 em 1h14, 1.11 em 1h45, 1.10 em 2h06, 1.11b em 2h55 sem a pausa.

## O que não muda

Gate verde em todo commit, CI verde e "sim" do dono para o merge, tela aprovada no protótipo, modelos de cada papel, gitleaks.

## Critérios

- **C-01** Quatro filas verdes em três rodadas seguidas da mesma lista, sem falha nova. Prova: logs e tempo.
- **C-02** CI do PR em até 5,5 min com seis grupos. Prova: rodada do PR.
- **C-03** Skill, papéis, regras de teste e `arquitetura.md` §7 dizem o mesmo fluxo. Prova: diff.
- **C-04** O restante da 1.11c sai no fluxo novo, com o tempo por etapa comparado a este diagnóstico. Prova: tabela no fechamento.
