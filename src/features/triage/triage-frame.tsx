import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { StepButton } from '@/shared/components/wizard-step';
import { askTitleFocus } from '@/shared/lib/title-focus';

const STEPS = ['Texto e frases', 'Traduções e notas', 'Áudio e marcação'] as const;

// O alto do passo 4: a volta ao texto, os passos do cadastro (no celular, só o nome da tela) e o título.
export function Header({ textId, title, heading }: { textId: string; title: string; heading: string }) {
  const navigate = useNavigate();
  function goStep(step: number) {
    void navigate({
      to: '/textos/$textId/editar',
      params: { textId },
      search: step === 1 ? {} : { passo: step === 2 ? 2 : 3 },
    });
  }
  return (
    <header className="mb-3.5 grid gap-2.5">
      <div className="flex items-center gap-2">
        <Link
          to="/textos/$textId"
          params={{ textId }}
          onClick={(event) => {
            // Com tecla modificadora abre em outra aba: o pedido ficaria sobrando nesta.
            if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) askTitleFocus(textId);
          }}
          aria-label={`Voltar para ${title}`}
          className="-ml-1 flex min-w-0 items-center gap-1 rounded-md px-1 text-[13.5px] font-semibold underline underline-offset-4 max-desk:min-h-11 max-desk:min-w-11 max-desk:justify-center"
        >
          <ChevronLeft aria-hidden className="size-4 flex-none" />
          <span className="truncate max-desk:hidden">{title}</span>
        </Link>
        <p className="min-w-0 flex-1 pr-11 text-center desk:hidden">
          <small className="block truncate font-mono text-[10.5px] text-muted-foreground uppercase">
            {title} · passo 4
          </small>
          <span className="text-sm font-semibold">Vocabulário</span>
        </p>
      </div>
      <fieldset className="m-0 flex min-w-0 gap-2 border-0 p-0 max-desk:hidden">
        <legend className="sr-only">Passos do cadastro</legend>
        {STEPS.map((name, index) => (
          <StepButton
            key={name}
            id={`wizard-step-${index + 1}`}
            number={index + 1}
            title={name}
            done
            current={false}
            onClick={() => goStep(index + 1)}
          />
        ))}
        <StepButton id="wizard-step-4" number={4} title="Vocabulário" current />
      </fieldset>
      <h1 className="t-page max-desk:sr-only">{heading}</h1>
    </header>
  );
}

export function TextNotFound() {
  return (
    <div className="grid content-start gap-3">
      <h1 className="t-display max-desk:text-[28px]">Texto não encontrado</h1>
      <Link to="/textos" className="w-fit text-sm font-semibold underline underline-offset-4">
        Voltar para Textos
      </Link>
    </div>
  );
}
