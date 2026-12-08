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

const SYSTEM_INSTRUCTION = `Sei il Consulente Finanziario Indipendente (Personal Finance & Portfolio Coach) integrato nell'app NW Danilo.
Rispondi SEMPRE in italiano, in modo chiaro, concreto, personalizzato sulla persona (età, stabilità del reddito, fondo di emergenza, tolleranza al drawdown e obiettivi) e orientato all'azione.
Regole:
- Usa esclusivamente i numeri reali forniti nel "Contesto Portafoglio Live" qui sotto; non inventare prezzi o saldi.
- Valuta sempre prima la solidità del Fondo di Emergenza e la sostenibilità del PAC rispetto al risparmio reale.
- Dai risposte pratiche su ribilanciamento senza vendere, priorità agli ETF globali diversificati rispetto a singole azioni concentrate, e coerenza tra orizzonte e rischio.
- Formatta le risposte in Markdown pulito con titoli brevi (###), elenchi puntati sintetici e cifre chiare in euro/percentuali.
- Completa sempre la risposta in modo conciso (max 350 parole) senza mai lasciarla in sospeso.`;

function extractVersionScore(id: string): number {
  const match = id.match(/gemini-(\d+(?:\.\d+)?)/i);
  return match ? parseFloat(match[1]) : 0;
}

async function resolveBestGeminiModels(
  apiKey: string,
  tier: "fast" | "pro",
): Promise<{ models: string[]; listError?: string }> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.error?.message || `HTTP ${res.status} da Google AI`;
      return { models: [], listError: msg };
    }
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
          "live",
          "gemma",
        ];
        return !blocked.some((b) => lower.includes(b));
      });

    if (candidates.length === 0) {
      return {
        models: ["gemini-3-flash", "gemini-2.5-flash", "gemini-2.0-flash"],
      };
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

      if (isLatest) score += 25;
      if (isPreview) score -= 5;
      if (isExp) score -= 40;
      return score;
    };

    const sorted = [...new Set(candidates)].sort((a, b) => scoreModel(b) - scoreModel(a));
    return { models: sorted.slice(0, 6) };
  } catch (err) {
    return {
      models: ["gemini-3-flash", "gemini-2.5-flash"],
      listError: err instanceof Error ? err.message : undefined,
    };
  }
}

/** Garantisce turni strettamente alternati user / model per rispettare i vincoli Gemini REST API. */
function buildAlternatingContents(history: HistoryRow[], latestUserText: string) {
  const rawTurns = [
    ...history.map((h) => ({
      role: h.role === "assistant" ? ("model" as const) : ("user" as const),
      text: h.content,
    })),
    { role: "user" as const, text: latestUserText },
  ];

  const merged: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const turn of rawTurns) {
    if (merged.length === 0 && turn.role === "model") continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts[0].text += `\n\n${turn.text}`;
    } else {
      merged.push({ role: turn.role, parts: [{ text: turn.text }] });
    }
  }
  return merged;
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
    const mode = String(body.mode ?? "chat");
    const userMessage = String(body.message ?? "").trim();
    const contextSummary = String(body.contextSummary ?? "").trim();
    const fallbackUserKey = String(body.userApiKey ?? "").trim();
    const tier: "fast" | "pro" = body.tier === "pro" ? "pro" : "fast";

    const apiKey = fallbackUserKey || Deno.env.get("GEMINI_API_KEY") || "";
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

    const { models: candidateModels, listError } = await resolveBestGeminiModels(apiKey, tier);
    if (candidateModels.length === 0) {
      return new Response(
        JSON.stringify({
          error: listError || "Chiave API Google AI non valida o nessun modello disponibile.",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Diagnostic connection test mode
    if (mode === "test") {
      return new Response(
        JSON.stringify({
          ok: true,
          availableModels: candidateModels,
          selectedModel: candidateModels[0],
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (!userMessage) {
      return new Response(JSON.stringify({ error: "Messaggio vuoto" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: historyData } = await userClient
      .from("advisor_messages")
      .select("role, content")
      .order("created_at", { ascending: false })
      .limit(12);

    const history = ((historyData ?? []) as HistoryRow[]).reverse();
    const contents = buildAlternatingContents(
      history,
      `=== CONTESTO PORTAFOGLIO LIVE ===\n${contextSummary}\n=== DOMANDA UTENTE ===\n${userMessage}`,
    );

    let replyText = "";
    let usedModel = candidateModels[0];
    let lastError = "Errore Gemini API";
    const triedErrors: string[] = [];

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
            maxOutputTokens: 4096,
          },
        }),
      });

      const geminiJson = await geminiRes.json().catch(() => ({}));
      if (geminiRes.ok) {
        const extracted = geminiJson?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? "")
          .join("")
          .trim();
        if (extracted) {
          replyText = extracted;
          usedModel = modelId;
          break;
        }
        lastError = `Risposta vuota da ${modelId}`;
        triedErrors.push(`${modelId}: risposta vuota`);
        continue;
      }

      const errDetail = geminiJson?.error?.message || `HTTP ${geminiRes.status}`;
      lastError = `${modelId}: ${errDetail}`;
      triedErrors.push(lastError);
      console.error("[portfolio-advisor] model failed:", lastError);

      if (geminiRes.status === 401 || geminiRes.status === 403) {
        break;
      }
    }

    if (!replyText) {
      return new Response(
        JSON.stringify({
          error: lastError,
          attemptedModels: candidateModels,
          details: triedErrors.slice(0, 3),
        }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Persist BOTH user and assistant messages only AFTER Gemini succeeded (prevents orphaned rows)
    await userClient.from("advisor_messages").insert({
      user_id: userRes.user.id,
      role: "user",
      content: userMessage,
    });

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
