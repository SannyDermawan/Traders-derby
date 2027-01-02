# Traders Derby

**Win a Four.meme trading contest under any name. Everyone can check your score. Nobody can look up your main wallet from it.**

You join with your main wallet and trade with a separate contest wallet. Nothing public ties the two together. The trades, the scores and the prize stay on the blockchain, where anyone can check them.

**What that looks like.** LuckyShiba finishes a contest. Everyone sees the name, the score and every trade. They also see a list of 12 main wallets that paid the same deposit. What they don't see is which of the 12 is LuckyShiba.

[**Play a round**](https://traders-derby.vercel.app/app) · [Website](https://traders-derby.vercel.app) · [Contracts](#contracts-and-transactions) · [Test record](docs/TESTS.md) · [Limits](#limits) · Video: pending

![Three players on a podium, each holding a contest wallet while their main wallet stays under a cloth](docs/img/x-post.jpg)

## At a glance

| | |
| --- | --- |
| **For** | Meme coin traders who want the win to be public and their main wallet left alone, and creators who launch a coin on Four.meme |
| **Stays private** | Which main wallet owns which contest wallet, and who owns the wallet that receives the money |
| **Stays public** | Who joined, every contest trade, every score, and the prize |
| **Who can still guess** | Our server, from timing and connections. [Full table](#who-can-see-what) |
| **Runs on** | BSC testnet (chain 97) and a local chain. Mainnet is switched off in the code |
| **Status, 2 January 2027** | The contracts are on testnet. A full 12-player round and a 37-player contest ran there. No audit |

## Try it in about 2 minutes

No wallet, extension or test BNB needed.

1. Open [the app](https://traders-derby.vercel.app/app), pick a name and a character, and press **Start**.
2. Choose **Demo wallet**. You get a contest wallet made for this round.
3. Press **Next: pay the deposit** and pay. You are player 12 of 12, so the round starts.
4. **Buy** and **Sell** for one minute against 11 bots.
5. Press **Get my money**, make a new wallet, and press **Send**.

The last screen puts your three wallets side by side, so you can look for the link yourself. After that, try **Find the winner's wallet**.

The trading takes one minute. The rest depends on the network: a whole round took about 1.5 minutes on a local chain and about 2.5 minutes on the public website, where opening 12 wallets on testnet can take a minute. [How we measured](docs/TESTS.md)

| A round in progress | What the public sees at the end |
| --- | --- |
| ![The practice round: price chart, contest wallet, result and the Buy and Sell buttons](docs/img/round.jpg) | ![Main wallet, contest wallet and new wallet side by side, with no public link between them](docs/img/three-wallets.jpg) |

## The problem

Meme traders on Four.meme want to win and be known. But every transaction on BNB Chain is public. Once people find your main wallet, they can see what you hold and copy your moves. That is why some traders use a second account. Traders Derby protects their privacy: join a Four.meme coin contest and prove your result without revealing your main wallet.

What we found in public sources:

- **These contests exist.** In August 2026 BNB Chain announced [a 10-day contest with Four.meme and 100,000 USDT in prizes](https://www.bnbchain.org/en/blog/bnb-trenching-szn-is-back-win-a-share-of-200k-on-flap-and-four-meme). We have no connection to them or to that contest.
- **Copying is common.** The abstract of [a 2026 paper](https://arxiv.org/abs/2601.08641) calls copy trading "the dominant entry strategy in meme coin markets". We read the abstract, not the full paper.
- **Some traders already use extra accounts.** On Polymarket, a prediction market, [top traders have secondary and tertiary accounts](https://news.polymarket.com/p/copytrade-wars), according to its own newsletter. The same article says some large traders enjoy being copied. Seven months later, [the co-founder of a trading tool](https://news.polymarket.com/p/copycat) said the same about traders his team interviewed. That is one toolmaker's account, not a survey.
- **A new wallet is not enough by itself.** In one BNB Chain case, an analytics firm said it had [tied four newly created wallets to one person](https://www.theblock.co/news/defi/2026-08-01-bnb-chain-pursuing-legal-action-against-former-employee-over-memecoin-launched-from-tutorial-wallet-410351). The Block could not verify that on its own. Contest trades are public here, so Traders Derby would not hide trades like those.

We also looked ourselves. Among 300 random Four.meme traders from 22 to 29 December 2026, 61 wallets were less than 7 days old. **For 46 of those 61, the first BNB came straight from another ordinary wallet**, which anyone can look up. We did not prove that both wallets have the same owner. [Method](docs/RESEARCH.md#300-wallets)

**Not proven, by us or by anyone we found:** that traders skip contests because their wallet would be exposed, or that they want contests like this. We still have to test that.

## Who it is for

- **Traders** who want a name on the leaderboard without an audience in their main wallet.
- **Creators who have not launched their coin yet.** The coin's own 1% tax pays for the contest, and everyone can see that the prize is there before entry opens.
- **Anyone who doubts the result.** Scores can be recalculated from the blockchain without asking us.

## How it works

![Money goes from the main wallet through a shared pool to a contest wallet, and through a second shared pool to a new wallet](docs/img/architecture.svg)

1. **Everyone pays the same amount into one pool.** With the deposit goes a commitment, a number that can later be proven by the player who made it.
2. **Contest wallets open together.** Each player's browser makes a [Semaphore](https://semaphore.pse.dev) proof that says "one of these deposits is mine" without saying which one. The pool then funds all wallets in one transaction, in random order.
3. **Trading happens in the contest wallet.** Orders are signed in the browser with a key made for this contest. Each order names the chain, the wallet, a counter, a deadline and a lowest acceptable price. Our relayer delivers it and pays the gas. It can't change it.
4. **One moment decides all scores.** One transaction values every wallet: BNB plus what its coins would really sell for, minus the starting amount. BNB or coins sent in from outside don't count.
5. **Money leaves in equal pieces.** Results and the prize enter a second pool and leave as pieces of 0.01 and 0.001 BNB, to any address, each with its own proof. The address is locked inside the proof.

If too few players join, everyone gets the deposit and the fee back. Your contest key comes from a signature by your main wallet, so the same wallet can always recover it.

### What Four.meme's OpenFour does here

The coin launches through OpenFour, and our [`DerbyVault`](contracts/DerbyVault.sol) is its tax receiver. That one connection pays for the contest:

- The 1% tax on every buy and sell fills the prize.
- Entry can't open before the prize is fully collected and the coin's pool holds at least 200 times one player's starting amount.
- After that, the creator can't take the prize back.
- Players trade on the OpenFour curve, and on PancakeSwap once the curve is full.

OpenFour sets the tax receiver at launch, so this works for new coins, not for coins that already exist. Our testnet coins use [Four.meme's public OpenFour code](https://github.com/four-meme-community), deployed by us. Four.meme has not reviewed or approved this project.

## Who can see what

| Information | Everyone | Our server | Contest creator | You |
| --- | --- | --- | --- | --- |
| Name, score and every contest trade | Visible | Visible | Visible | Visible |
| That your main wallet joined the contest | Visible | Visible | Visible | Visible |
| Which contest wallet belongs to which main wallet | Hidden | **Can guess** from timing and connection | Hidden | Visible |
| The wallet that receives the money | Address visible, owner not | Visible | Same as everyone | Visible |
| The contest wallet's private key | Hidden | Hidden | Hidden | Visible |

### Why the prize goes to a new wallet

The list of main wallets in a contest is public. If one of them suddenly receives 0.50 BNB, everyone knows who won. We simulated a guesser who looks at amounts and nothing else, with 37 players ([`node scripts/guess.mjs`](scripts/guess.mjs), timing not included):

| How the winner takes the money | Guessed correctly |
| --- | --- |
| Everything to the main wallet | 100% |
| Only the safe amount to the main wallet, and all other players withdraw too | 8.0% |
| Only the safe amount, and half of the others withdraw | 16.0% |
| Everything to a new, empty wallet | That wallet clearly got the prize, but nothing public ties it to your main wallet |

The safe amount is what at least 10 other players of the same contest also have. For a deposit of 0.010 BNB that is about 0.006 to 0.014 BNB. The app shows a red warning above it.

### What you can check without trusting us

| Claim | Where to look |
| --- | --- |
| Everyone starts with the same amount | `deposit` in [`EntryPool.sol`](contracts/EntryPool.sol) refuses any other amount |
| The organiser can't withdraw the prize | [`DerbyVault.sol`](contracts/DerbyVault.sol) has no function for it |
| The pool pays out what came in | `totalIn()` equals `totalOut()` plus what [`PayoutPool.sol`](contracts/PayoutPool.sol) still holds |
| The scores are right | [Recalculate them](#check-the-scores-yourself) |
| Your key never leaves the browser | `npm run test:flow` checks every request the page sends |

## Contracts and transactions

Deployed to BSC testnet on 2 January 2027 from [`0xa65fea56…12ac06C`](https://testnet.bscscan.com/address/0xa65fea56D1F9AcE53B5516A8362BC1A6612ac06C) by [this public run](https://github.com/SannyDermawan/Traders-derby/actions/runs/53254252707).

### One full round, step by step

12 players, all ours: one scripted player and 11 bots. Contest [`0x002437E208Ff6517E59377409B5AAD9636F24dF2`](https://testnet.bscscan.com/address/0x002437E208Ff6517E59377409B5AAD9636F24dF2).

| Step | Transaction | Seconds from the start |
| --- | --- | --- |
| Main wallet pays the deposit | [`0xd9ce3293…2feb58`](https://testnet.bscscan.com/tx/0xd9ce3293652fa1102a389e65cd711a0964b2f1e960b08f9720b22a977a2feb58) | 10.8 |
| 12 contest wallets open together | [`0xb540516a…45fede`](https://testnet.bscscan.com/tx/0xb540516a52004a496c67113f106b22dec3d56784bd3893fe60bf3f932f45fede) | 18.4 |
| Buy | [`0xf15cbb2f…a95e86`](https://testnet.bscscan.com/tx/0xf15cbb2f27f38fb49c7aa31fc7b63acb039053b4f9306a19ce31864722a95e86) | |
| Sell | [`0x3879ff91…bb95bd`](https://testnet.bscscan.com/tx/0x3879ff91601200f7af90fab5ff8f14ac21f80335a9b5044a03fffad7c5bb95bd) | |
| Scores are written | [`0xd030d93c…616ac6`](https://testnet.bscscan.com/tx/0xd030d93c77dfa41cb97cbd145bf14c00fd245ba7ea2e0bddef39a4fc39616ac6) | 78.6 |
| Cash-out into the payout pool | [`0x717a4560…8358ca`](https://testnet.bscscan.com/tx/0x717a456061a99928692de397f4572f0e7449a5ccf077ed7972f588e9998358ca), [`0x76230b40…1a7bbb`](https://testnet.bscscan.com/tx/0x76230b406707be9b6915a633b7919a1047e7f8e788719e0281a4a522701a7bbb), [`0x99656cbd…349c83`](https://testnet.bscscan.com/tx/0x99656cbdc8335378168f42e0bea8235aa6d6ad74db59e5e0c0f78055b9349c83), [`0xef9e9891…017975`](https://testnet.bscscan.com/tx/0xef9e989122c36d1a1a89441fbdad2bd3f1f951e5e18c709357cbd11138017975) | 90 |
| Paid to a new wallet | [`0x9a59ee3f…dad4d2`](https://testnet.bscscan.com/tx/0x9a59ee3f74324de771de75c984475d598b7a55696cbc09a980892e4005dad4d2), [`0xff035d13…1a840f`](https://testnet.bscscan.com/tx/0xff035d13e9d6fd380a4df85d794bd921f92b28decbb6b1b349321a23511a840f), [`0x669cb672…141828`](https://testnet.bscscan.com/tx/0x669cb6724923c3f633fc6deae32bf7f3f723f0d75833891fe79ce51332141828) | 115.2 |

The new wallet [`0x11490c3c…DdD69de4`](https://testnet.bscscan.com/address/0x11490c3cdb6C2f9E64D944e57efD9B04DdD69de4) received 0.00045 tBNB. Our player finished 4th of 12 with -1.644%.

### TOAST Cup, 37 players

Contest [`0xDb2255Ee9782047ffA2a04aeBebcCc938eB0b624`](https://testnet.bscscan.com/address/0xDb2255Ee9782047ffA2a04aeBebcCc938eB0b624). All 37 test players are ours. KarmaToad won with +18.194%. Below are both public lists. Nothing public says which line in one belongs to which line in the other.

<details><summary>37 contest wallets and their public results</summary>

| Player | Result | Contest wallet |
| --- | --- | --- |
| KarmaToad | +18.194% | [`0xED0a9b826D39405A8db56e077408Dd31A4602049`](https://testnet.bscscan.com/address/0xED0a9b826D39405A8db56e077408Dd31A4602049) |
| NeonSnail | +12.195% | [`0x3Db51B151DEEf6e53D2Da1CC11191Fd3B7F4ABa4`](https://testnet.bscscan.com/address/0x3Db51B151DEEf6e53D2Da1CC11191Fd3B7F4ABa4) |
| FrostyBee | +9.397% | [`0x3e15De80E46231c7B44F1C660dBda1fA5edF3053`](https://testnet.bscscan.com/address/0x3e15De80E46231c7B44F1C660dBda1fA5edF3053) |
| OldRadish | +8.44% | [`0xE6DaBB58446637321D75eec7097ad919cf2D03E2`](https://testnet.bscscan.com/address/0xE6DaBB58446637321D75eec7097ad919cf2D03E2) |
| IronPlum | +7.069% | [`0xD67031Ac0f0DCB322343A270778F09cE1BF36Cc4`](https://testnet.bscscan.com/address/0xD67031Ac0f0DCB322343A270778F09cE1BF36Cc4) |
| MellowBat | +6.421% | [`0x005f0308206B24faC568cFFF596BC1229A614021`](https://testnet.bscscan.com/address/0x005f0308206B24faC568cFFF596BC1229A614021) |
| JollyYak | +6.042% | [`0xAffA27db75ac95a4Ef272Dfc630EF8c785408EE0`](https://testnet.bscscan.com/address/0xAffA27db75ac95a4Ef272Dfc630EF8c785408EE0) |
| LoudFern | +4.039% | [`0xd21A23756B4EAa1c8164E6f288c24f1682884519`](https://testnet.bscscan.com/address/0xd21A23756B4EAa1c8164E6f288c24f1682884519) |
| RapidSloth | +0.927% | [`0xF6C1777f8f25bAddfb52491AAc9aD46853151508`](https://testnet.bscscan.com/address/0xF6C1777f8f25bAddfb52491AAc9aD46853151508) |
| BoldHeron | -0.261% | [`0x6bF15a300E2F56cA5D3379f8143Bf0066A31A043`](https://testnet.bscscan.com/address/0x6bF15a300E2F56cA5D3379f8143Bf0066A31A043) |
| WildTofu | -1.016% | [`0x190d440BDFEE607dB00d9c318792b2522d0016E7`](https://testnet.bscscan.com/address/0x190d440BDFEE607dB00d9c318792b2522d0016E7) |
| JazzyElk | -2.884% | [`0x867Fb47415f765bB94cA284Efb26950dDF80241f`](https://testnet.bscscan.com/address/0x867Fb47415f765bB94cA284Efb26950dDF80241f) |
| FoggyNewt | -2.894% | [`0x5010c7Ab11EdA70D627c80ee521A22A4Adb34471`](https://testnet.bscscan.com/address/0x5010c7Ab11EdA70D627c80ee521A22A4Adb34471) |
| CosmicPear | -3.26% | [`0x80a6f784BA6AA3B68Db43Ecb86e6bb4A8139298A`](https://testnet.bscscan.com/address/0x80a6f784BA6AA3B68Db43Ecb86e6bb4A8139298A) |
| OddWalnut | -4.133% | [`0xc36e6b0CdDC0b2a7382765166070E8fCa58D920e`](https://testnet.bscscan.com/address/0xc36e6b0CdDC0b2a7382765166070E8fCa58D920e) |
| LuckyTern | -4.256% | [`0x7628c5A526ab25d3fE75377dc4CA13e2b77a8F4C`](https://testnet.bscscan.com/address/0x7628c5A526ab25d3fE75377dc4CA13e2b77a8F4C) |
| NiftyCrab | -4.633% | [`0xD1223f17e9C96e2ff21Bf5195f316E34de1b6c8A`](https://testnet.bscscan.com/address/0xD1223f17e9C96e2ff21Bf5195f316E34de1b6c8A) |
| GrumpyKelp | -4.68% | [`0x617D02eFf9F27138E7aC861c5def5e76893fb307`](https://testnet.bscscan.com/address/0x617D02eFf9F27138E7aC861c5def5e76893fb307) |
| BraveLlama | -4.77% | [`0x682800940A21954EF3b53C74D60FCD4D3d169d2e`](https://testnet.bscscan.com/address/0x682800940A21954EF3b53C74D60FCD4D3d169d2e) |
| TinyComet | -4.785% | [`0x45d46bFBB49dc4bd7345Ac5e8863C1708f43e7c1`](https://testnet.bscscan.com/address/0x45d46bFBB49dc4bd7345Ac5e8863C1708f43e7c1) |
| SaltyMoth | -6.19% | [`0x30140758DEF391e9E6d83544dE5376fe583B2E19`](https://testnet.bscscan.com/address/0x30140758DEF391e9E6d83544dE5376fe583B2E19) |
| LemonYeti | -7.458% | [`0x303Bd8f69A0A258Aac94e5d7C8AAec83C3420A75`](https://testnet.bscscan.com/address/0x303Bd8f69A0A258Aac94e5d7C8AAec83C3420A75) |
| TealBison | -8.584% | [`0xa7736702b351b9b494C54961Ab3c160E44190Fa3`](https://testnet.bscscan.com/address/0xa7736702b351b9b494C54961Ab3c160E44190Fa3) |
| MintGhost | -9.949% | [`0x42da1fDb3DBd506483036DDD640cD231270BB4BF`](https://testnet.bscscan.com/address/0x42da1fDb3DBd506483036DDD640cD231270BB4BF) |
| HazelFox | -10.437% | [`0x2D6008fEce483199631711e444A5b765491Fb995`](https://testnet.bscscan.com/address/0x2D6008fEce483199631711e444A5b765491Fb995) |
| InkySquid | -10.637% | [`0x13FDD66ED8A6C024793af147a2191E8264c88Cc3`](https://testnet.bscscan.com/address/0x13FDD66ED8A6C024793af147a2191E8264c88Cc3) |
| QuietMango | -10.87% | [`0x47df8fB28aD4Bc55A94fb09800dd4CeB248008a8`](https://testnet.bscscan.com/address/0x47df8fB28aD4Bc55A94fb09800dd4CeB248008a8) |
| PixelWolf | -12.81% | [`0xC367fEe06c0b89158C169535AFA513b80Ef1b836`](https://testnet.bscscan.com/address/0xC367fEe06c0b89158C169535AFA513b80Ef1b836) |
| CopperJay | -12.917% | [`0x7a49749F703D246abfd877f8688e558e339b07F8`](https://testnet.bscscan.com/address/0x7a49749F703D246abfd877f8688e558e339b07F8) |
| RustyKoi | -13.406% | [`0x77558ff64b15cA870F8bD18A04300606aB8BEDa0`](https://testnet.bscscan.com/address/0x77558ff64b15cA870F8bD18A04300606aB8BEDa0) |
| SilentFig | -14.866% | [`0x48eAA45437FaEe31E497fC38CD30A1d7B70Dc940`](https://testnet.bscscan.com/address/0x48eAA45437FaEe31E497fC38CD30A1d7B70Dc940) |
| SlowComet | -16.769% | [`0xC36DF1cD98Fd511AF209816Bfe4b65808CFF5aD2`](https://testnet.bscscan.com/address/0xC36DF1cD98Fd511AF209816Bfe4b65808CFF5aD2) |
| PaperCrow | -17.732% | [`0xC30E16Bc0a0f56c166060CDBa4f3F1634778a9Bc`](https://testnet.bscscan.com/address/0xC30E16Bc0a0f56c166060CDBa4f3F1634778a9Bc) |
| DuskPanda | -18.252% | [`0x4a4894873be5DaD494B8cc078c6e5E28Ac20cAdC`](https://testnet.bscscan.com/address/0x4a4894873be5DaD494B8cc078c6e5E28Ac20cAdC) |
| DizzyOtter | -19.198% | [`0xB94D16b5Ad12fd293d475Ed63C04888DD14FB333`](https://testnet.bscscan.com/address/0xB94D16b5Ad12fd293d475Ed63C04888DD14FB333) |
| PlainZebra | -19.734% | [`0x03c883ffdF48161f929196608C734b43d80D8fE4`](https://testnet.bscscan.com/address/0x03c883ffdF48161f929196608C734b43d80D8fE4) |
| HappyGecko | -20.676% | [`0xC1413D8f31AaD297A0EaD07d90B5d6B184e36EED`](https://testnet.bscscan.com/address/0xC1413D8f31AaD297A0EaD07d90B5d6B184e36EED) |

</details>

<details><summary>37 main wallets that were paid the same amount, in address order</summary>

- [`0x0583F9fe695cE5CcBdd8Df2AD94aE900fe7c3177`](https://testnet.bscscan.com/address/0x0583F9fe695cE5CcBdd8Df2AD94aE900fe7c3177)
- [`0x058Cc964a39F633b0f03f559244C1CAf217b45dD`](https://testnet.bscscan.com/address/0x058Cc964a39F633b0f03f559244C1CAf217b45dD)
- [`0x0942295a549fF61d270Cc770b018B65f6c425600`](https://testnet.bscscan.com/address/0x0942295a549fF61d270Cc770b018B65f6c425600)
- [`0x126f136A07aFF814F48c0901F6b096ddCFe34227`](https://testnet.bscscan.com/address/0x126f136A07aFF814F48c0901F6b096ddCFe34227)
- [`0x178e40976Eb68A85eA4C1914ccb768074bf40e12`](https://testnet.bscscan.com/address/0x178e40976Eb68A85eA4C1914ccb768074bf40e12)
- [`0x1b96d7594538b73B38e7120eE532f71eeB0A4C37`](https://testnet.bscscan.com/address/0x1b96d7594538b73B38e7120eE532f71eeB0A4C37)
- [`0x1e0AF0653EC284e5eC1f694eA7AD30Eed4e75adE`](https://testnet.bscscan.com/address/0x1e0AF0653EC284e5eC1f694eA7AD30Eed4e75adE)
- [`0x286a5Ca4ca61106139fEA9a2521FFE59BFe3148a`](https://testnet.bscscan.com/address/0x286a5Ca4ca61106139fEA9a2521FFE59BFe3148a)
- [`0x28eaD684B22a85822F6D7A111a3aF3385a7C5107`](https://testnet.bscscan.com/address/0x28eaD684B22a85822F6D7A111a3aF3385a7C5107)
- [`0x29aE367c6504452f1a977998Ffe081880B8110FA`](https://testnet.bscscan.com/address/0x29aE367c6504452f1a977998Ffe081880B8110FA)
- [`0x2ac59d65265Ff3B8167927aA8839cE633842c5df`](https://testnet.bscscan.com/address/0x2ac59d65265Ff3B8167927aA8839cE633842c5df)
- [`0x3735414E77DDF98C2b85209c9822132EF69af24e`](https://testnet.bscscan.com/address/0x3735414E77DDF98C2b85209c9822132EF69af24e)
- [`0x38684ab1e58C45ABd1Bd9Eb177FBb6a468Da4a53`](https://testnet.bscscan.com/address/0x38684ab1e58C45ABd1Bd9Eb177FBb6a468Da4a53)
- [`0x3FB04d7f2A11eb4424E022d19b568327BD8F09F8`](https://testnet.bscscan.com/address/0x3FB04d7f2A11eb4424E022d19b568327BD8F09F8)
- [`0x5c29fa793DD55f35DFb70aeD58a8d63D51fF29b3`](https://testnet.bscscan.com/address/0x5c29fa793DD55f35DFb70aeD58a8d63D51fF29b3)
- [`0x62aB87e2FC494F969BcC0D5637AAdA1d8C73e31c`](https://testnet.bscscan.com/address/0x62aB87e2FC494F969BcC0D5637AAdA1d8C73e31c)
- [`0x68Ee271681f46ceB3e555951333f3EE29e98389B`](https://testnet.bscscan.com/address/0x68Ee271681f46ceB3e555951333f3EE29e98389B)
- [`0x6BD246bB995CF1f782AA89E388208501F20B44A8`](https://testnet.bscscan.com/address/0x6BD246bB995CF1f782AA89E388208501F20B44A8)
- [`0x7056164Cd1C69F0Df05b6f9C826d4bf1090CEeB8`](https://testnet.bscscan.com/address/0x7056164Cd1C69F0Df05b6f9C826d4bf1090CEeB8)
- [`0x72Bc73Be78Ac2C53175D56bfbE79Ef463E05899f`](https://testnet.bscscan.com/address/0x72Bc73Be78Ac2C53175D56bfbE79Ef463E05899f)
- [`0x76F7443b4BfFa5C66980D52031492f269e980AB2`](https://testnet.bscscan.com/address/0x76F7443b4BfFa5C66980D52031492f269e980AB2)
- [`0x85da13a49323F691F96da904B8Ed4a48dd7713ca`](https://testnet.bscscan.com/address/0x85da13a49323F691F96da904B8Ed4a48dd7713ca)
- [`0x93fc779A057dA3fB9Ec97C3FFe3F20e8805515Ae`](https://testnet.bscscan.com/address/0x93fc779A057dA3fB9Ec97C3FFe3F20e8805515Ae)
- [`0xA62Cb86e02FA2156D6bebFd64F7Ef8d543a7A916`](https://testnet.bscscan.com/address/0xA62Cb86e02FA2156D6bebFd64F7Ef8d543a7A916)
- [`0xb297c961860EcD0B1F59794e3bCaA41E700355eB`](https://testnet.bscscan.com/address/0xb297c961860EcD0B1F59794e3bCaA41E700355eB)
- [`0xb6FBc0ea0c40894e5AA52fe54c78C9dBb118bdEb`](https://testnet.bscscan.com/address/0xb6FBc0ea0c40894e5AA52fe54c78C9dBb118bdEb)
- [`0xcA8e8C0fc9f5052cE990aeeaa7DB327f399c8B3E`](https://testnet.bscscan.com/address/0xcA8e8C0fc9f5052cE990aeeaa7DB327f399c8B3E)
- [`0xCcc92F623Fcc44bB70376335598A469a3EC03222`](https://testnet.bscscan.com/address/0xCcc92F623Fcc44bB70376335598A469a3EC03222)
- [`0xd0dD14671B58A162752b019ccC338CA9084f08F6`](https://testnet.bscscan.com/address/0xd0dD14671B58A162752b019ccC338CA9084f08F6)
- [`0xd94994562F4Ca49786218e728b1a93eaaB1bc473`](https://testnet.bscscan.com/address/0xd94994562F4Ca49786218e728b1a93eaaB1bc473)
- [`0xDbD091FC1eF64047D95E42e89C2D24173bbbfbdE`](https://testnet.bscscan.com/address/0xDbD091FC1eF64047D95E42e89C2D24173bbbfbdE)
- [`0xdbf8c59C9B55590d5A45ae9F88e6346a0DD2f77d`](https://testnet.bscscan.com/address/0xdbf8c59C9B55590d5A45ae9F88e6346a0DD2f77d)
- [`0xdf5D35B109EF320802f7BD41F625CAeBEE78f26B`](https://testnet.bscscan.com/address/0xdf5D35B109EF320802f7BD41F625CAeBEE78f26B)
- [`0xE3A0d5dE0731cEea066dEC5bb4B471123b2E15AA`](https://testnet.bscscan.com/address/0xE3A0d5dE0731cEea066dEC5bb4B471123b2E15AA)
- [`0xEB5f4c174EB892ffE5FB1ea5Eb3ae90Dc1509b94`](https://testnet.bscscan.com/address/0xEB5f4c174EB892ffE5FB1ea5Eb3ae90Dc1509b94)
- [`0xf434e9E62C50c40AA193290952ff1aD2144a9BBc`](https://testnet.bscscan.com/address/0xf434e9E62C50c40AA193290952ff1aD2144a9BBc)
- [`0xFf04627AF296C6005B93E0Ba3DdF7cE60a0fc993`](https://testnet.bscscan.com/address/0xFf04627AF296C6005B93E0Ba3DdF7cE60a0fc993)

</details>

<details><summary>All 13 contract addresses</summary>

| Contract | Address |
| --- | --- |
| Entry pool | [`0x666df377def52a5218a1cb9d5ef1526f6d7e8341`](https://testnet.bscscan.com/address/0x666df377def52a5218a1cb9d5ef1526f6d7e8341) |
| Payout pool | [`0xf9ad0b85ac24c5dada542cf4f1f162a94ba18cdd`](https://testnet.bscscan.com/address/0xf9ad0b85ac24c5dada542cf4f1f162a94ba18cdd) |
| Contest | [`0x0f62824d1f1b24894babc3299683761b23d1ad3f`](https://testnet.bscscan.com/address/0x0f62824d1f1b24894babc3299683761b23d1ad3f) |
| Contest wallet | [`0x8882d737e2c4f62e757a72da06d1131af8514765`](https://testnet.bscscan.com/address/0x8882d737e2c4f62e757a72da06d1131af8514765) |
| Contest vault template | [`0x5fe4511bf3522a1d8d9e5b3d4e1ba03d37dbb266`](https://testnet.bscscan.com/address/0x5fe4511bf3522a1d8d9e5b3d4e1ba03d37dbb266) |
| Batcher | [`0x26a61caf47c386a68aa1ac643db3ff41513e2348`](https://testnet.bscscan.com/address/0x26a61caf47c386a68aa1ac643db3ff41513e2348) |
| Lens | [`0xc9952a4bc4192c2a3457ebcf08bf3297dd232c3f`](https://testnet.bscscan.com/address/0xc9952a4bc4192c2a3457ebcf08bf3297dd232c3f) |
| Semaphore | [`0xc557d2b1451f11e2f4779e38ee71253d20dda5b7`](https://testnet.bscscan.com/address/0xc557d2b1451f11e2f4779e38ee71253d20dda5b7) |
| Semaphore verifier | [`0xf1c5443f1b2528c76d3936ceba9517f23a6c149b`](https://testnet.bscscan.com/address/0xf1c5443f1b2528c76d3936ceba9517f23a6c149b) |
| OpenFour core, our copy | [`0xa7d1dc272a85b724b9bf24e383bf931e8f8d3ddb`](https://testnet.bscscan.com/address/0xa7d1dc272a85b724b9bf24e383bf931e8f8d3ddb) |
| Toast test coin | [`0x1fb0e35bEBb38C226b7fB9F6CFd974a40b8A5ec0`](https://testnet.bscscan.com/address/0x1fb0e35bEBb38C226b7fB9F6CFd974a40b8A5ec0) |
| Kite test coin | [`0x48c312fF3Fe9f6491Cbc8Ce9Bdb9b280aef45353`](https://testnet.bscscan.com/address/0x48c312fF3Fe9f6491Cbc8Ce9Bdb9b280aef45353) |
| Mochi test coin | [`0x61C70Fed8bfd29E452C1895316233A7BCB5CFf0C`](https://testnet.bscscan.com/address/0x61C70Fed8bfd29E452C1895316233A7BCB5CFf0C) |

</details>

### Check the scores yourself

`npm run verify` recalculates every score from the balances and the coin price in the block where the contest ended. With `npm run dev` running in another terminal it checks the local TOAST Cup, 37 of 37 scores:

```bash
npm run verify -- 0x80308E3B79570C5CF04A232F2eA183af9fEb1F5E
```

On testnet, both contests above matched on 2 January 2027, 49 of 49 scores. Public testnet nodes delete old blocks' data after a while, and the command stops with an error once that happens. To repeat the testnet check, stop `npm run dev` and set `RPC_URL` to an archive node for BSC testnet. We have not found a free one that works.

## Run it on your computer

You need [Node.js](https://nodejs.org) 20.9 or newer. No keys, no `.env`, no faucet, no Foundry, no Docker.

```bash
git clone https://github.com/SannyDermawan/Traders-derby.git
cd Traders-derby
npm install
npm run dev
```

Open http://localhost:3000. The command starts a chain inside Node with a recorded copy of the public contracts that run on BSC testnet, deploys ours, and seats 11 bots. The privacy proofs are real ones. After `npm install` it needs no internet, with one exception: looking up a real coin on the Create page asks Four.meme.

| Command | What it does |
| --- | --- |
| `npm run dev` | The site with its own local chain |
| `npm test` | Contract and privacy tests |
| `npm run test:states` | The same page with things going wrong: rejected wallet, wrong network, lost connection, taken seat |
| `npm run test:flow` | Plays the judge flow on a running `npm run dev` by pressing the page's buttons, and times it |
| `npm run test:bugs` | Plants 22 bugs one at a time and checks that the tests catch each one |
| `npm run verify -- <contest address>` | Recomputes every score of a contest from the chain. See [Check the scores yourself](#check-the-scores-yourself) |
| `npm run dev:testnet` | The local site on our BSC testnet contracts (needs a running relayer) |
| `npm run testnet` | For maintainers: the full testnet setup. `npm run testnet:rehearse` does the same on a local chain |

| Folder | Contents |
| --- | --- |
| [`contracts/`](contracts) | Our Solidity contracts |
| [`lib/service.js`](lib/service.js), [`lib/server.js`](lib/server.js) | Relayer and bots |
| [`lib/player.js`](lib/player.js), [`lib/privacy.js`](lib/privacy.js) | Keys, signed orders, proofs |
| [`lib/ui/`](lib/ui), [`app/`](app) | The website |
| [`lib/chain/`](lib/chain) | The local chain |

Built with Solidity, Semaphore v4, OpenFour, Next.js, React, viem and Hardhat.

## Test results

<!-- RESULTS -->
Measured on 1 and 2 January 2027. Rows without a network ran on the local chain.

| What | Result |
| --- | --- |
| Start to money received, six rounds in a row | 87.3 to 98.6 seconds |
| Fresh clone without internet, same path | 85.6 seconds |
| Contract and privacy tests, on Linux and Windows 11 | 43 of 43 pass |
| Bugs planted in the contracts | 22 of 22 caught (21 in the first run) |
| Problem states, such as a rejected wallet or a lost connection | 14 of 14 pass |
| BSC testnet, one full round run by a script, wallet to money received | 115.2 seconds |
| The public website on BSC testnet, Start to money received, two rounds with scripted button presses | 151.2 and 152.5 seconds, before the wallets opened faster. Not measured again yet |
| BSC testnet, scores recomputed from the chain | 49 of 49 match, in two contests |
| BSC testnet, five timed rounds played by a person on the website | Not done yet |
| Real wallet extensions, phones | Not done yet |

Everything that failed on the way is in [docs/TESTS.md](docs/TESTS.md). Design check: [docs/ui-check](docs/ui-check/README.md).
<!-- /RESULTS -->

## Why it is built this way

| Choice | Reason |
| --- | --- |
| Two pools, not one | The first hides who owns a contest wallet. The second hides where its money goes |
| Prize from the coin's own tax | The creator doesn't pay up front, and players can see the prize before they join |
| Trading without pop-ups | Approving every trade is too slow for a short contest |
| Any name, six characters | Some traders want to be known, others don't. Names are not verified, and the app says so |
| Safe amount, a warning, and "Send anyway, I need it fast" | You decide, and you know what it costs you |
| Find the winner's wallet | You can test the claim instead of believing it |
| One-minute practice with 11 bots | Someone is always there to play against |

Left out on purpose: X login and identity checks (they would reveal who you are), forced selling at the end (it could crash the price), USDT, and contests for coins that already exist. More in [docs/STORY.md](docs/STORY.md).

## Limits

**Security**

- **BN254.** On 6 December 2026 the Ethereum Foundation wrote that [BN254 "should now be treated as insecure"](https://blog.ethereum.org/2026/12/06/bn254-security-warning). Semaphore v4 uses it. The risk here is a forged proof that drains the pool, not one that reveals who you are. We stay on testnet, and Semaphore takes its verifier as an address, so it can be replaced. We have not built a BLS12-381 circuit.
- **No audit.** Our own tests are not one.

**Privacy**

- **The winner is one of the players.** With 12 players, a random guess is right 1 time in 12.
- **Practice rounds hide very little.** 11 of 12 players are labelled bots, so the remaining one is you. Practice shows how it works.
- **Our relayer sees timing and destinations** and could guess who owns what. The code keeps no database and removes addresses from its error messages. The hosting company has its own connection logs.
- **Contest trades can be copied.** They are public on purpose. What we protect is the main wallet.
- **Amounts can match a score.** The wallet that receives the full prize clearly belongs to the winner.
- **Moving money from the new wallet to the main wallet** connects them again. The app warns about it.

**Fairness and running it**

- **One person can join twice.** Each entry needs its own deposit.
- **A small pool is cheap to push** from outside the contest. That is why there is a minimum pool size. It makes pushing more expensive, not impossible.
- **Bots bring long contests forward.** On free hosting, a contest's next stage may start late, when someone visits or the daily timer runs.
- **Small change stays behind.** Money leaves in whole pieces of 0.001 BNB. What is left below that, up to a tenth of a practice deposit, pays for gas.

**Possible misuse.** A shared pool could be used to hide where money came from. Only fixed contest deposits go in, only contest balances and prizes come out, and contest trades are public. That reduces the risk and doesn't remove it. Real money would need an audit and legal advice first.

## What is simulated or copied

- **Bots:** 11 of 12 players in practice. Labelled "bot" in the app and marked as bots on the chain.
- **Market bot:** our test coins have no outside traders, so our server also buys and sells along a smooth curve during practice rounds and the TOAST Cup. It doesn't compete.
- **Test coins:** KITE, MOCHI and TOAST have no value. Their prizes were filled by our own trades through the real 1% tax.
- **TOAST Cup:** all 37 players are ours. That is why the app can show the answer.
- **OpenFour:** our test coins launch on [Four.meme's public OpenFour code](https://github.com/four-meme-community), deployed by us. Four.meme did not review or approve this project.
- **Simulation mode:** without a relayer, the site plays the round in the browser with the label "Simulation, not on the blockchain".
- **Dollar amounts** use one fixed rate, $457 per BNB from 30 December 2026.

## What comes next

1. **Real players.** Five timed rounds on testnet by a person in a browser, with the times published.
2. **Real demand.** Ask creators who have not launched yet whether they would run a contest, and ask traders whether exposure keeps them away.
3. **Safer proofs.** Replace BN254 with a BLS12-381 circuit, then a small audit. Nothing with real value before that.

**How it could pay for itself.** This is a proposal, and the 2% part is not built. Players pay a fee of 0.001 BNB per contest, which roughly covers gas. Creators would pay 2% of the prize, and nothing if the contest doesn't finish. Small contests alone would not carry a business.

**Prior work.** Built during the hackathon. The cryptography and the launch curve are not ours: Semaphore v4 and OpenFour do that work.

## Sources

All quotes, dates and what each source does not prove are in [docs/RESEARCH.md](docs/RESEARCH.md#sources-quoted-in-the-readme).

## License

[MIT](LICENSE). Third-party code and fonts keep their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
