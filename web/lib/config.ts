import dep from "./deployment.json";

export const NETWORK = {
  rpcUrl: dep.rpcUrl,
  passphrase: dep.networkPassphrase,
  explorer: "https://stellar.expert/explorer/testnet",
};
export const C = dep.contracts;
export const TOKEN = dep.token;
export const ISSUER = dep.issuer;
export const SPONSOR = dep.sponsor;
export const SMART_ACCOUNT = dep.smartAccount;
export const BLOCKED: number[] = dep.blockedCountries;
export const DEPLOYMENT = dep;
export const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
export interface Stock { symbol: string; ticker: string; company: string; contract: string }
/** The stocks on sale at the desk. Each is its own OpenZeppelin regulated token on testnet. */
export const STOCKS: Stock[] = dep.stocks;
export const stockOf = (contract: string) => STOCKS.find((s) => s.contract === contract);
export const stockByTicker = (t: string) => STOCKS.find((s) => s.ticker === t.toUpperCase());
/** Circle's testnet USDC on Stellar (7 decimals). */
export const USDC = dep.usdc;
/** Display name for a gift's token: one of the Ownlet stocks, test XLM, or another token. */
export const tokenLabel = (token: string) => {
  const s = stockOf(token);
  return s ? `${s.symbol} shares` : token === XLM_SAC ? "test XLM" : "tokens";
};

/** Shares are 7-decimal fixed point on chain. */
export const UNIT = 10_000_000n;
/** Test USDC the faucet gives a new sender. */
export const FAUCET_USDC = 100n;
/** The desk sells between 1 and 1,000 USDC per purchase. */
export const MIN_USDC = 1;
export const MAX_USDC = 1000;

/** Countries offered in the demo approval step (ISO 3166-1 numeric). */
export const COUNTRIES: { code: number; name: string }[] = [
  { code: 566, name: "Nigeria" },
  { code: 288, name: "Ghana" },
  { code: 404, name: "Kenya" },
  { code: 710, name: "South Africa" },
  { code: 76, name: "Brazil" },
  { code: 484, name: "Mexico" },
  { code: 356, name: "India" },
  { code: 608, name: "Philippines" },
  { code: 276, name: "Germany" },
  { code: 250, name: "France" },
  { code: 784, name: "United Arab Emirates" },
  { code: 840, name: "United States" },
  { code: 124, name: "Canada" },
  { code: 826, name: "United Kingdom" },
  { code: 36, name: "Australia" },
];
export const countryName = (code: number) => COUNTRIES.find((c) => c.code === code)?.name ?? `country ${code}`;
export const isBlocked = (code: number) => BLOCKED.includes(code);

export function formatShares(raw: bigint | string | number): string {
  const v = BigInt(raw);
  const whole = v / UNIT;
  const frac = (v % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
export function parseShares(s: string): bigint {
  const t = s.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(t)) throw new Error("Enter a number of shares, up to 7 decimals.");
  const [w, f = ""] = t.split(".");
  return BigInt(w) * UNIT + BigInt(f.padEnd(7, "0"));
}
export const txUrl = (h: string) => `${NETWORK.explorer}/tx/${h}`;
export const contractUrl = (c: string) => `${NETWORK.explorer}/contract/${c}`;
export const short = (s: string, n = 4) => (s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);

/** Format a 7-decimal USDC amount as dollars. */
export function formatUsd(raw: bigint | number, digits = 2): string {
  const n = typeof raw === "bigint" ? Number(raw) / 1e7 : raw;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
}
