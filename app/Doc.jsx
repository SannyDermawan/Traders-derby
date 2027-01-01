import './styles/doc.css';
import { LOGO } from '../lib/ui/core.js';

// The frame for the two plain text pages.
export default function Doc({ children }) {
  return (
    <>
      <div className="wrap dcn">
        <nav className="top">
          <a className="logo" href="/"><i style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: LOGO }} /><span>Traders Derby</span></a>
          <div className="lk"><a href="/privacy">Privacy limits</a><a href="/contracts">Contracts</a></div>
          <a className="btn q rt" href="/app">Open app</a>
        </nav>
      </div>
      <main className="wrap dc">{children}</main>
    </>
  );
}
export const Item = ({ title, children }) => <div className="it"><b>{title}</b><p>{children}</p></div>;
