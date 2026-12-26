#!/usr/bin/env node
// Returns every expired, unclaimed gift and group gift to its sender. Needs no secrets: refund is
// open to anyone on chain and always pays the sender, so this uses a fresh testnet account funded
// by friendbot. Runs hourly on GitHub Actions (.github/workflows/refunds.yml); run it by hand with
//   node scripts/refund-expired.mjs
import fs from "node:fs";
import { Account, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc as R, scValToNative } from "@stellar/stellar-sdk";

const dep = JSON.parse(fs.readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"));
const rpc = new R.Server(dep.rpcUrl);
const PASS = dep.networkPassphrase;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const patient = async (f) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i > 5 || !/queue|busy|timeout|503|429/i.test(String(e))) throw e; await sleep(2000 * (i + 1)); } } };
const u32 = (n) => nativeToScVal(n, { type: "u32" });

async function view(contract, fn, ...args) {
  const tx = new TransactionBuilder(new Account(dep.sponsor, "0"), { fee: "100", networkPassphrase: PASS }).addOperation(new Contract(contract).call(fn, ...args)).setTimeout(30).build();
  const sim = await patient(() => rpc.simulateTransaction(tx));
  if (R.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}

let me;
async function caller() {
  if (me) return me;
  me = Keypair.random();
  const r = await fetch(`https://friendbot.stellar.org/?addr=${me.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
  return me;
}
async function refund(contract, id) {
  const kp = await caller();
  const acc = await patient(() => rpc.getAccount(kp.publicKey()));
  const tx = new TransactionBuilder(acc, { fee: "1000000", networkPassphrase: PASS }).addOperation(new Contract(contract).call("refund", u32(id))).setTimeout(60).build();
  const prepared = await patient(() => rpc.prepareTransaction(tx));
  prepared.sign(kp);
  const sent = await patient(() => rpc.sendTransaction(prepared));
  if (sent.status === "ERROR") throw new Error(`refused ${sent.errorResult?.result().switch().name}`);
  const done = await rpc.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (done.status !== "SUCCESS") throw new Error(`failed ${sent.hash}`);
  return sent.hash;
}

const now = Math.floor(Date.now() / 1000);
const out = { at: new Date().toISOString(), refunded: [], errors: [] };
for (const [label, contract] of [["gift", dep.contracts.vault], ["group gift", dep.contracts.drops]]) {
  if (!contract) continue;
  const n = Number(await view(contract, "count"));
  let open = 0;
  for (let id = 0; id < n; id++) {
    const g = await view(contract, "get", u32(id)).catch(() => null);
    const status = g && (Array.isArray(g.status) ? g.status[0] : g.status);
    if (status !== "Open") continue;
    open++;
    if (Number(g.expires_at) > now) continue;
    try {
      const hash = await refund(contract, id);
      out.refunded.push({ kind: label, id, hash });
      console.log(`Returned ${label} #${id} to ${g.sender}: ${hash}`);
    } catch (e) {
      out.errors.push({ kind: label, id, error: String(e.message ?? e).slice(0, 200) });
      console.log(`Could not return ${label} #${id}: ${e.message}`);
    }
  }
  console.log(`${label}s: ${n} scanned, ${open} open`);
}
console.log(`Returned ${out.refunded.length}, errors ${out.errors.length}`);
if (out.errors.length) process.exitCode = 1;
