import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashPin(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const saltBytes = new Uint8Array(saltHex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toHex(bits);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  try {
    const { pin } = await req.json();
    if (typeof pin !== "string" || !/^[0-9]{6}$/.test(pin)) {
      return new Response(JSON.stringify({ error: "Il PIN deve contenere esattamente 6 cifre." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: rows, error: getErr } = await admin.rpc("service_get_pin_auth");
    if (getErr) throw getErr;
    if (!rows || rows.length === 0) {
      return new Response(JSON.stringify({ error: "PIN non ancora inizializzato." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const record = rows[0];
    if (record.locked_until && new Date(record.locked_until) > new Date()) {
      const waitSec = Math.ceil((new Date(record.locked_until).getTime() - Date.now()) / 1000);
      return new Response(
        JSON.stringify({ error: `Troppi tentativi errati. Riprova tra ${waitSec} secondi.` }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const candidateHash = await hashPin(pin, record.pin_salt);
    const isValid = timingSafeEqual(candidateHash, record.pin_hash);

    if (!isValid) {
      const { data: attemptRows } = await admin.rpc("service_record_pin_attempt", {
        p_user_id: record.user_id,
        p_success: false,
      });
      const failedAttempts = attemptRows?.[0]?.failed_attempts ?? record.failed_attempts + 1;
      const left = Math.max(0, 5 - failedAttempts);
      return new Response(
        JSON.stringify({
          error: left > 0 ? `PIN errato. Tentativi rimasti: ${left}` : "Account bloccato per 5 minuti.",
          attemptsLeft: left,
        }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    await admin.rpc("service_record_pin_attempt", {
      p_user_id: record.user_id,
      p_success: true,
    });

    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: record.email,
    });
    if (linkErr || !linkData?.properties?.hashed_token) {
      throw linkErr ?? new Error("Impossibile generare sessione.");
    }

    const anonClient = createClient(supabaseUrl, anonKey);
    const { data: verifyData, error: verifyErr } = await anonClient.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: "magiclink",
    });
    if (verifyErr || !verifyData.session) {
      throw verifyErr ?? new Error("Errore verifica sessione.");
    }

    return new Response(
      JSON.stringify({ session: verifyData.session, user: verifyData.user }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
