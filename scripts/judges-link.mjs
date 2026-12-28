#!/usr/bin/env node
// Makes the public group gift in the README's "Try it in one minute": one link that up to 100 people (the desk sells at least 1 USDC a person)
// can each claim one share from. A fresh testnet wallet pays 100 test USDC for Apple stock through the
// live site's own APIs, exactly as the Send page does, and the note is sealed with the link's key.
//   BASE=https://ownlet.vercel.app node scripts/judges-link.mjs
// Prints the link and writes deployments/judges-link.json. Needs no secrets.
import fs from "node:fs";
import { webcrypto as wc } from "node:crypto";
import { Account, Address, Asset, Contract, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc as R, scValToNative, xdr } from "@stellar/stellar-sdk";

const ROOT = new URL("..", import.meta.url);
const dep = JSON.parse(fs.readFileSync(new URL("deployments/testnet.json", ROOT), "utf8"));
const BASE = process.env.BASE || "https://ownlet.vercel.app";
const PEOPLE = Number(process.env.PEOPLE || 100), DAYS = Number(process.env.DAYS || 89), TICKER = process.env.TICKER || "AAPL";
const NOTE = "For the Stellar Hacks judges, and anyone reading the README: one share each. Thanks for trying Ownlet.";
const PASS = dep.networkPassphrase, rpc = new R.Server(dep.rpcUrl), D = dep.contracts.desk, DR = dep.contracts.drops;
const stock = (t) => dep.stocks.find((s) => s.ticker === t).contract;
const api = async (path, body) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const view = async (c, fn, args) => {
  const t = new TransactionBuilder(new Account(dep.sponsor, "0"), { fee: "100", networkPassphrase: PASS }).addOperation(new Contract(c).call(fn, ...args)).setTimeout(30).build();
  const s = await rpc.simulateTransaction(t);
  if (R.Api.isSimulationError(s)) throw new Error(s.error);
  return scValToNative(s.result.retval);
};
const a = (x) => new Address(x).toScVal(), i128 = (n) => nativeToScVal(n, { type: "i128" }), u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" }), u32 = (n) => nativeToScVal(n, { type: "u32" });
const bytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
async function signs(kp, op) {
  let tx = new TransactionBuilder(await rpc.getAccount(kp.publicKey()), { fee: "100", networkPassphrase: PASS }).addOperation(op).setTimeout(120).build();
  if (tx.operations[0].type === "invokeHostFunction") tx = await rpc.prepareTransaction(tx);
  tx.sign(kp);
  return tx.toXDR();
}
function proof(kp, country) {
  const t = new TransactionBuilder(new Account(kp.publicKey(), "1"), { fee: "100", networkPassphrase: PASS }).addOperation(Operation.manageData({ name: "ownlet verify", value: `country ${country}` })).setTimeout(300).build();
  t.sign(kp);
  return t.toXDR();
}
// Same as web/lib/seal.ts: HKDF-SHA256(link secret, "ownlet", "ownlet-note-v1") -> AES-256-GCM, "s1." + base64url(iv ‖ ct ‖ tag)
async function seal(secret, note) {
  const base = await wc.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  const key = await wc.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: Buffer.from("ownlet"), info: Buffer.from("ownlet-note-v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = wc.getRandomValues(new Uint8Array(12));
  const ct = Buffer.from(await wc.subtle.encrypt({ name: "AES-GCM", iv }, key, Buffer.from(note)));
  return "s1." + Buffer.concat([Buffer.from(iv), ct]).toString("base64url");
}

const sender = Keypair.random();
const ok = (r, what) => { if (!r.success) throw new Error(`${what}: ${r.error}`); return r; };
ok(await api("/api/activate", { account: sender.publicKey() }), "activate");
ok(await api("/api/approve", { account: sender.publicKey(), country: 566, proof: proof(sender, 566) }), "verify");
const [UC, UI] = dep.usdc.asset.split(":");
ok(await api("/api/sponsor", { xdr: await signs(sender, Operation.changeTrust({ asset: new Asset(UC, UI) })) }), "add USDC");
ok(await api("/api/faucet", { account: sender.publicKey() }), "test USDC");
const q = ok(await api("/api/quote", { ticker: TICKER }), "quote").data;
const secret = wc.getRandomValues(new Uint8Array(32));
const linkKey = Keypair.fromRawEd25519Seed(Buffer.from(secret));
const expires = Math.floor(Date.now() / 1000) + DAYS * 86400;
const r = ok(await api("/api/sponsor", { xdr: await signs(sender, new Contract(D).call("buy_drop", a(sender.publicKey()), a(stock(TICKER)), i128(100_0000000n), i128(BigInt(q.price)), u64(q.validUntil), bytes(Buffer.from(q.signature, "hex")), u32(PEOPLE), bytes(linkKey.rawPublicKey()), u64(expires), nativeToScVal(await seal(secret, NOTE), { type: "string" }))) }), "buy_drop");
const id = Number(await view(DR, "id_for_key", [bytes(linkKey.rawPublicKey())]));
const drop = await view(DR, "get", [u32(id)]);
const link = `${BASE}/g#${Buffer.from(secret).toString("base64url")}`;
const out = { link, drop: id, stock: TICKER, people: PEOPLE, perClaimShares: (Number(drop.per_claim) / 1e7).toString(), expiresAt: new Date(expires * 1000).toISOString(), sender: sender.publicKey(), tx: r.data.hash, madeAt: new Date().toISOString() };
fs.writeFileSync(new URL("deployments/judges-link.json", ROOT), JSON.stringify(out, null, 2) + "\n");
console.log(out);
