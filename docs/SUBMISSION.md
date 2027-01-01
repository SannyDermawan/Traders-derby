# Submission sheet

Everything the forms ask for, ready to copy. Nothing has been submitted.

| Field | Text |
| --- | --- |
| Project name | Traders Derby |
| Track | Four.meme: Private Moves, Public Memes |
| One sentence | Win trading contests on Four.meme coins while your main wallet stays private. |
| Code | https://github.com/SannyDermawan/Traders-derby |
| Website | <!-- SITE -->pending<!-- /SITE --> |
| Video, 2 to 3 minutes | **Pending.** The owner makes it |
| X post | **Pending.** Texts in [X-POST.md](X-POST.md) |
| Network | BSC testnet, chain 97 |
| License | MIT, third-party list in [THIRD_PARTY.md](../THIRD_PARTY.md) |

## Description

Meme traders on Four.meme want to win and be known. But every transaction on BNB Chain is public. Once people find your main wallet, they can see what you hold and copy your moves. That is why some traders use a second account. Traders Derby protects their privacy: join a Four.meme coin contest and prove your result without revealing your main wallet.

Every player pays the same amount into one pool and trades from a contest wallet that the pool funds after a membership proof. Trades and scores stay public, so anyone can recompute who won. Results and prizes leave through a second pool in equal pieces, to any address the player chooses. The prize comes from the coin's own 1% tax through a Four.meme OpenFour template, and entry can't open until all of it is collected.

## What stays private, who can still see it, how to check

- **Private:** which main wallet owns which contest wallet, and which main wallet is behind the address that receives the money.
- **Who can still see it:** the player. Our relayer can guess it from timing and connections.
- **Public:** the list of main wallets that joined, every contest trade, every score, and where pieces of the payout go.
- **Check it:** `npm run verify -- <contest address>` recomputes the scores. The prize and both pool totals are readable in the contracts.

## Partner form: OpenFour Builder Form

| Question | Draft |
| --- | --- |
| What do you want to build? | Trading contests for coins launched with OpenFour. The coin's tax fills the prize, and players join without linking their main wallet to their result |
| Idea in one sentence | Win trading contests on Four.meme coins while your main wallet stays private |
| Taking part in the privacy hackathon? | Yes |
| Biggest challenge | The proof library we use relies on BN254, which the Ethereum Foundation now calls insecure. Moving to BLS12-381 comes before anything with real value |
| Support needed | Feedback from coin creators who have not launched yet, and a review of our vault template |

Team name and contact are for the owner to fill in.

## Contracts and transactions on BSC testnet

**Pending.** Filled in after the testnet run: contract addresses, TOAST Cup, and the hashes of one full round (deposit, 12 wallets opened, buy, sell, scores, cash-out, payout). Hashes from earlier research are not used as proof.

## Labels

Bots, the market bot, test coins, our own copy of OpenFour, the all-ours TOAST Cup and simulation mode are listed in the README under "What is simulated or copied".
