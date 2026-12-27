import { randomUUID } from 'node:crypto';
import { createFacebookPublisher } from './facebook.mjs';
import { createInstagramPublisher } from './instagram.mjs';

// Modo simulado: devuelve ids falsos y no habla con ninguna red.
function createDryRunPublisher() {
  return {
    publish: async () => ({ id: `simulado-${randomUUID()}`, permalink: null }),
    comment: async () => ({ id: `simulado-${randomUUID()}` }),
  };
}

export function createPublisher(network, config, deps) {
  if (config.dryRun) return createDryRunPublisher();
  if (network === 'facebook') return createFacebookPublisher(config, deps);
  if (network === 'instagram') return createInstagramPublisher(config, deps);
  throw new Error(`Red desconocida: ${network}`);
}
