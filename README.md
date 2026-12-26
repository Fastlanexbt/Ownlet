# Ownlet

**Send a real US stock the way you send money: a link, one tap, and the share is theirs.** No wallet to set up, no fees. The stock's own rules are checked on chain before it lands, so it only reaches someone allowed to hold it. Built on Stellar.

**Live app:** https://ownlet.vercel.app · **Contracts:** Stellar testnet ([list](#proof-the-contracts)) · **Check everything in one command:** `npm run verify`

![Ownlet: the home page with the latest claimed gift, read live from the vault](docs/screenshots/00-landing-desktop.png)

## Judges: start here

| Time | Do this | What you should see |
|---|---|---|
| 1 min | Open the [live app](https://ownlet.vercel.app/send) on one browser or phone. Create a passkey wallet, verify as **Nigeria**, take the 5 test shares, make a gift link. | A share certificate and a link. The shares are locked in the vault. |
| 1 min | Open the link on a **second** browser. Verify as **United States** and claim. | *Refused on chain*: the stock's country rule (#387). Nothing moves; the gift keeps waiting. |
| 1 min | Open the same link on a **third** browser. Verify as **Nigeria** and claim. | *The share is yours*, with the time from opening the link to owning it. No XLM needed, no fee paid. |
| 2 min | `git clone https://github.com/Fastlanexbt/Ownlet && cd Ownlet && npm install && npm run verify` | Read-only checks against testnet: contracts live, the vault code matches this repo, the stock's rules refuse and allow live, every gift accounted for, every transaction in `docs/` real. No keys needed. |
| 5 min | `npm run attacks` (and `npm run attack:passkey` if you have Chrome) | Fresh throwaway accounts try to break it. Every attack is refused. No keys needed. |

Each browser profile is a separate person: a private window, another browser, or another phone all work.

## What is real, and what is a stand-in

- **Real, on Stellar testnet:** the gift vault, OpenZeppelin's regulated-token contracts, the passkey wallets, the fee sponsor, every transfer and every refusal. The app talks only to the chain and to three small server routes.
- **The stock is a test asset.** `tNVDA` is issued with the same OpenZeppelin regulated-token contracts a real issuer would use, and it has no value. Real tokenized US stocks are not on Stellar yet: [DTCC expects DTC-tokenized assets on Stellar in the first half of 2027](https://www.dtcc.com/news/2026/may/27/tokenization-service-to-connect-with-stellar-public-blockchain-as-dtc-advances-multi-chain-strategy). Ownlet works with any token built on this standard (ERC-3643 / SEP-57); pointing it at a real issuer's token is a configuration change.
- **Verification is a demo.** On testnet you declare your country and the issuer service registers it: an identity contract, a KYC claim signed by the issuer's key, and a registry entry with your country. In production, that step is where a KYC provider's result goes. Everything after it (the checks on every transfer) is the production path.

## The problem

**A tokenized stock can't legally go to everyone.** Today's tokenized US stocks are geo-restricted: [Kraken's xStocks are not available in the United States, Canada, the UK or Australia](https://support.kraken.com/gb/articles/xstocks-availability). A gift link that ignored those rules would be a compliance problem for the issuer and a dead end for the recipient. Ownlet doesn't decide who may receive a share: **the stock's own contracts decide**, on the transfer out of the vault. If the recipient isn't allowed, the claim is undone and the gift keeps waiting.

**Gifts that are never used are money lost.** [47% of US adults had at least one unspent gift card or voucher, worth $187 on average and $23 billion in total](https://www.thenationalnews.com/business/economy/2023/12/28/heres-what-happens-to-the-billions-in-gift-cards-that-go-unspent-each-christmas). An Ownlet gift that isn't claimed by the date the sender chose goes back to the sender. Anyone can trigger that refund, and the contract can only send the tokens to the sender.

**Owning a share starts with an account.** The person you want to give a share to usually has no brokerage account and no crypto wallet. With Ownlet they open a link, use their phone's passkey, and own the share; Ownlet pays every network fee.

## How it works

```mermaid
sequenceDiagram
    participant S as Sender (passkey wallet)
    participant V as Ownlet vault
    participant T as Stock contract (OpenZeppelin RWA)
    participant R as Recipient (passkey wallet)
    S->>V: create(amount, link key's public half, expiry, note)
    V->>T: transfer sender → vault (stock checks the vault is an approved holder)
    Note over S,R: The link carries the link key after the #. It never reaches a server.
    R->>V: claim(gift, recipient, link-key signature) + recipient's passkey approval
    V->>T: transfer vault → recipient
    T-->>V: identity verified? country allowed? any rule module refuses → whole claim reverts
    Note over V: Not claimed by the expiry → refund(gift): anyone may call, tokens only go to the sender
```

- **The link key.** Each gift has its own Ed25519 key. The vault stores only its public half. The secret is in the link after the `#`, which browsers never send to a server, and it signs a message that names the vault, the gift and the recipient, so a signature can't be reused for another wallet, gift or vault.
- **Two approvals to claim.** The link-key signature proves you hold the link; the recipient's own passkey proves the wallet is yours. Neither alone is enough.
- **The stock's rules run on the claim.** The vault calls the stock's `transfer`. OpenZeppelin's regulated token checks that both sides are verified holders and runs the compliance modules; here, a country rule that blocks residents of the US, Canada, the UK and Australia. A refusal reverts the whole claim, so the gift stays open in the vault.
- **No admin.** The vault has no owner, no upgrade, no pause and no withdraw function (`npm run verify` lists its functions from the on-chain code). Through the vault, nobody, including Ownlet, can move a gift except the claim, the sender's cancel, or the refund to the sender after expiry. The stock's issuer keeps the powers a regulated token gives it over every holder, the vault included (freezing, forced transfers); on testnet Ownlet also plays the issuer. See [docs/security.md](docs/security.md).
- **No fees for users.** Passkey wallets are OpenZeppelin smart accounts made with Stellar's Smart Account Kit. The kit sends `{ function, approvals }` to Ownlet's relay, which pays the fee. The relay only pays for two things: deploying the approved wallet code, and Ownlet vault calls for the Ownlet stock. It refuses any approval that would borrow the sponsor's own signature.

## Proof: the contracts

<!-- contracts:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
| Contract | Address |
|---|---|
| Ownlet gift vault (this repo). No admin, no upgrade. | [`CBGR5I…3YYK`](https://stellar.expert/explorer/testnet/contract/CBGR5IP33ZVPPOYH4XW26XGXZ3PV4LRASGENGNKIZD36GUPCXZN33YYK) |
| tNVDA, the test stock: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CCZ24Q…BOWQ`](https://stellar.expert/explorer/testnet/contract/CCZ24QOIBCK3LI6ZCW5LJVAL6F5PJ2BYKTQLBLXPQXKKLWOOTIGJBOWQ) |
| Wallet → verified identity + country of residence | [`CBUSAC…JM6G`](https://stellar.expert/explorer/testnet/contract/CBUSAC5PYECNXFBCBJO572BCCMVX6Q463W3LMSXBTT7GLJD3QR3AJM6G) |
| Checks a wallet holds a valid KYC claim from a trusted issuer | [`CCL754…P5NV`](https://stellar.expert/explorer/testnet/contract/CCL754JZ67F667LMCIOL4BLNECPCXK2VWTDIREW7LBOMPRBAASCOP5NV) |
| Runs the stock's rule modules on every transfer | [`CDEG4Q…XAZK`](https://stellar.expert/explorer/testnet/contract/CDEG4QBJV5K4HHOJK7MFRLOMYVNF4QN7BPIYAK3IFTJM7UHOQX4QXAZK) |
| Blocks residents of 840, 124, 826, 36 (US, Canada, UK, Australia) | [`CA2DZD…C5IL`](https://stellar.expert/explorer/testnet/contract/CA2DZD5GNUOQ3MQOYZU3SLOLQL5V3LM6OE22DOVUNXNBOOS2HQ3WC5IL) |
| Which claims are required and who may sign them | [`CCO7SD…OBLI`](https://stellar.expert/explorer/testnet/contract/CCO7SDLSDXREROLT4CKLFUXUKD5BVTXKXIZITWRV4WZ3QBD2RM7ROBLI) |
| Verifies the issuer's signature on each KYC claim | [`CBUR46…S5OB`](https://stellar.expert/explorer/testnet/contract/CBUR465Z7EFSBHRS6INBZ4BLRPNJTMCLDNEUW2YZSAR66IKGAMHMS5OB) |

Deployed 2026-12-25 from OpenZeppelin `stellar-contracts` @ `bb10b0a`; vault code hash `9680e60580180ddb…` (CI rebuilds it and compares).
<!-- contracts:end -->

A public **probe gift** (its link key is published in [deployments/testnet.json](deployments/testnet.json) on purpose) lets anyone simulate claims against the live contracts without keys: to an unverified wallet (refused, #321), to a verified US resident (refused, #387) and to a verified Nigeria resident (allowed). `npm run verify` does exactly that.

## Measured

<!-- measured:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
| What | Measured | Paid by |
|---|---|---|
| New user: open the link → owns the share (new passkey wallet, verification, claim) | **25 s** | |
| Create a passkey wallet | 3.8 s, 0.011 XLM | Ownlet sponsor |
| Issuer verification (identity, KYC claim, registry: 3 transactions) | 17.3 s, 0.015 XLM | Issuer |
| Create a gift link (lock shares in the vault) | 4.9 s, 0.038 XLM | Ownlet sponsor |
| Claim a gift | 0.060 XLM | Ownlet sponsor |
| **Sponsor cost to onboard a recipient and deliver a gift** | **0.072 XLM** | Ownlet sponsor |

Measured by `npm run e2e` on 2026-12-26 against ownlet.vercel.app: three browsers, each with its own passkey device; 8 of 8 checks passed. Fees are the amounts actually charged on chain, read back from each transaction ([docs/e2e.json](docs/e2e.json)).
<!-- measured:end -->

## We attacked it first

<!-- attacks:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
**27 of 27 attacks refused.** Controls, run in the same suites, went through: the right link key claims ([6faa8cac…](https://stellar.expert/explorer/testnet/tx/6faa8cac461f11318108c585a8801e66fe4061d2ae513a0bea059823638ce8fe)), a verified Nigeria resident is allowed, and the wallet's own passkey claims ([34d3e834…](https://stellar.expert/explorer/testnet/tx/34d3e834988c562523aae5a5fb5eedbbdfb75b940cfbfe5620c6ac95025e35d4)).

| Target | Attack | Result |
|---|---|---|
| Stock rules | claim to an unverified wallet | refused: Error(Contract, #321) |
| Stock rules | claim to a verified wallet resident in the US (blocked country) | refused: Error(Contract, #387) |
| Vault | claim with a wrong link key | refused: Error(Crypto, InvalidInput) |
| Vault | reuse Bob's claim signature to claim for Mallory | refused: Error(Crypto, InvalidInput) |
| Vault | a stranger cancels someone else's gift | refused: failed on chain (missing the sender's approval) [c8ee18a6…](https://stellar.expert/explorer/testnet/tx/c8ee18a69744ee1a64ed0831135c6c430821a01d4a6a5264ba4679a43f7495b8) |
| Vault | refund before expiry | refused: Error(Contract, #4) |
| Vault | reuse a link key for a second gift | refused: Error(Contract, #8) |
| Vault | gift that expires in a minute (below the 1 hour minimum) | refused: Error(Contract, #6) |
| Vault | create a gift from someone else's balance | refused: failed on chain (missing the owner's approval) [7ca8a431…](https://stellar.expert/explorer/testnet/tx/7ca8a43190c65f5edb7a1e438c7bb3f08e866dc7b334ec8ba9e746ba30d8aa47) |
| Vault | call "upgrade" to seize funds or change the code | refused: no such function |
| Vault | call "set_admin" to seize funds or change the code | refused: no such function |
| Vault | call "withdraw" to seize funds or change the code | refused: no such function |
| Vault | call "transfer_admin" to seize funds or change the code | refused: no such function |
| Vault | claim the same gift twice | refused: Error(Contract, #2) |
| Sponsor relay | move the sponsor's XLM to an attacker | refused: HTTP 403, The relay only pays for Ownlet gift actions. |
| Sponsor relay | gift from the sponsor's own account (source-account approval) | refused: HTTP 403, Only passkey wallets can send through the relay. |
| Sponsor relay | gift of the sponsor's XLM through the vault | refused: HTTP 403, Gifts through the relay are limited to the Ownlet test stock. |
| Sponsor relay | claim into an ordinary account (relay serves passkey wallets only) | refused: HTTP 403, Only passkey wallets can claim through the relay. |
| Sponsor relay | any approval that borrows the sponsor's signature | refused: HTTP 403, Every approval must come from your own wallet. |
| Sponsor relay | deploy arbitrary contract code | refused: HTTP 403, Unsupported action. |
| Sponsor relay | call the stock contract directly | refused: HTTP 403, The relay only pays for Ownlet gift actions. |
| Sponsor relay | hand the sponsor a ready-signed transaction | refused: HTTP 400, Signed transactions are not relayed; send { func, auth }. |
| Issuer API | verify an ordinary account (not a passkey wallet) | refused: HTTP 400, Only Ownlet passkey wallets can be verified here. |
| Issuer API | verify an arbitrary contract | refused: HTTP 400, Only Ownlet passkey wallets can be verified here. |
| Issuer API | declare a country that is not on the list | refused: HTTP 400, Pick a country from the list. |
| Issuer API | take test shares into an ordinary account | refused: HTTP 400, Only Ownlet passkey wallets can get test shares. |
| Passkey wallet | another wallet's passkey signs a claim into your wallet (submitted on chain) | refused: failed on chain [b55d859e…](https://stellar.expert/explorer/testnet/tx/b55d859e47c486373e92278ec63ed2565287c0faa9908a36856eb629866c61f7) |

Run on 2026-12-26 by `npm run attacks` and `npm run attack:passkey` ([docs/attacks.md](docs/attacks.md), [docs/passkey-attack.txt](docs/passkey-attack.txt)). Neither needs secrets.
<!-- attacks:end -->

The contract's own tests cover the same ground offline: 13 tests in [contracts/vault/src/test.rs](contracts/vault/src/test.rs), including a stand-in regulated token that refuses unapproved recipients, expiry and refund rules, replayed signatures across gifts and vaults, and that gift records outlive a 90-day gift. Security notes: [docs/security.md](docs/security.md).

## What we found building it

- **Explicit storage extension was the whole cost.** The first vault extended its own instance on every gift, which also extends its 9.5 KB of code: creating a gift cost 13.9 XLM on testnet. Now each gift extends only its own records, and only as far as its expiry plus two days, and the deploy script extends the contracts once. A gift now costs 0.04–0.08 XLM.
- **Smart accounts need one rule id per authorized call.** Creating a gift authorizes two calls (the vault, and the stock transfer inside it); OpenZeppelin's smart account requires as many context rule ids as authorized calls. The claim needs one. The app counts the calls in each approval before the passkey signs.
- **Stellar SDK 17 changed XDR unions** from methods (`credentials().switch()`) to typed objects (`credentials.type`), and simulations now return `AddressV2` credentials. The relay's checks and the attack scripts handle every credential variant.
- **The issuer has to approve the vault.** A regulated token checks both sides of every transfer, so the vault itself must be a verified holder before it can hold a gift. The deploy script does this once.

## What it uses from Stellar

| Stellar piece | Used for |
|---|---|
| Soroban smart contracts | The gift vault (Rust, `soroban-sdk` 30) |
| OpenZeppelin regulated tokens (ERC-3643 / SEP-57) | The test stock, identity registry, identity verifier, claim issuer, compliance with a country rule |
| OpenZeppelin smart accounts + Stellar Smart Account Kit | Passkey wallets (WebAuthn, secp256r1), one per recipient |
| Fee sponsorship | The relay submits passkey-signed calls and pays the fees |
| Ed25519 verification in contracts | Link-key signatures checked by the vault |
| Contract events | `gift created / claimed / refunded / cancelled` |

## Run it yourself

```bash
# contracts
cd contracts && cargo test && stellar contract build

# deploy everything fresh to testnet (stellar CLI >= 30, Rust, python3 with `cryptography`)
./scripts/deploy-testnet.sh            # writes deployments/testnet.json and .secrets/testnet.env

# the app
cd web && cp ../.secrets/testnet.env .env.local && echo CRON_SECRET=dev >> .env.local
npm install && npm run dev             # http://localhost:3000

# checks
npm install                            # in the repo root
npm run verify                         # read-only, no keys
BASE=http://localhost:3000 npm run attacks
BASE=http://localhost:3000 npm run e2e # three browsers with virtual passkeys (needs Chrome)
```

The web app's settings are listed in [web/.env.example](web/.env.example).

## Repository

| Path | What it is |
|---|---|
| `contracts/vault` | The gift vault and its tests |
| `scripts/deploy-testnet.sh` | Deploys the stock's contracts (OpenZeppelin, pinned commit), the country rule and the vault |
| `web/` | Next.js app: send, open a gift, wallet, rules; API routes `relay`, `approve`, `faucet`, `cron/refund` |
| `scripts/verify.mjs` | Read-only verification of the deployment and evidence |
| `scripts/attacks.mjs`, `scripts/passkey-attack.mjs` | The attack suites |
| `scripts/e2e.mjs` | Three-browser end-to-end test that also measures cost and time |
| `deployments/testnet.json` | Contract addresses, code hash, probe gift |
| `docs/` | Attack results, end-to-end results, screenshots, security notes |

## License

MIT, see [LICENSE](LICENSE). The home page photo is by [freestocks on Unsplash](https://unsplash.com/photos/person-holding-present-box-zMdOBBNPB5o), used under the Unsplash License.
