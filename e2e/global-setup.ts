import { startApp } from './support/app';

export default async function globalSetup() {
  const stop = await startApp();
  return async () => {
    await stop();
  };
}
