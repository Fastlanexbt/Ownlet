# Ownlet

**Send a real US stock the way you send money: a link, one tap, and the share is theirs.** Pick a stock, pick an amount in dollars, pay in USDC on Stellar. They open the link (or you send to their Stellar address) and the shares land in one transaction. Send one link to a whole group, and each person claims their own share, once. Your note travels sealed with the link's key, so only the person holding the link can read it. No wallet to set up, no fees: Ownlet pays every network fee. The stock's own rules are checked on chain before it lands, so it only reaches someone allowed to hold it.

**Live app:** https://ownlet.vercel.app · **Contracts:** Stellar testnet ([list](#proof-the-contracts)) · **Check everything in one command:** `npm run verify`

![Ownlet: pick a stock and an amount, paid in USDC on Stellar](docs/screenshots/00-landing-desktop.png)

![The send page: eight regulated test stocks at live prices, a dollar amount, a gift link or a Stellar address](docs/screenshots/00-send-desktop.png)

## Judges: start here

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

## What is real, and what is a stand-in

- **Real, on Stellar testnet:** the gift vault, the group-gift contract, the stock desk, OpenZeppelin's regulated-token contracts, the passkey wallets, the fee sponsor, every payment, transfer and refusal. Payments are in **Circle's testnet USDC** (`USDC:GBBD…LA5`); the app's faucet hands out USDC that Ownlet swapped from free testnet XLM on Stellar's testnet exchange.
- **The prices are real, the signer is the issuer.** The issuer's server reads each stock's market price (Yahoo Finance's public quote; the last saved close if it can't be read, and the page says so), signs it with its quote key, and the desk contract checks that signature and a deadline of at most 5 minutes on chain. On mainnet that price would come from a market data provider or an oracle: [Pyth publishes US equities on Stellar](https://developers.stellar.org/docs/data/oracles/oracle-providers) through its subscription feed; its free public endpoint refuses equity prices, which we checked.
- **The stocks are test assets.** Eight of them (`tNVDA`, `tAAPL`, `tTSLA`, `tMSFT`, `tAMZN`, `tGOOGL`, `tMETA`, `tNFLX`), each issued with the same OpenZeppelin regulated-token contracts a real issuer would use, and it has no value. Real tokenized US stocks are not on Stellar yet: [DTCC expects DTC-tokenized assets on Stellar in the first half of 2027](https://www.dtcc.com/news/2026/may/27/tokenization-service-to-connect-with-stellar-public-blockchain-as-dtc-advances-multi-chain-strategy). Ownlet works with any token built on this standard (ERC-3643 / SEP-57); pointing it at a real issuer's token is a configuration change.
- **Verification is a demo.** On testnet you declare your country and the issuer service registers it: an identity contract, a KYC claim signed by the issuer's key, and a registry entry with your country. In production, that step is where a KYC provider's result goes. Everything after it (the checks on every transfer) is the production path.

## Tested with a real wallet

On 26 Dec 2026 a person ran the connect-a-wallet path with the **Varial (Freighter) browser extension** on testnet, against the live site: connect, activate, add USDC, sign the ownership proof, take test USDC, and pay **$100 USDC for tAAPL as a gift link (gift #55)**, approving each step in Varial. The wallet's XLM is exactly what friendbot gave it, 10,000.0000000, because every fee went to Ownlet's sponsor:

| Step | Transaction | Fee paid by |
|---|---|---|
| Add USDC | [`42b3d5f7…`](https://stellar.expert/explorer/testnet/tx/42b3d5f73989c720bfa1ed10feafc63c33f6e25cbe1094d4f8f09be5d6337539) | Ownlet sponsor (fee-bump) |
| Test USDC sent | [`f9062029…`](https://stellar.expert/explorer/testnet/tx/f906202933cb44d30cd63c4cafe0e1803951cd1562ce5c34faab929df6ba39a8) | Ownlet sponsor |
| $100 USDC → 0.2892932 tAAPL into gift #55 | [`2c3bb429…`](https://stellar.expert/explorer/testnet/tx/2c3bb429cf1869b5ba22bb99f017b2fea0baee47b6898e10312c6929e34484a7) | Ownlet sponsor (fee-bump, 0.0565 XLM) |

Varial's confirm screen shows the fee written inside the transaction (about 0.065 XLM); the fee-bump pays it, and the app says so next to the button.

## The problem

**A tokenized stock can't legally go to everyone.** Today's tokenized US stocks are geo-restricted: [Kraken's xStocks are not available in the United States, Canada, the UK or Australia](https://support.kraken.com/gb/articles/xstocks-availability). A gift link that ignored those rules would be a compliance problem for the issuer and a dead end for the recipient. Ownlet doesn't decide who may receive a share: **the stock's own contracts decide**, on the transfer out of the vault. If the recipient isn't allowed, the claim is undone and the gift keeps waiting.

**Gifts that are never used are money lost.** [47% of US adults had at least one unspent gift card or voucher, worth $187 on average and $23 billion in total](https://www.thenationalnews.com/business/economy/2023/12/28/heres-what-happens-to-the-billions-in-gift-cards-that-go-unspent-each-christmas). An Ownlet gift that isn't claimed by the date the sender chose goes back to the sender. Anyone can trigger that refund, and the contract can only send the tokens to the sender.

**Owning a share starts with an account.** The person you want to give a share to usually has no brokerage account and no crypto wallet. With Ownlet they open a link, use their phone's passkey, and own the share; Ownlet pays every network fee.

## How it works

```mermaid
sequenceDiagram
    participant S as Sender (Stellar wallet)
    participant D as Ownlet stock desk
    participant V as Ownlet vault
    participant T as Stock contract (OpenZeppelin RWA)
    participant R as Recipient (Stellar wallet)
    S->>D: buy_gift(stock, USDC, issuer-signed price + deadline, link key's public half, expiry, note)
    D->>D: check the quote signature and deadline (≤ 5 min)
    D->>T: USDC sender → issuer treasury; shares desk → sender (stock checks both sides)
    D->>V: create(sender, shares, link key, expiry, note)
    V->>T: transfer sender → vault (stock checks the vault is an approved holder)
    Note over S,R: The link carries the link key after the #. It never reaches a server.
    R->>V: claim(gift, recipient, link-key signature) + the recipient wallet's own signature
    V->>T: transfer vault → recipient
    T-->>V: identity verified? country allowed? any rule module refuses → whole claim reverts
    Note over V: Not claimed by the expiry → refund(gift): anyone may call, tokens only go to the sender
```

- **One approval to buy and send.** The sender's wallet approves one call to the desk. Inside it, the desk checks the issuer's signed price, moves the USDC straight from the sender to the issuer's treasury (the desk never holds it), and delivers the shares: into the vault behind a link (`buy_gift`, with the sender recorded as the gift's sender so a refund goes back to them), or straight to a verified Stellar address (`buy_send`), or split evenly into a group gift (`buy_drop`). If the stock's rules refuse the recipient, everything reverts, USDC included.
- **Group gifts: one link for 2 to 500 people.** `buy_drop` splits the shares evenly into the [drops contract](contracts/drops/src/lib.rs); a remainder too small to split stays in the sender's wallet. Each wallet holding the link claims one share, once: the link-key signature names the contract, the drop and the recipient, and the contract records who has claimed. Every claim is the stock's own `transfer`, so the country rule runs for each person; a refused person's spot stays free for someone eligible. The sender can close it early, and after expiry anyone can return what's left, only ever to the sender. Like the vault, it has no admin and no upgrade. One limit: the contract can't tell whether one person holds several verified wallets; that is the issuer's identity registry's job.
- **Sealed notes.** The note is encrypted in the sender's browser before it goes on chain: AES-256-GCM with a key derived (HKDF-SHA256) from the link's secret, the part after the `#`. The chain stores only ciphertext (`s1.…`); the gift page opens it with the link, and says so. The sender's own gift list shows the words because the browser kept a copy; anyone else, Ownlet included, sees ciphertext. The signing screen says "Sealed" instead of showing ciphertext. Gifts made before this keep their plain notes.
- **Unclaimed gifts go back every hour.** `refund` is open to anyone and always pays the sender, so the job needs no keys: a GitHub Actions workflow ([refunds.yml](.github/workflows/refunds.yml)) runs [scripts/refund-expired.mjs](scripts/refund-expired.mjs) every hour from a fresh friendbot account, for gifts and group gifts. Vercel's free plan allows its own cron only once a day; that one still runs as a backup. Anyone can trigger a refund from the gift page at any time.
- **The quote can't be bent.** It is signed over the desk, the stock, the price and the deadline, so it can't be used on another stock, at another price, after it lapses or on another desk. The issuer can list or delist stocks and rotate the quote key; it cannot take a buyer's USDC or anyone's shares through the desk.
- **The link key.** Each gift has its own Ed25519 key. The vault stores only its public half. The secret is in the link after the `#`, which browsers never send to a server, and it signs a message that names the vault, the gift and the recipient, so a signature can't be reused for another wallet, gift or vault.
- **Two approvals to claim.** The link-key signature proves you hold the link; the recipient's own passkey proves the wallet is yours. Neither alone is enough.
- **The stock's rules run on the claim.** The vault calls the stock's `transfer`. OpenZeppelin's regulated token checks that both sides are verified holders and runs the compliance modules; here, a country rule that blocks residents of the US, Canada, the UK and Australia. A refusal reverts the whole claim, so the gift stays open in the vault.
- **No admin.** The vault has no owner, no upgrade, no pause and no withdraw function (`npm run verify` lists its functions from the on-chain code). Through the vault, nobody, including Ownlet, can move a gift except the claim, the sender's cancel, or the refund to the sender after expiry. The stock's issuer keeps the powers a regulated token gives it over every holder, the vault included (freezing, forced transfers); on testnet Ownlet also plays the issuer. See [docs/security.md](docs/security.md).
- **Two ways to pay, no fees either way.** Senders connect their own Stellar wallet through the [Stellar Wallets Kit](https://stellarwalletskit.dev) (Freighter/Varial, xBull, LOBSTR, Albedo, Hana, Rabet, WalletConnect…). The wallet signs its own transaction; Ownlet's `/api/sponsor` checks it and wraps it in a **fee-bump transaction**, so the sponsor pays the fee while signing nothing but the envelope. It sponsors only: adding Circle's USDC, buying at the desk as yourself, claiming into yourself, cancelling or refunding a gift, and sending a listed stock you hold. Someone with no wallet clicks **Create a wallet**: the browser makes a fresh Stellar key, Ownlet opens the account on testnet (friendbot) and adds USDC to it with a fee-bump, and from then on it signs exactly like a connected wallet. Its secret key can be shown and saved from the wallet page, or imported into any Stellar wallet. **Nothing is signed without the person's approval:** every signature from that wallet stops at a signing screen that reads the transaction itself (what it does, how much, the issuer-signed price, who receives it, the network, who pays the fee, how long it's valid, and the raw XDR on request) and waits for *Sign*. Connected wallets show their own approval screens.
- **Prove the wallet is yours.** Before the issuer registers a Stellar account, the wallet signs a short transaction naming the declared country, valid for 5 minutes and never submitted (free). The server checks it was signed by that account's key; a missing, foreign, other-wallet or other-country proof is refused (`npm run wallet`).
- **Proof after every action.** The confirmation reads the transaction back from Stellar and lists who signed, who paid the fee, and every token movement from the contract events: e.g. "25.00 USDC: your wallet → issuer's treasury", "0.1762673 tNVDA: Ownlet stock desk → your wallet", "… your wallet → Ownlet gift vault", "Gift #36 created". Senders and people receiving a gift see the same two buttons.
- **Desk v2.** Group gifts needed a desk that can buy into the drops contract. The desk has no upgrade function by design, so a new desk was deployed with the same quote key, USDC and treasury, and every stock was delisted from the first desk ([scripts/deploy-drops.sh](scripts/deploy-drops.sh)). The vault is unchanged, so every gift link already sent still works.
- **Passkey wallets (earlier version).** Passkey wallets made before this change still work. Passkey wallets are OpenZeppelin smart accounts made with Stellar's Smart Account Kit. The kit sends `{ function, approvals }` to Ownlet's relay, which pays the fee. The relay only pays for: deploying the approved wallet code, Ownlet vault calls for the listed stocks, desk purchases by passkey wallets, and a passkey wallet sending a listed stock it holds. It refuses any approval that would borrow the sponsor's own signature.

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

## Measured

<!-- measured:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
| What | Measured | Paid by |
|---|---|---|
| New user: open the link → owns the share (new wallet, verification, claim) | **29 s** | |
| Create a wallet (one click: opened on testnet, able to hold USDC) | 8.7 s, 0.000 XLM | Ownlet sponsor |
| Issuer verification (identity, KYC claim, registry: 3 transactions) | 18.3 s, 0.015 XLM | Issuer |
| Pay USDC for a stock and lock it in a gift link (one transaction) | 4.3 s, 0.058 XLM | Ownlet sponsor |
| Pay USDC for a stock sent straight to a verified address | 3.3 s, 0.004 XLM | Ownlet sponsor |
| Pay USDC for a stock split into a group link for 3 people (one transaction) | 3.3 s, 0.022 XLM | Ownlet sponsor |
| Claim a gift | 0.040 XLM | Ownlet sponsor |
| Claim one share of a group gift | 0.006 XLM | Ownlet sponsor |
| **Sponsor cost to onboard a recipient and deliver a gift** | **0.040 XLM** | Ownlet sponsor |

Measured by `npm run e2e` on 2026-12-26 against ownlet.vercel.app: three browsers, each making its own wallet; 25 of 25 checks passed. Fees are the amounts actually charged on chain, read back from each transaction ([docs/e2e.json](docs/e2e.json)).
<!-- measured:end -->

## We attacked it first

<!-- attacks:start (written by scripts/readme-blocks.mjs; do not edit by hand) -->
**62 of 62 attacks refused.** Controls, run in the same suites, went through: the right link key claims ([2535c4a2…](https://stellar.expert/explorer/testnet/tx/2535c4a2edb02fdb14be8998aa1d972559ba596f2e18c293bbf67b0c3a65a0bd)), a verified Nigeria resident is allowed, and the wallet's own passkey claims ([34d3e834…](https://stellar.expert/explorer/testnet/tx/34d3e834988c562523aae5a5fb5eedbbdfb75b940cfbfe5620c6ac95025e35d4)).

| Target | Attack | Result |
|---|---|---|
| Stock rules | claim to an unverified wallet | refused: Error(Contract, #321) |
| Stock rules | claim to a verified wallet resident in the US (blocked country) | refused: Error(Contract, #387) |
| Vault | claim with a wrong link key | refused: Error(Crypto, InvalidInput) |
| Vault | reuse Bob's claim signature to claim for Mallory | refused: Error(Crypto, InvalidInput) |
| Vault | a stranger cancels someone else's gift | refused: failed on chain (missing the sender's approval) [da38972c…](https://stellar.expert/explorer/testnet/tx/da38972ca901db8588ff47440a9467a72509967b7b02ee4d60001bf7e9e97581) |
| Vault | refund before expiry | refused: Error(Contract, #4) |
| Vault | reuse a link key for a second gift | refused: Error(Contract, #8) |
| Vault | gift that expires in a minute (below the 1 hour minimum) | refused: Error(Contract, #6) |
| Vault | create a gift from someone else's balance | refused: failed on chain (missing the owner's approval) [2107b1da…](https://stellar.expert/explorer/testnet/tx/2107b1dacff9ad881ff859626fb07f1eb0122bef6bdcca321b4bd9d3e2a71b1d) |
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
| Stock desk | spend someone else's USDC | refused: failed on chain (missing the owner's approval) [6695f89b…](https://stellar.expert/explorer/testnet/tx/6695f89b4b9014a195c76e0ceee77476565167826e1d14e86f21038cf6701ccd) |
| Stock desk | replace the issuer's quote key with an attacker's | refused: failed on chain (missing the issuer's approval) [9ce5f296…](https://stellar.expert/explorer/testnet/tx/9ce5f296a0ef16a2e50095cfe7b494d90091851d760c7ee14e75e367dc8dcfd5) |
| Stock desk | list a token of the attacker's choosing | refused: failed on chain (missing the issuer's approval) [93f49cc1…](https://stellar.expert/explorer/testnet/tx/93f49cc1b3b7f6cfcd4ac09a6df12a18e5d53eff604b6866291c998d407088ed) |
| Stock desk | call "withdraw" to take the desk's shares or change its code | refused: no such function |
| Stock desk | call "upgrade" to take the desk's shares or change its code | refused: no such function |
| Stock desk | call "transfer" to take the desk's shares or change its code | refused: no such function |
| Group gifts | claim with a key that isn't the link's (a guessed link) | refused: Error(Crypto, InvalidInput) |
| Group gifts | reuse a claim signature made for another wallet | refused: Error(Crypto, InvalidInput) |
| Group gifts | claim a share into a verified wallet resident in the US | refused: Error(Contract, #387) |
| Group gifts | claim a share into a wallet the issuer never verified | refused: Error(Contract, #321) |
| Group gifts | the same wallet claims a second share | refused: Error(Contract, #11) |
| Group gifts | return the drop to the sender before it expires | refused: Error(Contract, #4) |
| Group gifts | close someone else's group gift to end it early | refused: failed on chain (missing the sender's approval) [5f510dde…](https://stellar.expert/explorer/testnet/tx/5f510dde41b142e7b0a09aaf6e8456280b490f018a261562965fe92caf97aae7) |
| Group gifts | make a 'group' of 1 to dodge the per-gift checks | refused: Error(Contract, #10) |
| Group gifts | make a group of 501 people | refused: Error(Contract, #10) |
| Group gifts | split 2 USDC among 3 people (under <!-- attacks:start (written by scripts/readme-blocks.mjs; do not edit by hand) --> each) | refused: Error(Contract, #11) |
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
| Passkey wallet | another wallet's passkey signs a claim into your wallet (submitted on chain) | refused: failed on chain [b55d859e…](https://stellar.expert/explorer/testnet/tx/b55d859e47c486373e92278ec63ed2565287c0faa9908a36856eb629866c61f7) |

Run on 2026-12-26 by `npm run attacks` and `npm run attack:passkey` ([docs/attacks.md](docs/attacks.md), [docs/passkey-attack.txt](docs/passkey-attack.txt)). Neither needs secrets.
<!-- attacks:end -->

The contracts' own tests cover the same ground offline: 15 desk tests in [contracts/desk/src/test.rs](contracts/desk/src/test.rs) run the real vault and drops contracts beside the desk (forged, moved, expired and long-lived quotes, amounts, sold-out stock, a refused recipient reverting the USDC, admin-only listing, an unclaimed bought gift returning to the buyer, an even group split with the remainder kept by the buyer, at least $1 a person, a bad group size reverting the payment), 8 group-gift tests in [contracts/drops/src/test.rs](contracts/drops/src/test.rs) (one claim per wallet, the last claim finishing the drop, a refused recipient leaving the spot open, signatures bound to the recipient and the key, close and expiry refunds, bad inputs, only the sender closes), and 13 vault tests in [contracts/vault/src/test.rs](contracts/vault/src/test.rs), including a stand-in regulated token that refuses unapproved recipients, expiry and refund rules, replayed signatures across gifts and vaults, and that gift records outlive a 90-day gift. Security notes: [docs/security.md](docs/security.md).

## What we found building it

- **Explicit storage extension was the whole cost.** The first vault extended its own instance on every gift, which also extends its 9.5 KB of code: creating a gift cost 13.9 XLM on testnet. Now each gift extends only its own records, and only as far as its expiry plus two days, and the deploy script extends the contracts once. A gift now costs 0.04–0.08 XLM.
- **Smart accounts need one rule id per authorized call.** Creating a gift authorizes two calls (the vault, and the stock transfer inside it); OpenZeppelin's smart account requires as many context rule ids as authorized calls. The claim needs one. The app counts the calls in each approval before the passkey signs.
- **Stellar SDK 17 changed XDR unions** from methods (`credentials().switch()`) to typed objects (`credentials.type`), and simulations now return `AddressV2` credentials. The relay's checks and the attack scripts handle every credential variant.
- **One passkey approval can cover a whole purchase.** `buy_gift` authorizes four calls in one tree (the desk, the USDC transfer, the vault's `create` and the stock transfer inside it); the wallet signs it once with four context rule ids. That is what lets a sender pay and lock the gift in 4 seconds.
- **A treasury needs a USDC trustline.** The first purchase failed with error #13 from the USDC contract: the issuer's account had never opted in to USDC. Passkey wallets (contracts) hold USDC without a trustline; classic accounts don't. The market deploy script now adds it.
- **Free equity prices are not on chain.** Pyth's public endpoint lists US equity feeds but refuses to serve their prices without a subscription, so on testnet the issuer signs prices itself and the contract checks that signature.
- **The issuer has to approve the vault.** A regulated token checks both sides of every transfer, so the vault itself must be a verified holder before it can hold a gift. The deploy script does this once.

## What it uses from Stellar

| Stellar piece | Used for |
|---|---|
| Soroban smart contracts | The gift vault, the group-gift contract and the stock desk (Rust, `soroban-sdk` 30) |
| Circle USDC on Stellar (Stellar Asset Contract) | What senders pay with; contract wallets hold it without a trustline |
| Stellar's built-in exchange | Swapping free testnet XLM into USDC for the test faucet (`scripts/fund-usdc.mjs`) |
| OpenZeppelin regulated tokens (ERC-3643 / SEP-57) | The test stock, identity registry, identity verifier, claim issuer, compliance with a country rule |
| Stellar Wallets Kit | Connecting the sender's own wallet (Freighter/Varial, xBull, LOBSTR, Albedo, …) |
| Fee-bump transactions | Ownlet pays the fee for transactions those wallets sign |
| OpenZeppelin smart accounts + Stellar Smart Account Kit | Passkey wallets (WebAuthn, secp256r1) from the earlier version; still supported |
| Fee sponsorship | The relay submits passkey-signed calls and pays the fees |
| Ed25519 verification in contracts | Link-key signatures checked by the vault and the drops contract, issuer price quotes checked by the desk |
| Contract events | `gift created / claimed / refunded / cancelled`, `drop created / claimed / returned`, `desk bought` |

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
| `scripts/refund-expired.mjs`, `.github/workflows/refunds.yml` | Returns expired gifts and group gifts every hour, with no keys |
| `web/` | Next.js app: send, open a gift, wallet, rules; API routes `relay` (passkey wallets), `sponsor` (fee-bumps for Stellar wallets), `activate`, `approve`, `faucet`, `prices`, `quote`, `cron/refund` |
| `scripts/verify.mjs` | Read-only verification of the deployment and evidence |
| `scripts/attacks.mjs`, `scripts/passkey-attack.mjs` | The attack suites |
| `scripts/e2e.mjs` | Three-browser end-to-end test (browser wallets, gift link, address, group link, sealed note) that also measures cost and time |
| `scripts/external-wallet.mjs` | The connect-a-Stellar-wallet path end to end, with fee-bump sponsorship and its refusals |
| `deployments/testnet.json` | Contract addresses, code hash, probe gift |
| `docs/` | Attack results, end-to-end results, screenshots, security notes |

## License

MIT, see [LICENSE](LICENSE). The home page photo is by [freestocks on Unsplash](https://unsplash.com/photos/person-holding-present-box-zMdOBBNPB5o), used under the Unsplash License.
