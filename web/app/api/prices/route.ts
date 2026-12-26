// The listed stocks with their current prices. Public, cached for 30 seconds.
import { STOCKS } from "@/lib/config";
import { getPrices } from "@/lib/server/quote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const p = await getPrices();
  const stocks = STOCKS.map((s) => ({ ...s, ...p.prices.find((x) => x.ticker === s.ticker) }));
  return new Response(JSON.stringify({ success: true, data: { source: p.source, asOf: p.asOf, live: p.live, stocks } }), {
    headers: { "content-type": "application/json", "cache-control": "public, s-maxage=30, stale-while-revalidate=60" },
  });
}
