import { type BrowserQueueDeps, createQueueSingleton } from './queue-singleton';
import { type SendStudySession, StudySessionQueue } from './study-session-queue';

export const {
  configure: configureStudyQueue,
  get: getStudyQueue,
  reset: resetStudyQueue,
} = createQueueSingleton((deps: BrowserQueueDeps<SendStudySession>) => new StudySessionQueue(deps));
