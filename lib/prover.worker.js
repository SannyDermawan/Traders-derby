import { parentPort } from 'node:worker_threads';
import { proveWitness } from './privacy.js';
parentPort.on('message', async ({ id, x }) => {
  try {
    parentPort.postMessage({ id, r: await proveWitness(x, { singleThread: true }) });
  } catch (e) {
    parentPort.postMessage({ id, e: String(e?.message ?? e) });
  }
});
