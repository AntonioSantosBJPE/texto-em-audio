import {
  READ_URL_TTL_SECONDS,
  readWindowStart,
  type SignUploadInput,
  type StorageAdapter,
  type StoredObject,
} from './storage';

export type MemoryStorage = StorageAdapter & {
  objects: Map<string, StoredObject>;
  // O que o `signUpload` assinou, por chave: o teste "envia" exatamente isso (ou algo diferente) com `upload`.
  signed: Map<string, SignUploadInput>;
  // Simula o PUT do navegador.
  upload(key: string, object: StoredObject): void;
  // Chamado antes de cada `delete`; o teste olha o banco aqui ou lança para simular o storage fora do ar.
  onDelete: ((key: string) => Promise<void> | void) | undefined;
  deleted: string[];
  failing: { head: boolean; sign: boolean };
};

// Storage em memória para os testes de banco (testing.md: mock só nas bordas).
export function createMemoryStorage(now: () => Date = () => new Date()): MemoryStorage {
  const objects = new Map<string, StoredObject>();
  const signed = new Map<string, SignUploadInput>();
  const storage: MemoryStorage = {
    objects,
    signed,
    onDelete: undefined,
    deleted: [],
    failing: { head: false, sign: false },
    upload(key, object) {
      objects.set(key, object);
    },
    async signRead({ key, contentType }) {
      if (storage.failing.sign) throw new Error('storage fora do ar');
      const start = readWindowStart(now());
      return {
        url: `memory://read/${key}?type=${encodeURIComponent(contentType)}&window=${start.getTime()}`,
        expiresAt: new Date(start.getTime() + READ_URL_TTL_SECONDS * 1000),
      };
    },
    async signUpload(input) {
      if (storage.failing.sign) throw new Error('storage fora do ar');
      signed.set(input.key, input);
      const seconds = input.expiresInSeconds ?? 900;
      return {
        url: `memory://${input.key}`,
        headers: { 'Content-Type': input.contentType },
        expiresAt: new Date(Date.now() + seconds * 1000),
      };
    },
    async head(key) {
      if (storage.failing.head) throw new Error('storage fora do ar');
      return objects.get(key) ?? null;
    },
    async delete(key) {
      await storage.onDelete?.(key);
      objects.delete(key);
      storage.deleted.push(key);
    },
    async put(key, body, contentType) {
      objects.set(key, { sizeBytes: body.byteLength, contentType });
    },
  };
  return storage;
}
