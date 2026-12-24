import { createFileRoute } from '@tanstack/react-router';
import { NoWordOpen } from '@/features/words/words-states';

export const Route = createFileRoute('/_authed/palavras/')({ component: NoWordOpen });
