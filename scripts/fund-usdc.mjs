// Tops up the sponsor's pool of Circle testnet USDC, which the app's faucet hands to senders.
// Each round makes a throwaway account with friendbot's free testnet XLM and swaps it into USDC
// on Stellar's testnet exchange, paid straight to the sponsor. Testnet only: nothing has value.
//   node scripts/fund-usdc.mjs [rounds=2]
import { readFileSync } from "node:fs";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const env = Object.fromEntries(readFileSync(new URL("../.secrets/testnet.env", import.meta.url), "utf8")
  .split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const dep = JSON.parse(readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"));
const [code, issuer] = dep.usdc.asset.split(":");
const USDC = new Asset(code, issuer);
const PASS = dep.networkPassphrase;
const h = new Horizon.Server("https://horizon-testnet.stellar.org");
const sponsor = Keypair.fromSecret(env.SPONSOR_SECRET);
const rounds = Number(process.argv[2] ?? 2);

async function tx(kp, ...ops) {
  const acct = await h.loadAccount(kp.publicKey());
  let b = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: PASS });
  for (const o of ops) b = b.addOperation(o);
  const t = b.setTimeout(60).build();
  t.sign(kp);
  return h.submitTransaction(t);
}
const usdcOf = async (a) => (await h.loadAccount(a)).balances.find((b) => b.asset_code === code && b.asset_issuer === issuer)?.balance;

if ((await usdcOf(sponsor.publicKey())) === undefined) {
  await tx(sponsor, Operation.changeTrust({ asset: USDC }));
  console.log("sponsor: USDC trustline added");
}
console.log("sponsor USDC before:", await usdcOf(sponsor.publicKey()));
for (let i = 0; i < rounds; i++) {
  const helper = Keypair.random();
  const f = await fetch(`https://friendbot.stellar.org/?addr=${helper.publicKey()}`);
  if (!f.ok) { console.log("friendbot refused:", f.status); break; }
  const r = await tx(helper,
    Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: "9990", destination: sponsor.publicKey(), destAsset: USDC, destMin: "1", path: [] }));
  console.log(`round ${i + 1}: swapped 9,990 test XLM -> USDC, tx ${r.hash}`);
}
console.log("sponsor USDC after:", await usdcOf(sponsor.publicKey()));
