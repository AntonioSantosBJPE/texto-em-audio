import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { savedText } from './editor-fixtures';

vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const { TextEditor } = await import('./text-editor');

let text: TextDocument;
const onVariantChange = vi.fn();

function variant(label: string, original: string): TextDocument['variants'][number] {
  return {
    id: newId(),
    label,
    fullTranslation: '',
    audioFileId: null,
    sentences: [{ id: newId(), original, endsParagraph: false, translation: '', note: '', startMs: null, endMs: null }],
  };
}

function renderEditor(variantId: string | undefined, step: 1 | 2 | 3 = 1) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextEditor
        source={{ kind: 'edit', text }}
        userTags={[]}
        crumb={<span>Textos</span>}
        step={step}
        variantId={variantId}
        onVariantChange={onVariantChange}
      />
    </QueryClientProvider>,
  );
}

const pressed = () =>
  within(screen.getAllByRole('group', { name: /^Variantes?$/ })[0] as HTMLElement)
    .getAllByRole('button')
    .find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent;

beforeEach(() => {
  text = savedText({ variants: [variant('Primeira', 'Texto da primeira'), variant('Segunda', 'Texto da segunda')] });
  onVariantChange.mockReset();
});
afterEach(cleanup);

describe('C-08: o parâmetro `variante` na edição', () => {
  it('abre na variante pedida, nos passos 1, 2 e 3, sem mexer na URL quando ela já diz a verdade', () => {
    const second = text.variants[1]?.id;
    for (const step of [1, 2, 3] as const) {
      renderEditor(second, step);
      expect(pressed()).toMatch(/^Segunda/);
      cleanup();
    }
    expect(onVariantChange).not.toHaveBeenCalled();
  });

  it('trocar de aba escreve o id na URL; a primeira não leva parâmetro', async () => {
    renderEditor(undefined);
    expect(pressed()).toBe('Primeira');
    await userEvent.click(screen.getByRole('button', { name: 'Segunda' }));
    expect(onVariantChange).toHaveBeenLastCalledWith(text.variants[1]?.id);
    await userEvent.click(screen.getByRole('button', { name: 'Primeira' }));
    expect(onVariantChange).toHaveBeenLastCalledWith(undefined);
    expect(onVariantChange).toHaveBeenCalledTimes(2);
  });

  it('id que não existe abre a primeira e a URL é corrigida uma vez; a primeira por extenso também', () => {
    renderEditor(newId());
    expect(pressed()).toBe('Primeira');
    expect(onVariantChange).toHaveBeenCalledTimes(1);
    expect(onVariantChange).toHaveBeenCalledWith(undefined);
    cleanup();
    onVariantChange.mockReset();
    renderEditor(text.variants[0]?.id);
    expect(onVariantChange).toHaveBeenCalledWith(undefined);
  });
});
