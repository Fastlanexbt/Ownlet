import "server-only";
import { USDC } from "../config";

const HORIZON = "https://horizon-testnet.stellar.org";
/** Whether a classic account exists on testnet, and whether it can hold Circle's USDC. */
export async function accountInfo(account: string): Promise<{ exists: boolean; usdcTrust: boolean }> {
  const r = await fetch(`${HORIZON}/accounts/${account}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return { exists: false, usdcTrust: false };
  if (!r.ok) throw new Error(`Horizon ${r.status}`);
  const j = (await r.json()) as { balances: { asset_code?: string; asset_issuer?: string }[] };
  const [code, issuer] = USDC.asset.split(":");
  return { exists: true, usdcTrust: j.balances.some((b) => b.asset_code === code && b.asset_issuer === issuer) };
}
