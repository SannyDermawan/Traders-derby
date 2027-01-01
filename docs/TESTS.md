# Test record

Exactly as it ran, failures included. "Not done" means not done.
Machine: Linux container, 4 cores, 16 GB, Node.js 22. Dates are 1 January 2027.

## Summary

| What | Result |
| --- | --- |
| Contract tests, `npm test` | 33 of 33 pass |
| Privacy tests, `npm test` | 10 of 10 pass |
| Planted bugs, `npm run test:bugs` | 22 of 22 caught. The first run caught 21, see below |
| Problem states, `npm run test:states` | 11 of 11 pass. The first runs had failures, see below |
| Judge flow on the local chain, five runs, `npm run test:flow -- --runs 5` | FLOW5 |
| Fresh clone with no internet | Clone 1 s, install 15 s, first page after 6 s, money received 85.6 s after pressing Start |
| Full testnet setup rehearsed on a local chain, `npm run testnet:rehearse` | Finished: 37-player TOAST Cup, one 12-player round, contests open. 345 transactions, 0.068 BNB gas, at most 0.287 BNB in use |
| Recompute the local TOAST Cup, `npm run verify` | 37 of 37 scores match, same winner |
| Design against the approved preview | Four sizes, see [ui-check](ui-check/README.md) |
| Deployed site, simulation mode, Chromium | One full round played by hand, from Start to the three-wallet screen |
| **BSC testnet** | **Not done.** Needs the owner's funded test wallet. No testnet addresses, hashes or times exist yet |
| **Real MetaMask, Binance Wallet, Trust Wallet** | **Not done.** Tested with a stand-in that speaks the same protocol |
| **Phones, Windows, macOS** | **Not done** |
| **Relayer on free hosting for hours** | **Not done** |
| **BLS12-381 circuit** | **Not built** |

## What the tests cover

- **Money:** in = out + what is left, no second use of a proof or deposit, refunds return everything.
- **Rules:** prize or pool too small, too few players, wrong deposit, trading after the end, scoring twice.
- **Scores:** gifts of BNB or coins don't count, the snapshot value equals a real sale right after it, ties split the prize.
- **Privacy:** wallets open in random order, everyone proves against the same list, a proof is tied to one wallet or one address, error logs hold no addresses.
- **Planted bugs:** each of 22 bugs is put into the contracts alone, and the tests have to fail.
- **Problem states:** wallet says no at connect, signature and payment. Wrong network. Not enough test BNB. A wallet that signs differently each time. Connection lost in a round. Page reload in a round. Last seat taken. Relayer out of funds. A coin name that contains HTML, a broken picture, Four.meme not answering.

## How the judge flow is measured

`npm run test:flow` loads the real page and presses its real buttons in a simulated page (jsdom) against a running site. It signs, makes the proofs and waits for the chain like a visitor. Two things are not in that time: a person reading the screens, and network delay to BSC testnet. It also checks every request the page sends: none contained a private key or a seed.

FLOWTABLE

## Failures on the way

| What failed | Cause | Now |
| --- | --- | --- |
| `npm run dev` stopped with "list not checkpointed", about 20 minutes after recording the local world | The replay moved recorded times forward, so signed orders in it had expired | Replays at the recorded times, then the clock jumps to now |
| Planted bug "gifted BNB counts" was missed | Gifts were tested before a trade, not during one | New test, bug caught |
| First testnet rehearsal stopped: "prize not collected" | A later contest asked for more than the coin had collected | Promises what is there, and can be resumed |
| Next rehearsal stopped: not enough funds | It started with 0.5 BNB and needed 0.555 | Smaller testnet amounts, needs 0.287 |
| Two open tabs cashing out at once left one with an error | Both sent the same signed step | Looks at the chain again before retrying |
| Two visitors got the same last seat | The server handed out any free round | A seat is held for a minute, and a late visitor gets another round |
| The round could run out behind a dialog | The minute starts on the chain, the dialog waited for a press | Moves on by itself after 3 seconds |
| Landing page could be pushed sideways, menu links were covered by the hero art | Art larger than the page | Clipped, menu on top |
