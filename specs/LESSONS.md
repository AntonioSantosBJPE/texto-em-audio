# Lições

Lição que se repete em duas entregas vira regra (`.claude/rules/`) ou script (gate), com o ok do
dono e a prova de que pega o caso (arquitetura §1 e §7). Mais recente primeiro.

## Formato

### AAAA-MM-DD · <entrega> · <título curto>

- **Aconteceu:** <fato, sem culpa>
- **Mudar:** <o que fazer diferente; se repetir, regra ou script>

## Lições

### 2026-12-09 · 1.1 · E2E de "não perde a mudança" passava sem o código

- **Aconteceu:** sem o envio ao sair da tela, o timer da fila gravava depois e o teste continuava verde.
- **Mudar:** teste de corrida atrasa a rede de propósito (`page.route`) e afirma a ordem; confirmar por mutação.

### 2026-12-09 · 1.1 · Defeitos que só o uso no navegador mostrou

- **Aconteceu:** salvamento travado com duas abas e tema "Sistema" parado passaram pelo gate e pelo e2e.
- **Mudar:** em tela que salva sozinha, a spec traz um critério para duas abas com a tela desatualizada.
