#!/usr/bin/env node
// End-to-end test of the Ownlet web app on three "phones", each with its own virtual passkey device:
// a sender (Nigeria), a recipient resident in the US (must be refused on chain) and a recipient in
// Nigeria (claims the same link). Records what each step costs the sponsor and how long it takes.
//   BASE=https://ownlet.vercel.app CHROME=/path/to/chrome node scripts/e2e.mjs
import { chromium } from "playwright-core";
import fs from "node:fs";
import { rpc as R } from "@stellar/stellar-sdk";

const ROOT = new URL("..", import.meta.url);
const dep = JSON.parse(fs.readFileSync(new URL("deployments/testnet.json", ROOT), "utf8"));
const rpc = new R.Server(dep.rpcUrl);
const BASE = process.env.BASE || "https://ownlet.vercel.app";
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const SHOTS = new URL("docs/screenshots/", ROOT).pathname;
const timings = {};
const sponsored = []; // { phone, kind, hash }
fs.mkdirSync(SHOTS, { recursive: true });
const log = [];
const say = (s) => { console.log(s); log.push(s); };
let pass = 0, fail = 0;
const check = (label, ok, extra = "") => { ok ? pass++ : fail++; say(`[${ok ? "PASS" : "FAILTEST"}] ${label}${extra ? " -> " + extra : ""}`); };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

const PHONES = [];
async function phone(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  // Only for sandboxes whose browser cannot reach Stellar RPC directly: relay those calls via Node.
  if (process.env.RELAY_RPC_VIA_NODE) await ctx.route(/^https:\/\//, async (route) => {
    const q = route.request();
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    try {
      const r = await fetch(q.url(), { method: q.method(), headers: { "content-type": q.headers()["content-type"] || "application/json" }, body: ["GET", "HEAD"].includes(q.method()) ? undefined : q.postDataBuffer() });
      await route.fulfill({ status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json", "access-control-allow-origin": "*" }, body: Buffer.from(await r.arrayBuffer()) });
    } catch { await route.abort(); }
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => say(`   [${name} pageerror] ${e.message.slice(0, 200)}`));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.on("response", async (r) => {
    if (r.request().method() !== "POST") return;
    const u = r.url();
    const j = await r.json().catch(() => null);
    if (!j?.success) return;
    if (u.endsWith("/api/relay")) sponsored.push({ phone: name, payer: "sponsor", kind: j.data.kind, hash: j.data.hash });
    if (u.endsWith("/api/approve")) for (const h of j.data.txs ?? []) sponsored.push({ phone: name, payer: "issuer", kind: "issuer: verify holder (per transaction)", hash: h });
    if (u.endsWith("/api/faucet")) sponsored.push({ phone: name, payer: "issuer", kind: "issuer: send test shares", hash: j.data.hash });
  });
  page.on("console", (m) => { if (m.type() === "error") say(`   [${name} console] ${m.text().slice(0, 300)}`); });
  const p = { ctx, page, name }; PHONES.push(p); return p;
}
const shot = (p, n) => p.page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });

async function makeWalletAndVerify(p, label, countryName) {
  await p.page.getByLabel("Your name, to label the passkey").fill(label);
  const t0 = Date.now();
  await p.page.getByRole("button", { name: "Create with a passkey" }).click();
  await p.page.getByLabel("Country of residence").waitFor({ timeout: 90_000 });
  timings[`${p.name}: create passkey wallet`] = (Date.now() - t0) / 1000;
  say(`   ${p.name}: wallet created in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await p.page.getByLabel("Country of residence").selectOption({ label: countryName });
  const t1 = Date.now();
  await p.page.getByRole("button", { name: "Verify", exact: true }).click();
  await p.page.getByLabel("Country of residence").waitFor({ state: "detached", timeout: 120_000 });
  timings[`${p.name}: issuer verification (3 transactions)`] = (Date.now() - t1) / 1000;
  say(`   ${p.name}: verified as ${countryName} in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
}

try {
  // ---- landing
  const S = await phone("sender");
  await S.page.goto(BASE + "/");
  await S.page.getByText("gifts created").waitFor();
  await S.page.waitForTimeout(2500);
  await shot(S, "01-landing");
  check("landing renders with live vault figures", await S.page.locator("#judges").getByText("Judges start here").isVisible());

  // ---- sender
  await S.page.goto(BASE + "/send");
  await shot(S, "02-send-start");
  await makeWalletAndVerify(S, "Sender", "Nigeria");
  await S.page.getByRole("button", { name: /Get 5 test shares/ }).click();
  await S.page.getByLabel("Shares").waitFor({ timeout: 90_000 });
  check("sender received 5 test shares", await S.page.getByText(/You hold\s*5/).isVisible());
  await S.page.getByLabel("Shares").fill("1.5");
  await S.page.getByLabel("Note (optional)").fill("Happy birthday. Your first share.");
  await shot(S, "03-send-form");
  const tg = Date.now();
  await S.page.getByRole("button", { name: "Create gift link" }).click();
  await S.page.getByText("Your gift is ready").waitFor({ timeout: 90_000 });
  timings["sender: create gift link"] = (Date.now() - tg) / 1000;
  say(`   sender: gift created in ${((Date.now() - tg) / 1000).toFixed(1)} s`);
  const link = await S.page.getByLabel("Gift link").inputValue();
  check("gift link has the key after #", /\/g#[A-Za-z0-9_-]{43}$/.test(link), link.replace(/#.*/, "#…"));
  await shot(S, "04-gift-ready");

  // ---- US recipient: refused by the country rule
  const U = await phone("us-recipient");
  await U.page.goto(link);
  await U.page.getByText("Someone sent you a share").waitFor({ timeout: 60_000 });
  await shot(U, "05-open-link");
  await makeWalletAndVerify(U, "Uma", "United States");
  await U.page.getByRole("button", { name: "Claim the share" }).click();
  await U.page.getByText("Refused on chain.").waitFor({ timeout: 90_000 });
  const refusal = await U.page.getByRole("alert").first().innerText();
  check("US resident refused on chain by the country rule", /cannot be held by residents/.test(refusal), refusal.split("\n")[0]);
  await shot(U, "06-refused-us");

  // ---- Nigerian recipient: claims the same link
  const R = await phone("ng-recipient");
  const tOpen = Date.now();
  await R.page.goto(link);
  await R.page.getByText("Someone sent you a share").waitFor({ timeout: 60_000 });
  await makeWalletAndVerify(R, "Nkem", "Nigeria");
  await R.page.getByRole("button", { name: "Claim the share" }).click();
  await R.page.getByText("The share is yours").waitFor({ timeout: 90_000 });
  const total = ((Date.now() - tOpen) / 1000).toFixed(1);
  timings["recipient: open link to owning the share, new user (wallet + verification + claim)"] = Number(total);
  check("Nigerian resident claims the same link", true, `link opened to share owned: ${total} s (includes verification)`);
  await R.page.waitForTimeout(1000);
  await shot(R, "07-claimed");
  await R.page.goto(BASE + "/wallet");
  await R.page.locator(".giftcard .amount", { hasText: "1.5" }).waitFor({ timeout: 30_000 });
  check("recipient wallet shows 1.5 tNVDA", (await R.page.locator(".giftcard .what").innerText()).includes("tNVDA"));
  await shot(R, "08-recipient-wallet");

  // ---- US recipient tries again: still refused, link now claimed
  await U.page.reload();
  await U.page.getByText("This gift was already claimed").waitFor({ timeout: 30_000 });
  check("link works once: second device sees it claimed", true);

  // ---- sender wallet
  await S.page.goto(BASE + "/wallet");
  await S.page.getByText(/Claimed/).first().waitFor({ timeout: 30_000 });
  check("sender sees the gift as claimed", true);
  await shot(S, "09-sender-wallet");
} catch (e) {
  say("ERROR " + (e.stack || e).toString().slice(0, 300));
  for (const p of PHONES) { const errs = await p.page.locator(".err").allInnerTexts().catch(() => []); if (errs.length) say(`   [${p.name} on-screen error] ${errs.join(" | ")}`); await shot(p, `zz-fail-${p.name}`).catch(() => {}); }
  fail++;
}
say(`${pass} passed, ${fail} failed`);
await browser.close();

// What the sponsor actually paid, read back from the chain.
const costs = [];
for (const s of sponsored) {
  const t = await rpc.getTransaction(s.hash);
  const fee = t.resultXdr ? Number(t.resultXdr.feeCharged) / 1e7 : NaN;
  costs.push({ ...s, feeXLM: fee });
}
const byKind = {};
for (const c of costs) (byKind[c.kind] ??= []).push(c.feeXLM);
const summary = Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, { count: v.length, avgXLM: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(5), maxXLM: +Math.max(...v).toFixed(5) }]));
for (const [k, v] of Object.entries(summary)) say(`   cost, ${k}: ${v.avgXLM} XLM on average over ${v.count}`);
fs.mkdirSync(new URL("docs/", ROOT), { recursive: true });
fs.writeFileSync(new URL("docs/e2e.json", ROOT), JSON.stringify({ ranAt: new Date().toISOString(), site: BASE, passed: pass, failed: fail, timingsSeconds: timings, sponsorCost: summary, sponsoredTransactions: costs, log }, null, 2) + "\n");
process.exit(fail ? 1 : 0);
