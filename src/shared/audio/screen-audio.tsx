import { useScreenAudio } from '@/shared/audio/use-clip';

// Pausa o que tocava ao entrar e para o trecho ao sair. Irmã que vem antes da tela: o efeito dela roda antes de a sessão
// carregar o áudio dela (o de um pai rodaria depois e cancelaria a carga).
export function ScreenAudio() {
  useScreenAudio();
  return null;
}
