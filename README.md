![Ownlet landing page: gift a real US stock with a link](docs/screenshots/00-landing-desktop.png)

# Ownlet

[![ci](https://github.com/Fastlanexbt/Ownlet/actions/workflows/ci.yml/badge.svg)](https://github.com/Fastlanexbt/Ownlet/actions/workflows/ci.yml) [![Return expired gifts](https://github.com/Fastlanexbt/Ownlet/actions/workflows/refunds.yml/badge.svg)](https://github.com/Fastlanexbt/Ownlet/actions/workflows/refunds.yml)

**Ownlet turns a share of a US stock into a link. Whoever opens it owns the share about 30 seconds later, with no brokerage account, no wallet to set up and no fees, and only if the stock's issuer allows them to hold it.**

A tokenized stock can't legally go to everyone: [Kraken's xStocks aren't offered in the US, Canada, the UK or Australia](https://support.kraken.com/gb/articles/xstocks-availability). And gifts get lost: [47% of US adults hold an unspent gift card, $23 billion in all](https://www.thenationalnews.com/business/economy/2023/12/28/heres-what-happens-to-the-billions-in-gift-cards-that-go-unspent-each-christmas). A stock gift link has to solve both, so Ownlet checks the stock's own rules on chain at the moment of the claim, and gives an unclaimed gift back to the sender.

**What it means for your money.** You pay $25 in USDC for Apple stock and send the link to a friend in Lagos. She opens it on her phone, verifies, and owns the share; she never needs XLM. Forward the same link to someone in New York and the claim is refused on chain, and the share keeps waiting for her. If nobody claims it by the date you chose, it goes back to you, and only to you.

**Live on Stellar testnet now.** A real Varial (Freighter) wallet paid $100 USDC for Apple stock into gift #55 on the live site, and its XLM didn't move: Ownlet paid every fee. Three browsers ran every flow on the live site (25 of 25 checks), a verified US resident was refused on chain (error #387), and 62 of 62 attacks were refused.

[Live app](https://ownlet.vercel.app) · [Try it in two minutes](#try-it-in-two-minutes) · [Judges: start here](#judges-start-here) · [Check every number](#proof-the-contracts) (`npm run verify`, no keys) · [Repository](https://github.com/Fastlanexbt/Ownlet)

## Try it in two minutes

No install, no crypto wallet, no testnet XLM. One browser and a private window are enough.

1. **Claim a share (30 s).** Open **[this group gift](https://ownlet.vercel.app/g#5G8NWI7A6dc5k97YkWxSB6xhnNmyDoKQyPOjda2yxyU)**. Click **Create a wallet**, pick any country on the list except the four the stock blocks (the United States, Canada, the United Kingdom and Australia), press **Verify**, then **Claim my share**. A share of Apple stock is in your wallet, and the page shows the transaction read back from Stellar, with Ownlet as the fee payer.
2. **Watch the stock's rule say no (30 s).** Open the same link in a private window and pick one of the four blocked countries, for example the **United States**. *Refused on chain* (error #387): nothing moves, and the share keeps waiting.
3. **Send one yourself (1 min).** In the first window, open [Send](https://ownlet.vercel.app/send), take the 100 test USDC, pick a stock and **$25**, and make a gift link. One approval; Ownlet pays the fee.
Then, if you have two more minutes, **check it without trusting us:** `git clone https://github.com/Fastlanexbt/Ownlet && cd Ownlet && npm install && npm run verify` re-reads every contract and transaction from testnet, with no keys.

The group gift holds 100 shares until March 2027. If it ever runs out, `node scripts/judges-link.mjs` makes a new one, or step 3 makes your own.

## What only Ownlet does

- **The stock decides who gets it, not Ownlet.** Every claim is the stock's own transfer, so the issuer's rules (OpenZeppelin, ERC-3643 / SEP-57) run on chain: an unverified wallet or a resident of a blocked country is refused, and the gift stays safe.
- **The link is the key.** The secret lives after the `#` and never reaches a server. Claiming needs it and the recipient's own wallet; a note travels sealed with it, so the chain only stores ciphertext.
- **One link for a whole group.** Up to 500 people, one share each, once per wallet, with the country rule checked for every person.
- **Pay once, in USDC, in one approval.** The issuer-signed price is checked on chain and your USDC goes straight to the issuer: Ownlet never holds it.
- **The recipient pays nothing.** Ownlet pays every network fee, 0.059 XLM to onboard a recipient and deliver a gift.
- **Nothing is ever stuck.** No admin, no upgrade, no withdraw. Unclaimed gifts go back to the sender automatically, by a job anyone could run, because the contract can only pay the sender.

## Judges: start here

The [two-minute try](#try-it-in-two-minutes) covers the core. For every flow:

<details>
<summary><b>The full tour, about 15 minutes</b></summary>

| Time | Do this | What you should see |
|---|---|---|
| 1 min | Open the [live app](https://ownlet.vercel.app/send). Click **Create a wallet** (a Stellar wallet made in the browser in a few seconds, opened on testnet and able to hold USDC; no passkey, nothing to write down) or **Connect a Stellar wallet** (Freighter/Varial, xBull, LOBSTR, Albedo… set to Testnet). Verify as **Nigeria**, take the 100 test USDC, pick a stock and **$25**, make a gift link. | One approval in your wallet: your USDC goes to the issuer, the shares go into the vault behind the link. Your wallet's XLM doesn't move: Ownlet pays the fee. |
| 1 min | Open the link on a **second** browser. Verify as **United States** and claim. | *Refused on chain*: the stock's country rule (#387). Nothing moves; the gift keeps waiting. |
| 1 min | On a **third** browser, go to [Open a gift](https://ownlet.vercel.app/open), paste the link, verify as **Nigeria** and claim. | *The share is yours*, with the time from opening the link to owning it. No XLM needed, no fee paid. |
| 1 min | Back on the first browser: Send, choose **A Stellar address**, paste the second browser's wallet address (US) and pay; then the third's (Nigeria). | US: refused on chain, and your USDC balance doesn't move. Nigeria: delivered straight to the wallet. |
| 1 min | On the first browser: Send, choose **A group link**, $9 for **3** people, with a note. Open the link on the second (US) and third (Nigeria) browsers. | Nigeria claims one share; a second claim from the same wallet isn't possible; the US resident is refused. Your wallet page shows *1 of 3 claimed*; **Close** returns the other two. The note reads normally with the link, and as ciphertext on [the explorer](https://stellar.expert/explorer/testnet/contract/CCFYI6SWFYSNW66JQNTKLK6YSQCX5Y5D3JL3CCJEOWTLAP3YWGVVCPOO). |
| 2 min | `git clone https://github.com/Fastlanexbt/Ownlet && cd Ownlet && npm install && npm run verify` | Read-only checks against testnet: contracts live, the vault code matches this repo, the stock's rules refuse and allow live, every gift accounted for, every transaction in `docs/` real. No keys needed. |
| 3 min | `npm run wallet` | The connect-a-wallet path with plain Stellar keypairs signing their own transactions (as Freighter would): activate, add USDC, buy a gift, claim it, a US resident refused, a group gift claimed once and closed, and six tries to make Ownlet's sponsor pay for something else, all refused. Each wallet's XLM is unchanged. |
| 5 min | `npm run attacks` (and `npm run attack:passkey` if you have Chrome) | Fresh throwaway accounts try to break it. Every attack is refused. No keys needed. |

Each browser profile is a separate person: a private window, another browser, or another phone all work.

</details>

**How each judging criterion is covered:**

| Judged on | Where to see it |
|---|---|
| **Working product** (30) | The [live app](https://ownlet.vercel.app) on Stellar testnet: buy, send by link, address or group link, claim, refuse, refund, all on chain. `npm run verify` re-checks the contracts and every transaction in `docs/` with no keys. A real Varial (Freighter) wallet ran the paid path ([Tested with a real wallet](#tested-with-a-real-wallet)), and three browsers passed 25 of 25 live checks ([Measured](#measured)) |
| **Innovation** (25) | The stock's own OpenZeppelin rules (ERC-3643 / SEP-57) decide every claim on chain, so a gift link can't reach someone the issuer doesn't allow. The link itself is the key (Ed25519, never sent to a server), one link can serve a group with one claim per wallet, and notes are sealed with the link's key ([How it works](#how-it-works)) |
| **Market fit** (25) | Tokenized US stocks are geo-restricted and unused gifts are money lost ([Who it is for](#who-it-is-for)). Recipients need no brokerage, no wallet set-up and no XLM: 30 s from link to owning the share, 0.059 XLM paid by Ownlet. Works with any ERC-3643 / SEP-57 token, so a real issuer's stock is a configuration change |
| **Code quality** (20) | Three Soroban contracts with no admin or upgrade, 36 contract tests, clippy with warnings as errors, and CI that rebuilds the contracts and compares their hashes with the deployed code on every push. 62 of 62 attacks refused ([We attacked it first](#we-attacked-it-first)) |

## Proof: the contracts

<!-- contracts:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
| Contract | Address |
|---|---|
| Ownlet gift vault (this repo). No admin, no upgrade. | [`CBGR5I…3YYK`](https://stellar.expert/explorer/testnet/contract/CBGR5IP33ZVPPOYH4XW26XGXZ3PV4LRASGENGNKIZD36GUPCXZN33YYK) |
| Wallet → verified identity + country of residence | [`CBUSAC…JM6G`](https://stellar.expert/explorer/testnet/contract/CBUSAC5PYECNXFBCBJO572BCCMVX6Q463W3LMSXBTT7GLJD3QR3AJM6G) |
| Checks a wallet holds a valid KYC claim from a trusted issuer | [`CCL754…P5NV`](https://stellar.expert/explorer/testnet/contract/CCL754JZ67F667LMCIOL4BLNECPCXK2VWTDIREW7LBOMPRBAASCOP5NV) |
| Runs the stock's rule modules on every transfer | [`CDEG4Q…XAZK`](https://stellar.expert/explorer/testnet/contract/CDEG4QBJV5K4HHOJK7MFRLOMYVNF4QN7BPIYAK3IFTJM7UHOQX4QXAZK) |
| Blocks residents of 840, 124, 826, 36 (US, Canada, UK, Australia) | [`CA2DZD…C5IL`](https://stellar.expert/explorer/testnet/contract/CA2DZD5GNUOQ3MQOYZU3SLOLQL5V3LM6OE22DOVUNXNBOOS2HQ3WC5IL) |
| Which claims are required and who may sign them | [`CCO7SD…OBLI`](https://stellar.expert/explorer/testnet/contract/CCO7SDLSDXREROLT4CKLFUXUKD5BVTXKXIZITWRV4WZ3QBD2RM7ROBLI) |
| Verifies the issuer's signature on each KYC claim | [`CBUR46…S5OB`](https://stellar.expert/explorer/testnet/contract/CBUR465Z7EFSBHRS6INBZ4BLRPNJTMCLDNEUW2YZSAR66IKGAMHMS5OB) |
| Ownlet stock desk v2 (this repo). Sells listed stocks for USDC at an issuer-signed price, into a gift link, a group link or an address; never holds USDC. | [`CCXIED…DIYX`](https://stellar.expert/explorer/testnet/contract/CCXIEDU7YJ3NYSWO3CFBF5JEURRAOXBS7BEVAFZBISDWSYQLPKH2DIYX) |
| Ownlet stock desk v1, retired: every stock delisted, so it can't sell anything | [`CB7IIE…ZSLM`](https://stellar.expert/explorer/testnet/contract/CB7IIE7EXHYU5OWPMLGF5EQTXTK7NP4DXCJ7FNUJQKIKSQILDYAHZSLM) |
| Ownlet group gifts (this repo). One link for 2 to 500 people, one claim per wallet. No admin, no upgrade. | [`CCFYI6…CPOO`](https://stellar.expert/explorer/testnet/contract/CCFYI6SWFYSNW66JQNTKLK6YSQCX5Y5D3JL3CCJEOWTLAP3YWGVVCPOO) |
| USDC: Circle's testnet USDC on Stellar (`USDC:GBBD…FLA5`) | [`CBIELT…DAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| `tNVDA`, test NVIDIA share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CCZ24Q…BOWQ`](https://stellar.expert/explorer/testnet/contract/CCZ24QOIBCK3LI6ZCW5LJVAL6F5PJ2BYKTQLBLXPQXKKLWOOTIGJBOWQ) |
| `tAAPL`, test Apple share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CCVWJ4…J6ZZ`](https://stellar.expert/explorer/testnet/contract/CCVWJ4OE7RLH4RNBT6ZAU6AGOFQE4ZT6SOGQ3MHB6I4UGV5PLLOOJ6ZZ) |
| `tTSLA`, test Tesla share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CCIF4V…J7G6`](https://stellar.expert/explorer/testnet/contract/CCIF4VOAZXOBFI4YGVKLJ2QYR45PFQYBBPMTLMSRU2PGS6QJXPGAJ7G6) |
| `tMSFT`, test Microsoft share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CD3ZXS…N3DB`](https://stellar.expert/explorer/testnet/contract/CD3ZXSWUT35H64TWHBL5WZDUC2YXL65AJMIRSODRUR2LTRWPW444N3DB) |
| `tAMZN`, test Amazon share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CCRGS7…HVPM`](https://stellar.expert/explorer/testnet/contract/CCRGS7FH7D4AHTMR7T6CFCRHQBNXH63NPP5GZEUDQNWFLBDUZANWHVPM) |
| `tGOOGL`, test Alphabet share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CDDWR3…ULB5`](https://stellar.expert/explorer/testnet/contract/CDDWR3MMQLORJ3HUYOQKEZKFTMODWSCD737RY6RMN5RIGCBEOQCKULB5) |
| `tMETA`, test Meta share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CDJBZE…3J3X`](https://stellar.expert/explorer/testnet/contract/CDJBZE6Y5JJH4NTGIGADHQLH45AHWLX2PRJ77CVWJEL5KTAEGA4G3J3X) |
| `tNFLX`, test Netflix share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | [`CDOUYY…HQBF`](https://stellar.expert/explorer/testnet/contract/CDOUYYU3F36WF6W2TTUQNDNY3OH36LVKGLAYTAJA4OIQ2RX3ZN5FHQBF) |

Deployed 2026-12-25 from OpenZeppelin `stellar-contracts` @ `bb10b0a`; vault code hash `9680e60580180ddb…`, desk code hash `7a4e11dce61f8886…`, group-gift code hash `3f71c4f4aef5f51c…` (CI rebuilds all three and compares).
<!-- contracts:end -->

A public **probe gift** (its link key is published in [deployments/testnet.json](deployments/testnet.json) on purpose) lets anyone simulate claims against the live contracts without keys: to an unverified wallet (refused, #321), to a verified US resident (refused, #387) and to a verified Nigeria resident (allowed). `npm run verify` does exactly that.

## Tested with a real wallet

On 26 Dec 2026 a person ran the connect-a-wallet path with the **Varial (Freighter) browser extension** on testnet, against the live site: connect, activate, add USDC, sign the ownership proof, take test USDC, and pay **$100 USDC for tAAPL as a gift link (gift #55)**, approving each step in Varial. The wallet's XLM is exactly what friendbot gave it, 10,000.0000000, because every fee went to Ownlet's sponsor:

| Step | Transaction | Fee paid by |
|---|---|---|
| Add USDC | [`42b3d5f7…`](https://stellar.expert/explorer/testnet/tx/42b3d5f73989c720bfa1ed10feafc63c33f6e25cbe1094d4f8f09be5d6337539) | Ownlet sponsor (fee-bump) |
| Test USDC sent | [`f9062029…`](https://stellar.expert/explorer/testnet/tx/f906202933cb44d30cd63c4cafe0e1803951cd1562ce5c34faab929df6ba39a8) | Ownlet sponsor |
| $100 USDC → 0.2892932 tAAPL into gift #55 | [`2c3bb429…`](https://stellar.expert/explorer/testnet/tx/2c3bb429cf1869b5ba22bb99f017b2fea0baee47b6898e10312c6929e34484a7) | Ownlet sponsor (fee-bump, 0.0565 XLM) |

Varial's confirm screen shows the fee written inside the transaction (about 0.065 XLM); the fee-bump pays it, and the app says so next to the button.

## Who it is for

People who want to give someone a real share without asking them to open a brokerage account or a crypto wallet first. Tokenized US stocks are geo-restricted ([Kraken's xStocks aren't offered in the US, Canada, the UK or Australia](https://support.kraken.com/gb/articles/xstocks-availability)), so the stock's own contracts decide who may receive it. And unused gifts are money lost ([47% of US adults hold an unspent gift card, $23 billion in total](https://www.thenationalnews.com/business/economy/2023/12/28/heres-what-happens-to-the-billions-in-gift-cards-that-go-unspent-each-christmas)), so an unclaimed Ownlet gift goes back to the sender.

## How it works

- **Buy and send in one approval.** The [stock desk](contracts/desk/src/lib.rs) checks the issuer's signed price (valid at most 5 minutes), moves your USDC straight to the issuer and delivers the shares: into the [vault](contracts/vault/src/lib.rs) behind a link, straight to an address, or split into a [group gift](contracts/drops/src/lib.rs) for 2 to 500 people.
- **The link is the key.** Each gift has its own Ed25519 key; the vault stores only the public half, and the secret sits after the `#` in the link, which never reaches a server. Claiming needs that key's signature and the recipient wallet's own. Notes are sealed with the same key (AES-256-GCM), so the chain stores only ciphertext.
- **The stock's rules decide.** The claim is the stock's own `transfer` (OpenZeppelin regulated token, ERC-3643 / SEP-57). An unverified wallet or a resident of a blocked country is refused on chain, and the gift keeps waiting.
- **No admin, no fees.** The vault and drops contracts have no owner, upgrade or withdraw. Ownlet pays every network fee, by fee-bump for connected wallets (Stellar Wallets Kit) and for wallets made in the browser. Unclaimed gifts go back to the sender by a [scheduled GitHub Action](.github/workflows/refunds.yml) that needs no keys (anyone can also trigger it from the gift page).
- **On testnet** the eight stocks are test assets issued with the same OpenZeppelin contracts a real issuer would use, prices are real market quotes signed by the issuer, and verification is a demo step where a KYC provider would plug in. Details: [docs/security.md](docs/security.md).

## What it uses from Stellar

| Stellar piece | Used for | Where |
|---|---|---|
| Soroban smart contracts | The gift vault, the group-gift contract and the stock desk (Rust, `soroban-sdk` 30) | [`contracts/vault`](contracts/vault/src/lib.rs), [`contracts/drops`](contracts/drops/src/lib.rs), [`contracts/desk`](contracts/desk/src/lib.rs) |
| OpenZeppelin regulated tokens (ERC-3643 / SEP-57) | The test stocks, identity registry, identity verifier, claim issuer, and compliance with a country rule, run on every claim | `claim` in the vault and drops contracts calls the stock's `transfer`; [`scripts/deploy-testnet.sh`](scripts/deploy-testnet.sh) |
| Circle USDC on Stellar (Stellar Asset Contract) | What senders pay with, straight to the issuer's treasury | `buy_gift`, `buy_send`, `buy_drop` in the desk |
| Ed25519 verification in contracts | Link-key signatures in the vault and drops contracts; issuer price quotes in the desk | `claim` (vault, drops), `ed25519_verify` in the desk's quote check |
| Contract events | `gift created / claimed / refunded / cancelled`, `drop created / claimed / returned`, `desk bought`, read back for each receipt | `#[contractevent]` in each contract; [`web/lib/txView.ts`](web/lib/txView.ts) |
| Stellar Wallets Kit | Connecting the sender's own wallet (Freighter/Varial, xBull, LOBSTR, Albedo, …) | [`web/lib/stellarWallet.ts`](web/lib/stellarWallet.ts) |
| Fee-bump transactions | Ownlet pays the fee for transactions those wallets sign | [`web/app/api/sponsor`](web/app/api/sponsor/route.ts) |
| OpenZeppelin smart accounts + Smart Account Kit | Passkey wallets from the earlier version, still supported, with fees paid by the relay | [`web/app/api/relay`](web/app/api/relay/route.ts) |
| Stellar's built-in exchange | Swapping free testnet XLM into USDC for the test faucet | `pathPaymentStrictSend` in [`scripts/fund-usdc.mjs`](scripts/fund-usdc.mjs) |

## Measured

<!-- measured:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
| What | Measured | Paid by |
|---|---|---|
| New user: open the link → owns the share (new wallet, verification, claim) | **30 s** | |
| Create a wallet (one click: opened on testnet, able to hold USDC) | 9.0 s, 0.000 XLM | Ownlet sponsor |
| Issuer verification (identity, KYC claim, registry: 3 transactions) | 18.4 s, 0.022 XLM | Issuer |
| Pay USDC for a stock and lock it in a gift link (one transaction) | 4.4 s, 0.091 XLM | Ownlet sponsor |
| Pay USDC for a stock sent straight to a verified address | 3.8 s, 0.006 XLM | Ownlet sponsor |
| Pay USDC for a stock split into a group link for 3 people (one transaction) | 3.4 s, 0.037 XLM | Ownlet sponsor |
| Claim a gift | 0.059 XLM | Ownlet sponsor |
| Claim one share of a group gift | 0.007 XLM | Ownlet sponsor |
| **Sponsor cost to onboard a recipient and deliver a gift** | **0.059 XLM** | Ownlet sponsor |

Measured by `npm run e2e` on 2026-12-28 against ownlet.vercel.app: three browsers, each making its own wallet; 25 of 25 checks passed. Fees are the amounts actually charged on chain, read back from each transaction ([docs/e2e.json](docs/e2e.json)).
<!-- measured:end -->

## We attacked it first

<!-- attacks:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
**62 of 62 attacks refused.** Controls, run in the same suites, went through: the right link key claims ([d2419b46…](https://stellar.expert/explorer/testnet/tx/d2419b465c73b74efa809c03454ab3dc2d6fde04d819b8a1feee6671d51220d4)), a verified Nigeria resident is allowed, and the wallet's own passkey claims ([e770a7ce…](https://stellar.expert/explorer/testnet/tx/e770a7cea29e60107a08abf09a0b44379f79f5ca4f1a02bf1ffec6cd191db375)).

| Target | Attack | Result |
|---|---|---|
| Stock rules | claim to an unverified wallet | refused: Error(Contract, #321) |
| Stock rules | claim to a verified wallet resident in the US (blocked country) | refused: Error(Contract, #387) |
| Vault | claim with a wrong link key | refused: Error(Crypto, InvalidInput) |
| Vault | reuse Bob's claim signature to claim for Mallory | refused: Error(Crypto, InvalidInput) |
| Vault | a stranger cancels someone else's gift | refused: failed on chain (missing the sender's approval) [19f6a788…](https://stellar.expert/explorer/testnet/tx/19f6a7882495f5c732852eca9f0edb291b211095c52b8a1e9924228cf1d46e21) |
| Vault | refund before expiry | refused: Error(Contract, #4) |
| Vault | reuse a link key for a second gift | refused: Error(Contract, #8) |
| Vault | gift that expires in a minute (below the 1 hour minimum) | refused: Error(Contract, #6) |
| Vault | create a gift from someone else's balance | refused: failed on chain (missing the owner's approval) [fcf6f541…](https://stellar.expert/explorer/testnet/tx/fcf6f5417b7bf1455d63718f497d7ad3ee313eea7c1829420004f9203805d8f1) |
| Vault | call "upgrade" to seize funds or change the code | refused: no such function |
| Vault | call "set_admin" to seize funds or change the code | refused: no such function |
| Vault | call "withdraw" to seize funds or change the code | refused: no such function |
| Vault | call "transfer_admin" to seize funds or change the code | refused: no such function |
| Vault | claim the same gift twice | refused: Error(Contract, #2) |
| Stock desk | buy at a price signed by someone other than the issuer ($0.0000001 a share) | refused: Error(Crypto, InvalidInput) |
| Stock desk | use the issuer's AAPL quote to buy NFLX | refused: Error(Crypto, InvalidInput) |
| Stock desk | keep the issuer's signature but lower the price | refused: Error(Crypto, InvalidInput) |
| Stock desk | use a quote after its deadline | refused: Error(Contract, #2) |
| Stock desk | use a quote that claims to last an hour | refused: Error(Contract, #3) |
| Stock desk | buy a token the desk doesn't list (test XLM) | refused: Error(Contract, #1) |
| Stock desk | pay less than 1 USDC | refused: Error(Contract, #5) |
| Stock desk | pay more than 1,000 USDC in one purchase | refused: Error(Contract, #5) |
| Stock desk | buy for a verified wallet resident in the US | refused: Error(Contract, #387) |
| Stock desk | buy for an address the issuer never verified | refused: Error(Contract, #321) |
| Stock desk | spend someone else's USDC | refused: failed on chain (missing the owner's approval) [fa6cf8aa…](https://stellar.expert/explorer/testnet/tx/fa6cf8aa2f2d05bbcb364159367cece229106af0c9fe48d2c4769123aba4cad7) |
| Stock desk | replace the issuer's quote key with an attacker's | refused: failed on chain (missing the issuer's approval) [0b34f63f…](https://stellar.expert/explorer/testnet/tx/0b34f63fb22ff870de160f03f94a3531d0cb6c530988ec704904031df9017934) |
| Stock desk | list a token of the attacker's choosing | refused: failed on chain (missing the issuer's approval) [3c156117…](https://stellar.expert/explorer/testnet/tx/3c156117105f46352979a6148b28b3053335e2203ac12bbb8d9e6806780627c2) |
| Stock desk | call "withdraw" to take the desk's shares or change its code | refused: no such function |
| Stock desk | call "upgrade" to take the desk's shares or change its code | refused: no such function |
| Stock desk | call "transfer" to take the desk's shares or change its code | refused: no such function |
| Group gifts | claim with a key that isn't the link's (a guessed link) | refused: Error(Crypto, InvalidInput) |
| Group gifts | reuse a claim signature made for another wallet | refused: Error(Crypto, InvalidInput) |
| Group gifts | claim a share into a verified wallet resident in the US | refused: Error(Contract, #387) |
| Group gifts | claim a share into a wallet the issuer never verified | refused: Error(Contract, #321) |
| Group gifts | the same wallet claims a second share | refused: Error(Contract, #11) |
| Group gifts | return the drop to the sender before it expires | refused: Error(Contract, #4) |
| Group gifts | close someone else's group gift to end it early | refused: failed on chain (missing the sender's approval) [759932f0…](https://stellar.expert/explorer/testnet/tx/759932f00505657542f06c873c4d4f49575aab8875c7e62ea81fc1ba78519d20) |
| Group gifts | make a 'group' of 1 to dodge the per-gift checks | refused: Error(Contract, #10) |
| Group gifts | make a group of 501 people | refused: Error(Contract, #10) |
| Group gifts | split 2 USDC among 3 people (under $1 each) | refused: Error(Contract, #11) |
| Group gifts | open a second group gift with a link key already in use | refused: Error(Contract, #8) |
| Group gifts | call "withdraw" to take the drops contract's shares or change its code | refused: no such function |
| Group gifts | call "upgrade" to take the drops contract's shares or change its code | refused: no such function |
| Group gifts | call "set_admin" to take the drops contract's shares or change its code | refused: no such function |
| Fee sponsor | get Ownlet to pay for a group claim into someone else's wallet | refused: HTTP 403, You can only claim into your own account. |
| Sponsor relay | move the sponsor's XLM to an attacker | refused: HTTP 403, The relay only pays for Ownlet gift actions. |
| Sponsor relay | gift from the sponsor's own account (source-account approval) | refused: HTTP 403, Only passkey wallets can send through the relay. |
| Sponsor relay | gift of the sponsor's XLM through the vault | refused: HTTP 403, Gifts through the relay are limited to the listed test stocks. |
| Sponsor relay | claim into an ordinary account (relay serves passkey wallets only) | refused: HTTP 403, Only passkey wallets can claim through the relay. |
| Sponsor relay | any approval that borrows the sponsor's signature | refused: HTTP 403, Every approval must come from your own wallet. |
| Sponsor relay | deploy arbitrary contract code | refused: HTTP 403, Unsupported action. |
| Sponsor relay | call the stock contract directly | refused: HTTP 403, Only passkey wallets can send shares through the relay. |
| Sponsor relay | hand the sponsor a ready-signed transaction | refused: HTTP 400, Signed transactions are not relayed; send { func, auth }. |
| Sponsor relay | buy at the desk from an ordinary account (relay serves passkey wallets only) | refused: HTTP 403, Only passkey wallets can buy through the relay. |
| Sponsor relay | have the sponsor pay for the desk's admin call | refused: HTTP 403, The relay only pays for Ownlet gift actions. |
| Sponsor relay | move the sponsor's USDC to an attacker | refused: HTTP 403, The relay only pays for Ownlet gift actions. |
| Issuer API | verify an ordinary account (not a passkey wallet) | refused: HTTP 400, Activate this account on testnet first. |
| Issuer API | verify an arbitrary contract | refused: HTTP 400, Only Ownlet passkey wallets and Stellar accounts can be verified here. |
| Issuer API | declare a country that is not on the list | refused: HTTP 400, Pick a country from the list. |
| Issuer API | take test USDC into an ordinary account | refused: HTTP 400, Activate this account on testnet first. |
| Issuer API | get a signed quote for a stock that isn't listed | refused: HTTP 400, That stock is not on sale. |
| Passkey wallet | another wallet's passkey signs a claim into your wallet (submitted on chain) | refused: failed on chain [9c1668da…](https://stellar.expert/explorer/testnet/tx/9c1668da29798deb5bbb1b64e2372721b5ddbf9f18a3a3b46a626a9b31cce543) |

Run on 2026-12-28 by `npm run attacks` and `npm run attack:passkey` ([docs/attacks.md](docs/attacks.md), [docs/passkey-attack.txt](docs/passkey-attack.txt)). Neither needs secrets.
<!-- attacks:end -->

The contracts' own tests cover the same ground offline: 15 desk tests, 8 group-gift tests and 13 vault tests (`npm run test:contracts`). Security notes: [docs/security.md](docs/security.md).

## Run it yourself

```bash
# contracts
cd contracts && cargo test && stellar contract build

# deploy everything fresh to testnet (stellar CLI >= 30, Rust, python3 with `cryptography`)
./scripts/deploy-testnet.sh            # writes deployments/testnet.json and .secrets/testnet.env
./scripts/deploy-market.sh             # adds the other 7 stocks, the desk and the quote key
./scripts/deploy-drops.sh              # adds the group-gift contract and desk v2
node scripts/fund-usdc.mjs 2           # fills the sponsor's test-USDC pool for the faucet

# the app
cd web && cp ../.secrets/testnet.env .env.local && echo CRON_SECRET=dev >> .env.local
npm install && npm run dev             # http://localhost:3000

# checks
npm install                            # in the repo root
npm run verify                         # read-only, no keys
BASE=http://localhost:3000 npm run attacks
BASE=http://localhost:3000 npm run e2e # three browsers, each making its own wallet (needs Chrome)
node scripts/refund-expired.mjs        # return expired gifts now (no keys)
```

The web app's settings are listed in [web/.env.example](web/.env.example).

## Repository

| Path | What it is |
|---|---|
| `contracts/vault` | The gift vault and its tests |
| `contracts/desk` | The stock desk and its tests (run against the real vault and drops contracts) |
| `contracts/drops` | Group gifts: one link, one claim per wallet, and its tests |
| `scripts/deploy-testnet.sh` | Deploys the stock's contracts (OpenZeppelin, pinned commit), the country rule and the vault |
| `scripts/deploy-market.sh`, `scripts/fund-usdc.mjs` | Adds the stock list and the desk; fills the test-USDC pool |
| `scripts/deploy-drops.sh` | Adds the group-gift contract and desk v2, and retires desk v1 |
| `scripts/judges-link.mjs`, `deployments/judges-link.json` | Makes the public group gift in "Try it in two minutes" |
| `scripts/refund-expired.mjs`, `.github/workflows/refunds.yml` | Returns expired gifts and group gifts on a schedule, with no keys |
| `web/` | Next.js app: send, open a gift, wallet, rules; API routes `relay` (passkey wallets), `sponsor` (fee-bumps for Stellar wallets), `activate`, `approve`, `faucet`, `prices`, `quote`, `cron/refund` |
| `scripts/verify.mjs` | Read-only verification of the deployment and evidence |
| `scripts/attacks.mjs`, `scripts/passkey-attack.mjs` | The attack suites |
| `scripts/e2e.mjs` | Three-browser end-to-end test (browser wallets, gift link, address, group link, sealed note) that also measures cost and time |
| `scripts/external-wallet.mjs` | The connect-a-Stellar-wallet path end to end, with fee-bump sponsorship and its refusals |
| `deployments/testnet.json` | Contract addresses, code hash, probe gift |
| `docs/` | Attack results, end-to-end results, screenshots, security notes |

## License

MIT, see [LICENSE](LICENSE). The home page photo is by [freestocks on Unsplash](https://unsplash.com/photos/person-holding-present-box-zMdOBBNPB5o), used under the Unsplash License.
