import "server-only";
import { Keypair, Operation, TransactionBuilder, rpc as R, scValToNative, xdr, Transaction } from "@stellar/stellar-sdk";
import { NETWORK } from "../config";
import { rpc, ChainError } from "../chain";
import { whenFree } from "../busy";

/** A server setting with stray spaces or line breaks (common when pasting into a host's form) removed. */
export function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function key(name: string): Keypair {
  const v = env(name);
  if (!v) throw new Error(`${name} is not set`);
  return Keypair.fromSecret(v);
}
export const sponsorKey = () => key("SPONSOR_SECRET");
export const issuerKey = () => key("ISSUER_SECRET");

/** Highest fee (stroops) the sponsor will pay for one transaction. */
export const MAX_FEE = 5_000_000n; // 0.5 XLM

export interface Sent {
  hash: string;
  ledger: number;
  fee: string;
  ret?: unknown;
}

/**
 * Build, simulate, sign and submit one Soroban operation from `signer`'s account.
 * `check` sees the prepared transaction before it is signed and may throw to refuse it.
 * Retries on a stale sequence number (several serverless instances can share one account).
 */
export async function submit(
  signer: Keypair,
  op: xdr.Operation,
  check?: (tx: Transaction) => void,
): Promise<Sent> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const acct = await rpc.getAccount(signer.publicKey());
      const raw = new TransactionBuilder(acct, { fee: "100000", networkPassphrase: NETWORK.passphrase })
        .addOperation(op)
        .setTimeout(60)
        .build();
      let tx: Transaction;
      try {
        tx = (await whenFree(() => rpc.prepareTransaction(raw))) as Transaction;
      } catch (e) {
        throw new ChainError(String((e as Error).message ?? e));
      }
      if (BigInt(tx.fee) > MAX_FEE) throw new Error(`Refused: fee ${tx.fee} stroops is above the cap.`);
      check?.(tx);
      tx.sign(signer);
      const res = await rpc.sendTransaction(tx);
      if (res.status === "ERROR") {
        const code = res.errorResult?.result.type ?? "error";
        if (code === "txBadSeq") { last = new Error(code); continue; }
        throw new Error(`Submission refused: ${code}`);
      }
      if (res.status === "TRY_AGAIN_LATER") { last = new Error("busy"); await sleep(1500); continue; }
      const done = await rpc.pollTransaction(res.hash, { attempts: 30, sleepStrategy: () => 1000 });
      if (done.status !== R.Api.GetTransactionStatus.SUCCESS) throw new Error(`Transaction ${res.hash} failed on chain.`);
      return {
        hash: res.hash,
        ledger: done.ledger,
        fee: tx.fee,
        ret: done.returnValue ? scValToNative(done.returnValue) : undefined,
      };
    } catch (e) {
      if (e instanceof ChainError) throw e;
      last = e;
      if (!/txBadSeq|busy/.test(String((e as Error).message))) throw e;
    }
  }
  throw last instanceof Error ? last : new Error("Could not submit.");
}

export const invokeHostFunction = (func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[]) =>
  Operation.invokeHostFunction({ func, auth });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
