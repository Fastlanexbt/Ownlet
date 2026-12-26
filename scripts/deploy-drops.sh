#!/usr/bin/env bash
# Adds group gifts to an existing testnet deployment (run deploy-testnet.sh and deploy-market.sh first):
#   1. the drops contract (one link for 2–500 people, one claim per wallet), approved as a holder
#   2. desk v2, which can also buy straight into a drop; same quote key, same USDC, same treasury
#   3. desk v1 is delisted (it keeps working for nothing; its stock can't be sold any more)
# Updates deployments/testnet.json. No new secrets.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
N="--network testnet"
ISSUER=${ISSUER_KEY:-ownlet-issuer}
DEP="$ROOT/deployments/testnet.json"
OZW="$ROOT/.cache/stellar-contracts/target/wasm32v1-none/release"
SIGN="$ROOT/.cache/stellar-contracts/examples/rwa/sign-claim/target/release/rwa-sign-claim"
REL="$ROOT/contracts/target/wasm32v1-none/release"
INVENTORY=${INVENTORY:-1000000000000}

log() { printf '\033[1m%s\033[0m\n' "$*"; }
j() { python3 -c "import json,sys;d=json.load(open('$DEP'));print(eval(sys.argv[1]))" "$1"; }
dep() { local wasm=$1; shift; stellar contract deploy $N --source "$ISSUER" --wasm "$wasm" -- "$@" 2>/dev/null | tail -1; }
inv() { local id=$1; shift; stellar contract invoke $N --id "$id" --source "$ISSUER" -- "$@" >/dev/null 2>&1; }
profile() { echo "[{\"map\": [{\"key\": {\"symbol\": \"country\"}, \"val\": {\"vec\": [{\"symbol\": \"Individual\"}, {\"vec\": [{\"symbol\": \"Residence\"}, {\"u32\": $1}]}]}}, {\"key\": {\"symbol\": \"metadata\"}, \"val\": \"void\"}]}]"; }
approve() { # approve a contract as a holder of every stock (one identity, country 566)
  local who=$1 id o
  id=$(dep "$OZW/rwa_identity_example.wasm" --owner "$ISSUER")
  o=$("$SIGN" --secret-key "$CLAIM_SIGNING_KEY" --claim-issuer "$CLAIM_ISSUER" --identity "$id" --claim-topic 1)
  inv "$id" add_claim --topic 1 --scheme 101 --issuer "$CLAIM_ISSUER" --uri "ownlet:issuer" \
    --signature "$(echo "$o" | awk '/--signature/{print $2}')" --data "$(echo "$o" | awk '/--data/{print $2}')"
  inv "$REGISTRY" add_identity --account "$who" --identity "$id" --initial_profiles "$(profile 566)" --operator "$ISSUER"
  echo "$id"
}

set -a; . "$ROOT/.secrets/testnet.env"; set +a
REGISTRY=$(j "d['contracts']['identityRegistry']")
CLAIM_ISSUER=$(j "d['contracts']['claimIssuer']")
VAULT=$(j "d['contracts']['vault']")
OLD_DESK=$(j "d['contracts']['desk']")
USDC=$(j "d['usdc']['contract']")
QUOTE_PK=$(j "d['quoteKey']")
ISSUER_ADDR=$(stellar keys address "$ISSUER")
STOCKS=$(python3 -c "import json;[print(s['contract']) for s in json.load(open('$DEP'))['stocks']]")

log "Building"
(cd "$ROOT/contracts" && stellar contract build >/dev/null)

log "Deploying the drops contract"
DROPS=$(dep "$REL/ownlet_drops.wasm")
DROPS_ID=$(approve "$DROPS")

log "Deploying desk v2 (drops $DROPS)"
DESK=$(dep "$REL/ownlet_desk.wasm" --admin "$ISSUER" --usdc "$USDC" --vault "$VAULT" --drops "$DROPS" --treasury "$ISSUER_ADDR" --quote_key "$QUOTE_PK")
DESK_ID=$(approve "$DESK")

log "Stocking and listing desk v2, delisting desk v1"
for c in $STOCKS; do
  inv "$c" mint --to "$DESK" --amount "$INVENTORY" --operator "$ISSUER"
  inv "$DESK" list_stock --stock "$c"
  inv "$OLD_DESK" delist_stock --stock "$c" || true
done

log "Extending storage for 60 days"
for c in "$DROPS" "$DESK" "$DROPS_ID" "$DESK_ID"; do
  stellar contract extend $N --source "$ISSUER" --id "$c" --durability persistent --ledgers-to-extend $((60 * 17280)) >/dev/null 2>&1 || true
done

python3 - "$DEP" "$DESK" "$OLD_DESK" "$DROPS" "$(sha256sum "$REL/ownlet_desk.wasm" | cut -d' ' -f1)" "$(sha256sum "$REL/ownlet_drops.wasm" | cut -d' ' -f1)" <<'PY'
import json, sys
p, desk, old, drops, dh, rh = sys.argv[1:]
d = json.load(open(p))
d["contracts"]["desk"] = desk
d["contracts"]["deskV1"] = old
d["contracts"]["drops"] = drops
d["deskWasmHash"] = dh
d["dropsWasmHash"] = rh
json.dump(d, open(p, "w"), indent=2)
PY
log "Done. Desk v2 $DESK, drops $DROPS"
