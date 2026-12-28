#!/usr/bin/env node
// Writes the generated tables in README.md from deployments/ and docs/ (or checks them with --check).
import fs from "node:fs";

const ROOT = new URL("..", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, ROOT), "utf8");
const json = (p) => JSON.parse(read(p));
const dep = json("deployments/testnet.json");
const e2e = json("docs/e2e.json");
const attacks = json("docs/attacks.json");
const passkey = read("docs/passkey-attack.txt");
const X = "https://stellar.expert/explorer/testnet";
const tx = (h) => `[${h.slice(0, 8)}…](${X}/tx/${h})`;
const ct = (c) => `[\`${c.slice(0, 6)}…${c.slice(-4)}\`](${X}/contract/${c})`;
const xlm = (v) => `${v.toFixed(3)} XLM`;

function contracts() {
  const roles = {
    vault: "Ownlet gift vault (this repo). No admin, no upgrade.",
    desk: "Ownlet stock desk v2 (this repo). Sells listed stocks for USDC at an issuer-signed price, into a gift link, a group link or an address; never holds USDC.",
    deskV1: "Ownlet stock desk v1, retired: every stock delisted, so it can't sell anything",
    drops: "Ownlet group gifts (this repo). One link for 2 to 500 people, one claim per wallet. No admin, no upgrade.",
    token: `${dep.token.symbol}, the test stock: OpenZeppelin regulated token (ERC-3643 / SEP-57)`,
    identityRegistry: "Wallet → verified identity + country of residence",
    identityVerifier: "Checks a wallet holds a valid KYC claim from a trusted issuer",
    compliance: "Runs the stock's rule modules on every transfer",
    countryRule: `Blocks residents of ${dep.blockedCountries.join(", ")} (US, Canada, UK, Australia)`,
    claimTopicsAndIssuers: "Which claims are required and who may sign them",
    claimIssuer: "Verifies the issuer's signature on each KYC claim",
  };
  const rows = Object.entries(dep.contracts).filter(([k]) => k !== "token").map(([k, c]) => `| ${roles[k] ?? k} | ${ct(c)} |`).join("\n");
  const stocks = dep.stocks.map((x) => `| \`${x.symbol}\`, test ${x.company} share: OpenZeppelin regulated token (ERC-3643 / SEP-57) | ${ct(x.contract)} |`).join("\n");
  const usdc = `| USDC: Circle's testnet USDC on Stellar (\`${dep.usdc.asset.split(":")[0]}:${dep.usdc.asset.split(":")[1].slice(0, 4)}…${dep.usdc.asset.slice(-4)}\`) | ${ct(dep.usdc.contract)} |`;
  return `| Contract | Address |\n|---|---|\n${rows}\n${usdc}\n${stocks}\n\nDeployed ${dep.deployedAt.slice(0, 10)} from OpenZeppelin \`stellar-contracts\` @ \`${dep.openzeppelinCommit.slice(0, 7)}\`; vault code hash \`${dep.vaultWasmHash.slice(0, 16)}…\`, desk code hash \`${dep.deskWasmHash.slice(0, 16)}…\`, group-gift code hash \`${dep.dropsWasmHash.slice(0, 16)}…\` (CI rebuilds all three and compares).`;
}

function measured() {
  const c = e2e.sponsorCost;
  const t = e2e.timingsSeconds;
  const get = (k) => c[k]?.avgXLM ?? NaN;
  const verify = get("issuer: verify holder (per transaction)") * 3;
  const walletCost = c["add-usdc"] ? get("add-usdc") : get("create-wallet");
  const sponsorPerGift = walletCost + get("vault.claim");
  const sec = (k) => (t[k] ?? NaN).toFixed(1);
  const pick = (re) => Object.entries(t).filter(([k]) => re.test(k)).map(([, v]) => v);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const openToOwn = t[Object.keys(t).find((k) => k.startsWith("recipient: open link"))];
  return [
    "| What | Measured | Paid by |",
    "|---|---|---|",
    `| New user: open the link → owns the share (new wallet, verification, claim) | **${openToOwn.toFixed(0)} s** | |`,
    `| Create a wallet (one click: opened on testnet, able to hold USDC) | ${avg(pick(/create (passkey )?wallet/)).toFixed(1)} s, ${xlm(walletCost)} | Ownlet sponsor |`,
    `| Issuer verification (identity, KYC claim, registry: 3 transactions) | ${avg(pick(/verification/)).toFixed(1)} s, ${xlm(verify)} | Issuer |`,
    `| Pay USDC for a stock and lock it in a gift link (one transaction) | ${sec("sender: pay USDC and create gift link")} s, ${xlm(get("desk.buy_gift"))} | Ownlet sponsor |`,
    `| Pay USDC for a stock sent straight to a verified address | ${sec("sender: pay USDC and send to an address")} s, ${xlm(get("desk.buy_send"))} | Ownlet sponsor |`,
    `| Pay USDC for a stock split into a group link for 3 people (one transaction) | ${sec("sender: pay USDC and create a group link for 3")} s, ${xlm(get("desk.buy_drop"))} | Ownlet sponsor |`,
    `| Claim a gift | ${xlm(get("vault.claim"))} | Ownlet sponsor |`,
    `| Claim one share of a group gift | ${xlm(get("drops.claim"))} | Ownlet sponsor |`,
    `| **Sponsor cost to onboard a recipient and deliver a gift** | **${xlm(sponsorPerGift)}** | Ownlet sponsor |`,
    "",
    `Measured by \`npm run e2e\` on ${e2e.ranAt.slice(0, 10)} against ${e2e.site.replace(/^https?:\/\//, "")}: three browsers, each making its own wallet; ${e2e.passed} of ${e2e.passed + e2e.failed} checks passed. Fees are the amounts actually charged on chain, read back from each transaction ([docs/e2e.json](docs/e2e.json)).`,
  ].join("\n");
}

function attackTable() {
  const rows = attacks.results.filter((r) => !r.control).map((r) => {
    const ev = /^[0-9a-f]{64}$/.test(r.evidence) ? ` ${tx(r.evidence)}` : "";
    return `| ${r.group} | ${r.name} | ${r.ok ? "refused" : "**NOT refused**"}: ${String(r.outcome).replace(/\|/g, "/").replace(/^HTTP (\d+): /, "HTTP $1, ").slice(0, 110)}${ev} |`;
  });
  const forged = passkey.split("\n").find((l) => l.includes("B's passkey"));
  const control = passkey.split("\n").find((l) => l.includes("CONTROL"));
  const fh = forged?.match(/tx ([0-9a-f]{64})/)?.[1];
  const chh = control?.match(/tx ([0-9a-f]{64})/)?.[1];
  rows.push(`| Passkey wallet | another wallet's passkey signs a claim into your wallet (submitted on chain) | ${forged?.includes("REFUSED") ? "refused" : "**NOT refused**"}: failed on chain ${fh ? tx(fh) : ""} |`);
  const total = attacks.total + 1;
  const refused = attacks.refused + (forged?.includes("REFUSED") ? 1 : 0);
  return `**${refused} of ${total} attacks refused.** Controls, run in the same suites, went through: the right link key claims (${tx(attacks.results.find((r) => r.control && /^[0-9a-f]{64}$/.test(r.evidence)).evidence)}), a verified Nigeria resident is allowed, and the wallet's own passkey claims${chh ? ` (${tx(chh)})` : ""}.\n\n| Target | Attack | Result |\n|---|---|---|\n${rows.join("\n")}\n\nRun on ${attacks.ranAt.slice(0, 10)} by \`npm run attacks\` and \`npm run attack:passkey\` ([docs/attacks.md](docs/attacks.md), [docs/passkey-attack.txt](docs/passkey-attack.txt)). Neither needs secrets.`;
}

const blocks = { contracts: contracts(), measured: measured(), attacks: attackTable() };
const path = new URL("README.md", ROOT);
let md = read("README.md");
for (const [name, body] of Object.entries(blocks)) {
  const re = new RegExp(`(<!-- ${name}:start[^>]*-->)[\\s\\S]*?(<!-- ${name}:end -->)`);
  if (!re.test(md)) throw new Error(`README has no ${name} block`);
  md = md.replace(re, (_, a, b) => `${a}\n${body}\n${b}`);
}
if (process.argv.includes("--check")) {
  if (md !== read("README.md")) { console.error("README tables are out of date: run node scripts/readme-blocks.mjs"); process.exit(1); }
  console.log("README tables match docs/ and deployments/");
} else {
  fs.writeFileSync(path, md);
  console.log("README tables written");
}
