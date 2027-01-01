// Plants one bug at a time in the contracts and runs the tests. Every bug must be caught.
// Takes several minutes, so it is separate from `npm test`. Work happens in a temporary copy.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUGS = [
  ['signature is not checked', 'ContestAccount', 'require(ECDSA.recover(_hashTypedDataV4(structHash), sig) == key, "wrong signature");', 'ECDSA.recover(_hashTypedDataV4(structHash), sig);'],
  ['orders can be replayed', 'ContestAccount', '        nonce++;\n', ''],
  ['order deadline is ignored', 'ContestAccount', 'require(block.timestamp <= deadline, "order expired");', ''],
  ['stake limit removed', 'ContestAccount', 'require(amount <= cash, "more than you have");', 'if (amount > cash) cash = amount;'],
  ['gifted BNB counts', 'ContestAccount', 'cash -= spent;', 'cash = wbnb.balanceOf(address(this));'],
  ['gifted coins can be sold', 'ContestAccount', 'require(amount <= coins, "more than you have");', 'if (amount > coins) coins = amount;'],
  ['trading after the end', 'ContestAccount', 'require(contest.trading(), "trading closed");', ''],
  ['cash out before scores', 'ContestAccount', 'require(contest.scored(), "not scored yet");', ''],
  ['cash out twice', 'ContestAccount', 'require(!cashedOut, "already cashed out");', ''],
  ['scores before the end', 'Contest', 'require(stage() == Stage.Ended, "not ended");', 'require(!scored && tradingEndsAt != 0, "not ended");'],
  ['scores can be written twice', 'Contest', '        scored = true;\n        snapshotBlock', '        snapshotBlock'],
  ['lowest score wins', 'Contest', 'if (s > best) {', 'if (_winners.length == 0 || s < best) {'],
  ['score forgets the stake', 'Contest', 'int256(value) - int256(stake)', 'int256(value)'],
  ['tie pays everyone in full', 'Contest', 'prizeEach = prize / w;', 'prizeEach = prize;'],
  ['anyone can open a contest', 'DerbyVault', 'function openRegistration(address contest) external {\n        require(msg.sender == _config.organiser, "organiser only");', 'function openRegistration(address contest) external {'],
  ['pool size is not checked', 'DerbyVault', 'require(liquidity() >= liquidityNeeded(Contest(payable(contest)).stake()), "pool too small");', ''],
  ['any deposit size', 'EntryPool', 'require(msg.value == contest.stake() + contest.fee(), "deposit must be exact");', ''],
  ['old player list accepted', 'EntryPool', 'require(p.merkleTreeRoot == semaphore.getMerkleTreeRoot(group), "not the final player list");', ''],
  ['proof not tied to the wallet', 'EntryPool', 'require(p.message == message, "proof is for something else");', ''],
  ['refund paid twice', 'EntryPool', 'if (e.refunded) continue;', ''],
  ['payout can be redirected', 'PayoutPool', 'require(p.message == message, "proof is for another address");', ''],
  ['coupon list not checkpointed', 'PayoutPool', 'require(checkpointed[group][p.merkleTreeRoot], "list not checkpointed");', ''],
];
const only = process.argv[2];
const list = only ? BUGS.filter((b) => b[0].includes(only)) : BUGS;
const run = (cmd, args, cwd) =>
  new Promise((done) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, DERBY_ROOT: cwd, DERBY_PROVERS: '1' } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => done({ code, out }));
  });
const results = [];
const todo = [...list];
await Promise.all(
  Array.from({ length: Math.max(1, Math.min(3, os.availableParallelism() - 1)) }, async () => {
    while (todo.length) {
      const [name, file, from, to] = todo.shift();
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'derby-bug-'));
      for (const d of ['contracts', 'lib', 'tests', 'scripts', 'public/zk', 'package.json']) fs.cpSync(path.join(root, d), path.join(dir, d), { recursive: true });
      fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
      const f = path.join(dir, 'contracts', file + '.sol');
      const src = fs.readFileSync(f, 'utf8');
      let verdict;
      if (!src.includes(from)) verdict = 'COULD NOT PLANT: the code changed';
      else {
        fs.writeFileSync(f, src.replace(from, to));
        const c = await run(process.execPath, ['scripts/build/compile.mjs', '--ours'], dir);
        if (c.code) verdict = 'DID NOT COMPILE: ' + c.out.slice(0, 300);
        else {
          // The second file only has to run if the first one missed the bug.
          const test = (f) => run(process.execPath, ['--test', '--test-reporter=spec', f], dir);
          let t = await test('tests/contracts.test.mjs');
          if (!t.code) t = await test('tests/privacy.test.mjs');
          const failed = [...new Set([...t.out.matchAll(/✖ (.+?) \(\d/g)].map((m) => m[1]))];
          verdict = t.code ? 'caught: ' + (failed.find((x) => x.length > 25) ?? failed[0] ?? 'tests stopped') : 'MISSED';
        }
      }
      fs.rmSync(dir, { recursive: true, force: true });
      results.push([name, verdict]);
      console.log(`${verdict.startsWith('caught') ? '✔' : '✖'} ${name.padEnd(32)} ${verdict}`);
    }
  }),
);
const caught = results.filter((r) => r[1].startsWith('caught')).length;
console.log(`\n${caught} of ${results.length} planted bugs caught`);
process.exit(caught === results.length ? 0 : 1);
