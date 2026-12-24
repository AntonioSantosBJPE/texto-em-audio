import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/shared/ui/dialog';
import { WordList } from './word-list';

// Quantas palavras a lista mostra antes do "e mais N" (protótipo).
export const KNOWN_SHOWN = 12;

export function KnownWordsDialog({
  open,
  words,
  onClose,
}: {
  open: boolean;
  words: readonly { term: string; label: string }[];
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>Já no seu dicionário · {words.length}</DialogTitle>
        <WordList items={words.slice(0, KNOWN_SHOWN)} />
        {words.length > KNOWN_SHOWN && (
          <p className="text-[13px] text-muted-foreground">e mais {words.length - KNOWN_SHOWN}</p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" className="max-desk:h-11" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RemainingDialog({
  open,
  count,
  onClose,
  onConfirm,
}: {
  open: boolean;
  count: number;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const what = count === 1 ? '1 palavra como conhecida' : `${count} palavras como conhecidas`;
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent>
        <AlertDialogTitle>Marcar {what}?</AlertDialogTitle>
        <AlertDialogDescription>Você pode mudar cada uma depois, na leitura ou em Palavras.</AlertDialogDescription>
        <AlertDialogFooter>
          <Button type="button" variant="ghost" className="max-desk:h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="max-desk:h-11" onClick={onConfirm}>
            Marcar como {count === 1 ? 'conhecida' : 'conhecidas'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
