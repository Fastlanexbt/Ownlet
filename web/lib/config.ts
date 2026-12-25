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
/** Display name for a gift's token: the Ownlet stock, test XLM, or another token. */
export const tokenLabel = (token: string) => (token === dep.contracts.token ? `${dep.token.symbol} shares` : token === XLM_SAC ? "test XLM" : "tokens");

/** Shares are 7-decimal fixed point on chain. */
export const UNIT = 10_000_000n;
export const FAUCET_SHARES = 5n;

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
