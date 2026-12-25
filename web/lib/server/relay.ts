import "server-only";
import { Address, StrKey, Transaction, xdr } from "@stellar/stellar-sdk";
import { C, SMART_ACCOUNT } from "../config";

/**
 * What the sponsor relay will pay for, and nothing else:
 *  - deploying a passkey wallet from the OpenZeppelin smart-account code Ownlet accepts
 *  - calls to the Ownlet vault (create, claim, cancel, refund); `create` only for the Ownlet stock
 * Every authorization must come from the caller's own wallet. An entry that would be signed by the
 * sponsor's account (source-account credentials) is refused, so nobody can spend the sponsor's
 * funds or act as the sponsor.
 */
const VAULT_FNS = new Set(["create", "claim", "cancel", "refund"]);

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
      if (target !== C.vault || !VAULT_FNS.has(fn)) throw new Refused("The relay only pays for Ownlet gift actions.");
      if (fn === "create") {
        const token = Address.fromScVal(inv.args[1]).toString();
        if (token !== C.token) throw new Refused("Gifts through the relay are limited to the Ownlet test stock.");
        const sender = Address.fromScVal(inv.args[0]).toString();
        if (!StrKey.isValidContract(sender)) throw new Refused("Only passkey wallets can send through the relay.");
      }
      if (fn === "claim") {
        const recipient = Address.fromScVal(inv.args[1]).toString();
        if (!StrKey.isValidContract(recipient)) throw new Refused("Only passkey wallets can claim through the relay.");
      }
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
