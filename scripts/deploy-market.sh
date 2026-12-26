#!/usr/bin/env bash
# Adds the Ownlet market to an existing testnet deployment (run deploy-testnet.sh first):
#   1. more regulated test stocks, each an OpenZeppelin RWA token bound to the SAME identity
#      registry, compliance contract and country rule, so one verification covers every stock
#   2. the stock desk, approved by the issuer as a holder and stocked with shares
#   3. a quote-signing key for the issuer's price quotes
# Updates deployments/testnet.json and appends QUOTE_SIGNING_KEY to .secrets/testnet.env.
# USDC is Circle's testnet USDC (issuer GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5).
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
N="--network testnet"
ISSUER=${ISSUER_KEY:-ownlet-issuer}
DEP="$ROOT/deployments/testnet.json"
OZW="$ROOT/.cache/stellar-contracts/target/wasm32v1-none/release"
SIGN="$ROOT/.cache/stellar-contracts/examples/rwa/sign-claim/target/release/rwa-sign-claim"
DESK_WASM="$ROOT/contracts/target/wasm32v1-none/release/ownlet_desk.wasm"
USDC_ASSET="USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
INVENTORY=${INVENTORY:-1000000000000} # 100,000 shares (7 decimals) per stock
# symbol|company — NVDA is the token deploy-testnet.sh already made.
NEW_STOCKS=${NEW_STOCKS:-"AAPL|Apple TSLA|Tesla MSFT|Microsoft AMZN|Amazon GOOGL|Alphabet META|Meta NFLX|Netflix"}

log() { printf '\033[1m%s\033[0m\n' "$*"; }
j() { python3 -c "import json,sys;d=json.load(open('$DEP'));print(eval(sys.argv[1]))" "$1"; }
dep() { local wasm=$1; shift; stellar contract deploy $N --source "$ISSUER" --wasm "$wasm" -- "$@" 2>/dev/null | tail -1; }
inv() { local id=$1; shift; stellar contract invoke $N --id "$id" --source "$ISSUER" -- "$@" >/dev/null 2>&1; }
profile() { echo "[{\"map\": [{\"key\": {\"symbol\": \"country\"}, \"val\": {\"vec\": [{\"symbol\": \"Individual\"}, {\"vec\": [{\"symbol\": \"Residence\"}, {\"u32\": $1}]}]}}, {\"key\": {\"symbol\": \"metadata\"}, \"val\": \"void\"}]}]"; }

set -a; . "$ROOT/.secrets/testnet.env"; set +a
REGISTRY=$(j "d['contracts']['identityRegistry']")
VERIFIER=$(j "d['contracts']['identityVerifier']")
COMPLIANCE=$(j "d['contracts']['compliance']")
COUNTRY=$(j "d['contracts']['countryRule']")
CLAIM_ISSUER=$(j "d['contracts']['claimIssuer']")
VAULT=$(j "d['contracts']['vault']")
NVDA=$(j "d['contracts']['token']")
BLOCKED=$(j "json.dumps(d['blockedCountries'])" 2>/dev/null || python3 -c "import json;print(json.dumps(json.load(open('$DEP'))['blockedCountries']))")
ISSUER_ADDR=$(stellar keys address "$ISSUER")

log "Building the desk"
(cd "$ROOT/contracts" && stellar contract build >/dev/null)

# ---- stocks --------------------------------------------------------------------------------
STOCKS_JSON="[{\"symbol\":\"tNVDA\",\"ticker\":\"NVDA\",\"company\":\"NVIDIA\",\"contract\":\"$NVDA\"}"
for s in $NEW_STOCKS; do
  T=${s%%|*}; CO=${s#*|}
  log "Deploying t$T"
  TOK=$(dep "$OZW/rwa_token_example.wasm" --name "Test $T share (testnet only, no value)" --symbol "t$T" \
    --admin "$ISSUER" --manager "$ISSUER" --compliance "$COMPLIANCE" --identity_verifier "$VERIFIER")
  inv "$REGISTRY" bind_token --token "$TOK" --operator "$ISSUER"
  inv "$COMPLIANCE" bind_token --token "$TOK" --operator "$ISSUER"
  inv "$COUNTRY" set_compliance_address --token "$TOK" --compliance "$COMPLIANCE" --operator "$ISSUER"
  inv "$COUNTRY" set_identity_registry_storage --token "$TOK" --irs "$REGISTRY" --operator "$ISSUER"
  inv "$COUNTRY" batch_restrict_countries --token "$TOK" --countries "$BLOCKED" --operator "$ISSUER"
  STOCKS_JSON="$STOCKS_JSON,{\"symbol\":\"t$T\",\"ticker\":\"$T\",\"company\":\"$CO\",\"contract\":\"$TOK\"}"
done
STOCKS_JSON="$STOCKS_JSON]"

# ---- desk ----------------------------------------------------------------------------------
QUOTE_SK=$(python3 -c 'import os;print(os.urandom(32).hex())')
QUOTE_PK=$(python3 -c 'import sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey as K
from cryptography.hazmat.primitives import serialization as s
print(K.from_private_bytes(bytes.fromhex(sys.argv[1])).public_key().public_bytes(s.Encoding.Raw,s.PublicFormat.Raw).hex())' "$QUOTE_SK")
USDC=$(stellar contract id asset --asset "$USDC_ASSET" $N)
log "Deploying the desk (USDC $USDC)"
DESK=$(dep "$DESK_WASM" --admin "$ISSUER" --usdc "$USDC" --vault "$VAULT" --treasury "$ISSUER_ADDR" --quote_key "$QUOTE_PK")

log "Letting the treasury (the issuer account) receive USDC"
node -e '
import("@stellar/stellar-sdk").then(async ({Asset,Horizon,Keypair,Operation,TransactionBuilder})=>{
const k=Keypair.fromSecret(process.env.ISSUER_SECRET),h=new Horizon.Server("https://horizon-testnet.stellar.org");
const a=await h.loadAccount(k.publicKey());if(a.balances.some(b=>b.asset_code==="USDC"))return;
const t=new TransactionBuilder(a,{fee:"10000",networkPassphrase:"Test SDF Network ; September 2015"}).addOperation(Operation.changeTrust({asset:new Asset("USDC","GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5")})).setTimeout(60).build();
t.sign(k);await h.submitTransaction(t)})'

log "Approving the desk as a holder"
ID=$(dep "$OZW/rwa_identity_example.wasm" --owner "$ISSUER")
O=$("$SIGN" --secret-key "$CLAIM_SIGNING_KEY" --claim-issuer "$CLAIM_ISSUER" --identity "$ID" --claim-topic 1)
inv "$ID" add_claim --topic 1 --scheme 101 --issuer "$CLAIM_ISSUER" --uri "ownlet:issuer" \
  --signature "$(echo "$O" | awk '/--signature/{print $2}')" --data "$(echo "$O" | awk '/--data/{print $2}')"
inv "$REGISTRY" add_identity --account "$DESK" --identity "$ID" --initial_profiles "$(profile 566)" --operator "$ISSUER"

log "Listing and stocking every share"
for c in $(python3 -c "import json;[print(s['contract']) for s in json.loads('$STOCKS_JSON')]"); do
  inv "$c" mint --to "$DESK" --amount "$INVENTORY" --operator "$ISSUER"
  inv "$DESK" list_stock --stock "$c"
done

EXTEND_DAYS=${EXTEND_DAYS:-60}
log "Extending storage for $EXTEND_DAYS days"
for c in "$DESK" "$ID" $(python3 -c "import json;[print(s['contract']) for s in json.loads('$STOCKS_JSON')]"); do
  stellar contract extend $N --source "$ISSUER" --id "$c" --durability persistent --ledgers-to-extend $((EXTEND_DAYS * 17280)) >/dev/null 2>&1
done

python3 - "$DEP" "$DESK" "$USDC" "$QUOTE_PK" "$STOCKS_JSON" "$(sha256sum "$DESK_WASM" | cut -d' ' -f1)" <<'PY'
import json, sys
p, desk, usdc, qpk, stocks, h = sys.argv[1:]
d = json.load(open(p))
d["contracts"]["desk"] = desk
d["deskWasmHash"] = h
d["usdc"] = {"asset": "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", "contract": usdc, "decimals": 7, "issuer": "Circle (testnet)"}
d["quoteKey"] = qpk
d["stocks"] = json.loads(stocks)
json.dump(d, open(p, "w"), indent=2)
PY
grep -q '^QUOTE_SIGNING_KEY=' "$ROOT/.secrets/testnet.env" && sed -i "s/^QUOTE_SIGNING_KEY=.*/QUOTE_SIGNING_KEY=$QUOTE_SK/" "$ROOT/.secrets/testnet.env" \
  || echo "QUOTE_SIGNING_KEY=$QUOTE_SK" >> "$ROOT/.secrets/testnet.env"
log "Done. Desk $DESK. Fund the USDC faucet with: node scripts/fund-usdc.mjs"
