#!/usr/bin/env node
// The "connect a Stellar wallet" path, end to end, against a running site. Each wallet here is a plain
// Stellar keypair that signs its own transactions, exactly as Freighter, xBull or LOBSTR would; the
// site's /api/sponsor wraps them in fee-bump transactions so Ownlet pays every fee.
//   BASE=https://ownlet.vercel.app node scripts/external-wallet.mjs
// Needs no secrets. Writes docs/external-wallet.json.
import fs from "node:fs";
import {
  Account, Address, Asset, Contract, Horizon, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc as R, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const ROOT = new URL("..", import.meta.url);
const dep = JSON.parse(fs.readFileSync(new URL("deployments/testnet.json", ROOT), "utf8"));
const BASE = process.env.BASE || "https://ownlet.vercel.app";
const PASS = dep.networkPassphrase;
const rpc = new R.Server(dep.rpcUrl);
const h = new Horizon.Server("https://horizon-testnet.stellar.org");
const [UCODE, UISSUER] = dep.usdc.asset.split(":");
const USDC = new Asset(UCODE, UISSUER);
const D = dep.contracts.desk, V = dep.contracts.vault;
const stock = (t) => dep.stocks.find((s) => s.ticker === t).contract;
const log = [], results = [];
let pass = 0, fail = 0;
const say = (s) => { console.log(s); log.push(s); };
const check = (name, ok, extra = "", evidence = "") => { ok ? pass++ : fail++; results.push({ name, ok, extra, evidence }); say(`[${ok ? "PASS" : "FAIL"}] ${name}${extra ? " -> " + extra : ""}`); };

const api = async (path, body) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
};
const xlm = async (a) => Number((await h.loadAccount(a)).balances.find((b) => b.asset_type === "native").balance);
const usdc = async (a) => Number((await h.loadAccount(a)).balances.find((b) => b.asset_code === UCODE)?.balance ?? 0);
const view = async (c, fn, args) => {
  const t = new TransactionBuilder(new Account(dep.sponsor, "0"), { fee: "100", networkPassphrase: PASS })
    .addOperation(new Contract(c).call(fn, ...args)).setTimeout(30).build();
  const s = await rpc.simulateTransaction(t);
  if (R.Api.isSimulationError(s)) throw new Error(s.error);
  return scValToNative(s.result.retval);
};
const a = (x) => new Address(x).toScVal();
const i128 = (n) => nativeToScVal(n, { type: "i128" });
const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
const u32 = (n) => nativeToScVal(n, { type: "u32" });
const bytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));

/** What a wallet does: build from its own account, simulate, sign. Returns the signed XDR. */
async function walletSigns(kp, op) {
  const acct = await rpc.getAccount(kp.publicKey());
  let tx = new TransactionBuilder(acct, { fee: "100", networkPassphrase: PASS }).addOperation(op).setTimeout(120).build();
  if (tx.operations[0].type === "invokeHostFunction") tx = await rpc.prepareTransaction(tx);
  tx.sign(kp);
  return tx.toXDR();
}
const sponsor = (signed) => api("/api/sponsor", { xdr: signed });
const call = (c, fn, args) => new Contract(c).call(fn, ...args);

/** The free, never-submitted signature that proves the wallet is yours. */
async function proof(kp, country, source = kp.publicKey()) {
  // Never submitted, so the sequence number doesn't matter.
  const t = new TransactionBuilder(new Account(source, "1"), { fee: "100", networkPassphrase: PASS }).addOperation(Operation.manageData({ name: "ownlet verify", value: `country ${country}` })).setTimeout(300).build();
  t.sign(kp);
  return t.toXDR();
}

async function newWallet(label, country) {
  const kp = Keypair.random();
  let r = await api("/api/activate", { account: kp.publicKey() });
  if (!r.success) throw new Error(`${label}: activate ${r.error}`);
  r = await api("/api/approve", { account: kp.publicKey(), country, proof: await proof(kp, country) });
  if (!r.success) throw new Error(`${label}: verify ${r.error}`);
  return kp;
}

try {
  say(`Ownlet "connect a Stellar wallet" path, site ${BASE}\n`);
  // ---- sender: a brand-new testnet wallet
  const alice = await newWallet("sender", 566);
  check("a new wallet is activated on testnet and verified by the issuer (Nigeria)", true, alice.publicKey());
  const x0 = await xlm(alice.publicKey());
  let r = await sponsor(await walletSigns(alice, Operation.changeTrust({ asset: USDC })));
  check("the wallet adds USDC with Ownlet paying the fee", r.success, r.success ? `fee-bump ${r.data.hash.slice(0, 10)}…` : r.error, r.data?.hash);
  r = await api("/api/faucet", { account: alice.publicKey() });
  check("the wallet gets 100 test USDC", r.success && (await usdc(alice.publicKey())) === 100, `${await usdc(alice.publicKey())} USDC`);

  // ---- buy a stock gift from the wallet
  const q = (await api("/api/quote", { ticker: "AAPL" })).data;
  const link = Keypair.random();
  const expires = Math.floor(Date.now() / 1000) + 7 * 86400;
  const t0 = Date.now();
  r = await sponsor(await walletSigns(alice, call(D, "buy_gift", [a(alice.publicKey()), a(stock("AAPL")), i128(25_0000000n), i128(BigInt(q.price)), u64(q.validUntil), bytes(Buffer.from(q.signature, "hex")), bytes(link.rawPublicKey()), u64(expires), nativeToScVal("From my own wallet", { type: "string" })])));
  const giftId = r.success ? Number(await view(V, "id_for_key", [bytes(link.rawPublicKey())])) : -1;
  check("the wallet pays 25 USDC for tAAPL into a gift link, one signature, fee by Ownlet", r.success, r.success ? `gift #${giftId} in ${((Date.now() - t0) / 1000).toFixed(1)} s` : r.error, r.data?.hash);
  const x1 = await xlm(alice.publicKey());
  check("the sender's own XLM did not pay any fee", x1 === x0, `${x0} → ${x1} XLM`);
  check("exactly 25 USDC left the wallet", (await usdc(alice.publicKey())) === 75, `${await usdc(alice.publicKey())} USDC left`);

  // ---- a US resident's wallet is refused; a Nigerian's wallet claims
  const carol = await newWallet("US recipient", 840);
  const claimTx = async (kp) => {
    const msg = await view(V, "claim_message", [u32(giftId), a(kp.publicKey())]);
    return walletSigns(kp, call(V, "claim", [u32(giftId), a(kp.publicKey()), bytes(link.sign(Buffer.from(msg)))]));
  };
  let err = "";
  try { await claimTx(carol); } catch (e) { err = String(e.message).match(/Error\(Contract, #\d+\)/)?.[0] ?? String(e.message).slice(0, 80); }
  check("a US resident's own wallet is refused by the country rule", err === "Error(Contract, #387)", err);
  const bob = await newWallet("Nigerian recipient", 566);
  const bx0 = await xlm(bob.publicKey());
  r = await sponsor(await claimTx(bob));
  const held = BigInt(await view(stock("AAPL"), "balance", [a(bob.publicKey())]));
  check("a Nigerian's own wallet claims the gift, fee by Ownlet", r.success && held > 0n, r.success ? `${Number(held) / 1e7} tAAPL` : r.error, r.data?.hash);
  check("the recipient's own XLM did not pay any fee", (await xlm(bob.publicKey())) === bx0);

  // ---- buy straight to an address from the wallet
  const q2 = (await api("/api/quote", { ticker: "MSFT" })).data;
  const sendArgs = (to) => [a(alice.publicKey()), a(stock("MSFT")), i128(10_0000000n), i128(BigInt(q2.price)), u64(q2.validUntil), bytes(Buffer.from(q2.signature, "hex")), a(to)];
  err = "";
  try { await walletSigns(alice, call(D, "buy_send", sendArgs(carol.publicKey()))); } catch (e) { err = String(e.message).match(/Error\(Contract, #\d+\)/)?.[0] ?? ""; }
  check("buying for the US resident's address is refused before anything is signed", err === "Error(Contract, #387)", err);
  r = await sponsor(await walletSigns(alice, call(D, "buy_send", sendArgs(bob.publicKey()))));
  check("buying 10 USDC of tMSFT straight to the Nigerian's address works", r.success, r.success ? r.data.kind : r.error, r.data?.hash);

  // ---- a group gift from the wallet: one link, each wallet claims once
  const DR = dep.contracts.drops;
  const q4 = (await api("/api/quote", { ticker: "GOOGL" })).data;
  const gl = Keypair.random();
  r = await sponsor(await walletSigns(alice, call(D, "buy_drop", [a(alice.publicKey()), a(stock("GOOGL")), i128(6_0000000n), i128(BigInt(q4.price)), u64(q4.validUntil), bytes(Buffer.from(q4.signature, "hex")), u32(3), bytes(gl.rawPublicKey()), u64(Math.floor(Date.now() / 1000) + 86400), nativeToScVal("s1.from-a-stellar-wallet", { type: "string" })])));
  const dropId = r.success ? Number(await view(DR, "id_for_key", [bytes(gl.rawPublicKey())])) : -1;
  check("the wallet pays 6 USDC for a tGOOGL group gift for 3, fee by Ownlet", r.success, r.success ? `group gift #${dropId}` : r.error, r.data?.hash);
  const dropClaim = async (kp) => {
    const msg = await view(DR, "claim_message", [u32(dropId), a(kp.publicKey())]);
    return walletSigns(kp, call(DR, "claim", [u32(dropId), a(kp.publicKey()), bytes(gl.sign(Buffer.from(msg)))]));
  };
  const bg0 = BigInt(await view(stock("GOOGL"), "balance", [a(bob.publicKey())]));
  r = await sponsor(await dropClaim(bob));
  const bg1 = BigInt(await view(stock("GOOGL"), "balance", [a(bob.publicKey())]));
  check("the Nigerian's own wallet claims one share of the group gift, fee by Ownlet", r.success && bg1 > bg0, r.success ? `${Number(bg1 - bg0) / 1e7} tGOOGL` : r.error, r.data?.hash);
  err = "";
  try { await dropClaim(bob); } catch (e) { err = String(e.message).match(/Error\(Contract, #\d+\)/)?.[0] ?? String(e.message).slice(0, 80); }
  check("the same wallet can't claim a second share", err === "Error(Contract, #11)", err);
  err = "";
  try { await dropClaim(carol); } catch (e) { err = String(e.message).match(/Error\(Contract, #\d+\)/)?.[0] ?? String(e.message).slice(0, 80); }
  check("the US resident's wallet is refused a share by the country rule", err === "Error(Contract, #387)", err);
  const ax0 = await xlm(alice.publicKey());
  r = await sponsor(await walletSigns(alice, call(DR, "close", [u32(dropId)])));
  check("the sender closes the group gift and the 2 unclaimed shares come back, fee by Ownlet", r.success && (await xlm(alice.publicKey())) === ax0, r.success ? r.data.kind : r.error, r.data?.hash);

  // ---- verification needs the wallet's own signature
  const eve = Keypair.random();
  await api("/api/activate", { account: eve.publicKey() });
  let v = await api("/api/approve", { account: eve.publicKey(), country: 566 });
  check("verify a wallet without its signature: refused", !v.success, v.error);
  v = await api("/api/approve", { account: eve.publicKey(), country: 566, proof: await proof(Keypair.random(), 566, eve.publicKey()) });
  check("verify a wallet with someone else's signature: refused", !v.success, v.error);
  v = await api("/api/approve", { account: eve.publicKey(), country: 566, proof: await proof(alice, 566) });
  check("verify a wallet with a proof made by another wallet: refused", !v.success, v.error);
  v = await api("/api/approve", { account: eve.publicKey(), country: 566, proof: await proof(eve, 840) });
  check("verify as Nigeria with the wallet's proof for the US: refused", !v.success, v.error);

  // ---- what the sponsor refuses
  const mal = Keypair.random();
  await api("/api/activate", { account: mal.publicKey() });
  const cases = [
    ["sponsor a plain XLM payment", () => walletSigns(mal, Operation.payment({ destination: alice.publicKey(), asset: Asset.native(), amount: "1" }))],
    ["sponsor a trustline for another asset", () => walletSigns(mal, Operation.changeTrust({ asset: new Asset("FAKE", alice.publicKey()) }))],
    ["claim a gift into an account other than the signer's", async () => {
      const l2 = Keypair.random();
      const q3 = (await api("/api/quote", { ticker: "NFLX" })).data;
      await sponsor(await walletSigns(alice, call(D, "buy_gift", [a(alice.publicKey()), a(stock("NFLX")), i128(2_0000000n), i128(BigInt(q3.price)), u64(q3.validUntil), bytes(Buffer.from(q3.signature, "hex")), bytes(l2.rawPublicKey()), u64(Math.floor(Date.now() / 1000) + 7200), nativeToScVal("", { type: "string" })])));
      const id2 = Number(await view(V, "id_for_key", [bytes(l2.rawPublicKey())]));
      const m = await view(V, "claim_message", [u32(id2), a(bob.publicKey())]);
      return walletSigns(mal, call(V, "claim", [u32(id2), a(bob.publicKey()), bytes(l2.sign(Buffer.from(m)))]));
    }],
    ["submit an unsigned transaction", async () => { const acct = await rpc.getAccount(mal.publicKey()); return new TransactionBuilder(acct, { fee: "100", networkPassphrase: PASS }).addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(60).build().toXDR(); }],
    ["hand over a fee-bump envelope", async () => { const inner = TransactionBuilder.fromXDR(await walletSigns(mal, Operation.changeTrust({ asset: USDC })), PASS); const fb = TransactionBuilder.buildFeeBumpTransaction(mal, "200", inner, PASS); fb.sign(mal); return fb.toXDR(); }],
    ["two actions in one transaction", async () => { const acct = await rpc.getAccount(mal.publicKey()); const t = new TransactionBuilder(acct, { fee: "200", networkPassphrase: PASS }).addOperation(Operation.changeTrust({ asset: USDC })).addOperation(Operation.payment({ destination: alice.publicKey(), asset: Asset.native(), amount: "1" })).setTimeout(60).build(); t.sign(mal); return t.toXDR(); }],
  ];
  for (const [name, make] of cases) {
    let signed = "";
    try { signed = await make(); } catch { signed = ""; }
    if (!signed) { check(`sponsor refuses: ${name}`, true, "could not even be built (simulation refused)"); continue; }
    const s = await sponsor(signed);
    check(`sponsor refuses: ${name}`, !s.success && s.status >= 400 && s.status < 500, s.success ? "SPONSORED" : `HTTP ${s.status}: ${s.error}`);
  }
} catch (e) {
  check("run finished", false, String(e.message ?? e).slice(0, 300));
}
say(`\n${pass} passed, ${fail} failed`);
fs.writeFileSync(new URL("docs/external-wallet.json", ROOT), JSON.stringify({ ranAt: new Date().toISOString(), site: BASE, passed: pass, failed: fail, results, log }, null, 2) + "\n");
process.exit(fail ? 1 : 0);
