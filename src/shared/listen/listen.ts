import { newId } from '@/shared/lib/id';
import { ListenQueue, type SendListen } from './listen-queue';
import { type BrowserQueueDeps, createQueueSingleton } from './queue-singleton';

export const {
  configure: configureListenQueue,
  get: getListenQueue,
  reset: resetListenQueue,
} = createQueueSingleton((deps: BrowserQueueDeps<SendListen>) => new ListenQueue({ ...deps, newId }));
