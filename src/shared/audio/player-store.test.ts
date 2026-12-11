import { describe, expect, it } from 'vitest';
import { browserStorage, createPlayerStore, PLAYER_STORAGE_KEY } from './player-store';
import { FakeStorage, variantId } from './player-test-kit';

const USER = 'usuario-1';
const saved = { userId: USER, variantIds: [variantId(1), variantId(2)], index: 1, positionMs: 12_345 };

function setup() {
  const storage = new FakeStorage();
  return { storage, store: createPlayerStore(storage) };
}
const raw = (storage: FakeStorage) => storage.data.get(PLAYER_STORAGE_KEY);

describe('C-08: o que o aparelho guarda', () => {
  it('guarda e recupera usuário, variantes, posição na fila e segundo atual', () => {
    const { store, storage } = setup();
    store.save(saved);
    expect(JSON.parse(raw(storage) ?? '')).toEqual(saved);
    expect(store.load(USER)).toEqual(saved);
  });

  it('arredonda a posição para ms inteiros', () => {
    const { store } = setup();
    store.save({ ...saved, positionMs: 1234.56 });
    expect(store.load(USER)?.positionMs).toBe(1235);
  });

  it('sem nada guardado, devolve nada', () => {
    expect(setup().store.load(USER)).toBeNull();
  });

  it('dado de outro usuário é ignorado e apagado', () => {
    const { store, storage } = setup();
    store.save({ ...saved, userId: 'outro' });
    expect(store.load(USER)).toBeNull();
    expect(raw(storage)).toBeUndefined();
  });

  const bad: [string, unknown][] = [
    ['não é JSON', '{quebrado'],
    ['não é objeto', '[1,2]'],
    ['campo a mais', { ...saved, url: 'https://x' }],
    ['campo faltando', { userId: USER, variantIds: saved.variantIds, index: 0 }],
    ['id que não é UUID', { ...saved, variantIds: ['a', 'b'] }],
    ['fila vazia', { ...saved, variantIds: [], index: 0 }],
    ['fila de 501', { ...saved, variantIds: Array.from({ length: 501 }, (_, n) => variantId(n)), index: 0 }],
    ['posição na fila fora da lista', { ...saved, index: 2 }],
    ['posição na fila negativa', { ...saved, index: -1 }],
    ['posição na fila fracionária', { ...saved, index: 0.5 }],
    ['segundo negativo', { ...saved, positionMs: -1 }],
    ['segundo que não é número', { ...saved, positionMs: '12' }],
    ['segundo absurdo', { ...saved, positionMs: 1e12 }],
    ['usuário vazio', { ...saved, userId: '' }],
  ];
  it.each(bad)('dado inválido é ignorado e apagado: %s', (_name, value) => {
    const { store, storage } = setup();
    storage.data.set(PLAYER_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
    expect(store.load(USER)).toBeNull();
    expect(raw(storage)).toBeUndefined();
  });

  it('armazenamento bloqueado não lança em nenhuma operação', () => {
    const { store, storage } = setup();
    storage.blocked = true;
    expect(() => store.save(saved)).not.toThrow();
    expect(store.load(USER)).toBeNull();
    expect(() => store.clear()).not.toThrow();
  });

  it('sem armazenamento (nulo), tudo vira nada', () => {
    const store = createPlayerStore(null);
    store.save(saved);
    expect(store.load(USER)).toBeNull();
    expect(() => store.clear()).not.toThrow();
  });

  it('apagar tira o que foi guardado', () => {
    const { store, storage } = setup();
    store.save(saved);
    store.clear();
    expect(raw(storage)).toBeUndefined();
  });

  it('sem localStorage no ambiente, o navegador não tem onde guardar', () => {
    expect(browserStorage()).toBeNull();
  });
});
