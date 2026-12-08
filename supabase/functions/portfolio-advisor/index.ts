import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface HistoryRow {
  role: "user" | "assistant";
  content: string;
}

interface GoogleModelInfo {
  name?: string;
  supportedGenerationMethods?: string[];
}

const SYSTEM_INSTRUCTION = `Sei il Personal Finance & Portfolio Coach integrato nell'app NW Danilo.
Rispondi SEMPRE in italiano, in modo chiaro, concreto, sintetico e orientato all'azione (stile consulente moderno minimalista, senza muri di testo inutili).
Regole:
- Usa esclusivamente i numeri reali forniti nel "Contesto Portafoglio Live" qui sotto; non inventare prezzi o saldi.
- Dai risposte pratiche e personalizzate sull'obiettivo dell'utente (Fondo Casa, Long-Term, Totale), sul ribilanciamento senza vendere, sul PAC mensile e sulla gestione del rischio.
- Quando citi acronimi (XIRR, TWR, PMC, Drift), spiegali in modo semplice se utile.
- Formatta le risposte in modo pulito con elenchi puntati brevi e cifre chiare in euro/percentuali.
- Aggiungi una breve nota di prudenza solo quando serve, senza ripetere lunghi disclaimer legali a ogni messaggio.`;

/** Estrae la versione numerica dal nome modello (es. gemini-3.8-flash -> 3.8). */
function extractVersionScore(id: string): number {
  const match = id.match(/gemini-(\d+(?:\.\d+)?)/i);
  return match ? parseFloat(match[1]) : 0;
}

/**
 * Interroga in tempo reale i modelli attivi abilitati sulla chiave dell'utente
 * per evitare errori di modelli deprecati (es. gemini-2.5-*).
 */
async function resolveBestGeminiModel(apiKey: string, tier: "fast" | "pro"): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
    );
    if (!res.ok) {
      return tier === "pro"
        ? ["gemini-3-pro", "gemini-3.8-flash", "gemini-3-flash", "gemini-2.5-flash"]
        : ["gemini-3-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"];
    }
    const json = await res.json().catch(() => ({}));
    const models = (json.models ?? []) as GoogleModelInfo[];

    const candidates = models
      .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m) => String(m.name ?? "").replace(/^models\//, ""))
      .filter((id) => {
        const lower = id.toLowerCase();
        if (!lower.startsWith("gemini-")) return false;
        const blocked = [
          "embedding",
          "imagen",
          "veo",
          "tts",
          "audio",
          "image",
          "robotics",
          "computer-use",
          "learnlm",
          "aqa",
          "bisociate",
        ];
        return !blocked.some((b) => lower.includes(b));
      });

    if (candidates.length === 0) {
      return ["gemini-3-flash", "gemini-2.5-flash"];
    }

    const scoreModel = (id: string): number => {
      const lower = id.toLowerCase();
      let score = extractVersionScore(lower) * 100;
      const isPro = lower.includes("pro");
      const isFlash = lower.includes("flash");
      const isLite = lower.includes("lite");
      const isExp = lower.includes("exp");
      const isPreview = lower.includes("preview");
      const isLatest = lower.includes("latest");

      if (tier === "pro") {
        if (isPro) score += 500;
        else if (isFlash && !isLite) score += 250;
        else if (isLite) score += 50;
      } else {
        if (isFlash && !isLite) score += 500;
        else if (isLite) score += 350;
        else if (isPro) score += 200;
      }

      if (isLatest) score += 20;
      if (isPreview) score -= 5;
      if (isExp) score -= 30;
      return score;
    };

    const sorted = [...new Set(candidates)].sort((a, b) => scoreModel(b) - scoreModel(a));
    return sorted.slice(0, 4);
  } catch {
    return ["gemini-3-flash", "gemini-2.5-flash"];
  }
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
    const userMessage = String(body.message ?? "").trim();
    const contextSummary = String(body.contextSummary ?? "").trim();
    const fallbackUserKey = String(body.userApiKey ?? "").trim();
    const tier: "fast" | "pro" = body.tier === "pro" ? "pro" : "fast";

    if (!userMessage) {
      return new Response(JSON.stringify({ error: "Messaggio vuoto" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY") || fallbackUserKey;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: "MISSING_API_KEY",
          message:
            "Nessuna Gemini API Key configurata. Clicca 'Collega Google AI' per collegare i tuoi crediti Google AI Studio.",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Fetch last 14 messages for conversational memory
    const { data: historyData } = await userClient
      .from("advisor_messages")
      .select("role, content")
      .order("created_at", { ascending: false })
      .limit(14);

    const history = ((historyData ?? []) as HistoryRow[]).reverse();

    // Persist user message
    await userClient.from("advisor_messages").insert({
      user_id: userRes.user.id,
      role: "user",
      content: userMessage,
    });

    const contents = [
      ...history.map((h) => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.content }],
      })),
      {
        role: "user",
        parts: [
          {
            text: `=== CONTESTO PORTAFOGLIO LIVE ===\n${contextSummary}\n=== DOMANDA UTENTE ===\n${userMessage}`,
          },
        ],
      },
    ];

    // Resolve active models live for this API key and try with automatic fallback
    const candidateModels = await resolveBestGeminiModel(apiKey, tier);
    let replyText = "";
    let usedModel = candidateModels[0] ?? "gemini";
    let lastError = "Errore Gemini API";

    for (const modelId of candidateModels) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const geminiRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }],
          },
          contents,
          generationConfig: {
            temperature: 0.45,
            maxOutputTokens: 1200,
          },
        }),
      });

      const geminiJson = await geminiRes.json().catch(() => ({}));
      if (geminiRes.ok) {
        replyText =
          geminiJson?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text ?? "")
            .join("")
            .trim() || "Non sono riuscito a generare una risposta. Riprova tra poco.";
        usedModel = modelId;
        break;
      }

      lastError = geminiJson?.error?.message || `Errore Gemini API (${geminiRes.status})`;
      // Retry next candidate only on 404/400/429 (model unavailable or quota on that specific model)
      if (![400, 404, 429].includes(geminiRes.status)) {
        break;
      }
    }

    if (!replyText) {
      return new Response(JSON.stringify({ error: lastError }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: inserted } = await userClient
      .from("advisor_messages")
      .insert({
        user_id: userRes.user.id,
        role: "assistant",
        content: replyText,
      })
      .select()
      .single();

    return new Response(
      JSON.stringify({
        reply: replyText,
        usedModel,
        message: inserted ?? null,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Errore interno" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
