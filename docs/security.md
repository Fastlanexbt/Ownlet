# Ownlet security notes

Ownlet runs on Stellar **testnet**. The eight stocks are test assets with no value, payments use Circle's testnet USDC (no value), and all keys below are throwaway testnet keys.

## Who can do what

| Actor | Can | Cannot |
|---|---|---|
| Sender | Buy a stock with their own USDC at an issuer-signed price; create a gift from their own wallet; cancel their own open gift | Touch a gift after it is claimed; take back someone else's gift |
| Holder of the link | Claim the gift **into their own wallet**, if the stock allows them to hold it | Claim into a wallet they don't control (the wallet's own approval is required) |
| Anyone | Trigger the refund of an expired, unclaimed gift | Send a refund anywhere but the sender |
| Ownlet (operator of the vault and relay) | Pay fees through the relay | Move, freeze or seize a gift through the vault: it has no admin, no upgrade, no pause, no withdraw |
| Stock issuer | Decide who may hold the stock (identity registry, compliance modules); use the token's own admin powers; set prices (quote key); list or delist stocks at the desk; change the treasury | Bypass the vault's rules through the vault; take a buyer's USDC or anyone's shares through the desk (it has no withdraw, transfer or upgrade function) |

**The issuer's token powers apply to the vault too.** OpenZeppelin's regulated token lets its issuer freeze holders and force transfers, and the vault is a holder like any other. Ownlet does not add or remove those powers; it makes sure the stock's rules run on every gift. On testnet, Ownlet also runs the demo issuer, so here the same operator holds those token powers. With a real stock, the issuer is a separate regulated company.

## The link key

- A fresh Ed25519 key per gift. The vault stores only the public half.
- The secret lives in the link after `#`. Browsers do not send that part to servers, and the app sets `Referrer-Policy: no-referrer`.
- The claim signature covers a domain tag, the vault address, the gift id and the recipient address, so it can't be reused for another wallet, gift or vault.
- Anyone who gets the link can claim the gift into **their own** wallet (if the stock allows them). Treat a gift link like cash: send it only to the recipient. If a link leaks, the sender can cancel the gift while it is open.

## The stock desk

- A purchase is one call by the buyer's own wallet. The USDC goes straight from the buyer to the issuer's treasury; the desk never holds it. The shares go out of the desk's own stock to the buyer (and on into the vault, for a gift) or to the address named.
- The price is a quote signed by the issuer's quote key over a domain tag, the desk address, the stock, the price and a deadline. The desk refuses a deadline in the past or more than 5 minutes ahead, and verifies the signature, so a quote can't be reused for another stock, price, desk or time.
- **Trust in the price.** The buyer trusts the issuer to sign a fair price, exactly as a buyer trusts an issuer or broker today. The buyer sees the price before approving, the passkey approves that exact price, and the desk can't charge more. On testnet the issuer's server reads Yahoo Finance's public quote (or the last saved close, flagged in the app). A mainnet desk would use a market data provider or an on-chain oracle.
- Amounts are limited to 1–1,000 USDC per purchase. If the desk lacks the shares, the purchase is refused (#7) before any USDC moves.
- If the stock's rules refuse the recipient, the whole transaction reverts, USDC included (tested on chain in `npm run e2e` and `npm run attacks`).

## Fee-bumps for Stellar wallets (`/api/sponsor`)

A connected Stellar wallet (Freighter/Varial, xBull, LOBSTR, ...) signs its own transaction as its own source account. The server parses it, refuses anything but one operation from that account, signed, with a fee under the cap, and only these operations: a `changeTrust` for Circle's USDC; `desk.buy_gift` / `desk.buy_send` with the signer as buyer; `vault.claim` into the signer; `vault.cancel` / `vault.refund`; a listed stock's `transfer` from the signer. It then wraps the transaction in a fee-bump signed by the sponsor. The sponsor signs only the fee-bump envelope, never an operation or an approval, so it can't be made to move its own funds; fee-bump envelopes from outside are refused. `npm run wallet` exercises the allowed path and six refusals.

**Wallets made in the browser.** *Create a wallet* makes a fresh Stellar key and keeps it in the browser's local storage, like a hot wallet. It never reaches Ownlet's servers. Anyone with access to that browser profile, or a script running on the page, could read it; clearing the browser's data removes it. The wallet page can show the key so the person can save it or import it into another wallet. Every signature it makes first shows a signing screen built from the transaction itself, and nothing is signed until the person taps Sign; Cancel signs nothing. This suits a testnet demo and small gifts. A mainnet version would add an encrypted backup or hand the key to a wallet provider.

`/api/activate` (testnet only) asks friendbot to open a brand-new testnet account. Verifying a Stellar account needs proof of control: a transaction from that account with one manageData `ownlet verify` = `country <code>`, valid at most 10 minutes, signed by the account's key, never submitted. The country itself is still declared (demo KYC).

## The sponsor relay (`/api/relay`)

The relay submits passkey-signed calls and pays their fees. It only pays for:

1. deploying a wallet whose code is the OpenZeppelin smart-account hash Ownlet accepts, and
2. calls to the Ownlet vault (`create`, `claim`, `cancel`, `refund`), with `create` limited to the listed stocks and to passkey-wallet senders, and `claim` limited to passkey-wallet recipients,
3. desk purchases (`buy_gift`, `buy_send`) by passkey-wallet buyers, for listed stocks, and
4. a passkey wallet sending a listed stock it holds (`transfer`).

It refuses any approval with **source-account credentials**: those would be covered by the sponsor's own transaction signature and could spend the sponsor's funds. It re-checks the prepared transaction right before signing, caps the fee at 0.5 XLM per transaction, and rate-limits per network and per day (shared across instances when Upstash Redis is configured, per instance otherwise). The sponsor account holds only testnet XLM and a pool of testnet USDC for the faucet; the relay never pays for a call that moves the sponsor's own funds (tested).

## The demo issuer and faucet (`/api/approve`, `/api/quote`, `/api/faucet`)

- Verifies only Ownlet passkey wallets (checked by the wallet's on-chain code hash), with a country from a fixed list. The KYC claim is signed with the issuer's claim key; the message format matches OpenZeppelin's `rwa-sign-claim` byte for byte.
- Test USDC (100) goes only to Ownlet passkey wallets that hold less than 50, with per-network and per-wallet limits.
- `/api/quote` signs prices only for listed stocks, valid for 3 minutes, rate-limited per network.
- In production this step would check a KYC provider's result before registering the holder.

## Keys

| Key | Where | Used for |
|---|---|---|
| Issuer | server environment (`ISSUER_SECRET`) | Stock admin on testnet: identity contracts, registry, test shares |
| Sponsor | server environment (`SPONSOR_SECRET`) | Paying fees |
| Claim signing key | server environment (`CLAIM_SIGNING_KEY`) | Signing KYC claims |
| Quote signing key | server environment (`QUOTE_SIGNING_KEY`) | Signing price quotes the desk accepts; the desk's admin (the issuer) can rotate it |
| Passkeys | users' devices | Approving their own wallet's actions |

`scripts/deploy-testnet.sh` and `scripts/deploy-market.sh` write the server keys to `.secrets/testnet.env` (mode 600, gitignored). None are in this repository or its history.

## Checking it yourself

- `npm run verify`: read-only checks against testnet, including the vault's exported functions and the stock's rules on a public probe gift.
- `npm run attacks`, `npm run attack:passkey`: the attack suites, with fresh throwaway accounts.
- `cd contracts && cargo test`: 25 contract tests (13 vault, 12 desk).

## Reporting

Open an issue on this repository.
