import { describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { applyWordOpInput, queuedWordOpSchema, textWordsInput } from './schemas';

const base = { id: newId(), at: '2026-12-24T10:00:00.000Z', source: 'triage', language: 'en' };
const group = { ...base, kind: 'group', term: 'went', baseTerm: 'go' };

describe('schemas de palavras', () => {
  it('baseStatus fica no aparelho: a fila aceita, o servidor não', () => {
    expect(queuedWordOpSchema.safeParse({ ...group, baseStatus: 'known' }).success).toBe(true);
    expect(applyWordOpInput.safeParse({ ...group, userId: newId(), baseStatus: 'known' }).success).toBe(false);
    expect(applyWordOpInput.safeParse({ ...group, userId: newId() }).success).toBe(true);
  });

  it('o servidor exige a conta', () => {
    expect(applyWordOpInput.safeParse(group).success).toBe(false);
  });

  it.each([
    { ...base, kind: 'meaning', term: 'go', value: 'a'.repeat(201) },
    { ...base, kind: 'note', term: 'go', value: 'a'.repeat(2001) },
    { ...base, kind: 'status', terms: [], status: 'known' },
    { ...base, kind: 'status', terms: ['go'], status: 'done' },
    { ...base, kind: 'ungroup', term: '' },
    { ...base, id: crypto.randomUUID(), kind: 'ungroup', term: 'go' },
  ])('recusa %#', (op) => {
    expect(queuedWordOpSchema.safeParse(op).success).toBe(false);
  });

  it('aceita os tetos exatos', () => {
    expect(queuedWordOpSchema.safeParse({ ...base, kind: 'meaning', term: 'go', value: 'a'.repeat(200) }).success).toBe(
      true,
    );
    expect(queuedWordOpSchema.safeParse({ ...base, kind: 'note', term: 'go', value: 'a'.repeat(2000) }).success).toBe(
      true,
    );
  });

  it('id de texto estragado vira vazio, sem erro', () => {
    expect(textWordsInput.parse({ textId: 7 })).toEqual({ textId: '' });
  });

  it('termo com mais de 64: o servidor recusa com mensagem; a fila ainda o lê, para avisar', () => {
    const long = { ...group, baseTerm: 'a'.repeat(65) };
    const refused = applyWordOpInput.safeParse({ ...long, userId: newId() });
    expect(JSON.stringify(refused.error?.issues)).toContain('A palavra tem no máximo 64 caracteres.');
    expect(applyWordOpInput.safeParse({ ...group, baseTerm: 'a'.repeat(64), userId: newId() }).success).toBe(true);
    expect(queuedWordOpSchema.safeParse(long).success).toBe(true);
  });
});
