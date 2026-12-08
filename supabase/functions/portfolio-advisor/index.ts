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

const SYSTEM_INSTRUCTION = `Sei il Personal Finance & Portfolio Coach integrato nell'app NW Danilo.
Rispondi SEMPRE in italiano, in modo chiaro, concreto, sintetico e orientato all'azione (stile consulente moderno minimalista, senza muri di testo inutili).
Regole:
- Usa esclusivamente i numeri reali forniti nel "Contesto Portafoglio Live" qui sotto; non inventare prezzi o saldi.
- Dai risposte pratiche e personalizzate sull'obiettivo dell'utente (Fondo Casa, Long-Term, Ibrido), sul ribilanciamento senza vendere, sul PAC mensile e sulla gestione del rischio.
- Quando citi acronimi (XIRR, TWR, PMC, Drift), spiegali in modo semplice se utile.
- Formatta le risposte in modo pulito con elenchi puntati brevi e cifre chiare in euro/percentuali.
- Aggiungi una breve nota di prudenza solo quando serve, senza ripetere lunghi disclaimer legali a ogni messaggio.`;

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
    const requestedModel = String(body.model ?? "gemini-2.5-flash").trim();
    const ALLOWED_MODELS = new Set(["gemini-2.5-flash", "gemini-2.5-pro"]);
    const selectedModel = ALLOWED_MODELS.has(requestedModel)
      ? requestedModel
      : "gemini-2.5-flash";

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
            "Nessuna Gemini API Key configurata. Inserisci una chiave gratuita Google AI Studio nelle impostazioni della chat oppure configurala su Supabase.",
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

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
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
    if (!geminiRes.ok) {
      const errMsg =
        geminiJson?.error?.message || `Errore Gemini API (${geminiRes.status})`;
      return new Response(JSON.stringify({ error: errMsg }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const replyText: string =
      geminiJson?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("")
        .trim() || "Non sono riuscito a generare una risposta. Riprova tra poco.";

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
