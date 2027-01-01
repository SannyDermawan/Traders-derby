# Decisions along the way

Short notes on choices that are not obvious from the code.

- **Two pools, not one.** The first hides who owns a contest wallet. The second hides where its money goes. One pool would leave the prize pointing at a main wallet.
- **The prize goes to a new wallet by default.** The list of players is public, so a main wallet that suddenly gets 0.50 BNB gives itself away.
- **Contest wallets don't connect to websites.** They are small contracts that do two things: trade one coin by signed order, and cash out into the pool. This keeps starting amounts equal and lets scores ignore gifts.
- **Cash-outs go in together.** When one player cashes out, the relayer cashes out every bot in the same step and then makes the coupon list usable once. Otherwise the first withdrawal after a cash-out would be easy to match.
- **One tree depth, 16, for both pools.** The proving file stays 3.4 MB and ships with the repo, so nothing comes from a third party while you play.
- **The local chain calls itself 97.** OpenFour's vault template checks the chain id. It also means signed orders look the same as on testnet.
- **The local world is a recording.** Running the 37-player TOAST Cup takes minutes of proving. `npm run dev` replays the recorded transactions in about 3 seconds instead. They are normal transactions, and every contract checks them again.
- **That recording broke once.** We first shifted its times to "a few minutes ago". Signed orders in it then expired, and a fresh start failed 20 minutes after recording. It now replays at the original times, and the clock jumps forward afterwards.
- **A market bot.** With only 12 small players on a test coin, fees pushed every result below zero and the round was dull. Our server now also trades along a smooth curve. It is listed under what is simulated.
- **Testnet amounts are smaller.** A normal faucet claim should be enough, so the testnet contracts use smaller amounts than the local chain. The app reads all amounts from the contracts.
- **Practice prize of one small piece.** Enough to show the prize path without using up test BNB.
- **Long contests start with our bots inside.** A contest needs 12 players. The bots are labelled, and the privacy they add is not real.
- **Donations stay stuck.** BNB or coins sent to a contest wallet from outside never count and can't be taken out. Counting them would let people buy a score.
