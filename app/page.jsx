import { cupForLanding, publicDeployment } from '../lib/deployment.js';
import { markup } from '../lib/markup.js';
import './styles/landing.css';
import Landing from './Landing.jsx';

export const dynamic = 'force-dynamic';

export default function Page() {
  const { mode } = publicDeployment();
  const net = { local: 'Running on a local chain with test BNB', testnet: 'Runs on BSC testnet with test BNB', simulation: 'Simulation, not on the blockchain' }[mode];
  const html = markup('landing').replace('Runs on BSC testnet with test BNB', net);
  return <Landing html={html} cup={cupForLanding()} />;
}
