// O padrão do Query (três tentativas), menos para a sessão recusada: tentar de novo não muda o 401, e cada tentativa
// conferiria a sessão e voltaria a perguntar "Sair sem salvar?" a quem acabou de escolher ficar.
export const retryQuery = (failures: number, error: unknown) =>
  !(error instanceof Response && error.status === 401) && failures < 3;
