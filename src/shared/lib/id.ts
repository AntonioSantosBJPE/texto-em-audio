import { v7 } from 'uuid';

// Cliente e servidor geram o ID (eventos têm ID do cliente, arquitetura §5).
export const newId = (): string => v7();
