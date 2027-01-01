import Doc from '../Doc.jsx';
import { deployment } from '../../lib/deployment.js';
import site from '../../config/site.json' with { type: 'json' };

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contracts | Traders Derby' };
const WHAT = [
  ['entryPool', 'Entry pool', 'Takes every deposit and funds the contest wallets'],
  ['payoutPool', 'Payout pool', 'Takes results and prizes, pays them out in equal pieces'],
  ['contestImpl', 'Contest', 'Rules, clock, prize and scores of one contest'],
  ['accountImpl', 'Contest wallet', 'Trades one coin with signed orders only'],
  ['batcher', 'Batcher', 'Delivers several steps in one transaction'],
  ['lens', 'Lens', 'Reads a whole round at one moment'],
  ['semaphore', 'Semaphore', 'Keeps the member lists and checks proofs against them'],
  ['verifier', 'Semaphore verifier', 'The proof check itself, replaceable because Semaphore takes it as an address'],
  ['core', 'Four.meme OpenFour (our copy)', 'The launch curve our test coins trade on. Four.meme’s public code, deployed by us, not by them'],
];
export default function Page() {
  const d = deployment();
  const real = d.mode === 'testnet';
  const link = (x, kind = 'address') => (real ? <a href={`${site.explorer}/${kind}/${x}`} target="_blank" rel="noopener"><code>{x}</code></a> : <code>{x}</code>);
  return (
    <Doc>
      <h1>Contracts</h1>
      <p>{real ? 'These contracts run on BSC testnet. Every address opens in BscScan.' : d.mode === 'local' ? 'This copy runs on a local chain inside your computer, so these addresses only exist here. BscScan can’t show them.' : 'Not on BSC testnet yet. Until the contracts are there, this site plays a simulation in your browser, and every screen says so.'} {' '}<a href={`${site.repo}/tree/main/contracts`} target="_blank" rel="noopener">Read the source code</a></p>
      {d.addresses && <><h2>Traders Derby</h2><div className="cd">{WHAT.filter(([k]) => d.addresses[k]).map(([k, n, t]) => <div className="it" key={k}><b>{n}</b><p>{t}</p>{link(d.addresses[k])}</div>)}</div>
        <h2>Test coins</h2><div className="cd">{Object.entries(d.coins).map(([k, c]) => <div className="it" key={k}><b>{c.name} ({k})</b><p>Coin, then its contest vault that collects the 1% tax</p>{link(c.token)}<br />{link(c.vault)}</div>)}</div></>}
      {d.toast && <><h2>TOAST Cup</h2><div className="cd"><div className="it"><b>{d.toast.players.length} test players, all ours</b><p>Winner: {d.toast.players[d.toast.winner].name}</p>{link(d.toast.contest)}</div></div></>}
    </Doc>
  );
}
