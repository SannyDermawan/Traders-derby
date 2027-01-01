# Test record

Exactly as it ran. "Not done" means not done. Machine: Linux container, 4 cores, Node.js 22. Date: 1 January 2027 unless noted.

| What | Result |
| --- | --- |
| Contract tests, `npm test` | 33 of 33 pass |
| Privacy tests, `npm test` | 10 of 10 pass |
| Full testnet setup rehearsed on a local chain, `npm run testnet:rehearse` | Finished: 37-player TOAST Cup, one 12-player round, contests open. 345 transactions, 0.068 BNB gas, at most 0.287 BNB in use |
| Recompute the local TOAST Cup, `npm run verify` | 37 of 37 scores match, same winner |
| BSC testnet | **Not done yet** |
| A real browser and real wallet extensions | **Not done yet** |
