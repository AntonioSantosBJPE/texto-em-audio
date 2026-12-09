import { createFileRoute, notFound } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';
import { Input } from '@/shared/ui/input';
import { Kbd } from '@/shared/ui/kbd';
import { Label } from '@/shared/ui/label';
import { Separator } from '@/shared/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/ui/tooltip';

// Só em desenvolvimento: em build de produção a rota responde 404.
export const Route = createFileRoute('/_dev/ui')({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: DevUi,
});

function Samples({ id }: { id: string }) {
  return (
    <div className="grid gap-6">
      <section className="flex flex-wrap items-center gap-2.5" aria-label="Botões">
        <Button>Ação principal</Button>
        <Button variant="outline">Contorno</Button>
        <Button variant="ghost">Fantasma</Button>
        <Button variant="destructive">Perigo</Button>
        <Button size="sm">Pequeno</Button>
        <Button size="icon" variant="outline" aria-label="Buscar">
          <Search />
        </Button>
        <Button disabled>Desativado</Button>
      </section>
      <section className="flex flex-wrap items-center gap-2.5" aria-label="Etiquetas">
        <Badge>viagem</Badge>
        <Badge variant="novo">Novo</Badge>
        <Badge variant="desvendar">Desvendar</Badge>
        <Badge variant="praticar">Praticar</Badge>
        <Badge variant="dominar">Dominar</Badge>
        <Badge variant="concluido">Concluído</Badge>
      </section>
      <section className="flex flex-wrap items-center gap-2.5" aria-label="Controle segmentado e teclas">
        <ToggleGroup defaultValue={['1']} aria-label={`Velocidade ${id}`}>
          <ToggleGroupItem value="0.75">0,75x</ToggleGroupItem>
          <ToggleGroupItem value="1">1x</ToggleGroupItem>
          <ToggleGroupItem value="1.5">1,5x</ToggleGroupItem>
        </ToggleGroup>
        <span className="t-cap">
          Pausar com <Kbd>Espaço</Kbd>
        </span>
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" size="sm" />}>Passe o mouse</TooltipTrigger>
          <TooltipContent>Dica de ferramenta</TooltipContent>
        </Tooltip>
      </section>
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor={`campo-${id}`}>Título do texto</Label>
        <Input id={`campo-${id}`} placeholder="Ex.: Pedindo um café" />
      </div>
      <Separator />
      <Card>
        <CardHeader>
          <CardTitle>Meta de hoje</CardTitle>
          <CardDescription>12 de 20 minutos</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="t-read">Texto de estudo em Literata, com vinte pixels e entrelinha de 1,8.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function DevUi() {
  return (
    <TooltipProvider>
      <main className="grid gap-4 p-4 md:grid-cols-2">
        <div className="rounded-2xl bg-background p-5 text-foreground">
          <h1 className="t-title mb-4">Claro</h1>
          <Samples id="claro" />
        </div>
        <div className="dark rounded-2xl bg-background p-5 text-foreground">
          <h1 className="t-title mb-4">Escuro</h1>
          <Samples id="escuro" />
        </div>
      </main>
    </TooltipProvider>
  );
}
