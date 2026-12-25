// Test page for scripts/passkey-attack.mjs: a bare Smart Account Kit wallet whose fees go to a
// local relay (a throwaway friendbot-funded sponsor). Exposes the kit to the test runner.
import { SmartAccountKit, MemoryStorage } from "smart-account-kit";
const cfg = await (await fetch("/config")).json();
const kit = new SmartAccountKit({
  rpcUrl: cfg.rpcUrl,
  networkPassphrase: cfg.passphrase,
  accountWasmHash: cfg.accountWasmHash,
  webauthnVerifierAddress: cfg.webauthnVerifier,
  relayerUrl: `${location.origin}/relay`,
  rpName: "Ownlet attack test",
  storage: new MemoryStorage(),
});
window.ow = {
  create: async (name) => (await kit.createWallet("Ownlet", name, { autoSubmit: true })).contractId,
  sign: (entry, expiration, rules) => kit.signAuthEntry(entry, { expiration, contextRuleIds: rules }),
};
document.title = "ready";
