// O que muda no estudo livre conforme a origem do baralho (spec 4.4, D12 a D14): os textos marcados em Cards ou o treino
// das frases difíceis. A sessão é a mesma.
import type { ReactNode } from 'react';
import { type FreeSearch, parseScope, scopeParams } from '@/domain/review-scope';
import { type Destination, EmptySession, LeaveLink, toCards } from './card-session';

export type FreeSource = {
  // O título que só o leitor de tela ouve, e o que aparece na tela (com o mesmo nome, por isso escondido do leitor).
  title: string;
  heading: ReactNode;
  // Sair da sessão.
  exit: Destination;
  // Abriu sem card nenhum.
  empty: ReactNode;
  end: { title: string; note: ReactNode; back: Destination };
};

const DECK: FreeSource = {
  title: 'Estudo livre',
  heading: null,
  exit: toCards({}),
  empty: <EmptySession message="Nada para estudar nestes textos." back={toCards({})} />,
  end: {
    title: 'Estudo livre concluído',
    note: (
      <>
        Estudo livre: <b className="text-foreground">agendamento não mudou</b>. Contou só no histórico.
      </>
    ),
    back: { to: '/', label: 'Voltar para Hoje' },
  },
};

// Sair, o fim e o vazio voltam à lista com o filtro, sem deixar o treino para trás no histórico.
function training(search: FreeSearch): FreeSource {
  const list: Destination = {
    to: '/cards/dificeis',
    search: scopeParams(parseScope(search)),
    replace: true,
    label: 'Voltar às frases difíceis',
  };
  return {
    title: 'Frases difíceis',
    heading: (
      <p aria-hidden="true" className="m-0 mb-1 text-center font-semibold">
        Frases difíceis
      </p>
    ),
    exit: list,
    empty: (
      <>
        <LeaveLink {...list} />
        <EmptySession
          message="Nada para treinar agora."
          note="Nenhuma frase difícil deste filtro pode ser treinada."
          back={list}
        />
      </>
    ),
    end: {
      title: 'Frases difíceis · treino concluído',
      note: 'O treino não muda a lista. A frase sai quando você acertar na revisão.',
      back: list,
    },
  };
}

export const freeSource = (search: FreeSearch): FreeSource => (search.dificeis ? training(search) : DECK);
