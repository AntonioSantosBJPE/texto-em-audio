import { queryOptions } from '@tanstack/react-query';
import { getPlayableTexts } from './playlist.server';

export type PlayableTextsData = Awaited<ReturnType<typeof getPlayableTexts>>;

export const playlistKeys = {
  all: ['playlist'] as const,
  texts: () => [...playlistKeys.all, 'texts'] as const,
};

export const playableTextsQueryOptions = () =>
  queryOptions({ queryKey: playlistKeys.texts(), queryFn: () => getPlayableTexts({ data: {} }), retry: false });
