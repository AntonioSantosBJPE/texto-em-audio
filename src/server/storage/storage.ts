// Única porta para o storage (arquitetura §3): o resto do servidor não conhece o SDK nem o Garage.
export type StoredObject = { sizeBytes: number; contentType: string };

export type SignedUpload = {
  url: string;
  // Cabeçalhos que o navegador precisa mandar no PUT, exatamente com estes valores.
  headers: Record<string, string>;
  expiresAt: Date;
};

export type SignUploadInput = {
  key: string;
  contentType: string;
  sizeBytes: number;
  // Só os testes encurtam; o app usa o padrão (15 min).
  expiresInSeconds?: number;
};

export type SignReadInput = {
  key: string;
  // Tipo e cache vão assinados na URL (`response-content-type`, `response-cache-control`).
  contentType: string;
};

export type SignedRead = { url: string; expiresAt: Date };

export interface StorageAdapter {
  // URL de leitura (GET) assinada com o horário arredondado para a janela de `READ_WINDOW_SECONDS`: mesma URL dentro da
  // janela (o navegador reaproveita o cache) e sempre mais de `READ_WINDOW_SECONDS` de validade (arquitetura §3).
  signRead(input: SignReadInput): Promise<SignedRead>;
  // URL de envio com tamanho e tipo assinados: o storage recusa um PUT que mude qualquer um dos dois.
  signUpload(input: SignUploadInput): Promise<SignedUpload>;
  // null quando o arquivo não existe.
  head(key: string): Promise<StoredObject | null>;
  // Apagar o que não existe não é erro.
  delete(key: string): Promise<void>;
  // Só o seed usa: o navegador sempre envia pela URL assinada.
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
}

export const UPLOAD_URL_TTL_SECONDS = 15 * 60;

export const READ_WINDOW_SECONDS = 6 * 60 * 60;
export const READ_URL_TTL_SECONDS = 12 * 60 * 60;
// Mesmo valor do cache que a URL assina: o navegador guarda o áudio só para este usuário, pela janela da URL.
export const READ_CACHE_CONTROL = `private, max-age=${READ_WINDOW_SECONDS}`;

// Começo da janela de 6 h (em UTC) que contém `now`; é o horário em que a URL é assinada.
export function readWindowStart(now: Date): Date {
  const windowMs = READ_WINDOW_SECONDS * 1000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}
