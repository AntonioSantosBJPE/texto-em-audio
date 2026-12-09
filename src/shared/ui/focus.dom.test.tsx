import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Select, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';

afterEach(cleanup);

// O happy-dom não calcula estilos: confere a classe de anel; o computed style real vem do Chrome (verificação da 0.6).
const RING = ['focus-visible:outline-2', 'focus-visible:outline-solid', 'focus-visible:outline-ring'];

it('botão, item do toggle-group, input e select têm anel de foco com --ring e nenhum zera o contorno', () => {
  render(
    <div>
      <Button>Salvar</Button>
      <ToggleGroup aria-label="Velocidade">
        <ToggleGroupItem value="1">1x</ToggleGroupItem>
      </ToggleGroup>
      <Input aria-label="Título" />
      <Select defaultValue="a" items={[{ value: 'a', label: 'A' }]}>
        <SelectTrigger aria-label="Idioma">
          <SelectValue />
        </SelectTrigger>
      </Select>
    </div>,
  );
  for (const el of [
    screen.getByRole('button', { name: 'Salvar' }),
    screen.getByRole('button', { name: '1x' }),
    screen.getByRole('textbox'),
    screen.getByRole('combobox', { name: 'Idioma' }),
  ]) {
    const classes = el.className.split(/\s+/);
    for (const c of RING) expect(classes).toContain(c);
    expect(classes).not.toContain('outline-none');
  }
});
