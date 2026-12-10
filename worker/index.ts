import { Hono } from "hono";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PROVIDERS, runChat, type Provider, type Turn } from "./llm";
import { TOOLS, runTool, systemPrompt } from "./tools";
import { pdfToText, readInvoice } from "./pdf";
import type { Env } from "./llm";

type Vars = {
  token: string;
  userId: string;
  db: SupabaseClient;
};

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.get("/api/health", (c) => c.json({ ok: true, service: "walados" }));

// Toda llamada a /api necesita un JWT de Supabase valido. Las consultas a
// Postgres y Storage van con ese mismo token, asi que las politicas RLS se
// aplican igual que si hablase el navegador.
app.use("/api/*", async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return c.json({ error: "falta token" }, 401);

  const env = c.env;
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!response.ok) return c.json({ error: "token invalido" }, 401);

  const user = (await response.json()) as { id: string };
  c.set("token", token);
  c.set("userId", user.id);
  c.set(
    "db",
    createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  );
  await next();
});

app.get("/api/me", async (c) => {
  const db = c.get("db");
  const { data: profile } = await db
    .from("profiles")
    .select("full_name, household_id, households(name, invite_code)")
    .eq("user_id", c.get("userId"))
    .maybeSingle();
  return c.json(profile ?? {});
});

app.get("/api/settings", async (c) => {
  const db = c.get("db");
  const { data } = await db.from("household_settings").select("*").maybeSingle();
  return c.json({
    provider: data?.llm_provider ?? c.env.DEFAULT_LLM_PROVIDER ?? "openai",
    model: data?.llm_model ?? c.env.DEFAULT_LLM_MODEL ?? "gpt-4o-mini",
    providers: PROVIDERS,
  });
});

app.post("/api/settings", async (c) => {
  const body = (await c.req.json()) as { provider?: Provider; model?: string };
  const provider = body.provider;
  if (!provider || !PROVIDERS.includes(provider)) return c.json({ error: "proveedor invalido" }, 400);

  const db = c.get("db");
  const { data: profile } = await db.from("profiles").select("household_id").eq("user_id", c.get("userId")).maybeSingle();
  if (!profile?.household_id) return c.json({ error: "sin hogar" }, 400);

  const { error } = await db.from("household_settings").upsert({
    household_id: profile.household_id,
    llm_provider: provider,
    llm_model: body.model || "gpt-4o-mini",
    updated_at: new Date().toISOString(),
  });
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ ok: true });
});

app.post("/api/chat", async (c) => {
  const body = (await c.req.json()) as {
    messages?: { role: "user" | "assistant"; content: string }[];
    provider?: Provider;
    model?: string;
  };

  const history = (body.messages ?? []).filter((m) => typeof m.content === "string" && m.content.trim());
  if (!history.length) return c.json({ error: "sin mensajes" }, 400);

  const db = c.get("db");
  const [{ data: profile }, { data: settings }] = await Promise.all([
    db.from("profiles").select("household_id, households(name)").eq("user_id", c.get("userId")).maybeSingle(),
    db.from("household_settings").select("llm_provider, llm_model").maybeSingle(),
  ]);

  if (!profile?.household_id) return c.json({ error: "todavia no tienes hogar" }, 400);

  const provider = (body.provider ?? settings?.llm_provider ?? "openai") as Provider;
  const model = body.model || settings?.llm_model || "gpt-4o-mini";
  const householdName = (profile as { households?: { name?: string } }).households?.name ?? "casa";

  const turns: Turn[] = history.map((m) => ({ role: m.role, text: m.content }));

  try {
    const result = await runChat({
      env: c.env,
      provider,
      model,
      system: systemPrompt(householdName),
      history: turns,
      tools: TOOLS,
      onTool: (name, args) => runTool(db, name, args),
    });

    const last = history[history.length - 1];
    await db.from("chat_messages").insert([
      { role: "user", content: last.content },
      { role: "assistant", content: result.reply },
    ]);

    return c.json({ reply: result.reply, provider, model, toolsUsed: result.toolsUsed });
  } catch (error) {
    return c.json({ error: String(error instanceof Error ? error.message : error) }, 502);
  }
});

app.post("/api/extract", async (c) => {
  const body = (await c.req.json()) as { invoiceId?: string };
  if (!body.invoiceId) return c.json({ error: "falta invoiceId" }, 400);

  const db = c.get("db");
  const { data: invoice, error } = await db
    .from("invoices")
    .select("id, storage_path, mime_type")
    .eq("id", body.invoiceId)
    .maybeSingle();
  if (error || !invoice) return c.json({ error: "factura no encontrada" }, 404);

  const file = await fetch(
    `${c.env.SUPABASE_URL}/storage/v1/object/authenticated/invoices/${invoice.storage_path}`,
    { headers: { apikey: c.env.SUPABASE_ANON_KEY, authorization: `Bearer ${c.get("token")}` } },
  );
  if (!file.ok) return c.json({ error: "no pude descargar el fichero" }, 502);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = await pdfToText(bytes);

  const { data: settings } = await db.from("household_settings").select("llm_provider, llm_model").maybeSingle();
  const fields = await readInvoice(
    c.env,
    (settings?.llm_provider ?? "openai") as Provider,
    settings?.llm_model ?? "gpt-4o-mini",
    text,
  );

  const patch = {
    supplier: fields.proveedor ?? null,
    invoice_date: fields.fecha ?? null,
    base_cents: fields.base_cents ?? null,
    vat_cents: fields.vat_cents ?? null,
    total_cents: fields.total_cents ?? null,
    status: Object.keys(fields).length ? "pending_review" : "failed",
    extracted: fields,
  };

  await db.from("invoices").update(patch).eq("id", invoice.id);
  return c.json({ text_chars: text.length, fields });
});

export default app;
