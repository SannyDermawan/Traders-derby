# Research log

What we checked, what we found, where, and when. Dates are the day the page or the chain was read.

## Hackathon rules

| Date | Checked | Result |
| --- | --- | --- |
| 1 Jan 2027 | [Official page](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) | Submissions 15 December 2026, 12:00 to 15 January 2027, 23:59. The Four.meme track deadline still reads "Pending". Weights shown: 30, 25, 20, 15, 10 |
| 1 Jan 2027 | [Partner form for the track](https://forms.gle/PHLkDp7UPaMd7tog8) | Asks for contact, idea, and support needed. Shows no deadline. Not submitted |
| 1 Jan 2027 | [OpenFour Builder Guide](https://app.notion.com/p/OpenFour-Builder-Guide-41c82432581b808f939ec82bfda3b890) | No change that affects this project |
| 1 Jan 2027 | The track's announcement on X | **Not read.** X refuses automated readers |

## Sources quoted in the README

All opened again on 1 January 2027. Some came back as a stored copy a day or more old.

| Source | What it says | How we may use it |
| --- | --- | --- |
| [BNB Chain blog](https://www.bnbchain.org/en/blog/bnb-trenching-szn-is-back-win-a-share-of-200k-on-flap-and-four-meme), 21 Aug 2026 | 10-day contest with Four.meme, 100,000 USDT, top 150 traders each day | Shows that such contests exist. Not that anyone wants private ones |
| [The Oracle by Polymarket](https://news.polymarket.com/p/copytrade-wars), 22 Sep 2025 | "Top traders now have secondary and tertiary accounts". Also: "some whales love the clout" | Prediction market, not meme coins, and not all traders |
| [The Oracle by Polymarket](https://news.polymarket.com/p/copycat), 24 Apr 2026 | The co-founder of Stand says traders they interviewed "run secondary or tertiary accounts" | One toolmaker's account, not a survey |
| [The Block](https://www.theblock.co/news/defi/2026-08-01-bnb-chain-pursuing-legal-action-against-former-employee-over-memecoin-launched-from-tutorial-wallet-410351), 1 Aug 2026 | Analysts tied four new wallets to one person. The Block could not verify it independently | Shows that new wallets leave traces. An alleged insider case, which we don't defend |
| [arXiv 2601.08641](https://arxiv.org/abs/2601.08641), 13 Jan 2026 | "Copy trading has become the dominant entry strategy in meme coin markets." | Abstract only. We quote no number from it |
| [Ethereum Foundation](https://blog.ethereum.org/2026/12/06/bn254-security-warning), 6 Dec 2026 | "BN254 should now be treated as insecure, including against classical, non-quantum attackers." | Semaphore v4 uses BN254. See Limits in the README |

## 300 wallets

Question: when Four.meme traders use a new wallet, can you see where its money came from?

- **Sample:** 300 random wallets that bought or sold on Four.meme, from 42 time windows across 22 to 29 December 2026. Contracts left out. The rules were written down before looking at results.
- **New wallet:** less than 7 days old at the time of the trade. There were 61.
- **Source of funds:** the first BNB transfer into the wallet. "Ordinary wallet" means not a contract and fewer than 1,000 outgoing transactions. Everything busier counts as a service, such as an exchange.
- **Result:** 46 of 61 (75%, 95% interval 63 to 84%) were funded directly by an ordinary wallet.
- **Limit:** we did not prove that the two wallets have the same owner.

## Technical checks

| Checked | Result |
| --- | --- |
| OpenFour on a local chain | Coins launch with the tax preset `1778027615723`. Selling pays native BNB by default, so contest wallets ask for WBNB |
| Cost of a round trip on the curve | About 4%: 1% tax and about 1% launchpad fee on each side |
| Membership proof, tree depth 16 | About 0.7 s on a 4-core Linux server. Not measured on a phone |
| One proof per core or one proof on all cores | One per core is about twice as fast for 11 bots |
| Two signatures of the same message | Must be identical, or the contest key can't be recovered. The app checks this every time |
