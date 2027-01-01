import Doc, { Item } from '../Doc.jsx';

export const metadata = { title: 'Privacy limits | Traders Derby' };
const rows = [
  ['Name, score and every contest trade', 'Visible', 'Visible', 'Visible', 'Visible'],
  ['That your main wallet joined the contest', 'Visible', 'Visible', 'Visible', 'Visible'],
  ['Which contest wallet belongs to which main wallet', 'Hidden', 'Can guess from timing and connection', 'Hidden', 'Visible'],
  ['The wallet that receives the money', 'Address visible, owner not', 'Visible', 'Same as everyone', 'Visible'],
  ['The contest wallet’s private key', 'Hidden', 'Hidden', 'Hidden', 'Visible'],
];
export default function Page() {
  return (
    <Doc>
      <h1>What we hide, and what we can’t</h1>
      <p>Traders Derby hides one thing: which main wallet is behind a contest wallet. Here is who can see what, and where the protection ends.</p>
      <h2>Who sees what</h2>
      <div className="cd sc"><table><thead><tr><th>Information</th><th>Everyone</th><th>Our server</th><th>Contest creator</th><th>You</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table></div>
      <h2>Limits</h2>
      <div className="wn"><b>The proof system uses BN254, which should now be treated as insecure</b><p>The Ethereum Foundation said so on 6 December 2026. Semaphore v4, which we use, depends on it. The risk is a forged proof that drains the pool, not one that reveals who you are. This is why the project runs on a test network only. The verifier sits behind an interface so it can be replaced.</p></div>
      <div className="cd">
        <Item title="The winner is one of the players">With 12 players, a random guess is right 1 time in 12. A small contest gives little privacy.</Item>
        <Item title="Practice rounds hide very little">11 of the 12 players are our own bots, and they are labelled. Anyone can work out that the remaining player is you. Practice shows how it works. It doesn’t protect you.</Item>
        <Item title="Contest trades can be copied">The contest wallet is public on purpose, so anyone can check the score. What we protect is your main wallet.</Item>
        <Item title="Our server sees timing and destinations">It delivers the transactions and pays the gas, so it could guess who owns what. Its code keeps no log that pairs wallets, but you have to trust us on that. The hosting company has its own connection logs.</Item>
        <Item title="Amounts can match a score">A new wallet that receives the full prize clearly belongs to the winner. What stays hidden is the winner’s main wallet.</Item>
        <Item title="Moving money from the new wallet to your main wallet">That connects them again. The app warns you before you send.</Item>
        <Item title="One person can join twice">Every entry needs its own deposit and fee, but nothing stops a second entry.</Item>
        <Item title="Prices can be pushed from outside the contest">A small pool is cheap to move. That is why a contest can’t open until the pool holds at least 200 times one player’s starting amount.</Item>
        <Item title="Small change stays behind">Money leaves in whole pieces. Whatever is smaller than the smallest piece pays for gas.</Item>
        <Item title="Names are not checked">Anyone can use any name. A name here doesn’t prove who someone is.</Item>
        <Item title="A demo wallet lives in your browser">Its key is kept in this browser so a reload doesn’t lose your round. It holds test BNB only.</Item>
      </div>
      <h2>How to check us</h2>
      <div className="cd">
        <Item title="Everyone starts equal">The pool contract refuses any deposit that isn’t the exact starting amount plus the fee.</Item>
        <Item title="Scores are right">All scores use balances from one moment after trading ends. Run <code>npm run verify</code> in the repo with a contest address to recompute them yourself.</Item>
        <Item title="The prize is safe">The prize is visible in the contract before entry opens, and there is no function that lets the creator take it back.</Item>
        <Item title="Nothing goes missing">Money into the payout pool equals money out plus what is left. The contract exposes both totals.</Item>
      </div>
      <h2>Possible misuse</h2>
      <div className="cd"><Item title="A shared pool could be used to hide where money came from">Only fixed contest deposits can go in, only contest balances and prizes can come out, and every contest trade is public. That reduces the risk. It doesn’t remove it. A real launch would need an audit and legal advice first.</Item></div>
    </Doc>
  );
}
