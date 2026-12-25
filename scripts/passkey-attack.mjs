#!/usr/bin/env node
// On-chain passkey attack, no secrets needed (needs Google Chrome or Chromium for WebAuthn):
//   CHROME=/path/to/chrome node scripts/passkey-attack.mjs
// Two passkey wallets, A and B, each on its own virtual authenticator. A gift on the live Ownlet
// vault can be claimed by A. B's passkey signs A's claim approval (by relabelling it as B's), and
// the forged approval is submitted ON CHAIN for A. The chain must refuse it. Control: A's own
// passkey signs the same claim and it lands.
import fs from "node:fs";
import http from "node:http";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import {
  rpc as R, Address, Contract, Keypair, Operation, TransactionBuilder, nativeToScVal, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const ROOT = new URL("..", import.meta.url);
const dep = JSON.parse(fs.readFileSync(new URL("deployments/testnet.json", ROOT), "utf8"));
const rpc = new R.Server(dep.rpcUrl);
const PASS = dep.networkPassphrase;
const V = dep.contracts.vault;
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const PORT = 5177;
const out = [];
const say = (s) => { console.log(s); out.push(s); };

const fund = async (kp) => { const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`); if (!r.ok) throw new Error("friendbot " + r.status); };
async function submit(kp, op, { simulate = true, sim } = {}) {
  const acct = await rpc.getAccount(kp.publicKey());
  let tx = new TransactionBuilder(acct, { fee: "2000000", networkPassphrase: PASS }).addOperation(op).setTimeout(90).build();
  tx = simulate ? await rpc.prepareTransaction(tx) : R.assembleTransaction(tx, sim).build();
  tx.sign(kp);
  const r = await rpc.sendTransaction(tx);
  if (r.status === "ERROR") return { error: "rejected: " + r.errorResult?.result?.type };
  const done = await rpc.pollTransaction(r.hash, { attempts: 30, sleepStrategy: () => 1000 });
  return done.status === "SUCCESS" ? { hash: r.hash, ret: done.returnValue ? scValToNative(done.returnValue) : undefined } : { error: "failed on chain", hash: r.hash };
}
const call = (c, fn, args) => new Contract(c).call(fn, ...args);
// Address credentials come as `sorobanCredentialsAddress` or `...AddressV2`; rebuild the same variant.
function withAddress(entry, account) {
  const c = entry.credentials.value;
  const creds = new xdr.SorobanAddressCredentials({ address: new Address(account).toScAddress(), nonce: c.nonce, signatureExpirationLedger: c.signatureExpirationLedger, signature: c.signature });
  return new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials[entry.credentials.type](creds), rootInvocation: entry.rootInvocation });
}
const countCalls = (inv) => 1 + inv.subInvocations.reduce((n, s) => n + countCalls(s), 0);

// ---- page + local relay -------------------------------------------------------------------
const bundle = await build({ entryPoints: [new URL("scripts/passkey-page/entry.js", ROOT).pathname], bundle: true, format: "esm", platform: "browser", write: false, define: { global: "globalThis" }, logLevel: "silent" });
const js = bundle.outputFiles[0].text;
const sponsor = Keypair.random();
await fund(sponsor);
const server = http.createServer(async (q, s) => {
  if (q.url === "/relay" && q.method === "POST") {
    let b = ""; for await (const c of q) b += c;
    const { func, auth } = JSON.parse(b);
    const r = await submit(sponsor, Operation.invokeHostFunction({ func: xdr.HostFunction.fromXDR(func, "base64"), auth: auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")) })).catch((e) => ({ error: String(e.message) }));
    s.writeHead(r.hash && !r.error ? 200 : 400, { "content-type": "application/json" });
    return s.end(JSON.stringify(r.error ? { success: false, error: r.error } : { success: true, data: { hash: r.hash } }));
  }
  if (q.url === "/config") { s.writeHead(200, { "content-type": "application/json" }); return s.end(JSON.stringify({ rpcUrl: dep.rpcUrl, passphrase: PASS, ...dep.smartAccount })); }
  if (q.url === "/bundle.js") { s.writeHead(200, { "content-type": "text/javascript" }); return s.end(js); }
  s.writeHead(200, { "content-type": "text/html" }); s.end('<!doctype html><meta charset=utf-8><script type=module src="/bundle.js"></script>');
}).listen(PORT);

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
async function walletPage(name) {
  const ctx = await browser.newContext();
  if (process.env.RELAY_RPC_VIA_NODE) {
    await ctx.route(/^https:\/\//, async (route) => {
      const q = route.request();
      try {
        const r = await fetch(q.url(), { method: q.method(), headers: { "content-type": q.headers()["content-type"] || "application/json" }, body: ["GET", "HEAD"].includes(q.method()) ? undefined : q.postDataBuffer() });
        await route.fulfill({ status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json", "access-control-allow-origin": "*" }, body: Buffer.from(await r.arrayBuffer()) });
      } catch { await route.abort(); }
    });
  }
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => document.title === "ready", null, { timeout: 30_000 });
  const id = await page.evaluate((n) => window.ow.create(n), name);
  say(`   passkey wallet ${name}: ${id}`);
  return { page, id };
}
const sign = (w, entry, exp) => w.page.evaluate(([e, x, n]) => window.ow.sign(e, x, Array(n).fill(0)), [entry.toXDR("base64"), exp, countCalls(entry.rootInvocation)]);

let ok = true;
try {
  const A = await walletPage("A");
  const B = await walletPage("B");

  // A gift (1 XLM) that the link holder can claim.
  const giver = Keypair.random(); await fund(giver);
  const link = Keypair.random();
  const made = await submit(giver, call(V, "create", [new Address(giver.publicKey()).toScVal(), new Address(XLM).toScVal(), nativeToScVal(10_000_000n, { type: "i128" }), xdr.ScVal.scvBytes(link.rawPublicKey()), nativeToScVal(BigInt(Math.floor(Date.now() / 1000) + 7200), { type: "u64" }), nativeToScVal("passkey attack test", { type: "string" })]));
  const id = Number(made.ret);
  say(`   gift #${id} (1 XLM) on the live vault: ${made.hash}`);

  // Claim for A: build, simulate, get A's authorization entry.
  const msgSim = await rpc.simulateTransaction(new TransactionBuilder(await rpc.getAccount(sponsor.publicKey()), { fee: "100", networkPassphrase: PASS }).addOperation(call(V, "claim_message", [nativeToScVal(id, { type: "u32" }), new Address(A.id).toScVal()])).setTimeout(30).build());
  const linkSig = link.sign(Buffer.from(scValToNative(msgSim.result.retval)));
  const args = [nativeToScVal(id, { type: "u32" }), new Address(A.id).toScVal(), xdr.ScVal.scvBytes(linkSig)];
  const acct = await rpc.getAccount(sponsor.publicKey());
  const sim = await rpc.simulateTransaction(new TransactionBuilder(acct, { fee: "100", networkPassphrase: PASS }).addOperation(call(V, "claim", args)).setTimeout(60).build());
  if (R.Api.isSimulationError(sim)) throw new Error(sim.error);
  const entryA = sim.result.auth[0];
  const exp = (await rpc.getLatestLedger()).sequence + 100;

  // Forgery: relabel A's entry as B's so B's kit signs it, then put A's address back.
  const relabelled = withAddress(entryA, B.id);
  const signedByB = xdr.SorobanAuthorizationEntry.fromXDR(await sign(B, relabelled, exp), "base64");
  const forged = withAddress(signedByB, A.id);
  // Submit straight to the chain with the footprint from the honest simulation, so the refusal is recorded on chain.
  const forgedOp = Operation.invokeContractFunction({ contract: V, function: "claim", args, auth: [forged] });
  const f = await submit(sponsor, forgedOp, { simulate: false, sim });
  const refused = !!f.error;
  ok &&= refused;
  say(`[${refused ? "REFUSED" : "!! NOT REFUSED"}] B's passkey signs a claim into A's wallet -> ${f.error ?? "claimed"}${f.hash ? `  tx ${f.hash}` : ""}`);

  // Control: A's own passkey.
  const signedByA = xdr.SorobanAuthorizationEntry.fromXDR(await sign(A, entryA, exp), "base64");
  const c = await submit(sponsor, Operation.invokeContractFunction({ contract: V, function: "claim", args, auth: [signedByA] }));
  ok &&= !c.error;
  say(`[${c.error ? "!! CONTROL FAILED" : "CONTROL"}] A's own passkey claims the same gift -> ${c.error ?? "claimed"}${c.hash ? `  tx ${c.hash}` : ""}`);
} catch (e) {
  ok = false;
  say("ERROR " + String(e.stack || e).slice(0, 400));
}
await browser.close();
server.close();
fs.mkdirSync(new URL("docs/", ROOT), { recursive: true });
fs.writeFileSync(new URL("docs/passkey-attack.txt", ROOT), `# generated by scripts/passkey-attack.mjs on ${new Date().toISOString()}\n` + out.join("\n") + "\n");
process.exit(ok ? 0 : 1);
