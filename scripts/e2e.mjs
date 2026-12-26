#!/usr/bin/env node
// End-to-end test of the Ownlet web app on three "phones", each creating its own wallet in the browser:
// a sender (Nigeria) who pays test USDC for a stock gift, a recipient resident in the US (must be
// refused on chain) and a recipient in Nigeria (opens the same link from the Open a gift page and
// claims it). Then the sender buys a stock straight to the Nigerian's address, and tries the same for
// the US resident (refused, no USDC taken), and makes a group gift that the Nigerian claims once, the
// US resident is refused, and the sender closes. The note is checked sealed on chain and readable with
// the link. Records what each step costs and how long it takes.
//   BASE=https://ownlet.vercel.app CHROME=/path/to/chrome node scripts/e2e.mjs
import { chromium } from "playwright-core";
import fs from "node:fs";
import { Account, Contract, TransactionBuilder, nativeToScVal, rpc as R, scValToNative } from "@stellar/stellar-sdk";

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
async function view(contract, fn, ...args) {
  const tx = new TransactionBuilder(new Account(dep.sponsor, "0"), { fee: "100", networkPassphrase: dep.networkPassphrase }).addOperation(new Contract(contract).call(fn, ...args)).setTimeout(30).build();
  const sim = await rpc.simulateTransaction(tx);
  if (R.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}
const u32 = (n) => nativeToScVal(n, { type: "u32" });
const NOTE = "Happy birthday. Your first share.";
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
    if (u.endsWith("/api/relay") || u.endsWith("/api/sponsor")) sponsored.push({ phone: name, payer: "sponsor", kind: j.data.kind, hash: j.data.hash });
    if (u.endsWith("/api/approve")) for (const h of j.data.txs ?? []) sponsored.push({ phone: name, payer: "issuer", kind: "issuer: verify holder (per transaction)", hash: h });
    if (u.endsWith("/api/faucet")) sponsored.push({ phone: name, payer: "sponsor", kind: "sponsor: send test USDC", hash: j.data.hash });
  });
  page.on("console", (m) => { if (m.type() === "error") say(`   [${name} console] ${m.text().slice(0, 300)}`); });
  const p = { ctx, page, name, signed: [] }; PHONES.push(p);
  // The browser wallet stops at a signing screen for every signature. Read it, record it, tap Sign.
  (async () => {
    for (;;) {
      const sheet = page.getByRole("dialog");
      try {
        await sheet.waitFor({ timeout: 0 });
        const title = (await sheet.locator("h2").innerText().catch(() => "")).trim();
        if (title === "Save your wallet") {
          await sheet.getByRole("button", { name: "Show the secret key" }).click();
          const key = (await sheet.locator(".backupkey").innerText()).trim();
          p.backedUp = /^S[A-Z2-7]{55}$/.test(key);
          say(`   ${name}: save-your-wallet screen showed a ${p.backedUp ? "valid" : "MISSING"} secret key -> saved, Done`);
          await sheet.getByRole("checkbox").check();
          await sheet.getByRole("button", { name: "Done" }).click();
          await sheet.waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
          continue;
        }
        const rows = await sheet.locator("dt").allInnerTexts().catch(() => []);
        p.signed.push(title);
        say(`   ${name}: signing screen "${title}" (${rows.join(", ")}) -> Sign`);
        await page.screenshot({ path: `${SHOTS}/sign-${name}-${p.signed.length}.png` }).catch(() => {});
        await sheet.getByRole("button", { name: "Sign", exact: true }).click();
        await sheet.waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
      } catch { return; }
    }
  })();
  return p;
}
const shot = (p, n) => p.page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });

async function makeWalletAndVerify(p, label, countryName) {
  // "Create a wallet": a Stellar wallet made in the browser, activated on testnet, able to hold USDC.
  const t0 = Date.now();
  await p.page.getByRole("button", { name: "Create a wallet" }).click();
  await p.page.getByLabel("Country of residence").waitFor({ timeout: 120_000 });
  timings[`${p.name}: create wallet (open on testnet + add USDC)`] = (Date.now() - t0) / 1000;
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

  // ---- sender: pays USDC for a stock gift
  await S.page.goto(BASE + "/send");
  await S.page.getByRole("radio", { name: /AAPL/ }).waitFor();
  await shot(S, "02-send-start");
  await makeWalletAndVerify(S, "Sender", "Nigeria");
  await S.page.getByRole("button", { name: /Get 100 test USDC/ }).click();
  await S.page.getByRole("button", { name: /Pay \$25\.00 and make the link/ }).waitFor({ timeout: 90_000 });
  check("sender received 100 test USDC", await S.page.getByText(/holds\s*\$100\.00/).isVisible());
  await S.page.getByRole("radio", { name: /AAPL/ }).click();
  await S.page.getByRole("textbox", { name: "Amount in dollars", exact: true }).fill("25");
  await S.page.getByRole("textbox", { name: "Note for them" }).fill(NOTE);
  await S.page.waitForTimeout(400);
  const est = await S.page.locator(".sendside .amount").innerText();
  await shot(S, "03-send-form");
  const tg = Date.now();
  await S.page.getByRole("button", { name: /Pay \$25\.00 and make the link/ }).click();
  await S.page.getByText("Your gift is ready").waitFor({ timeout: 90_000 });
  timings["sender: pay USDC and create gift link"] = (Date.now() - tg) / 1000;
  say(`   sender: paid and created the gift in ${((Date.now() - tg) / 1000).toFixed(1)} s`);
  const link = await S.page.getByLabel("Gift link").inputValue();
  const bought = await S.page.locator(".giftcard .amount").innerText();
  check("gift link has the key after #", /\/g#[A-Za-z0-9_-]{43}$/.test(link), link.replace(/#.*/, "#…"));
  check("$25 of USDC bought the previewed number of tAAPL shares", bought === est && Number(bought) > 0, `${bought} tAAPL`);
  await shot(S, "04-gift-ready");
  const giftId = Number((await S.page.locator(".eyebrow", { hasText: "Gift #" }).innerText()).replace(/\D/g, ""));
  const onChainNote = String((await view(dep.contracts.vault, "get", u32(giftId))).note);
  check("the note is sealed on chain: ciphertext, not the words", onChainNote.startsWith("s1.") && !onChainNote.includes("birthday"), `gift #${giftId} note on chain: ${onChainNote.slice(0, 24)}…`);

  // ---- US recipient: refused by the country rule
  const U = await phone("us-recipient");
  await U.page.goto(link);
  await U.page.getByText("Someone sent you a share").waitFor({ timeout: 60_000 });
  check("the link opens the sealed note in the recipient's browser", await U.page.getByText(NOTE).isVisible() && await U.page.getByText(/Sealed note, opened with your link/).isVisible());
  await shot(U, "05-open-link");
  await makeWalletAndVerify(U, "Uma", "United States");
  await U.page.getByRole("button", { name: "Claim the share" }).click();
  await U.page.getByText("Refused on chain.").waitFor({ timeout: 90_000 });
  const refusal = await U.page.getByRole("alert").first().innerText();
  check("US resident refused on chain by the country rule", /cannot be held by residents/.test(refusal), refusal.split("\n")[0]);
  await shot(U, "06-refused-us");

  // ---- Nigerian recipient: pastes the link on the Open a gift page and claims it
  const R = await phone("ng-recipient");
  const tOpen = Date.now();
  await R.page.goto(BASE + "/open");
  await R.page.getByRole("textbox", { name: "Your gift link", exact: true }).fill(`Here you go: ${link}`);
  await shot(R, "05b-open-page");
  await R.page.getByRole("button", { name: "Open the gift" }).click();
  await R.page.getByText("Someone sent you a share").waitFor({ timeout: 60_000 });
  check("Open a gift page finds the key in a pasted message", R.page.url().includes("/g#"));
  await makeWalletAndVerify(R, "Nkem", "Nigeria");
  await R.page.getByRole("button", { name: "Claim the share" }).click();
  await R.page.getByText("The share is yours").waitFor({ timeout: 90_000 });
  const total = ((Date.now() - tOpen) / 1000).toFixed(1);
  timings["recipient: open link to owning the share, new user (wallet + verification + claim)"] = Number(total);
  check("Nigerian resident claims the same link", true, `link opened to share owned: ${total} s (includes verification)`);
  await R.page.waitForTimeout(1000);
  await shot(R, "07-claimed");
  await R.page.goto(BASE + "/wallet");
  await R.page.locator(".gifts li", { hasText: "tAAPL" }).waitFor({ timeout: 30_000 });
  check(`recipient wallet shows ${bought} tAAPL`, (await R.page.locator(".gifts li", { hasText: "tAAPL" }).innerText()).includes(bought));
  const rAddr = (await R.page.locator("code.mono").first().innerText()).trim();
  await shot(R, "08-recipient-wallet");

  // ---- US recipient tries again: the link is spent
  await U.page.reload();
  await U.page.getByText("This gift was already claimed").waitFor({ timeout: 30_000 });
  check("link works once: second device sees it claimed", true);
  await U.page.goto(BASE + "/wallet");
  const uAddr = (await U.page.locator("code.mono").first().innerText()).trim();

  // ---- sender buys straight to an address: allowed for Nigeria, refused for the US resident
  await S.page.goto(BASE + "/send");
  await S.page.getByRole("radio", { name: /TSLA/ }).click();
  await S.page.getByRole("textbox", { name: "Amount in dollars", exact: true }).fill("10");
  await S.page.getByRole("tab", { name: "A Stellar address" }).click();
  await S.page.getByRole("textbox", { name: "Stellar address", exact: true }).fill(uAddr);
  await S.page.getByText("Verified by the issuer.").waitFor({ timeout: 30_000 });
  // Read the sender's USDC straight from the chain, before and after the refused purchase.
  const senderAddr = await S.page.evaluate(() => { try { return JSON.parse(localStorage.getItem("ownlet.local") || "{}").secret || ""; } catch { return ""; } });
  const { Keypair } = await import("@stellar/stellar-sdk");
  const sAddr = senderAddr ? Keypair.fromSecret(senderAddr).publicKey() : "";
  const chainUsdc = async () => {
    const r = await fetch(`https://horizon-testnet.stellar.org/accounts/${sAddr}`).then((x) => x.json());
    return r.balances?.find((b) => b.asset_code === "USDC")?.balance;
  };
  const usdcBefore = await chainUsdc();
  await S.page.getByRole("button", { name: /Pay \$10\.00 and send/ }).click();
  await S.page.locator(".err").waitFor({ timeout: 90_000 });
  const usErr = await S.page.locator(".err").innerText();
  await S.page.waitForTimeout(1500);
  const usdcAfter = await chainUsdc();
  check("buying for a US-verified address is refused on chain", /cannot be held by residents/.test(usErr), usErr);
  check("no USDC moved when the rule refused (read from the chain)", !!usdcBefore && usdcBefore === usdcAfter, `${usdcBefore} → ${usdcAfter} USDC`);
  await shot(S, "10-address-refused-us");
  await S.page.getByRole("textbox", { name: "Stellar address", exact: true }).fill(rAddr);
  await S.page.getByText("Verified by the issuer.").waitFor({ timeout: 30_000 });
  const ts = Date.now();
  await S.page.getByRole("button", { name: /Pay \$10\.00 and send/ }).click();
  await S.page.getByText("Sent").first().waitFor({ timeout: 90_000 });
  await S.page.locator(".giftcard .chip.ok", { hasText: "Delivered" }).waitFor({ timeout: 30_000 });
  timings["sender: pay USDC and send to an address"] = (Date.now() - ts) / 1000;
  const sentTsla = await S.page.locator(".giftcard .amount").innerText();
  check("buying straight to a verified Nigerian address delivers the shares", Number(sentTsla) > 0, `${sentTsla} tTSLA`);
  await shot(S, "11-address-sent");
  await R.page.reload();
  await R.page.locator(".gifts li", { hasText: "tTSLA" }).waitFor({ timeout: 30_000 });
  check("recipient wallet shows the tTSLA sent to its address", (await R.page.locator(".gifts li", { hasText: "tTSLA" }).innerText()).includes(sentTsla));

  // ---- group gift: one link for 3 people; one claim per wallet; the country rule on each claim
  await S.page.goto(BASE + "/send");
  await S.page.getByRole("radio", { name: /AMZN/ }).click();
  await S.page.getByRole("textbox", { name: "Amount in dollars", exact: true }).fill("9");
  await S.page.getByRole("tab", { name: "A group link" }).click();
  await S.page.getByRole("textbox", { name: "How many people", exact: true }).fill("3");
  await S.page.getByRole("textbox", { name: "Note for them" }).fill("Thanks for a great year, team.");
  await S.page.waitForTimeout(400);
  await shot(S, "12-group-form");
  const tgd = Date.now();
  await S.page.getByRole("button", { name: /Pay \$9\.00 and make the group link/ }).click();
  await S.page.getByText("Your group gift is ready").waitFor({ timeout: 90_000 });
  timings["sender: pay USDC and create a group link for 3"] = (Date.now() - tgd) / 1000;
  const groupLink = await S.page.getByLabel("Gift link").inputValue();
  const per = await S.page.locator(".giftcard .amount").innerText();
  const dropId = Number((await S.page.locator(".eyebrow", { hasText: "Group gift #" }).innerText()).replace(/\D/g, ""));
  const drop = await view(dep.contracts.drops, "get", u32(dropId));
  check("group gift on chain: 3 equal shares, note sealed", Number(drop.slots) === 3 && (Number(drop.per_claim) / 1e7).toFixed(7).replace(/0+$/, "").replace(/\.$/, "") === per.replace(/,/g, "") && String(drop.note).startsWith("s1."), `group #${dropId}: ${per} tAMZN each`);
  await shot(S, "13-group-ready");
  await R.page.goto(groupLink);
  await R.page.getByText("A share for each of you").waitFor({ timeout: 60_000 });
  await shot(R, "14-group-open");
  await R.page.getByRole("button", { name: "Claim my share" }).click();
  await R.page.getByText("Your share is in your wallet").waitFor({ timeout: 90_000 });
  check("Nigerian claims one share of the group gift", (await view(dep.contracts.drops, "get", u32(dropId))).claimed === 1);
  await shot(R, "15-group-claimed");
  await R.page.reload();
  await R.page.getByText("Your share is in your wallet").waitFor({ timeout: 60_000 });
  check("the same wallet can't claim a second share (button gone after reload)", !(await R.page.getByRole("button", { name: "Claim my share" }).isVisible()));
  await U.page.goto(groupLink);
  await U.page.getByRole("button", { name: "Claim my share" }).click();
  await U.page.getByText("Refused on chain.").waitFor({ timeout: 90_000 });
  const uRef = await U.page.getByRole("alert").first().innerText();
  check("US resident refused on the group claim; the spot stays free", /cannot be held by residents/.test(uRef) && (await view(dep.contracts.drops, "get", u32(dropId))).claimed === 1, uRef.split("\n")[0]);
  await shot(U, "16-group-refused-us");

  check("each new wallet offered its secret key to save right after it was made", S.backedUp && R.backedUp && U.backedUp);
  // ---- every signature went through the signing screen
  check("every signature was shown and approved on the signing screen", S.signed.length >= 5 && R.signed.some((t) => /Claim gift/.test(t)) && R.signed.some((t) => /group gift/.test(t)), `sender: ${S.signed.join(" · ")} | recipient: ${R.signed.join(" · ")}`);

  // ---- disconnect from the header, then open the same wallet again
  await S.page.goto(BASE + "/send");
  await S.page.locator(".walletbtn").click();
  await S.page.getByRole("menuitem", { name: /Disconnect/ }).click();
  const reopen = S.page.getByRole("button", { name: /Open my wallet/ });
  await reopen.waitFor({ timeout: 30_000 });
  await reopen.click();
  await S.page.locator(".walletbtn .mono").waitFor({ timeout: 60_000 });
  const back = await S.page.locator(".walletbtn .mono").innerText();
  check("disconnect keeps the wallet; 'Open my wallet' brings back the same address", sAddr.startsWith(back.split("…")[0]) && sAddr.endsWith(back.split("…")[1] ?? ""), `${back} = ${sAddr.slice(0, 4)}…${sAddr.slice(-4)}`);

  // ---- sender wallet
  await S.page.goto(BASE + "/wallet");
  await S.page.getByText(/Claimed/).first().waitFor({ timeout: 30_000 });
  const claimedLine = await S.page.locator(".gifts li", { hasText: /Claimed .* by [GC]/ }).first().innerText();
  check("sender's gift list shows who claimed it", /by [GC][A-Z2-7]{4}…[A-Z2-7]{5}/.test(claimedLine), claimedLine.split("\n").pop());
  const groupRow = S.page.locator(".gifts li", { hasText: `group #${dropId}` });
  check("sender's list shows the group gift's progress and the sealed note in words", /1 of 3 claimed/.test(await groupRow.innerText()) && /Thanks for a great year/.test(await groupRow.innerText()));
  await shot(S, "09-sender-wallet");
  await groupRow.getByRole("button", { name: "Close" }).click();
  await groupRow.getByText(/closed/).waitFor({ timeout: 90_000 });
  const closed = await view(dep.contracts.drops, "get", u32(dropId));
  const st = Array.isArray(closed.status) ? closed.status[0] : closed.status;
  check("sender closes the group gift; the 2 unclaimed shares come back", st === "Closed", `status ${st}`);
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
