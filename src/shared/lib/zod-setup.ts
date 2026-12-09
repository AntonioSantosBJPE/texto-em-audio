import { z } from 'zod';

// O Zod testa `new Function` ao montar o primeiro schema; com o CSP sem `unsafe-eval` o navegador reporta essa
// sondagem como violação, mesmo com o erro capturado. Sem JIT não há sondagem (e os schemas daqui são pequenos).
// Precisa rodar antes de qualquer schema do cliente: é o primeiro import do `router.tsx`.
z.config({ jitless: true });
