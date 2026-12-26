import "server-only";
import crypto from "node:crypto";
import { Address, Operation, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { C, NETWORK, SMART_ACCOUNT, isBlocked } from "../config";
import { addr, bytes, isApproved, rpc, u32 } from "../chain";
import { env, issuerKey, submit } from "./submit";

/**
 * Message an identity claim is signed over, byte for byte as OpenZeppelin's `rwa-sign-claim`
 * (examples/rwa/sign-claim) and `build_claim_message` in the claim issuer build it:
 *   0x01 || sha256(passphrase) || xdr(claim issuer) || xdr(identity) || topic u32 || nonce u32 || data
 * data = created_at u64 || valid_until u64.
 */
export function claimMessage(claimIssuer: string, identity: string, topic: number, nonce: number, data: Buffer) {
  const be32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  return Buffer.concat([
    Buffer.from([1]),
    hash(Buffer.from(NETWORK.passphrase)),
    new Address(claimIssuer).toScVal().toXDR(),
    new Address(identity).toScVal().toXDR(),
    be32(topic),
    be32(nonce),
    data,
  ]);
}

export function signClaim(secretHex: string, claimIssuer: string, identity: string, topic = 1, nonce = 0, now = Math.floor(Date.now() / 1000), validDays = 365) {
  const data = Buffer.alloc(16);
  data.writeBigUInt64BE(BigInt(now), 0);
  data.writeBigUInt64BE(BigInt(now + validDays * 86400), 8);
  const priv = crypto.createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(secretHex, "hex")]),
    format: "der",
    type: "pkcs8",
  });
  const pub = Buffer.from(crypto.createPublicKey(priv).export({ format: "jwk" }).x!, "base64url");
  const sig = crypto.sign(null, claimMessage(claimIssuer, identity, topic, nonce, data), priv);
  return { data, sigData: Buffer.concat([pub, sig]) };
}

function countryProfile(country: number): xdr.ScVal {
  // CountryData { country: CountryRelation::Individual(IndividualCountryRelation::Residence(code)), metadata: None }
  const sym = (s: string) => xdr.ScVal.scvSymbol(s);
  const country_ = xdr.ScVal.scvVec([sym("Individual"), xdr.ScVal.scvVec([sym("Residence"), u32(country)])]);
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym("country"), val: country_ }),
    new xdr.ScMapEntry({ key: sym("metadata"), val: xdr.ScVal.scvVoid() }),
  ]);
}

/** Is `account` an OpenZeppelin smart account running the wallet code Ownlet accepts? */
export async function isOwnletWallet(account: string): Promise<boolean> {
  try {
    return (await wasmHashOf(account)) === SMART_ACCOUNT.accountWasmHash;
  } catch {
    return false;
  }
}

export interface Approval { account: string; country: number; identity: string; txs: string[]; already?: boolean }

/**
 * Demo issuer approval: deploys an identity contract for the wallet, adds a KYC claim signed by the
 * issuer's claim key, and registers wallet -> identity with the declared country of residence.
 * In production this is where a real KYC provider's result would be checked.
 */
export async function approve(account: string, country: number): Promise<Approval> {
  if (await isApproved(account)) return { account, country, identity: "", txs: [], already: true };
  const issuer = issuerKey();
  const txs: string[] = [];
  const wasm = await identityWasmHash();
  const salt = crypto.randomBytes(32);
  const dep = await submit(issuer, Operation.createCustomContract({
    address: new Address(issuer.publicKey()),
    wasmHash: Buffer.from(wasm, "hex"),
    salt,
    constructorArgs: [addr(issuer.publicKey())],
  }));
  txs.push(dep.hash);
  const identity = String(dep.ret);
  const secret = env("CLAIM_SIGNING_KEY");
  if (!secret) throw new Error("CLAIM_SIGNING_KEY is not set");
  const { data, sigData } = signClaim(secret, C.claimIssuer, identity);
  const add = await submit(issuer, Operation.invokeContractFunction({
    contract: identity,
    function: "add_claim",
    args: [u32(1), u32(101), addr(C.claimIssuer), bytes(sigData), bytes(data), nativeToScVal("ownlet:demo-kyc", { type: "string" })],
  }));
  txs.push(add.hash);
  const reg = await submit(issuer, Operation.invokeContractFunction({
    contract: C.identityRegistry,
    function: "add_identity",
    args: [addr(account), addr(identity), xdr.ScVal.scvVec([countryProfile(country)]), addr(issuer.publicKey())],
  }));
  txs.push(reg.hash);
  return { account, country, identity, txs };
}

/** Wasm hash (hex) a deployed contract runs, or undefined. */
export async function wasmHashOf(contract: string): Promise<string | undefined> {
  const entry = await rpc.getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance());
  const d = entry.val;
  if (d.type !== "contractData") return undefined;
  const v = d.contractData.val;
  if (v.type !== "scvContractInstance") return undefined;
  const exe = v.instance.executable;
  return exe.type === "contractExecutableWasm" ? Buffer.from(exe.wasmHash.toBytes()).toString("hex") : undefined;
}

let cachedWasm: string | undefined;
/** Wasm hash of the identity contract, read from the vault's own identity on chain. */
async function identityWasmHash(): Promise<string> {
  if (cachedWasm) return cachedWasm;
  const preset = env("IDENTITY_WASM_HASH");
  if (preset) return (cachedWasm = preset);
  const idOfVault = await (await import("../chain")).view(C.identityRegistry, "stored_identity", addr(C.vault));
  const h = await wasmHashOf(String(idOfVault));
  if (!h) throw new Error("Could not read the identity contract code.");
  return (cachedWasm = h);
}

export const blockedNote = (country: number) => (isBlocked(country) ? "This stock's issuer does not allow holders resident there." : "");
