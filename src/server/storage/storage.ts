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

export interface StorageAdapter {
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
