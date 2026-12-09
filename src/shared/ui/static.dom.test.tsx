import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { Badge } from '@/shared/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';
import { Input } from '@/shared/ui/input';
import { Kbd } from '@/shared/ui/kbd';
import { Label } from '@/shared/ui/label';
import { Separator } from '@/shared/ui/separator';

afterEach(cleanup);

it('badge: tag e fase com texto, sem violações', async () => {
  const { container } = render(
    <div>
      <Badge>viagem</Badge>
      <Badge variant="desvendar">Desvendar</Badge>
    </div>,
  );
  expect(screen.getByText('viagem')).toBeTruthy();
  expect(screen.getByText('Desvendar')).toBeTruthy();
  expect(await axeViolations(container)).toEqual([]);
});

it('card: título, descrição e conteúdo, sem violações', async () => {
  const { container } = render(
    <Card>
      <CardHeader>
        <CardTitle>Meta de hoje</CardTitle>
        <CardDescription>12 de 20 minutos</CardDescription>
      </CardHeader>
      <CardContent>conteúdo</CardContent>
    </Card>,
  );
  expect(screen.getByRole('heading', { name: 'Meta de hoje' })).toBeTruthy();
  expect(screen.getByText('12 de 20 minutos')).toBeTruthy();
  expect(await axeViolations(container)).toEqual([]);
});

it('input com label: o rótulo nomeia o campo, aceita digitação e passa no axe', async () => {
  const user = userEvent.setup();
  const { container } = render(
    <div>
      <Label htmlFor="titulo">Título</Label>
      <Input id="titulo" />
    </div>,
  );
  const input = screen.getByLabelText('Título') as HTMLInputElement;
  await user.type(input, 'Olá');
  expect(input.value).toBe('Olá');
  expect(await axeViolations(container)).toEqual([]);
});

it('kbd e separator renderizam e passam no axe', async () => {
  const { container } = render(
    <div>
      <p>
        Pausar com <Kbd>Espaço</Kbd>
      </p>
      <Separator />
    </div>,
  );
  expect(screen.getByText('Espaço').tagName).toBe('KBD');
  expect(screen.getByRole('separator')).toBeTruthy();
  expect(await axeViolations(container)).toEqual([]);
});

it('o axe acusa input sem label', async () => {
  const { container } = render(<Input />);
  expect((await axeViolations(container)).some((v) => v.startsWith('label'))).toBe(true);
});
