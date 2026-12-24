import { ChevronDown } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';

export function TagMenu({
  tags,
  className,
  onTag,
}: {
  tags: readonly string[];
  className: string;
  onTag: (tag: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={className}>
        Mais tags <ChevronDown aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {tags.map((name) => (
          <DropdownMenuItem key={name} onClick={() => onTag(name)}>
            #{name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
