#!/usr/bin/env node
// Read-only check of Ownlet's claims against Stellar testnet. No keys, no browser.
//   git clone https://github.com/Fastlanexbt/Ownlet && cd Ownlet && npm install && npm run verify
import fs from "node:fs";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import {
  rpc as R, Account, Address, Contract, Keypair, TransactionBuilder, nativeToScVal, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const ROOT = new URL("..", import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), "utf8"));
const dep = read("deployments/testnet.json");
const rpc = new R.Server(dep.rpcUrl);
const HORIZON = "https://horizon-testnet.stellar.org";
const C = dep.contracts;
let passed = 0, failed = 0;
const check = (ok, what, detail = "") => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${what}${detail ? `  (${detail})` : ""}`);
};
const section = (t) => console.log(`\n${t}`);
const short = (s, n = 4) => `${s.slice(0, n)}…${s.slice(-n)}`;
const u32 = (n) => nativeToScVal(n, { type: "u32" });
const addr = (a) => new Address(a).toScVal();
async function view(contract, fn, args = []) {
  const tx = new TransactionBuilder(new Account(dep.sponsor, "0"), { fee: "100", networkPassphrase: dep.networkPassphrase })
    .addOperation(new Contract(contract).call(fn, ...args)).setTimeout(30).build();
  const s = await rpc.simulateTransaction(tx);
  if (R.Api.isSimulationError(s)) return { error: s.error };
  return { value: s.result ? scValToNative(s.result.retval) : undefined };
}
const code = (s) => String(s).match(/Error\(\w+, #?\w+\)/)?.[0] ?? String(s).slice(0, 80);

/** Names of the functions a Wasm module exports (minimal parser for the export section). */
function wasmExports(buf) {
  let i = 8; const names = [];
  const leb = () => { let r = 0, sh = 0, b; do { b = buf[i++]; r |= (b & 0x7f) << sh; sh += 7; } while (b & 0x80); return r >>> 0; };
  while (i < buf.length) {
    const id = buf[i++]; const size = leb(); const end = i + size;
    if (id === 7) {
      const n = leb();
      for (let k = 0; k < n; k++) { const len = leb(); const name = buf.slice(i, i + len).toString(); i += len; const kind = buf[i++]; leb(); if (kind === 0) names.push(name); }
    }
    i = end;
  }
  return names;
}

console.log(`Ownlet verification against Stellar testnet (deployed ${dep.deployedAt})`);

section("1. Contracts are live");
const latest = (await rpc.getLatestLedger()).sequence;
for (const [name, id] of Object.entries(C)) {
  try {
    const e = await rpc.getContractData(id, xdr.ScVal.scvLedgerKeyContractInstance());
    const days = ((e.liveUntilLedgerSeq - latest) * 5) / 86400;
    check(days > 0, `${name} ${id}`, `storage paid for ${days.toFixed(0)} more days`);
  } catch (e) { check(false, `${name} ${id}`, "not found"); }
}

section("2. The vault is the code in this repo, with no admin");
const wasm = Buffer.from(await rpc.getContractWasmByContractId(C.vault));
const onChain = crypto.createHash("sha256").update(wasm).digest("hex");
check(onChain === dep.vaultWasmHash, "on-chain vault code matches deployments/testnet.json", onChain.slice(0, 16));
try {
  execSync("stellar contract build", { cwd: new URL("contracts", ROOT), stdio: "ignore" });
  const local = crypto.createHash("sha256").update(fs.readFileSync(new URL("contracts/target/wasm32v1-none/release/ownlet_vault.wasm", ROOT))).digest("hex");
  check(local === onChain, "building contracts/vault here gives the same code hash", local.slice(0, 16));
} catch { console.log("skip  rebuild check (needs the stellar CLI and Rust; run `stellar contract build` in contracts/)"); }
const fns = wasmExports(wasm).filter((n) => !n.startsWith("_")).sort();
const expected = ["cancel", "claim", "claim_message", "count", "create", "get", "gifts_of", "id_for_key", "refund", "stats"];
check(JSON.stringify(fns) === JSON.stringify(expected), "vault functions are only the gift functions", fns.join(", "));
check(!fns.some((f) => /admin|upgrade|withdraw|pause|freeze|owner/.test(f)), "no admin, upgrade, withdraw, pause or freeze function");

section("3. The stock's rules, checked live (simulated claims of the public probe gift)");
const p = dep.probe;
if (p) {
  const link = Keypair.fromRawEd25519Seed(Buffer.from(p.linkSecretHex, "hex"));
  const g = await view(C.vault, "get", [u32(p.giftId)]);
  const status = Array.isArray(g.value?.status) ? g.value.status[0] : g.value?.status;
  if (status === "Open") {
    const claim = async (who) => {
      const m = await view(C.vault, "claim_message", [u32(p.giftId), addr(who)]);
      return view(C.vault, "claim", [u32(p.giftId), addr(who), xdr.ScVal.scvBytes(link.sign(Buffer.from(m.value)))]);
    };
    const a = await claim(Keypair.random().publicKey());
    check(code(a.error ?? "") === "Error(Contract, #321)", "unverified wallet is refused", code(a.error ?? "allowed"));
    const b = await claim(p.verifiedUS.account);
    check(code(b.error ?? "") === "Error(Contract, #387)", "verified wallet resident in a blocked country (US) is refused", code(b.error ?? "allowed"));
    const c = await claim(p.verifiedNG.account);
    check(!c.error, "verified wallet resident in Nigeria would receive it", c.error ? code(c.error) : "allowed");
  } else console.log(`skip  probe gift is ${status}`);
}
for (const country of dep.blockedCountries) {
  const r = await view(C.countryRule, "is_country_restricted", [addr(C.token), u32(country)]);
  check(r.value === true, `country rule blocks ${country} for the stock`);
}
const ok566 = await view(C.countryRule, "is_country_restricted", [addr(C.token), u32(566)]);
check(ok566.value === false, "country rule allows 566 (Nigeria)");

section("3b. The stock desk and the stock list");
if (C.desk) {
  const dw = Buffer.from(await rpc.getContractWasmByContractId(C.desk));
  const dh = crypto.createHash("sha256").update(dw).digest("hex");
  check(dh === dep.deskWasmHash, "on-chain desk code matches deployments/testnet.json", dh.slice(0, 16));
  try {
    const local = crypto.createHash("sha256").update(fs.readFileSync(new URL("contracts/target/wasm32v1-none/release/ownlet_desk.wasm", ROOT))).digest("hex");
    check(local === dh, "building contracts/desk here gives the same code hash", local.slice(0, 16));
  } catch { console.log("skip  desk rebuild check (run `stellar contract build` in contracts/)"); }
  const dfns = wasmExports(dw).filter((n) => !n.startsWith("_")).sort();
  const dexp = ["buy_drop", "buy_gift", "buy_send", "config", "delist_stock", "inventory", "list_stock", "quote_message", "set_quote_key", "set_treasury", "stats", "stocks"];
  check(JSON.stringify(dfns) === JSON.stringify(dexp), "desk functions are only buying, listing and views", dfns.join(", "));
  check(!dfns.some((f) => /upgrade|withdraw|pause|freeze|transfer/.test(f)), "desk has no upgrade, withdraw, pause, freeze or transfer function");
  const cfg = (await view(C.desk, "config")).value;
  check(cfg.usdc === dep.usdc.contract, "desk takes Circle's testnet USDC", `${dep.usdc.asset.split(":")[0]} ${short(cfg.usdc)}`);
  check(cfg.vault === C.vault, "desk delivers gifts into the Ownlet vault");
  check(cfg.drops === C.drops, "desk delivers group gifts into the Ownlet drops contract");
  check(Buffer.from(cfg.quote_key).toString("hex") === dep.quoteKey, "desk checks the quote key recorded in deployments/testnet.json");
  const listed = ((await view(C.desk, "stocks")).value ?? []).map(String);
  check(JSON.stringify([...listed].sort()) === JSON.stringify(dep.stocks.map((x) => x.contract).sort()), `${listed.length} stocks listed, the same as deployments/testnet.json`, dep.stocks.map((x) => x.ticker).join(", "));
  for (const st of dep.stocks) {
    let blocks = true;
    for (const country of dep.blockedCountries) {
      const r = await view(C.countryRule, "is_country_restricted", [addr(st.contract), u32(country)]);
      blocks &&= r.value === true;
    }
    const inv = BigInt((await view(C.desk, "inventory", [addr(st.contract)])).value ?? 0);
    check(blocks && inv > 0n, `${st.symbol}: country rule blocks ${dep.blockedCountries.join(", ")}; desk holds ${Number(inv) / 1e7} shares`);
  }
} else console.log("skip  no desk in deployments");

section("3c. Group gifts: the drops contract is the code in this repo, with no admin");
if (C.drops) {
  const rw = Buffer.from(await rpc.getContractWasmByContractId(C.drops));
  const rh = crypto.createHash("sha256").update(rw).digest("hex");
  check(rh === dep.dropsWasmHash, "on-chain drops code matches deployments/testnet.json", rh.slice(0, 16));
  try {
    const local = crypto.createHash("sha256").update(fs.readFileSync(new URL("contracts/target/wasm32v1-none/release/ownlet_drops.wasm", ROOT))).digest("hex");
    check(local === rh, "building contracts/drops here gives the same code hash", local.slice(0, 16));
  } catch { console.log("skip  drops rebuild check (run `stellar contract build` in contracts/)"); }
  const rf = wasmExports(rw).filter((n) => !n.startsWith("_")).sort();
  const rexp = ["claim", "claim_message", "close", "count", "create", "drops_of", "get", "has_claimed", "id_for_key", "refund", "stats"];
  check(JSON.stringify(rf) === JSON.stringify(rexp), "drops functions are only the group-gift functions", rf.join(", "));
  check(!rf.some((f) => /admin|upgrade|withdraw|pause|freeze|owner/.test(f)), "drops has no admin, upgrade, withdraw, pause or freeze function");
  const ds = (await view(C.drops, "stats")).value;
  const dn = Number((await view(C.drops, "count")).value);
  const tally = { Open: 0, Done: 0, Closed: 0, Refunded: 0 };
  let claims = 0;
  for (let id = 0; id < dn; id++) {
    const d = (await view(C.drops, "get", [u32(id)])).value;
    if (!d) continue;
    tally[Array.isArray(d.status) ? d.status[0] : d.status]++;
    claims += Number(d.claimed);
  }
  check(ds.created === dn && ds.done === tally.Done && ds.closed === tally.Closed && ds.refunded === tally.Refunded && tally.Open + tally.Done + tally.Closed + tally.Refunded === dn,
    `${dn} group gifts: every one is open, fully claimed, closed or returned`, `open ${tally.Open}, all claimed ${tally.Done}, closed ${tally.Closed}, returned ${tally.Refunded}`);
  check(ds.claims === claims, `${claims} group shares claimed, matching the contract's own count`);
} else console.log("skip  no drops contract in deployments");

section("4. Nothing is lost");
const stats = (await view(C.vault, "stats")).value;
const count = Number((await view(C.vault, "count")).value);
const now = Date.now() / 1000;
let open = 0, overdue = 0;
for (let id = 0; id < count; id++) {
  const g = (await view(C.vault, "get", [u32(id)])).value;
  if (!g) continue;
  const st = Array.isArray(g.status) ? g.status[0] : g.status;
  if (st === "Open") { open++; if (Number(g.expires_at) <= now) overdue++; }
}
check(stats.created === count, `${count} gifts created`, `claimed ${stats.claimed}, returned ${stats.refunded + stats.cancelled}, still open ${open}`);
check(stats.claimed + stats.refunded + stats.cancelled + open === count, "every gift is claimed, returned or still open");
console.log(`info  expired and waiting for the refund job: ${overdue} (anyone can trigger the refund; the tokens can only go back to the sender)`);

section("5. Evidence in docs/ is on chain");
const hashes = new Map();
const add = (h, why, expectOk) => { if (/^[0-9a-f]{64}$/.test(h ?? "")) hashes.set(h, { why, expectOk }); };
try { const e = read("docs/e2e.json"); for (const t of e.sponsoredTransactions) add(t.hash, `e2e ${t.kind}`, true); } catch {}
try { const w = read("docs/external-wallet.json"); for (const r of w.results) add(r.evidence, `Stellar wallet path: ${r.name}`, true); } catch {}
try { const a = read("docs/attacks.json"); for (const r of a.results) add(r.evidence, `attack: ${r.name}`, !!r.control); } catch {}
try {
  for (const line of fs.readFileSync(new URL("docs/passkey-attack.txt", ROOT), "utf8").split("\n")) {
    const h = line.match(/tx ([0-9a-f]{64})/)?.[1];
    if (h) add(h, line.includes("REFUSED") ? "passkey attack (forged approval)" : "passkey attack control", !line.includes("REFUSED"));
  }
} catch {}
for (const [h, { why, expectOk }] of hashes) {
  const r = await fetch(`${HORIZON}/transactions/${h}`);
  if (!r.ok) { check(false, why, `tx ${h.slice(0, 10)} not found`); continue; }
  const t = await r.json();
  check(t.successful === expectOk, why, `tx ${h.slice(0, 10)} ${t.successful ? "succeeded" : "failed"} as expected`);
}

console.log(`\n${passed} checks passed, ${failed} failed.`);
fs.writeFileSync(new URL("docs/verify.json", ROOT), JSON.stringify({ ranAt: new Date().toISOString(), passed, failed }, null, 2) + "\n");
process.exit(failed ? 1 : 0);
