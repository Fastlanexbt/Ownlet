#!/usr/bin/env bash
# Deploys Ownlet to Stellar testnet from scratch:
#   1. OpenZeppelin's regulated-token (RWA, T-REX / SEP-57) stack, built from a pinned commit
#   2. a country rule on the test stock (US, Canada, UK and Australia blocked)
#   3. the Ownlet gift vault, approved by the issuer as a holder
# Writes the public contract IDs to deployments/testnet.json and the throwaway testnet keys
# the services need to .secrets/testnet.env (gitignored).
#
# Needs: stellar CLI >= 30, Rust with the wasm32v1-none target, python3 with `cryptography`, git.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
OZ_COMMIT=bb10b0a51dd331e6cacb6adf7bf87b706e413a12
OZ_DIR="$ROOT/.cache/stellar-contracts"
N="--network testnet"
SYMBOL=${SYMBOL:-tNVDA}
NAME=${NAME:-"Test NVDA share (testnet only, no value)"}
BLOCKED_COUNTRIES=${BLOCKED_COUNTRIES:-"[840, 124, 826, 36]"} # US, Canada, UK, Australia
ISSUER=${ISSUER_KEY:-ownlet-issuer}
SPONSOR=${SPONSOR_KEY:-ownlet-sponsor}

log() { printf '\033[1m%s\033[0m\n' "$*"; }

# ---- build -------------------------------------------------------------------------------
if [ ! -d "$OZ_DIR/.git" ]; then
  log "Cloning OpenZeppelin/stellar-contracts @ ${OZ_COMMIT:0:7}"
  git clone --quiet https://github.com/OpenZeppelin/stellar-contracts "$OZ_DIR"
fi
git -C "$OZ_DIR" fetch --quiet origin "$OZ_COMMIT" 2>/dev/null || true
git -C "$OZ_DIR" checkout --quiet "$OZ_COMMIT"
log "Building the regulated-token contracts"
for p in rwa-claim-topics-and-issuers-example rwa-claim-issuer-example rwa-identity-example \
         rwa-identity-registry-example rwa-identity-verifier-example rwa-compliance-example \
         rwa-token-example compliance-country-restrict; do
  (cd "$OZ_DIR" && stellar contract build --package "$p" >/dev/null)
done
(cd "$OZ_DIR" && cargo build --quiet --release --manifest-path examples/rwa/sign-claim/Cargo.toml)
log "Building the Ownlet vault"
(cd "$ROOT/contracts" && stellar contract build >/dev/null)
OZW="$OZ_DIR/target/wasm32v1-none/release"
VAULT_WASM="$ROOT/contracts/target/wasm32v1-none/release/ownlet_vault.wasm"
SIGN="$OZ_DIR/examples/rwa/sign-claim/target/release/rwa-sign-claim"

# ---- keys (testnet only) -----------------------------------------------------------------
for k in "$ISSUER" "$SPONSOR"; do
  stellar keys address "$k" >/dev/null 2>&1 || stellar keys generate "$k" $N >/dev/null
  stellar keys fund "$k" $N >/dev/null 2>&1 || true
done
CLAIM_SK=$(python3 -c 'import os;print(os.urandom(32).hex())')
CLAIM_PK=$(python3 -c 'import sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey as K
from cryptography.hazmat.primitives import serialization as s
print(K.from_private_bytes(bytes.fromhex(sys.argv[1])).public_key().public_bytes(s.Encoding.Raw,s.PublicFormat.Raw).hex())' "$CLAIM_SK")

dep() { local wasm=$1; shift; stellar contract deploy $N --source "$ISSUER" --wasm "$wasm" -- "$@" 2>/dev/null | tail -1; }
inv() { local id=$1; shift; stellar contract invoke $N --id "$id" --source "$ISSUER" -- "$@" >/dev/null 2>&1; }
profile() { echo "[{\"map\": [{\"key\": {\"symbol\": \"country\"}, \"val\": {\"vec\": [{\"symbol\": \"Individual\"}, {\"vec\": [{\"symbol\": \"Residence\"}, {\"u32\": $1}]}]}}, {\"key\": {\"symbol\": \"metadata\"}, \"val\": \"void\"}]}]"; }

# ---- regulated-token stack -----------------------------------------------------------------
log "Deploying the issuer stack"
CTI=$(dep "$OZW/rwa_claim_topics_and_issuers_example.wasm" --admin "$ISSUER" --manager "$ISSUER")
inv "$CTI" add_claim_topic --claim_topic 1 --operator "$ISSUER"
CLAIM_ISSUER=$(dep "$OZW/rwa_claim_issuer_example.wasm" --owner "$ISSUER")
inv "$CTI" add_trusted_issuer --trusted_issuer "$CLAIM_ISSUER" --claim_topics '[1]' --operator "$ISSUER"
inv "$CLAIM_ISSUER" allow_key --public_key "$CLAIM_PK" --registry "$CTI" --claim_topic 1
REGISTRY=$(dep "$OZW/rwa_identity_registry_example.wasm" --admin "$ISSUER" --manager "$ISSUER")
VERIFIER=$(dep "$OZW/rwa_identity_verifier_example.wasm" --admin "$ISSUER" --manager "$ISSUER" \
  --identity_registry_storage "$REGISTRY" --claim_topics_and_issuers "$CTI")
COMPLIANCE=$(dep "$OZW/rwa_compliance_example.wasm" --admin "$ISSUER" --manager "$ISSUER")
TOKEN=$(dep "$OZW/rwa_token_example.wasm" --name "$NAME" --symbol "$SYMBOL" --admin "$ISSUER" \
  --manager "$ISSUER" --compliance "$COMPLIANCE" --identity_verifier "$VERIFIER")
inv "$REGISTRY" bind_token --token "$TOKEN" --operator "$ISSUER"
inv "$COMPLIANCE" bind_token --token "$TOKEN" --operator "$ISSUER"

log "Adding the country rule"
COUNTRY=$(dep "$OZW/compliance_country_restrict.wasm" --admin "$ISSUER" --manager "$ISSUER")
inv "$COUNTRY" set_compliance_address --token "$TOKEN" --compliance "$COMPLIANCE" --operator "$ISSUER"
inv "$COUNTRY" set_identity_registry_storage --token "$TOKEN" --irs "$REGISTRY" --operator "$ISSUER"
inv "$COUNTRY" batch_restrict_countries --token "$TOKEN" --countries "$BLOCKED_COUNTRIES" --operator "$ISSUER"
inv "$COMPLIANCE" add_module_to --hook Transferred --module "$COUNTRY" --operator "$ISSUER"
inv "$COMPLIANCE" add_module_to --hook Created --module "$COUNTRY" --operator "$ISSUER"

# approve <account> <country>: identity contract + signed KYC claim + registry entry
approve() {
  local id; id=$(dep "$OZW/rwa_identity_example.wasm" --owner "$ISSUER")
  local o; o=$("$SIGN" --secret-key "$CLAIM_SK" --claim-issuer "$CLAIM_ISSUER" --identity "$id" --claim-topic 1)
  inv "$id" add_claim --topic 1 --scheme 101 --issuer "$CLAIM_ISSUER" --uri "ownlet:issuer" \
    --signature "$(echo "$o" | awk '/--signature/{print $2}')" --data "$(echo "$o" | awk '/--data/{print $2}')"
  inv "$REGISTRY" add_identity --account "$1" --identity "$id" --initial_profiles "$(profile "$2")" --operator "$ISSUER"
}

log "Deploying the gift vault and approving it as a holder"
VAULT=$(dep "$VAULT_WASM")
approve "$(stellar keys address "$ISSUER")" 566
approve "$VAULT" 566
inv "$TOKEN" mint --to "$(stellar keys address "$ISSUER")" --amount 10000000000000 --operator "$ISSUER"

# ---- keep the contracts alive ---------------------------------------------------------------
# Testnet storage lives about 7 days by default. Extend every contract's instance and code once,
# so the deployment stays usable through judging. Gift records extend themselves per gift.
EXTEND_DAYS=${EXTEND_DAYS:-60}
log "Extending contract storage for $EXTEND_DAYS days"
for c in "$CTI" "$CLAIM_ISSUER" "$REGISTRY" "$VERIFIER" "$COMPLIANCE" "$TOKEN" "$COUNTRY" "$VAULT"; do
  stellar contract extend $N --source "$ISSUER" --id "$c" --durability persistent --ledgers-to-extend $((EXTEND_DAYS * 17280)) >/dev/null 2>&1
done

# ---- outputs -------------------------------------------------------------------------------
mkdir -p "$ROOT/deployments" "$ROOT/.secrets"
cat > "$ROOT/deployments/testnet.json" <<JSON
{
  "network": "testnet",
  "rpcUrl": "https://soroban-testnet.stellar.org",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "deployedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "openzeppelinCommit": "$OZ_COMMIT",
  "storageExtendedDays": $EXTEND_DAYS,
  "vaultWasmHash": "$(sha256sum "$VAULT_WASM" | cut -d' ' -f1)",
  "contracts": {
    "vault": "$VAULT",
    "token": "$TOKEN",
    "identityRegistry": "$REGISTRY",
    "identityVerifier": "$VERIFIER",
    "compliance": "$COMPLIANCE",
    "countryRule": "$COUNTRY",
    "claimTopicsAndIssuers": "$CTI",
    "claimIssuer": "$CLAIM_ISSUER"
  },
  "token": { "symbol": "$SYMBOL", "name": "$NAME", "decimals": 7 },
  "blockedCountries": $BLOCKED_COUNTRIES,
  "issuer": "$(stellar keys address "$ISSUER")",
  "sponsor": "$(stellar keys address "$SPONSOR")",
  "smartAccount": {
    "accountWasmHash": "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
    "webauthnVerifier": "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F"
  }
}
JSON
umask 077
cat > "$ROOT/.secrets/testnet.env" <<ENV
# Throwaway TESTNET keys for the Ownlet services. Never commit. Never use on mainnet.
ISSUER_SECRET=$(stellar keys secret "$ISSUER")
SPONSOR_SECRET=$(stellar keys secret "$SPONSOR")
CLAIM_SIGNING_KEY=$CLAIM_SK
ENV
log "Done. Contracts in deployments/testnet.json, service keys in .secrets/testnet.env"
cat "$ROOT/deployments/testnet.json"
