# Test record

Exactly as it ran, failures included. "Not done" means not done.
Machine: Linux container, 4 cores, 16 GB, Node.js 22. Runs are from 1 January 2027 unless a row says otherwise.

## Summary

| What | Result |
| --- | --- |
| Contract tests, `npm test` | 33 of 33 pass |
| Privacy tests, `npm test` | 10 of 10 pass |
| Planted bugs, `npm run test:bugs` | 22 of 22 caught. The first run caught 21, see below |
| Problem states, `npm run test:states` | 14 of 14 pass on a fresh local chain, 2 January. The first runs had failures, see below |
| Judge flow on the local chain, six runs in a row, `npm run test:flow -- --runs 6` | 83.2 to 93 seconds from Start to money received. The first set stopped at round five, see below |
| Fresh clone with no internet | Clone 1 s, install 15 s, first page after 6 s, money received 85.6 s after pressing Start |
| Full testnet setup rehearsed on a local chain, `npm run testnet:rehearse` | Finished: 37-player TOAST Cup, one 12-player round, contests open. 345 transactions, 0.068 BNB gas, at most 0.287 BNB in use |
| Recompute the local TOAST Cup, `npm run verify` | 37 of 37 scores match, same winner |
| Design against the approved preview | Four sizes, see [ui-check](ui-check/README.md) |
| The same six runs after wallet opening was split up for the public website, 2 January | 87.3 to 98.6 seconds. A little slower here, because page and server share one machine |
| One proof on the public website's server, 2 January | 2.1 to 2.7 s, so 11 in a row take about 25 s. Each now has its own request |
| Deployed site, simulation mode, Chromium | One full round played by hand, from Start to the three-wallet screen |
| **BSC testnet** setup, 2 January 2027 | Finished on the first try: [public run](https://github.com/SannyDermawan/Traders-derby/actions/runs/53254252707), 671 s, 275 transactions, 0.0484 tBNB gas, 0.0330 tBNB left of 0.2999 |
| BSC testnet, one full 12-player round by a script | 115.2 s from wallet to money received. 0.00045 tBNB arrived at a new wallet |
| BSC testnet, `npm run verify` | TOAST Cup 37 of 37 scores match, 12-player round 12 of 12, same winners |
| BSC testnet, read back from a public node | 26 of 26 addresses hold code, 76 of 76 saved transactions succeeded |
| The public website on BSC testnet, two rounds with scripted button presses, 2 January | 151.2 and 152.5 s from Start to money received. Opening the 12 wallets took 69.9 and 59.6 s of that. Measured before the change below, **not measured again yet** |
| Windows 11, Node.js 24, `npm test` and one `npm run test:flow`, 2 January | 43 of 43 pass, money received after 84.6 s |
| `npm run verify` on testnet, repeated later on 2 January | **Failed.** The public node had already deleted the old blocks: "pruned history unavailable". Every other public node we tried failed too |
| **Five timed rounds on testnet on the website, by a person** | **Not done** |
| **Real MetaMask, Binance Wallet, Trust Wallet** | **Not done.** Tested with a stand-in that speaks the same protocol |
| **Phones, macOS** | **Not done** |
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

Seconds since pressing Start (run 1) or Continue (later runs):

| Run | Deposit paid | 12 wallets open | Round over | In the shared pool | Paid to a new wallet |
| --- | --- | --- | --- | --- | --- |
| 1 | 2.2 | 7.7 | 68.3 | 74.9 | 86 |
| 2 | 1.5 | 6.6 | 67.3 | 74.1 | 88.2 |
| 3 | 1.6 | 6.9 | 67.5 | 74.8 | 89.3 |
| 4 | 1.6 | 6.7 | 67.7 | 76.8 | 93 |
| 5 | 2.2 | 7.9 | 68.2 | 76.9 | 83.2 |
| 6 | 1.7 | 7.6 | 68.3 | 77.1 | 90.6 |

1196 requests, 0 with a private key or seed, no other hosts contacted.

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
| Fifth round in a row: "This wallet has 0.00588 test BNB and the deposit needs 0.01107" | The demo wallet was filled once, at the start | It is filled again when low. Six rounds in a row pass |
| The example leaderboard showed "−NaN%" for a moment | The first animation frame can carry a time before the start | The value can't go below zero |
| 2 January 2027, first MetaMask try on the website: the round was a simulation, nothing reached the chain | The server had a key it could not read, and the site still promised testnet | The site checks the key before it promises testnet. The MetaMask test has to be repeated |
| 2 January 2027, MetaMask on the website stopped with "Something went wrong with MetaMask" | The real reason was not shown, so we don't know it | Known wallet errors have their own message, unknown ones show their code |
| 2 January 2027, after connecting from the header the page looked like a running round with a flat price and dead buttons | Nothing said that a round had not started | Connecting on that page goes straight into a round, and the Start button is large |
| 2 January 2027, opening 12 wallets took 27 to 67 s on the public website | The server made 11 proofs one after the other, and a second server instance often began again from zero | Each proof has its own request before the deposit, and the page brings them back. Goal: two minutes for the whole flow |
| Opening the join dialog twice could start two rounds and block trading | Both searches for a seat finished, and the second replaced the first | One search at a time |
| Many practice rounds would have pushed KITE Sprint off the contests page | The page only looked at the 12 newest rounds | It looks at the 80 newest |
| Problem states failed when run again on the same chain: 13, 12 and 12 of 14 | Two rounds prepared at once counted the same test money twice, and three pages at a time overloaded one machine | Rounds are prepared one after the other, the test runs two pages at a time. Two runs in a row pass 14 of 14 |
| The proof workers on the server never ran. Every proof was made in the main thread | The proof library can't load inside a worker thread | Removed the workers. Proofs wait for each other, which was as fast in our measurement: 11 proofs in 7.3 s on two cores |
