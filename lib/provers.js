// Node only. One proof per CPU core at a time is about twice as fast as one proof on all cores.
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { proveWitness, useProver } from './privacy.js';

const KEY = Symbol.for('derby.provers');
export function startProvers(size = Number(process.env.DERBY_PROVERS) || Math.max(1, Math.min(8, os.availableParallelism?.() ?? os.cpus().length))) {
  if (globalThis[KEY]) return useProver(globalThis[KEY]);
  const root = process.env.DERBY_ROOT || process.cwd();
  const file = path.join(/* turbopackIgnore: true */ root, 'lib', 'prover.worker.js');
  const idle = [];
  const queue = [];
  const jobs = new Map();
  let id = 0;
  let broken = size < 2;
  const next = () => {
    while (idle.length && queue.length) {
      const w = idle.pop();
      const job = queue.shift();
      w.job = job;
      w.ref();
      w.postMessage({ id: job.id, x: job.x });
    }
  };
  const fail = (w, e) => {
    broken = true;
    const i = idle.indexOf(w);
    if (i >= 0) idle.splice(i, 1);
    for (const j of [w.job, ...(idle.length ? [] : queue.splice(0))].filter(Boolean)) proveWitness(j.x).then(j.ok, j.no);
    w.job = null;
  };
  if (!broken)
    for (let i = 0; i < size; i++) {
      const w = new Worker(file, { env: { ...process.env, DERBY_ROOT: root } });
      w.unref();
      w.on('message', ({ id, r, e }) => {
        const j = jobs.get(id);
        jobs.delete(id);
        w.job = null;
        w.unref();
        idle.push(w);
        e ? j.no(new Error(e)) : j.ok(r);
        next();
      });
      w.on('error', (e) => fail(w, e));
      idle.push(w);
    }
  const run = (x) =>
    broken
      ? proveWitness(x)
      : new Promise((ok, no) => {
          const job = { id: ++id, x, ok, no };
          jobs.set(job.id, job);
          queue.push(job);
          next();
        });
  globalThis[KEY] = run;
  useProver(run);
}
