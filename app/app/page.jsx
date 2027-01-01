import '../styles/app.css';
import { publicDeployment } from '../../lib/deployment.js';
import { markup } from '../../lib/markup.js';
import App from './App.jsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Traders Derby app' };

export default function Page() {
  return <App html={markup('app')} info={publicDeployment()} />;
}
