import { BACK_TO_CARDS_LABEL } from '@/shared/lib/cards-origin';
import type { CardsOrigin } from '@/shared/lib/history-state';
import { StudyNotice } from './unravel-parts';

export type Consult = {
  kind: CardsOrigin['kind'];
  // A frase do card não está mais no texto.
  missing: boolean;
  onBack: () => void;
};

export function ConsultNotice({ consult }: { consult: Consult }) {
  return (
    <StudyNotice
      message={
        consult.missing
          ? 'Esta frase não está mais no texto. O ponto onde você parou não muda.'
          : 'Aberta pelos cards. O ponto onde você parou no texto não muda.'
      }
      action={BACK_TO_CARDS_LABEL[consult.kind]}
      onAction={consult.onBack}
      wrap
    />
  );
}
