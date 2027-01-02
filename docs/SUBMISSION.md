# Submission sheet

Everything the forms ask for, ready to copy. Nothing has been submitted.

| Field | Text |
| --- | --- |
| Project name | Traders Derby |
| Track | Four.meme: Private Moves, Public Memes |
| One sentence | Win trading contests on Four.meme coins while your main wallet stays private. |
| Code | https://github.com/SannyDermawan/Traders-derby |
| Website | https://traders-derby.vercel.app |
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

Deployed on 2 January 2027. All of these are new transactions from this project. Hashes from earlier research are not used as proof.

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

One full 12-player round (the player and the 11 bots are ours), contest [`0x002437E208Ff6517E59377409B5AAD9636F24dF2`](https://testnet.bscscan.com/address/0x002437E208Ff6517E59377409B5AAD9636F24dF2):

| Step | Transaction | Seconds from the start |
| --- | --- | --- |
| Main wallet pays the deposit | [`0xd9ce3293…2feb58`](https://testnet.bscscan.com/tx/0xd9ce3293652fa1102a389e65cd711a0964b2f1e960b08f9720b22a977a2feb58) | 10.8 |
| 12 contest wallets open together | [`0xb540516a…45fede`](https://testnet.bscscan.com/tx/0xb540516a52004a496c67113f106b22dec3d56784bd3893fe60bf3f932f45fede) | 18.4 |
| Buy | [`0xf15cbb2f…a95e86`](https://testnet.bscscan.com/tx/0xf15cbb2f27f38fb49c7aa31fc7b63acb039053b4f9306a19ce31864722a95e86) | |
| Sell | [`0x3879ff91…bb95bd`](https://testnet.bscscan.com/tx/0x3879ff91601200f7af90fab5ff8f14ac21f80335a9b5044a03fffad7c5bb95bd) | |
| Scores are written | [`0xd030d93c…616ac6`](https://testnet.bscscan.com/tx/0xd030d93c77dfa41cb97cbd145bf14c00fd245ba7ea2e0bddef39a4fc39616ac6) | 78.6 |
| Cash-out into the payout pool | [`0x717a4560…8358ca`](https://testnet.bscscan.com/tx/0x717a456061a99928692de397f4572f0e7449a5ccf077ed7972f588e9998358ca), [`0x76230b40…1a7bbb`](https://testnet.bscscan.com/tx/0x76230b406707be9b6915a633b7919a1047e7f8e788719e0281a4a522701a7bbb), [`0x99656cbd…349c83`](https://testnet.bscscan.com/tx/0x99656cbdc8335378168f42e0bea8235aa6d6ad74db59e5e0c0f78055b9349c83), [`0xef9e9891…017975`](https://testnet.bscscan.com/tx/0xef9e989122c36d1a1a89441fbdad2bd3f1f951e5e18c709357cbd11138017975) | 90 |
| Paid to a new wallet | [`0x9a59ee3f…dad4d2`](https://testnet.bscscan.com/tx/0x9a59ee3f74324de771de75c984475d598b7a55696cbc09a980892e4005dad4d2), [`0xff035d13…1a840f`](https://testnet.bscscan.com/tx/0xff035d13e9d6fd380a4df85d794bd921f92b28decbb6b1b349321a23511a840f), [`0x669cb672…141828`](https://testnet.bscscan.com/tx/0x669cb6724923c3f633fc6deae32bf7f3f723f0d75833891fe79ce51332141828) | 115.2 |

The new wallet [`0x11490c3cdb6C2f9E64D944e57efD9B04DdD69de4`](https://testnet.bscscan.com/address/0x11490c3cdb6C2f9E64D944e57efD9B04DdD69de4) received 0.00045 tBNB. Our player finished 4th of 12 with -1.644%.

TOAST Cup with 37 test players: [`0xDb2255Ee9782047ffA2a04aeBebcCc938eB0b624`](https://testnet.bscscan.com/address/0xDb2255Ee9782047ffA2a04aeBebcCc938eB0b624)

## Labels

Bots, the market bot, test coins, our own copy of OpenFour, the all-ours TOAST Cup and simulation mode are listed in the README under "What is simulated or copied".
