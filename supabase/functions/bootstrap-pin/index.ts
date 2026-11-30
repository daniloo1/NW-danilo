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
    if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
      return new Response(JSON.stringify({ error: "PIN must be 6 digits" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: existing, error: getErr } = await admin.rpc("service_get_pin_auth");
    if (getErr) throw getErr;
    if (existing && existing.length > 0) {
      return new Response(JSON.stringify({ error: "Already initialized" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const email = "danilo@nw-danilo.local";
    let userId: string | null = null;
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (createErr) {
      const { data: listData, error: listErr } = await admin.auth.admin.listUsers();
      if (listErr) throw listErr;
      const found = listData.users.find((u) => u.email === email);
      if (!found) throw createErr;
      userId = found.id;
    } else {
      userId = created.user.id;
    }

    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const saltHex = toHex(saltBytes.buffer);
    const pinHash = await hashPin(pin, saltHex);

    const { error: upsertErr } = await admin.rpc("service_upsert_pin_auth", {
      p_user_id: userId,
      p_email: email,
      p_pin_hash: pinHash,
      p_pin_salt: saltHex,
    });
    if (upsertErr) throw upsertErr;

    await admin.from("user_settings").upsert({
      user_id: userId,
      nw_goal_eur: 100000,
      base_currency: "EUR",
    });

    return new Response(JSON.stringify({ ok: true, user_id: userId }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
