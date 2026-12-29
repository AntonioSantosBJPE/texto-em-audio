---
paths:
  - "src/server/**"
  - "**/*.server.ts"
---

# Servidor

O porquê está em `arquitetura.md` §2, §5 e §6.

- Toda `createServerFn` usa o middleware `authed` (injeta o `userId`) e valida a entrada com Zod.
  Exceção só em lista com o motivo (§6). Na 0.5 um script do gate passa a exigir os dois.
- Toda consulta filtra pelo `userId` da sessão (§2, §6). Nunca confie em `userId` vindo do cliente.
- Eventos (`study_session`, `listen`, `phase_change`) só se acrescentam. O cliente gera o ID (UUID v7)
  e o servidor grava com `ON CONFLICT DO NOTHING`. Rejeite horário mais de 5 min no futuro e guarde
  `received_at`. Exceções (§5): `active_seconds` e `ended_at` da sessão aberta, que só sobem;
  `card_review.undone_at`, marcado uma vez e sem volta.
- Progresso (escutas, tempo, ofensiva) é calculado dos eventos. Exceção: `text.phase`, na mesma transação
  do `phase_change` (§2).
- Dados: IDs UUID v7 gerados no app, datas `timestamptz`, tempos de áudio em ms inteiros, nomes em inglês
  e `snake_case` no banco (§2). Migrações só acrescentam (§8).
- Só `*.server.ts` importa `server/`. Storage só pelo `StorageAdapter`, bucket privado, URL assinada
  depois de conferir o dono (§3, §6).
- Variáveis de ambiente validadas com Zod na subida (§6). Logs em JSON, nunca com senha, token ou URL assinada (§8).
