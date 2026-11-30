import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface YahooQuote {
  ticker: string;
  name: string | null;
  currency: string;
  priceNative: number;
}

async function fetchYahooChart(ticker: string): Promise<YahooQuote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== "number") return null;
    return {
      ticker,
      name: meta.longName || meta.shortName || ticker,
      currency: meta.currency || "EUR",
      priceNative: Number(meta.regularMarketPrice),
    };
  } catch {
    return null;
  }
}

function convertToEur(
  priceNative: number,
  currency: string,
  usdToEur: number,
  gbpToEur: number,
): { priceEur: number; fxRate: number; normalizedCurrency: string } {
  if (currency === "EUR") {
    return { priceEur: priceNative, fxRate: 1, normalizedCurrency: "EUR" };
  }
  if (currency === "USD") {
    return { priceEur: priceNative * usdToEur, fxRate: usdToEur, normalizedCurrency: "USD" };
  }
  if (currency === "GBp") {
    const gbpPrice = priceNative / 100;
    return { priceEur: gbpPrice * gbpToEur, fxRate: gbpToEur, normalizedCurrency: "GBP" };
  }
  if (currency === "GBP") {
    return { priceEur: priceNative * gbpToEur, fxRate: gbpToEur, normalizedCurrency: "GBP" };
  }
  return { priceEur: priceNative, fxRate: 1, normalizedCurrency: currency };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorizzato" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userRes, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userRes.user) {
      return new Response(JSON.stringify({ error: "Sessione scaduta" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const mode = body?.mode || "refresh_all";

    const [eurUsdQ, gbpEurQ] = await Promise.all([
      fetchYahooChart("EURUSD=X"),
      fetchYahooChart("GBPEUR=X"),
    ]);
    const usdToEur = eurUsdQ && eurUsdQ.priceNative > 0 ? 1 / eurUsdQ.priceNative : 0.94;
    const gbpToEur = gbpEurQ && gbpEurQ.priceNative > 0 ? gbpEurQ.priceNative : 1.19;

    if (mode === "lookup") {
      const ticker = String(body?.ticker || "").trim();
      if (!ticker) {
        return new Response(JSON.stringify({ error: "Ticker mancante" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const q = await fetchYahooChart(ticker);
      if (!q) {
        return new Response(JSON.stringify({ error: `Ticker '${ticker}' non trovato su Yahoo Finance.` }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const conv = convertToEur(q.priceNative, q.currency, usdToEur, gbpToEur);
      return new Response(
        JSON.stringify({
          ticker: q.ticker,
          name: q.name,
          currency: conv.normalizedCurrency,
          priceNative: q.priceNative,
          priceEur: Number(conv.priceEur.toFixed(4)),
          fxRate: Number(conv.fxRate.toFixed(6)),
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: assets, error: assetsErr } = await userClient
      .from("assets")
      .select("id, name, ticker_yahoo, quote_currency, status")
      .eq("status", "active");
    if (assetsErr) throw assetsErr;

    const results = await Promise.all(
      (assets || []).map(async (asset) => {
        const q = await fetchYahooChart(asset.ticker_yahoo);
        if (!q) return { asset, quote: null };
        const conv = convertToEur(q.priceNative, q.currency, usdToEur, gbpToEur);
        return { asset, quote: q, conv };
      }),
    );

    const nowIso = new Date().toISOString();
    const upserts = [];
    const failed: string[] = [];

    for (const item of results) {
      if (!item.quote || !item.conv) {
        failed.push(item.asset.ticker_yahoo);
        continue;
      }
      upserts.push({
        asset_id: item.asset.id,
        user_id: userRes.user.id,
        price_native: Number(item.quote.priceNative.toFixed(4)),
        currency: item.conv.normalizedCurrency,
        price_eur: Number(item.conv.priceEur.toFixed(4)),
        fx_rate_to_eur: Number(item.conv.fxRate.toFixed(6)),
        updated_at: nowIso,
      });
    }

    if (upserts.length > 0) {
      const { error: upsertErr } = await userClient
        .from("asset_prices")
        .upsert(upserts, { onConflict: "asset_id" });
      if (upsertErr) throw upsertErr;
    }

    return new Response(
      JSON.stringify({
        ok: true,
        updated: upserts.length,
        failed,
        fxEurUsd: eurUsdQ?.priceNative ?? null,
        updatedAt: nowIso,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
