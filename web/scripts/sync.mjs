// Copies the public contract IDs and a summary of the evidence in ../docs into the app, so the
// site shows the same numbers the README and `npm run verify` do. Works on Vercel too.
import fs from "node:fs";
const root = new URL("../../", import.meta.url);
const lib = new URL("../lib/", import.meta.url);
const read = (p) => { try { return JSON.parse(fs.readFileSync(new URL(p, root), "utf8")); } catch { return null; } };

const dep = new URL("deployments/testnet.json", root);
if (fs.existsSync(dep)) fs.copyFileSync(dep, new URL("deployment.json", lib));

const e2e = read("docs/e2e.json");
const attacks = read("docs/attacks.json");
const verify = read("docs/verify.json");
let passkey = "";
try { passkey = fs.readFileSync(new URL("docs/passkey-attack.txt", root), "utf8"); } catch {}
if (e2e && attacks) {
  const cost = (k) => e2e.sponsorCost?.[k]?.avgXLM ?? null;
  const t = e2e.timingsSeconds ?? {};
  const pick = (re) => Object.entries(t).filter(([k]) => re.test(k)).map(([, v]) => v);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const forgedRefused = /REFUSED\] B's passkey/.test(passkey);
  const summary = {
    e2eRanAt: e2e.ranAt,
    e2ePassed: e2e.passed,
    e2eTotal: e2e.passed + e2e.failed,
    openToOwnSeconds: t[Object.keys(t).find((k) => k.startsWith("recipient: open link"))] ?? null,
    walletSeconds: avg(pick(/create (passkey )?wallet/)),
    verifySeconds: avg(pick(/verification/)),
    giftSeconds: t["sender: pay USDC and create gift link"] ?? t["sender: create gift link"] ?? null,
    costWalletXLM: cost("add-usdc") ?? cost("create-wallet"),
    costGiftXLM: cost("desk.buy_gift") ?? cost("vault.create"),
    costClaimXLM: cost("vault.claim"),
    attacksRefused: attacks.refused + (forgedRefused ? 1 : 0),
    attacksTotal: attacks.total + (passkey ? 1 : 0),
    attacksRanAt: attacks.ranAt,
    attackSamples: attacks.results.filter((r) => !r.control && r.ok).map((r) => ({ group: r.group, name: r.name, outcome: String(r.outcome).slice(0, 90) })),
    verifyPassed: verify?.passed ?? null,
    verifyFailed: verify?.failed ?? null,
  };
  fs.writeFileSync(new URL("evidence.json", lib), JSON.stringify(summary, null, 2) + "\n");
}
