// O `localStorage`, ou `null` sem ele (servidor, cookies bloqueados: pode lançar só de ser lido). Ler e gravar também
// podem lançar; isso é de quem usa.
export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
