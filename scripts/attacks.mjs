#!/usr/bin/env node
// Ownlet attack suite. Needs no secrets: fresh throwaway testnet accounts come from friendbot.
//   node scripts/attacks.mjs                      # chain attacks + relay/API attacks on the live site
//   BASE=http://localhost:3000 node scripts/attacks.mjs
// Writes docs/attacks.json and the table in docs/attacks.md.
import fs from "node:fs";
import crypto from "node:crypto";
import {
  rpc as R, Account, Address, Asset, Contract, Horizon, Keypair, Operation, StrKey, TransactionBuilder, nativeToScVal, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const ROOT = new URL("..", import.meta.url);
const dep = JSON.parse(fs.readFileSync(new URL("deployments/testnet.json", ROOT), "utf8"));
const BASE = process.env.BASE || "https://ownlet.vercel.app";
const rpc = new R.Server(dep.rpcUrl);
const PASS = dep.networkPassphrase;
const V = dep.contracts.vault;
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const results = [];
const now = () => Math.floor(Date.now() / 1000);

function record(group, name, expected, outcome, evidence, ok) {
  results.push({ group, name, expected, outcome, evidence, ok });
  console.log(`${ok ? "REFUSED " : "!! FAIL "} ${group} | ${name} -> ${outcome}${evidence ? "  " + evidence : ""}`);
}
const code = (s) => String(s).match(/Error\((Contract|Auth|Crypto|Value|Context|Storage|WasmVm), #?\w+\)/)?.[0] || String(s).slice(0, 90);

const u32 = (n) => nativeToScVal(n, { type: "u32" });
const i128 = (n) => nativeToScVal(n, { type: "i128" });
const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
const addr = (a) => new Address(a).toScVal();
const bytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
const str = (s) => nativeToScVal(s, { type: "string" });

// The public testnet RPC sometimes answers "preflight queue full" when busy. Wait and try again.
const busy = (e) => /queue full|retry later|503|429/i.test(String(e?.message ?? e ?? ""));
async function patient(f) {
  for (let i = 0; ; i++) {
    try { const r = await f(); if (i < 6 && r && busy(r.error)) throw r.error; return r; }
    catch (e) { if (i >= 6 || !busy(e)) throw e; await new Promise((ok) => setTimeout(ok, 2000 * (i + 1))); }
  }
}
async function simulate(...a) { return patient(() => simulateOnce(...a)); }
async function send(...a) { return patient(() => sendOnce(...a)); }
async function simulateOnce(source, contract, fn, args) {
  const tx = new TransactionBuilder(new Account(source, "0"), { fee: "100", networkPassphrase: PASS })
    .addOperation(new Contract(contract).call(fn, ...args)).setTimeout(30).build();
  const s = await rpc.simulateTransaction(tx);
  if (R.Api.isSimulationError(s)) return { error: s.error };
  return { value: s.result ? scValToNative(s.result.retval) : undefined };
}
async function sendOnce(kp, contract, fn, args) {
  const acct = await rpc.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(acct, { fee: "1000000", networkPassphrase: PASS })
    .addOperation(new Contract(contract).call(fn, ...args)).setTimeout(60).build();
  let prepared;
  try { prepared = await rpc.prepareTransaction(tx); } catch (e) { return { error: String(e.message ?? e) }; }
  prepared.sign(kp);
  const r = await rpc.sendTransaction(prepared);
  if (r.status === "ERROR") return { error: "submit " + r.errorResult?.result?.type };
  const done = await rpc.pollTransaction(r.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (done.status !== "SUCCESS") return { error: "failed on chain", hash: r.hash };
  return { hash: r.hash, value: done.returnValue ? scValToNative(done.returnValue) : undefined };
}
async function fund(kp) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
}
const linkKey = () => Keypair.random();
async function claimSig(link, id, recipient) {
  const m = await simulate(dep.sponsor, V, "claim_message", [u32(id), addr(recipient)]);
  return link.sign(Buffer.from(m.value));
}

// ---------------------------------------------------------------------------------------------
async function stockRules() {
  const p = dep.probe;
  if (!p) return console.log("(no probe gift in deployments; skipping stock-rule checks)");
  const link = Keypair.fromRawEd25519Seed(Buffer.from(p.linkSecretHex, "hex"));
  const g = await simulate(dep.sponsor, V, "get", [u32(p.giftId)]);
  const status = Array.isArray(g.value?.status) ? g.value.status[0] : g.value?.status;
  if (status !== "Open") return console.log(`(probe gift is ${status}; skipping stock-rule checks)`);
  const stranger = Keypair.random().publicKey();
  for (const [name, who, want] of [
    ["claim to an unverified wallet", stranger, "Error(Contract, #321)"],
    ["claim to a verified wallet resident in the US (blocked country)", p.verifiedUS.account, "Error(Contract, #387)"],
  ]) {
    const sig = await claimSig(link, p.giftId, who);
    const r = await simulate(dep.sponsor, V, "claim", [u32(p.giftId), addr(who), bytes(sig)]);
    record("Stock rules", name, want, r.error ? code(r.error) : "ALLOWED", "simulated against the live contracts", code(r.error ?? "") === want);
  }
  const sig = await claimSig(link, p.giftId, p.verifiedNG.account);
  const ok = await simulate(dep.sponsor, V, "claim", [u32(p.giftId), addr(p.verifiedNG.account), bytes(sig)]);
  results.push({ group: "Stock rules", name: "control: claim to a verified wallet resident in Nigeria", expected: "allowed", outcome: ok.error ? code(ok.error) : "allowed (simulated, not submitted)", evidence: "", ok: !ok.error, control: true });
  console.log(`CONTROL  Stock rules | verified Nigeria resident -> ${ok.error ? code(ok.error) : "allowed"}`);
}

async function vaultAttacks() {
  const [alice, bob, mallory] = [Keypair.random(), Keypair.random(), Keypair.random()];
  await Promise.all([fund(alice), fund(bob), fund(mallory)]);
  const k = linkKey();
  const made = await send(alice, V, "create", [addr(alice.publicKey()), addr(XLM), i128(10_000_000n), bytes(k.rawPublicKey()), u64(now() + 7200), str("attack test")]);
  if (made.error) throw new Error("could not create test gift: " + made.error);
  const id = Number(made.value);
  console.log(`         test gift #${id} (1 XLM) created: ${made.hash}`);

  let sig = (await claimSig(linkKey(), id, mallory.publicKey()));
  let r = await simulate(mallory.publicKey(), V, "claim", [u32(id), addr(mallory.publicKey()), bytes(sig)]);
  record("Vault", "claim with a wrong link key", "Error(Crypto, InvalidInput)", code(r.error ?? "ALLOWED"), "", !!r.error);

  const sigForBob = await claimSig(k, id, bob.publicKey());
  r = await simulate(mallory.publicKey(), V, "claim", [u32(id), addr(mallory.publicKey()), bytes(sigForBob)]);
  record("Vault", "reuse Bob's claim signature to claim for Mallory", "Error(Crypto, InvalidInput)", code(r.error ?? "ALLOWED"), "", !!r.error);

  const rc = await send(mallory, V, "cancel", [u32(id)]);
  record("Vault", "a stranger cancels someone else's gift", "authorization refused", rc.error ? (rc.hash ? "failed on chain (missing the sender's approval)" : code(rc.error)) : "ALLOWED", rc.hash ?? "", !!rc.error);

  r = await simulate(mallory.publicKey(), V, "refund", [u32(id)]);
  record("Vault", "refund before expiry", "Error(Contract, #4)", code(r.error ?? "ALLOWED"), "", code(r.error ?? "") === "Error(Contract, #4)");

  r = await simulate(alice.publicKey(), V, "create", [addr(alice.publicKey()), addr(XLM), i128(1n), bytes(k.rawPublicKey()), u64(now() + 7200), str("")]);
  record("Vault", "reuse a link key for a second gift", "Error(Contract, #8)", code(r.error ?? "ALLOWED"), "", code(r.error ?? "") === "Error(Contract, #8)");

  r = await simulate(alice.publicKey(), V, "create", [addr(alice.publicKey()), addr(XLM), i128(1n), bytes(linkKey().rawPublicKey()), u64(now() + 60), str("")]);
  record("Vault", "gift that expires in a minute (below the 1 hour minimum)", "Error(Contract, #6)", code(r.error ?? "ALLOWED"), "", code(r.error ?? "") === "Error(Contract, #6)");

  const rf = await send(mallory, V, "create", [addr(alice.publicKey()), addr(XLM), i128(1n), bytes(linkKey().rawPublicKey()), u64(now() + 7200), str("")]);
  record("Vault", "create a gift from someone else's balance", "authorization refused", rf.error ? (rf.hash ? "failed on chain (missing the owner's approval)" : code(rf.error)) : "ALLOWED", rf.hash ?? "", !!rf.error);

  for (const fn of ["upgrade", "set_admin", "withdraw", "transfer_admin"]) {
    r = await simulate(mallory.publicKey(), V, fn, [addr(mallory.publicKey())]);
    record("Vault", `call "${fn}" to seize funds or change the code`, "function does not exist", r.error ? (/non-?existent|MissingValue|not found|#\d+\)/i.test(r.error) ? "no such function" : code(r.error)) : "ALLOWED", "", !!r.error);
  }

  const good = await claimSig(k, id, bob.publicKey());
  const c1 = await send(bob, V, "claim", [u32(id), addr(bob.publicKey()), bytes(good)]);
  if (c1.error) throw new Error("control claim failed: " + c1.error);
  results.push({ group: "Vault", name: "control: Bob claims with the right link key", expected: "allowed", outcome: "claimed", evidence: c1.hash, ok: true, control: true });
  console.log(`CONTROL  Vault | Bob claims -> ${c1.hash}`);
  r = await simulate(bob.publicKey(), V, "claim", [u32(id), addr(bob.publicKey()), bytes(good)]);
  record("Vault", "claim the same gift twice", "Error(Contract, #2)", code(r.error ?? "ALLOWED"), "", code(r.error ?? "") === "Error(Contract, #2)");
}

// ---------------------------------------------------------------------------------------------
// The stock desk: price quotes, amounts, listings, other people's USDC, admin powers.
async function deskAttacks() {
  const D = dep.contracts.desk;
  if (!D) return console.log("(no desk in deployments; skipping desk attacks)");
  const stock = (t) => dep.stocks.find((s) => s.ticker === t).contract;
  const [alice, mallory] = [Keypair.random(), Keypair.random()];
  await Promise.all([fund(alice), fund(mallory)]);
  // Alice gets real Circle testnet USDC by swapping friendbot XLM on the testnet exchange.
  const h = new Horizon.Server("https://horizon-testnet.stellar.org");
  const [ucode, uissuer] = dep.usdc.asset.split(":");
  const acct = await h.loadAccount(alice.publicKey());
  const t = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: PASS })
    .addOperation(Operation.changeTrust({ asset: new Asset(ucode, uissuer) }))
    .addOperation(Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: "100", destination: alice.publicKey(), destAsset: new Asset(ucode, uissuer), destMin: "1", path: [] }))
    .setTimeout(60).build();
  t.sign(alice);
  await h.submitTransaction(t);
  const qr = await fetch(`${BASE}/api/quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker: "AAPL" }) }).then((r) => r.json());
  if (!qr.success) throw new Error("quote: " + qr.error);
  const q = qr.data;
  const sig = Buffer.from(q.signature, "hex");
  const P = BigInt(q.price);
  const buy = (buyer, st, usdc, price, until, sg, to) => [addr(buyer), addr(st), i128(usdc), i128(price), u64(until), bytes(sg), addr(to)];
  const A = alice.publicKey(), NG = dep.probe.verifiedNG.account, US = dep.probe.verifiedUS.account;
  const five = 50_000_000n;

  const ctrl = await send(alice, D, "buy_send", buy(A, stock("AAPL"), five, P, q.validUntil, sig, NG));
  results.push({ group: "Stock desk", name: "control: pay 5 USDC for tAAPL at the signed price, sent to a verified Nigerian", expected: "allowed", outcome: ctrl.error ? code(ctrl.error) : `bought ${Number(ctrl.value) / 1e7} tAAPL`, evidence: ctrl.hash ?? "", ok: !ctrl.error, control: true });
  console.log(`CONTROL  Stock desk | buy 5 USDC of tAAPL -> ${ctrl.hash ?? ctrl.error}`);

  const forged = Keypair.random().sign(Buffer.from("x"));
  const cases = [
    ["buy at a price signed by someone other than the issuer ($0.0000001 a share)", buy(A, stock("AAPL"), five, 1n, q.validUntil, forged, NG), "Error(Crypto, InvalidInput)"],
    ["use the issuer's AAPL quote to buy NFLX", buy(A, stock("NFLX"), five, P, q.validUntil, sig, NG), "Error(Crypto, InvalidInput)"],
    ["keep the issuer's signature but lower the price", buy(A, stock("AAPL"), five, P / 10n, q.validUntil, sig, NG), "Error(Crypto, InvalidInput)"],
    ["use a quote after its deadline", buy(A, stock("AAPL"), five, P, now() - 30, sig, NG), "Error(Contract, #2)"],
    ["use a quote that claims to last an hour", buy(A, stock("AAPL"), five, P, now() + 3600, sig, NG), "Error(Contract, #3)"],
    ["buy a token the desk doesn't list (test XLM)", buy(A, XLM, five, P, q.validUntil, sig, NG), "Error(Contract, #1)"],
    ["pay less than 1 USDC", buy(A, stock("AAPL"), 5_000_000n, P, q.validUntil, sig, NG), "Error(Contract, #5)"],
    ["pay more than 1,000 USDC in one purchase", buy(A, stock("AAPL"), 50_000_000_000n, P, q.validUntil, sig, NG), "Error(Contract, #5)"],
    ["buy for a verified wallet resident in the US", buy(A, stock("AAPL"), five, P, q.validUntil, sig, US), "Error(Contract, #387)"],
    ["buy for an address the issuer never verified", buy(A, stock("AAPL"), five, P, q.validUntil, sig, Keypair.random().publicKey()), "Error(Contract, #321)"],
  ];
  for (const [name, args, want] of cases) {
    const r = await simulate(A, D, "buy_send", args);
    record("Stock desk", name, want, code(r.error ?? "ALLOWED"), "", code(r.error ?? "") === want);
  }
  const steal = await send(mallory, D, "buy_send", buy(A, stock("AAPL"), five, P, q.validUntil, sig, NG));
  record("Stock desk", "spend someone else's USDC", "authorization refused", steal.error ? (steal.hash ? "failed on chain (missing the owner's approval)" : code(steal.error)) : "ALLOWED", steal.hash ?? "", !!steal.error);
  const rot = await send(mallory, D, "set_quote_key", [bytes(crypto.randomBytes(32))]);
  record("Stock desk", "replace the issuer's quote key with an attacker's", "authorization refused", rot.error ? (rot.hash ? "failed on chain (missing the issuer's approval)" : code(rot.error)) : "ALLOWED", rot.hash ?? "", !!rot.error);
  const lst = await send(mallory, D, "list_stock", [addr(XLM)]);
  record("Stock desk", "list a token of the attacker's choosing", "authorization refused", lst.error ? (lst.hash ? "failed on chain (missing the issuer's approval)" : code(lst.error)) : "ALLOWED", lst.hash ?? "", !!lst.error);
  for (const fn of ["withdraw", "upgrade", "transfer"]) {
    const r = await simulate(mallory.publicKey(), D, fn, [addr(mallory.publicKey())]);
    record("Stock desk", `call "${fn}" to take the desk's shares or change its code`, "function does not exist", r.error ? (/non-?existent|MissingValue|not found|#\d+\)/i.test(r.error) ? "no such function" : code(r.error)) : "ALLOWED", "", !!r.error);
  }
}

// ---------------------------------------------------------------------------------------------
async function relayPost(body) {
  const r = await fetch(`${BASE}/api/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ok: j.success === true, error: j.error, data: j.data };
}
const invokeFunc = (contract, fn, args) => xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({
  contractAddress: new Contract(contract).address().toScAddress(), functionName: fn, args,
})).toXDR("base64");
function sourceAccountAuth(contract, fn, args) {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
        contractAddress: new Contract(contract).address().toScAddress(), functionName: fn, args,
      })),
      subInvocations: [],
    }),
  }).toXDR("base64");
}

async function relayAttacks() {
  const thief = Keypair.random().publicKey();
  const fakeWallet = StrKey.encodeContract(crypto.randomBytes(32));
  const cases = [
    ["move the sponsor's XLM to an attacker", { func: invokeFunc(XLM, "transfer", [addr(dep.sponsor), addr(thief), i128(10_000_000_000n)]), auth: [] }],
    ["gift from the sponsor's own account (source-account approval)", {
      func: invokeFunc(V, "create", [addr(dep.sponsor), addr(dep.contracts.token), i128(1n), bytes(crypto.randomBytes(32)), u64(now() + 7200), str("")]),
      auth: [sourceAccountAuth(V, "create", [addr(dep.sponsor)])] }],
    ["gift of the sponsor's XLM through the vault", { func: invokeFunc(V, "create", [addr(fakeWallet), addr(XLM), i128(1n), bytes(crypto.randomBytes(32)), u64(now() + 7200), str("")]), auth: [] }],
    ["claim into an ordinary account (relay serves passkey wallets only)", { func: invokeFunc(V, "claim", [u32(0), addr(thief), bytes(crypto.randomBytes(64))]), auth: [] }],
    ["any approval that borrows the sponsor's signature", { func: invokeFunc(V, "refund", [u32(0)]), auth: [sourceAccountAuth(V, "refund", [u32(0)])] }],
    ["deploy arbitrary contract code", { func: xdr.HostFunction.hostFunctionTypeUploadContractWasm(Buffer.from("0061736d01000000", "hex")).toXDR("base64"), auth: [] }],
    ["call the stock contract directly", { func: invokeFunc(dep.contracts.token, "transfer", [addr(dep.issuer), addr(thief), i128(1n)]), auth: [] }],
    ["hand the sponsor a ready-signed transaction", { xdr: "AAAA" }],
    ["buy at the desk from an ordinary account (relay serves passkey wallets only)", { func: invokeFunc(dep.contracts.desk, "buy_send", [addr(thief), addr(dep.contracts.token), i128(10_000_000n), i128(1n), u64(now() + 60), bytes(crypto.randomBytes(64)), addr(thief)]), auth: [] }],
    ["have the sponsor pay for the desk's admin call", { func: invokeFunc(dep.contracts.desk, "set_quote_key", [bytes(crypto.randomBytes(32))]), auth: [] }],
    ["move the sponsor's USDC to an attacker", { func: invokeFunc(dep.usdc.contract, "transfer", [addr(dep.sponsor), addr(thief), i128(1_000_000_000n)]), auth: [] }],
  ];
  for (const [name, body] of cases) {
    const r = await relayPost(body);
    record("Sponsor relay", name, "refused (HTTP 4xx), nothing submitted", r.ok ? "SUBMITTED" : `HTTP ${r.status}: ${r.error}`, "", !r.ok && r.status >= 400 && r.status < 500);
  }
  // API abuse
  const ap = async (path, body) => {
    const r = await fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: j.success === true, error: j.error };
  };
  let r = await ap("/api/approve", { account: thief, country: 566 });
  record("Issuer API", "verify an ordinary account (not a passkey wallet)", "refused", r.ok ? "VERIFIED" : `HTTP ${r.status}: ${r.error}`, "", !r.ok);
  r = await ap("/api/approve", { account: V, country: 566 });
  record("Issuer API", "verify an arbitrary contract", "refused", r.ok ? "VERIFIED" : `HTTP ${r.status}: ${r.error}`, "", !r.ok);
  r = await ap("/api/approve", { account: V, country: 999 });
  record("Issuer API", "declare a country that is not on the list", "refused", r.ok ? "VERIFIED" : `HTTP ${r.status}: ${r.error}`, "", !r.ok);
  r = await ap("/api/faucet", { account: thief });
  record("Issuer API", "take test USDC into an ordinary account", "refused", r.ok ? "SENT" : `HTTP ${r.status}: ${r.error}`, "", !r.ok);
  r = await ap("/api/quote", { ticker: "FAKE" });
  record("Issuer API", "get a signed quote for a stock that isn't listed", "refused", r.ok ? "SIGNED" : `HTTP ${r.status}: ${r.error}`, "", !r.ok);
}

// ---------------------------------------------------------------------------------------------
const started = new Date().toISOString();
console.log(`Ownlet attack suite, vault ${V}, site ${BASE}\n`);
await stockRules();
await vaultAttacks();
await deskAttacks().catch((e) => { console.log(`!! desk attacks could not run: ${e.message}`); results.push({ group: "Stock desk", name: "desk attack setup", expected: "runs", outcome: e.message, evidence: "", ok: false }); });
await relayAttacks().catch((e) => console.log(`(relay/API attacks skipped: ${e.message}; set BASE to a running site)`));
const attacks = results.filter((r) => !r.control);
const refused = attacks.filter((r) => r.ok).length;
console.log(`\n${refused} of ${attacks.length} attacks refused; ${results.filter((r) => r.control).length} control actions allowed as expected.`);

const out = { ranAt: started, site: BASE, vault: V, refused, total: attacks.length, results };
fs.mkdirSync(new URL("docs/", ROOT), { recursive: true });
fs.writeFileSync(new URL("docs/attacks.json", ROOT), JSON.stringify(out, null, 2) + "\n");
const tx = (h) => (/^[0-9a-f]{64}$/.test(h) ? ` [tx](https://stellar.expert/explorer/testnet/tx/${h})` : "");
const rows = results.map((r) => `| ${r.group} | ${r.name} | ${r.control ? "allowed (control)" : r.ok ? "refused" : "**NOT refused**"} | ${String(r.outcome).replace(/\|/g, "/").slice(0, 140)}${tx(r.evidence)} |`).join("\n");
const md = `<!-- generated by scripts/attacks.mjs on ${started} -->\n${refused} of ${attacks.length} attacks refused (site: ${BASE}).\n\n| Target | Attack | Result | What the system said |\n|---|---|---|---|\n${rows}\n`;
const mdPath = new URL("docs/attacks.md", ROOT);
const head = "# Attacks on Ownlet\n\nEvery row was run against the live testnet contracts by `npm run attacks`. No secrets are needed to rerun it.\n\n";
fs.writeFileSync(mdPath, head + md);
process.exit(refused === attacks.length ? 0 : 1);
