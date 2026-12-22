import { useForm, useStore } from '@tanstack/react-form';
import { useHydrated } from '@tanstack/react-router';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { authClient } from './auth-client';
import { safeRedirect } from './redirect';
import { loginInput } from './schemas';

const GENERIC_ERROR = 'E-mail ou senha incorretos.';
const RATE_LIMIT_ERROR = 'Muitas tentativas. Tente de novo em alguns minutos.';

// Trilha do protótipo: segmentos lidos (cheios), o atual (alto) e os que faltam.
const TRACK = [
  'flex-[3] bg-primary',
  'flex-[2] bg-primary',
  'h-3 flex-[3] bg-primary',
  'flex-[2]',
  'flex-[4]',
  'flex-[2]',
  'hidden flex-[3] desk:block',
];

export function LoginForm({ redirect, onSuccess }: { redirect?: string | undefined; onSuccess: (to: string) => void }) {
  const [serverError, setServerError] = useState<string | undefined>();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm({
    defaultValues: { email: '', password: '' },
    validators: { onSubmit: loginInput },
    onSubmit: async ({ value }) => {
      setServerError(undefined);
      try {
        const { error } = await authClient.signIn.email({ email: value.email.trim(), password: value.password });
        if (!error) {
          onSuccess(safeRedirect(redirect));
          return;
        }
        setServerError(error.status === 429 ? RATE_LIMIT_ERROR : GENERIC_ERROR);
      } catch {
        setServerError(GENERIC_ERROR);
      }
    },
  });

  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  // O que foi preenchido antes da hidratação (gerenciador de senhas) só existe no DOM: entra no formulário antes do
  // primeiro redesenho, senão o input controlado volta a ficar vazio.
  useLayoutEffect(() => {
    for (const name of ['email', 'password'] as const) {
      const input = formRef.current?.elements.namedItem(name);
      if (input instanceof HTMLInputElement && input.value !== '') form.setFieldValue(name, input.value);
    }
  }, [form]);

  // Campo vazio ou e-mail malformado não chega ao servidor e mostra a mesma mensagem genérica.
  const invalid = useStore(form.store, (state) => state.submissionAttempts > 0 && state.errors.length > 0);
  const message = serverError ?? (invalid ? GENERIC_ERROR : undefined);

  return (
    <div className="grid w-full max-w-[380px] gap-[18px] py-10">
      <div className="grid justify-items-center gap-2.5 text-center">
        <div className="flex h-3.5 w-[180px] items-center gap-0.5 desk:w-[220px]" aria-hidden="true">
          {TRACK.map((segment, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lista estática e decorativa
            <i key={index} className={`h-1.5 rounded-xs bg-muted ${segment}`} />
          ))}
        </div>
        <h1 className="font-read text-[32px] leading-none font-medium tracking-[-0.02em] desk:text-[38px]">
          Texto em <em className="text-primary">Áudio</em>
        </h1>
        <p className="font-read text-base text-muted-foreground italic">Ler, ouvir, repetir.</p>
      </div>

      <Card className="gap-[18px] max-desk:border-0 max-desk:bg-transparent max-desk:p-0 max-desk:shadow-none desk:gap-3.5 desk:p-[22px]">
        <form
          ref={formRef}
          // Um envio nativo, sem JavaScript, nunca pode pôr a senha na URL.
          method="post"
          noValidate
          className="grid gap-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="email">
            {(field) => (
              <div className="grid gap-1.5">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </div>
            )}
          </form.Field>
          <form.Field name="password">
            {(field) => (
              <div className="relative grid gap-1.5">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={message === undefined ? undefined : true}
                  aria-describedby={message === undefined ? undefined : 'login-error'}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  className="absolute right-1.5 bottom-1.5 h-7 w-[30px] p-0 text-muted-foreground"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((current) => !current)}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
            )}
          </form.Field>
          {message !== undefined && (
            <span id="login-error" role="alert" className="text-[12.5px] text-destructive">
              {message}
            </span>
          )}
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(submitting) => (
              <Button type="submit" className="h-[46px] w-full text-[15px]" disabled={!hydrated || submitting}>
                Entrar
              </Button>
            )}
          </form.Subscribe>
        </form>
        <div className="flex items-start gap-2 border-t border-border pt-3.5 text-[12.5px] text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Acesso restrito. Não há cadastro público.
        </div>
      </Card>
    </div>
  );
}
