import { readdirSync } from 'node:fs';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LanguageSelect } from '@/shared/components/language-select';
import { ProgressBar } from '@/shared/components/progress-bar';
import { TimezoneSelect } from '@/shared/components/timezone-select';
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from '@/shared/ui/alert-dialog';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/shared/ui/card';
import { Checkbox } from '@/shared/ui/checkbox';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/shared/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Input } from '@/shared/ui/input';
import { Kbd, KbdGroup } from '@/shared/ui/kbd';
import { Label } from '@/shared/ui/label';
import { Separator } from '@/shared/ui/separator';
import { Switch } from '@/shared/ui/switch';
import { Textarea } from '@/shared/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/ui/tooltip';

// Regra de .claude/rules/frontend.md: a CSP é `style-src 'self'`, então atributo `style` no HTML do servidor é barrado.
// O DOM de teste não aplica CSP (lições da 1.6 e da 1.10): por isso o HTML do servidor é conferido aqui, direto.
const INLINE_STYLE = / style=/;

// Todo arquivo de componente de `src/shared/ui` tem uma linha aqui: componente novo não escapa. Cada linha renderiza as
// partes que o servidor escreve (Root, Trigger, valor); Content/Popup só existem aberto, e aberto só no navegador.
const RENDERED: Record<string, ReactElement> = {
  'alert-dialog.tsx': (
    <AlertDialog>
      <AlertDialogContent>
        <AlertDialogTitle>Apagar</AlertDialogTitle>
      </AlertDialogContent>
    </AlertDialog>
  ),
  'badge.tsx': <Badge variant="desvendar">Desvendar</Badge>,
  'button.tsx': <Button>Salvar</Button>,
  'card.tsx': (
    <Card>
      <CardHeader>
        <CardTitle>Título</CardTitle>
        <CardDescription>Descrição</CardDescription>
      </CardHeader>
      <CardContent>Conteúdo</CardContent>
      <CardFooter>Rodapé</CardFooter>
    </Card>
  ),
  'dialog.tsx': (
    <Dialog>
      <DialogTrigger render={<button type="button" />}>Abrir</DialogTrigger>
      <DialogContent>
        <DialogTitle>Título</DialogTitle>
      </DialogContent>
    </Dialog>
  ),
  'dropdown-menu.tsx': (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" />}>Menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Item</DropdownMenuItem>
        <DropdownMenuCheckboxItem checked>Marcado</DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  'input.tsx': <Input defaultValue="texto" />,
  'kbd.tsx': (
    <KbdGroup>
      <Kbd>Espaço</Kbd>
    </KbdGroup>
  ),
  'label.tsx': <Label htmlFor="campo">Campo</Label>,
  'separator.tsx': <Separator />,
  'switch.tsx': <Switch aria-label="Escuta" checked onCheckedChange={() => undefined} />,
  'textarea.tsx': <Textarea defaultValue="texto" />,
  'toggle-group.tsx': (
    <ToggleGroup defaultValue={['1']} aria-label="Velocidade">
      <ToggleGroupItem value="1">1x</ToggleGroupItem>
      <ToggleGroupItem value="1.5">1,5x</ToggleGroupItem>
    </ToggleGroup>
  ),
  'tooltip.tsx': (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={<button type="button" />}>Textos</TooltipTrigger>
        <TooltipContent>Lista de textos</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
  // O Checkbox escreve `style` no Root sozinho. Só é usado dentro do Dialog de variante, que fechado não vai ao HTML
  // do servidor (`CLOSED_ONLY` confere que sai vazio). Numa tela que o mostre já no servidor, use a caixa nativa.
  'checkbox.tsx': (
    <Dialog>
      <DialogContent>
        <DialogTitle>Variante</DialogTitle>
        <Checkbox defaultChecked />
      </DialogContent>
    </Dialog>
  ),
};

// O Select do Base UI escreve `style` inline no HTML do servidor. Por isso as telas nunca o montam no servidor:
// `LanguageSelect` e `TimezoneSelect` mostram `SelectFallback` até hidratar. O Select cru não entra em `RENDERED`;
// o que vale conferir é o uso real, logo abaixo.
const SELF_GUARDED: Record<string, ReactElement[]> = {
  'select.tsx': [
    <LanguageSelect key="idioma" label="Idioma do texto" value="en" blocked="pt-BR" onChange={() => undefined} />,
    <TimezoneSelect key="fuso" label="Fuso horário" value="America/Recife" onChange={() => undefined} />,
  ],
};

// Sem gatilho no HTML, o servidor não escreve nada: a linha existe para o dia em que isso mudar.
const CLOSED_ONLY = new Set(['alert-dialog.tsx', 'checkbox.tsx']);

const COMPONENT_FILES = readdirSync('src/shared/ui').filter(
  (name) => name.endsWith('.tsx') && !name.includes('.test.'),
);

it('todo componente de shared/ui está na tabela do teste', () => {
  const known = [...Object.keys(RENDERED), ...Object.keys(SELF_GUARDED)].sort();
  expect(COMPONENT_FILES.sort()).toEqual(known);
});

it.each(Object.entries(RENDERED))('%s não escreve style inline no HTML do servidor', (file, element) => {
  const html = renderToString(element);
  if (CLOSED_ONLY.has(file)) expect(html).toBe('');
  else expect(html.length).toBeGreaterThan(0);
  expect(html).not.toMatch(INLINE_STYLE);
});

it.each(Object.entries(SELF_GUARDED))(
  '%s: o uso real não escreve style inline no HTML do servidor',
  (_file, elements) => {
    for (const element of elements) {
      const html = renderToString(element);
      expect(html).toContain('<button');
      expect(html).not.toMatch(INLINE_STYLE);
    }
  },
);

it('o detector enxerga um style inline', () => {
  expect(renderToString(<div style={{ width: 4 }} />)).toMatch(INLINE_STYLE);
});

it('ProgressBar (shared/components) leva o valor no <progress>, sem style inline no HTML do servidor', () => {
  const html = renderToString(<ProgressBar aria-label="Envio" value={14} max={20} />);
  expect(html).toContain('<progress');
  expect(html).toContain('value="14"');
  expect(html).toContain('max="20"');
  expect(html).not.toMatch(INLINE_STYLE);
});
