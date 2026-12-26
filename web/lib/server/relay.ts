import "server-only";
import { Address, StrKey, Transaction, xdr } from "@stellar/stellar-sdk";
import { C, SMART_ACCOUNT, stockOf } from "../config";

/**
 * What the sponsor relay will pay for, and nothing else:
 *  - deploying a passkey wallet from the OpenZeppelin smart-account code Ownlet accepts
 *  - calls to the Ownlet vault (create, claim, cancel, refund); `create` only for a listed stock
 *  - buying at the Ownlet stock desk (buy_gift, buy_send, buy_drop), paid in the buyer's own USDC
 *  - claiming, closing or refunding a group gift in the Ownlet drops contract
 *  - sending a listed stock the wallet already holds to another address
 * Every authorization must come from the caller's own wallet. An entry that would be signed by the
 * sponsor's account (source-account credentials) is refused, so nobody can spend the sponsor's
 * funds or act as the sponsor.
 */
const VAULT_FNS = new Set(["create", "claim", "cancel", "refund"]);
const DESK_FNS = new Set(["buy_gift", "buy_send", "buy_drop"]);
const DROPS_FNS = new Set(["claim", "close", "refund"]);
const passkey = (a: string, what: string) => {
  if (!StrKey.isValidContract(a)) throw new Refused(`Only passkey wallets can ${what} through the relay.`);
};

export class Refused extends Error {}

export function checkHostFunction(func: xdr.HostFunction): string {
  switch (func.type) {
    case "hostFunctionTypeCreateContractV2": {
      const exe = func.createContractV2.executable;
      if (exe.type !== "contractExecutableWasm") throw new Refused("Only wallet code can be deployed.");
      const hash = Buffer.from(exe.wasmHash.toBytes()).toString("hex");
      if (hash !== SMART_ACCOUNT.accountWasmHash) throw new Refused("Only Ownlet passkey wallets can be deployed.");
      return "create-wallet";
    }
    case "hostFunctionTypeInvokeContract": {
      const inv = func.invokeContract;
      const target = Address.fromScAddress(inv.contractAddress).toString();
      const fn = inv.functionName.toString();
      const arg = (i: number) => {
        try { return Address.fromScVal(inv.args[i]).toString(); } catch { throw new Refused("Unexpected arguments."); }
      };
      if (target === C.desk && DESK_FNS.has(fn)) {
        passkey(arg(0), "buy");
        if (!stockOf(arg(1))) throw new Refused("That stock is not on sale.");
        return `desk.${fn}`;
      }
      if (stockOf(target) && fn === "transfer") {
        passkey(arg(0), "send shares");
        return "stock.transfer";
      }
      if (target === C.drops && DROPS_FNS.has(fn)) {
        if (fn === "claim") passkey(arg(1), "claim");
        return `drops.${fn}`;
      }
      if (target !== C.vault || !VAULT_FNS.has(fn)) throw new Refused("The relay only pays for Ownlet gift actions.");
      if (fn === "create") {
        if (!stockOf(arg(1))) throw new Refused("Gifts through the relay are limited to the listed test stocks.");
        passkey(arg(0), "send");
      }
      if (fn === "claim") passkey(arg(1), "claim");
      return `vault.${fn}`;
    }
    default:
      throw new Refused("Unsupported action.");
  }
}

export function checkAuth(auth: xdr.SorobanAuthorizationEntry[]) {
  for (const a of auth) {
    // Source-account credentials would be covered by the sponsor's own transaction signature.
    if (a.credentials.type === "sorobanCredentialsSourceAccount") {
      throw new Refused("Every approval must come from your own wallet.");
    }
  }
}

/** Final check on the prepared transaction, right before the sponsor signs it. */
export function checkPrepared(sponsor: string) {
  return (tx: Transaction) => {
    if (tx.source !== sponsor || tx.operations.length !== 1) throw new Refused("Unexpected transaction shape.");
    const op = tx.operations[0];
    if (op.type !== "invokeHostFunction") throw new Refused("Unexpected operation.");
    checkHostFunction(op.func);
    checkAuth(op.auth ?? []);
  };
}
