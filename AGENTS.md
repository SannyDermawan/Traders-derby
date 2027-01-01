# For coding agents and maintainers

## Install and run

```bash
npm install
npm run dev        # http://localhost:3000, local chain included, no keys
```

Node.js 20.9 or newer. Plain JavaScript (ES modules), Next.js App Router, no TypeScript and no code generation step.

## Test

```bash
npm test                         # contracts and privacy, about 90 seconds
npm run test:bugs                # 22 planted bugs, several minutes
npm run test:flow                # needs `npm run dev` in another terminal
npm run test:flow -- --simulation
npm run test:states              # needs `npm run dev` too
npm run verify -- <contest address>
npm run testnet:rehearse         # the testnet setup on a local chain, about 6 minutes
npm run build
```

After a change in `contracts/`, run `npm run compile`, then `npm run seed:local` if storage or calls changed.

## Environment variables

None are needed for `npm run dev`. Names only, never commit values:

| Name | Used by |
| --- | --- |
| `TESTNET_DEPLOYER_KEY` | `npm run testnet`, and the deployed site's relayer. A wallet that holds test BNB only |
| `BSC_TESTNET_RPC_URL` | Optional. Another BSC testnet RPC |
| `DERBY_RELAYER` | Optional. Public site whose relayer a local copy should use |
| `RPC_URL` | Optional. RPC for `npm run verify` |

## Rules for this repository

- Chain 97 only. `assertTestnet` refuses everything else. Don't add a mainnet path.
- A player's private key or seed never goes into a request, a log or an error message.
- Deposits never go straight to a contest wallet.
- Bots, test coins and simulated data keep their labels. Anything from `backend.sim.js` shows the simulation label.
- The markup in `app/markup` is the approved design. Change behaviour in `lib/ui`, not the layout.
- The local chain replays `lib/chain/seed.json.gz` at the recorded times, because signed orders in it expire.
- `.github/workflows/testnet.yml` is started by a person only. Don't add triggers.
