// A gaveta do carimbo, no celular: chega à parte.
import type { Achievement, AchievementProgress } from '@/domain/achievements';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { StampDetail } from './stamp-detail';

export function StampSheet({
  item,
  day,
  progress,
  onClose,
  returnFocus,
}: {
  item: Achievement | null;
  day: string | undefined;
  progress: AchievementProgress;
  onClose: () => void;
  // Para onde o foco volta: o carimbo que abriu a gaveta.
  returnFocus: () => HTMLElement | null;
}) {
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      {item !== null && (
        <DialogContent
          finalFocus={returnFocus}
          className="top-auto bottom-0 left-0 max-h-[calc(100dvh-3rem)] w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-t-[22px] rounded-b-none border-0 px-5 pt-2.5 pb-5 data-open:zoom-in-100 data-open:slide-in-from-bottom data-closed:zoom-out-100 data-closed:slide-out-to-bottom motion-reduce:animate-none!"
        >
          <div aria-hidden="true" className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-border" />
          <StampDetail
            item={item}
            day={day}
            progress={progress}
            title={(name, className) => <DialogTitle className={className}>{name}</DialogTitle>}
          />
          <DialogClose render={<Button variant="outline" className="mt-4 min-h-11 w-full" />}>Fechar</DialogClose>
        </DialogContent>
      )}
    </Dialog>
  );
}
