// One-time setup of a public "probe": a tiny tNVDA gift whose link key is published ON PURPOSE,
// plus two issuer-verified reference accounts (resident in the US and in Nigeria). Anyone can then
// simulate claims against the live contracts, with no keys, and watch the stock's rules answer.
// Run: node --conditions=react-server --import tsx scripts/make-probe.mts  (needs .env.local)
import fs from "node:fs";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { C, NETWORK } from "../lib/config";
import { addr, bytes, giftIdForKey, i128, str, u64 } from "../lib/chain";
import { approve } from "../lib/server/approve";
import { issuerKey, submit } from "../lib/server/submit";

const issuer = issuerKey();
const link = Keypair.random();
const expires = Math.floor(Date.now() / 1000) + 89 * 86400;
const created = await submit(issuer, Operation.invokeContractFunction({
  contract: C.vault,
  function: "create",
  args: [addr(issuer.publicKey()), addr(C.token), i128(1n), bytes(link.rawPublicKey()), u64(expires),
    str("Probe gift: its link key is public on purpose, so anyone can test the stock's rules.")],
}));
const id = await giftIdForKey(link.rawPublicKey());
console.log("probe gift", id, created.hash);

const us = Keypair.random(), ng = Keypair.random();
for (const kp of [us, ng]) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error("friendbot " + r.status);
}
const a1 = await approve(us.publicKey(), 840);
const a2 = await approve(ng.publicKey(), 566);
console.log("verified US", us.publicKey(), a1.txs);
console.log("verified NG", ng.publicKey(), a2.txs);

const depPath = new URL("../../deployments/testnet.json", import.meta.url);
const dep = JSON.parse(fs.readFileSync(depPath, "utf8"));
dep.probe = {
  note: "Public on purpose. Lets anyone simulate claims against the live contracts without keys.",
  giftId: id,
  linkSecretHex: Buffer.from(link.rawSecretKey()).toString("hex"),
  createdTx: created.hash,
  expiresAt: expires,
  verifiedUS: { account: us.publicKey(), country: 840, txs: a1.txs },
  verifiedNG: { account: ng.publicKey(), country: 566, txs: a2.txs },
};
fs.writeFileSync(depPath, JSON.stringify(dep, null, 2) + "\n");
console.log("written to deployments/testnet.json", NETWORK.rpcUrl);
