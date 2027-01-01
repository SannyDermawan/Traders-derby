# Traders Derby

**Win trading contests on Four.meme coins. Keep your main wallet private.**

![Three players on a podium, each holding a contest wallet while their main wallet stays under a cloth](docs/img/x-post.jpg)

**Website:** https://traders-derby.vercel.app · **Video:** pending, the link goes here · **Network:** BSC testnet (chain 97) and a local chain. Mainnet is switched off in the code.

> **Status on 1 January 2027.** The whole flow runs on the local chain that comes with this repo. The contracts are **not on BSC testnet yet**, so the website plays a round simulated in your browser, and every screen says "Simulation, not on the blockchain". Testnet addresses, BscScan links and testnet times are listed as pending below.

## Why

Meme traders on Four.meme want to win and be known. But every transaction on BNB Chain is public. Once people find your main wallet, they can see what you hold and copy your moves. That is why some traders use a second account. Traders Derby protects their privacy: join a Four.meme coin contest and prove your result without revealing your main wallet.

What we could find in public sources:

- **Trading contests for Four.meme coins exist.** BNB Chain announced [a 10-day contest with Four.meme and 100,000 USDT in prizes](https://www.bnbchain.org/en/blog/bnb-trenching-szn-is-back-win-a-share-of-200k-on-flap-and-four-meme) in August 2026. We have no connection to them or to that contest.
- **On a prediction market, some traders use extra accounts because they get copied.** Polymarket's newsletter wrote that [top traders now have secondary and tertiary accounts](https://news.polymarket.com/p/copytrade-wars). The same article says some large traders enjoy being copied. Seven months later [the co-founder of a trading tool heard it from traders his team interviewed](https://news.polymarket.com/p/copycat). That is one toolmaker's account, not a survey.
- **A new wallet is not enough by itself.** In one BNB Chain case, analysts [connected four newly created wallets to one person](https://www.theblock.co/news/defi/2026-08-01-bnb-chain-pursuing-legal-action-against-former-employee-over-memecoin-launched-from-tutorial-wallet-410351). The Block could not verify that claim on its own. Traders Derby does not hide contest trades, so it would not help anyone hide trades like those.
- **Copying is common in meme coins.** The abstract of [this 2026 paper](https://arxiv.org/abs/2601.08641) calls copy trading "the dominant entry strategy in meme coin markets". We read the abstract only.
- **We also looked ourselves.** From 300 random Four.meme traders (22 to 29 December 2026), 61 wallets were less than 7 days old, and **46 of 61 new wallets point back to another one**: an ordinary wallet sent them their first BNB. We did not prove that both wallets have the same owner. [Method](docs/RESEARCH.md#300-wallets)

**What nobody has shown, us included:** that traders skip contests because their wallet would be exposed, or that they want contests like this. That is an assumption we still have to test.

## Try it in 3 minutes

No wallet, extension or test BNB needed.

1. Open the app, pick a name and a character, and press **Start**.
2. Choose **Demo wallet**. You get a contest wallet made only for this round. You can see and copy its address and private key.
3. Press **Next: pay the deposit** and pay. You are player 12 of 12, so the round starts.
4. **Buy** and **Sell** for one minute against 11 bots.
5. Press **Get my money**, make a new wallet, and press **Send**.
6. The last screen puts your three wallets side by side, so you can look for the link yourself. Then try **Find the winner's wallet**.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20.9 or newer. Nothing else: no keys, no `.env`, no faucet, no Foundry, no Docker.

```bash
git clone https://github.com/SannyDermawan/Traders-derby.git
cd Traders-derby
npm install
npm run dev
```

Open http://localhost:3000. The command starts a chain inside Node with a recorded copy of the same public contracts that run on BSC testnet, deploys ours, and seats 11 bots. The privacy proofs are real ones. After `npm install` it needs no internet and never contacts our server. The one exception is the Create page: looking up a real coin asks Four.meme.

| Command | What it does |
| --- | --- |
| `npm run dev` | The site with its own local chain |
| `npm test` | Contract and privacy tests |
| `npm run test:states` | The same page with things going wrong: rejected wallet, wrong network, lost connection, taken seat |
| `npm run test:flow` | Plays the judge flow on a running `npm run dev` by pressing the page's buttons, and times it |
| `npm run test:bugs` | Plants 22 bugs one at a time and checks that the tests catch each one |
| `npm run verify -- <contest address>` | Recomputes every score of a contest from the chain |
| `npm run dev:testnet` | The local site on our BSC testnet contracts (works once they are deployed) |
| `npm run testnet` | For maintainers: the full testnet setup. `npm run testnet:rehearse` does the same on a local chain |

## How it works

![Money goes from the main wallet through a shared pool to a contest wallet, and through a second shared pool to a new wallet](docs/img/architecture.svg)

1. **Everyone pays the same amount into one pool.** With the deposit goes a commitment, a number that only the player can later open.
2. **Contest wallets open together.** Each player's browser makes a [Semaphore](https://semaphore.pse.dev) proof that says "one of these deposits is mine" without saying which one. The pool then funds all wallets in one transaction, in random order.
3. **Trading happens in the contest wallet.** Orders are signed in the browser with a key that is used only for this contest. Each order names the chain, the wallet, a counter, a deadline and a lowest acceptable price. The relayer delivers it and pays the gas. It can't change it.
4. **One moment decides all scores.** After the end, one transaction values every wallet: BNB plus what its coins would really sell for, minus the starting amount. BNB or coins sent in from outside don't count.
5. **Money leaves in equal pieces.** Results and the prize enter a second pool as pieces of 0.01 and 0.001 BNB. Any piece goes to any address with another proof, and the address is locked inside that proof.

The coin is launched with Four.meme's OpenFour contracts, with our vault as its tax receiver. The 1% tax on each buy and sell fills the prize. Entry can't open before the prize is fully collected and the coin's pool holds at least 200 times one player's starting amount. After that the creator can't take the prize back. If too few players join, everyone gets the deposit and the fee back.

Your contest key comes from a signature by your main wallet, so the same wallet can always recover it. The app asks for the signature twice and stops if the two differ.

| Folder | Contents |
| --- | --- |
| [`contracts/`](contracts) | Our Solidity contracts |
| [`lib/service.js`](lib/service.js), [`lib/server.js`](lib/server.js) | Relayer and bots |
| [`lib/player.js`](lib/player.js), [`lib/privacy.js`](lib/privacy.js) | Keys, signed orders, proofs |
| [`lib/ui/`](lib/ui), [`app/`](app) | The website |
| [`lib/chain/`](lib/chain) | The local chain |

## Who can see what

| Information | Everyone | Our server | Contest creator | You |
| --- | --- | --- | --- | --- |
| Name, score and every contest trade | Visible | Visible | Visible | Visible |
| That your main wallet joined the contest | Visible | Visible | Visible | Visible |
| Which contest wallet belongs to which main wallet | Hidden | **Can guess** from timing and connection | Hidden | Visible |
| The wallet that receives the money | Address visible, owner not | Visible | Same as everyone | Visible |
| The contest wallet's private key | Hidden | Hidden | Hidden | Visible |

### Why the prize goes to a new wallet

The list of main wallets in a contest is public. If one of them suddenly receives 0.50 BNB, everyone knows who won. We simulated a guesser who looks only at amounts, with 37 players ([`node scripts/guess.mjs`](scripts/guess.mjs), arithmetic only, timing not included):

| How the winner takes the money | Guessed correctly |
| --- | --- |
| Everything to the main wallet | 100% |
| Only the safe amount to the main wallet, and all other players withdraw too | 8.0% |
| Only the safe amount, and half of the others withdraw | 16.0% |
| Everything to a new, empty wallet | That wallet clearly got the prize, but nothing public ties it to your main wallet |

The safe amount is what at least 10 other players of the same contest also have. For a deposit of 0.010 BNB that is about 0.006 to 0.014 BNB. The app shows a red warning above it.

### Check it yourself

- **Equal start:** `EntryPool.deposit` refuses any other amount.
- **Scores:** `npm run verify -- <contest address>` recomputes them from balances in the snapshot block.
- **Prize:** it is held by the contract before entry opens. `DerbyVault` has no function that lets the organiser withdraw it.
- **Totals:** `PayoutPool.totalIn()` equals `totalOut()` plus what the pool still holds.

## Features and why they exist

| Feature | Why |
| --- | --- |
| Demo wallet | Try everything without installing anything |
| Own wallet (EIP-6963) | Players pay from a wallet they already use. Only wallets that can use BNB Chain's test network are listed |
| Any name, six characters | Some traders want to be known, others don't. Names are not verified, and the app says so |
| Contest wallet | Trading never touches the main wallet. You can export its key |
| Shared entry pool | Ends the public link between deposit and contest wallet |
| Trading without pop-ups | Approving every trade is too slow for a short contest |
| Simple and Detailed view | Beginners see three steps. Detailed adds everyone's chart and a table |
| Payout in equal pieces | A direct transfer of the prize would reveal the winner's wallet |
| Safe amount, warning, and "Send anyway, I need it fast" | You decide, and you know what it costs you |
| Find the winner's wallet | You can test the claim instead of believing it |
| Create a contest | Paste a coin, see the collected prize and the pool, and open only when both are enough |
| One-minute practice with 11 bots | A full round in under 3 minutes at any hour |
| Rules and [privacy limits](app/privacy/page.jsx) | The limits are part of the product |

Left out on purpose: X login and identity checks (they would reveal who you are), forced selling at the end (it could crash the price), USDT, and contests for coins that already exist (the tax is set at launch).

## BSC testnet contracts

**Pending.** Not deployed yet. This section gets the contract addresses, 37 TOAST Cup wallets, BscScan links and the transactions of one complete round when `npm run testnet` has run. The same command has finished on a local chain, see [docs/TESTS.md](docs/TESTS.md).

## Test results

Full record with failures: **[docs/TESTS.md](docs/TESTS.md)**.

<!-- RESULTS -->
Measured on 1 January 2027 on the local chain. Testnet runs are not done yet.

| What | Result |
| --- | --- |
| Start to money received, six rounds in a row | 83.2 to 93 seconds |
| Fresh clone without internet, same path | 85.6 seconds |
| Contract and privacy tests | 43 of 43 pass |
| Bugs planted in the contracts | 22 of 22 caught (21 in the first run) |
| Problem states, such as a rejected wallet or a lost connection | 11 of 11 pass |
| Real wallets, phones, BSC testnet | Not done yet |

Everything that failed on the way is in [docs/TESTS.md](docs/TESTS.md). Design check: [docs/ui-check](docs/ui-check/README.md).
<!-- /RESULTS -->

## Limits

- **BN254.** On 6 December 2026 the Ethereum Foundation wrote that [BN254 "should now be treated as insecure"](https://blog.ethereum.org/2026/12/06/bn254-security-warning). Semaphore v4 uses it. The risk here is a forged proof that drains the pool, not one that reveals who you are. We stay on testnet, and Semaphore takes its verifier as an address, so it can be replaced. We have not built a BLS12-381 circuit.
- **The winner is one of the players.** With 12 players, a random guess is right 1 time in 12.
- **Practice rounds hide very little.** 11 of 12 players are labelled bots, so the remaining one is you. Practice shows how it works.
- **Our relayer sees timing and destinations** and could guess who owns what. The code keeps no database and removes addresses from its error messages. The hosting company has its own connection logs.
- **Contest trades can be copied.** They are public on purpose. What we protect is the main wallet.
- **Amounts can match a score.** The wallet that receives the full prize clearly belongs to the winner.
- **Moving money from the new wallet to the main wallet** connects them again. The app warns about it.
- **One person can join twice.** Each entry needs its own deposit.
- **A small pool is cheap to push** from outside the contest. That is why there is a minimum pool size. It makes pushing more expensive, not impossible.
- **Bots bring long contests forward.** On free hosting, a contest's next stage may start late, when someone visits or the daily timer runs.
- **Small change stays behind.** Money leaves in whole pieces of 0.001 BNB. What is left below that, up to a tenth of a practice deposit, pays for gas.
- **No audit.** Our own tests are not one.

**Possible misuse.** A shared pool could be used to hide where money came from. Only fixed contest deposits go in, only contest balances and prizes come out, and contest trades are public. That reduces the risk and doesn't remove it. Real money would need an audit and legal advice first.

## What is simulated or copied

- **Bots:** 11 of 12 players in practice. Labelled "bot" in the app and marked as bots on the chain.
- **Market bot:** our test coins have no outside traders, so our server also buys and sells along a smooth curve during practice rounds and the TOAST Cup. It doesn't compete.
- **Test coins:** KITE, MOCHI and TOAST have no value. Their prizes were filled by our own trades through the real 1% tax.
- **TOAST Cup:** all 37 players are ours. That is why the app can show the answer.
- **OpenFour:** our test coins launch on [Four.meme's public OpenFour code](https://github.com/four-meme-community), deployed by us. Four.meme did not review or approve this project.
- **Simulation mode:** without a relayer, the site plays the round in the browser with the label "Simulation, not on the blockchain".
- **Dollar amounts** use one fixed rate, $457 per BNB from 30 December 2026.

## Next steps

1. Deploy to BSC testnet and publish the measured times.
2. Replace BN254 with a BLS12-381 circuit, then a small audit.
3. Ask coin creators who have not launched yet whether they would run a contest, and ask traders whether exposure keeps them away. Until then, demand is unproven.

**Prior work.** Built during the hackathon. The cryptography and the launch curve are not ours: Semaphore v4 and OpenFour do that work.

## License

[MIT](LICENSE). Third-party code and fonts keep their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
