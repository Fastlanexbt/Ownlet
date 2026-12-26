import "server-only";
import { Address, Keypair } from "@stellar/stellar-sdk";
import { C, STOCKS, type Stock } from "../config";
import fallback from "../prices-fallback.json";
import { env } from "./submit";

export interface Price { ticker: string; price: number; changePct: number | null }
export interface PriceList { source: string; asOf: number; live: boolean; prices: Price[] }

let cache: { at: number; data: PriceList } | undefined;

/**
 * Prices for every listed stock, in US dollars. Read from Yahoo Finance's public quote endpoint
 * (one request for all stocks) and kept for 60 seconds; if it can't be read, the last saved close.
 * On testnet this is the issuer's price source. On mainnet the desk would use a market data
 * provider or an on-chain oracle (Pyth publishes US equities on Stellar through Pyth Pro).
 */
export async function getPrices(): Promise<PriceList> {
  if (cache && Date.now() - cache.at < 60_000) return cache.data;
  const syms = STOCKS.map((s) => s.ticker).join(",");
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/spark?symbols=${syms}&range=1d&interval=1d`, {
      headers: { "user-agent": "Mozilla/5.0 (Ownlet testnet demo)", accept: "application/json" },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`quote source ${r.status}`);
    const j = (await r.json()) as Record<string, { close?: number[]; timestamp?: number[]; fulldayChangePercent?: number; fulldayPrice?: number }>;
    let asOf = 0;
    const prices = STOCKS.map((s) => {
      const q = j[s.ticker];
      const p = q?.fulldayPrice ?? q?.close?.at(-1);
      if (!p || !(p > 0)) throw new Error(`no price for ${s.ticker}`);
      asOf = Math.max(asOf, q?.timestamp?.at(-1) ?? 0);
      return { ticker: s.ticker, price: p, changePct: q?.fulldayChangePercent ?? null };
    });
    const data = { source: "Yahoo Finance", asOf: asOf || Math.floor(Date.now() / 1000), live: true, prices };
    cache = { at: Date.now(), data };
    return data;
  } catch {
    const data: PriceList = {
      source: fallback.source,
      asOf: fallback.asOf,
      live: false,
      prices: STOCKS.map((s) => ({ ticker: s.ticker, price: (fallback.prices as Record<string, number>)[s.ticker], changePct: null })),
    };
    cache = { at: Date.now() - 45_000, data }; // retry the live source in 15 seconds
    return data;
  }
}

/** A quote lasts 3 minutes; the desk contract refuses anything valid for more than 5. */
export const QUOTE_SECS = 180;

const be = (n: bigint, len: number) => {
  const b = Buffer.alloc(len);
  let v = BigInt.asUintN(len * 8, n);
  for (let i = len - 1; i >= 0; i--) { b[i] = Number(v & 0xffn); v >>= 8n; }
  return b;
};

/** The exact bytes the desk's quote_message returns (checked against the contract in tests). */
export function quoteMessage(stock: string, price: bigint, validUntil: number): Buffer {
  return Buffer.concat([
    Buffer.from("ownlet-quote-v1"),
    new Address(C.desk).toScVal().toXDR(),
    new Address(stock).toScVal().toXDR(),
    be(price, 16),
    be(BigInt(validUntil), 8),
  ]);
}

export interface Quote { ticker: string; contract: string; price: string; usd: number; validUntil: number; signature: string; source: string; asOf: number; live: boolean }

export async function signQuote(stock: Stock): Promise<Quote> {
  const list = await getPrices();
  const p = list.prices.find((x) => x.ticker === stock.ticker);
  if (!p) throw new Error("No price for this stock.");
  const price = BigInt(Math.round(p.price * 1e7)); // USDC base units per whole share
  const validUntil = Math.floor(Date.now() / 1000) + QUOTE_SECS;
  const seed = env("QUOTE_SIGNING_KEY");
  if (!seed) throw new Error("QUOTE_SIGNING_KEY is not set");
  const key = Keypair.fromRawEd25519Seed(Buffer.from(seed, "hex"));
  const signature = Buffer.from(key.sign(quoteMessage(stock.contract, price, validUntil))).toString("hex");
  return { ticker: stock.ticker, contract: stock.contract, price: price.toString(), usd: p.price, validUntil, signature, source: list.source, asOf: list.asOf, live: list.live };
}
