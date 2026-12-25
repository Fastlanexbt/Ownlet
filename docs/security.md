# Ownlet security notes

Ownlet runs on Stellar **testnet**. The stock is a test asset with no value, and all keys below are throwaway testnet keys.

## Who can do what

| Actor | Can | Cannot |
|---|---|---|
| Sender | Create a gift from their own wallet; cancel their own open gift | Touch a gift after it is claimed; take back someone else's gift |
| Holder of the link | Claim the gift **into their own wallet**, if the stock allows them to hold it | Claim into a wallet they don't control (the wallet's own approval is required) |
| Anyone | Trigger the refund of an expired, unclaimed gift | Send a refund anywhere but the sender |
| Ownlet (operator of the vault and relay) | Pay fees through the relay | Move, freeze or seize a gift through the vault: it has no admin, no upgrade, no pause, no withdraw |
| Stock issuer | Decide who may hold the stock (identity registry, compliance modules); use the token's own admin powers | Bypass the vault's rules through the vault |

**The issuer's token powers apply to the vault too.** OpenZeppelin's regulated token lets its issuer freeze holders and force transfers, and the vault is a holder like any other. Ownlet does not add or remove those powers; it makes sure the stock's rules run on every gift. On testnet, Ownlet also runs the demo issuer, so here the same operator holds those token powers. With a real stock, the issuer is a separate regulated company.

## The link key

- A fresh Ed25519 key per gift. The vault stores only the public half.
- The secret lives in the link after `#`. Browsers do not send that part to servers, and the app sets `Referrer-Policy: no-referrer`.
- The claim signature covers a domain tag, the vault address, the gift id and the recipient address, so it can't be reused for another wallet, gift or vault.
- Anyone who gets the link can claim the gift into **their own** wallet (if the stock allows them). Treat a gift link like cash: send it only to the recipient. If a link leaks, the sender can cancel the gift while it is open.

## The sponsor relay (`/api/relay`)

The relay submits passkey-signed calls and pays their fees. It only pays for:

1. deploying a wallet whose code is the OpenZeppelin smart-account hash Ownlet accepts, and
2. calls to the Ownlet vault (`create`, `claim`, `cancel`, `refund`), with `create` limited to the Ownlet stock and to passkey-wallet senders, and `claim` limited to passkey-wallet recipients.

It refuses any approval with **source-account credentials**: those would be covered by the sponsor's own transaction signature and could spend the sponsor's funds. It re-checks the prepared transaction right before signing, caps the fee at 0.5 XLM per transaction, and rate-limits per network and per day (shared across instances when Upstash Redis is configured, per instance otherwise). The sponsor account holds only testnet XLM.

## The demo issuer (`/api/approve`, `/api/faucet`)

- Verifies only Ownlet passkey wallets (checked by the wallet's on-chain code hash), with a country from a fixed list. The KYC claim is signed with the issuer's claim key; the message format matches OpenZeppelin's `rwa-sign-claim` byte for byte.
- Test shares go only to verified passkey wallets that hold none, with per-network and per-wallet limits.
- In production this step would check a KYC provider's result before registering the holder.

## Keys

| Key | Where | Used for |
|---|---|---|
| Issuer | server environment (`ISSUER_SECRET`) | Stock admin on testnet: identity contracts, registry, test shares |
| Sponsor | server environment (`SPONSOR_SECRET`) | Paying fees |
| Claim signing key | server environment (`CLAIM_SIGNING_KEY`) | Signing KYC claims |
| Passkeys | users' devices | Approving their own wallet's actions |

`scripts/deploy-testnet.sh` writes the server keys to `.secrets/testnet.env` (mode 600, gitignored). None are in this repository or its history.

## Checking it yourself

- `npm run verify`: read-only checks against testnet, including the vault's exported functions and the stock's rules on a public probe gift.
- `npm run attacks`, `npm run attack:passkey`: the attack suites, with fresh throwaway accounts.
- `cd contracts && cargo test`: 13 contract tests.

## Reporting

Open an issue on this repository.
