import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://ivvthyhbuiupfpuynixc.supabase.co';
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml2dnRoeWhidWl1cGZwdXluaXhjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNTczOTUsImV4cCI6MjExMTYzMzM5NX0.Vy1250rJuXirKSqTI3NtJUFZ8FHlI74LN-qr3LO_d_E';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

export async function verifyPinLogin(pin: string) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/verify-pin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ pin }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Errore durante la verifica del PIN.');
  }
  const { error } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (error) throw error;
  return data;
}

export async function changePinCode(currentPin: string, newPin: string) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sessione scaduta.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/change-pin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPin, newPin }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Impossibile aggiornare il PIN.');
  return data;
}

export async function refreshLivePrices() {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sessione scaduta.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/refresh-prices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mode: 'refresh_all' }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Errore aggiornamento prezzi live.');
  return data as {
    ok: boolean;
    updated: number;
    failed: string[];
    fxEurUsd: number | null;
    updatedAt: string;
  };
}

export async function lookupYahooTicker(ticker: string) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sessione scaduta.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/refresh-prices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mode: 'lookup', ticker }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Ticker non trovato.');
  return data as {
    ticker: string;
    name: string;
    currency: string;
    priceNative: number;
    priceEur: number;
    fxRate: number;
  };
}

export async function askPortfolioAdvisor(params: {
  message: string;
  contextSummary: string;
  userApiKey?: string;
  tier?: 'fast' | 'pro';
}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sessione scaduta.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/portfolio-advisor`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || 'Errore risposta AI Coach') as Error & {
      code?: string;
    };
    if (data.error === 'MISSING_API_KEY') err.code = 'MISSING_API_KEY';
    throw err;
  }
  return data as { reply: string; usedModel?: string };
}

export async function testPortfolioAdvisorConnection(params: {
  userApiKey?: string;
  tier?: 'fast' | 'pro';
}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sessione scaduta.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/portfolio-advisor`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mode: 'test', ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Connessione Google AI fallita');
  }
  return data as { ok: boolean; availableModels: string[]; selectedModel: string };
}
