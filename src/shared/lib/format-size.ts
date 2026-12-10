const MB = 1024 * 1024;

// "1,2 MB" para o cartão do áudio; abaixo de 1 MB, em KB.
export function formatSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / MB).toFixed(1).replace('.', ',')} MB`;
}

// Inteiro, para dizer o tamanho de um arquivo grande demais ("72 MB"): sempre acima do limite, nunca igual a ele.
export function formatWholeMb(bytes: number): string {
  return `${Math.ceil(bytes / MB)} MB`;
}
