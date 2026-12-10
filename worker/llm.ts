export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OLLAMA_BASE_URL?: string;
  DEFAULT_LLM_PROVIDER?: string;
  DEFAULT_LLM_MODEL?: string;
}

export interface ToolDef {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

/** Turno neutral. Cada adaptador lo traduce a su formato. */
export type Turn =
  | { role: "user"; text: string }
  | { role: "assistant"; text?: string; toolCalls?: ToolCall[] }
  | { role: "tool"; id: string; name: string; text: string };

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type Provider = "openai" | "anthropic" | "google" | "openrouter" | "ollama";

export const PROVIDERS: Provider[] = ["openai", "anthropic", "google", "openrouter", "ollama"];

const MAX_STEPS = 6;

export async function runChat(opts: {
  env: Env;
  provider: Provider;
  model: string;
  system: string;
  history: Turn[];
  tools: ToolDef[];
  onTool: (name: string, args: Record<string, unknown>) => Promise<string>;
}): Promise<{ reply: string; toolsUsed: string[] }> {
  const turns: Turn[] = [...opts.history];
  const toolsUsed: string[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const result = await callModel(opts.env, opts.provider, opts.model, opts.system, turns, opts.tools);

    if (!result.toolCalls?.length) {
      return { reply: result.text ?? "", toolsUsed };
    }

    turns.push({ role: "assistant", text: result.text, toolCalls: result.toolCalls });

    for (const call of result.toolCalls) {
      toolsUsed.push(call.name);
      let output: string;
      try {
        output = await opts.onTool(call.name, call.args);
      } catch (error) {
        output = JSON.stringify({ error: String(error) });
      }
      turns.push({ role: "tool", id: call.id, name: call.name, text: output });
    }
  }

  return { reply: "He dado demasiadas vueltas con las herramientas. Reformula la pregunta.", toolsUsed };
}

/** Llamada simple sin herramientas, para extraer JSON de un texto. */
export async function completeText(
  env: Env,
  provider: Provider,
  model: string,
  system: string,
  user: string,
): Promise<string> {
  const result = await callModel(env, provider, model, system, [{ role: "user", text: user }], []);
  return result.text ?? "";
}

interface ModelResult {
  text?: string;
  toolCalls?: ToolCall[];
}

async function callModel(
  env: Env,
  provider: Provider,
  model: string,
  system: string,
  turns: Turn[],
  tools: ToolDef[],
): Promise<ModelResult> {
  switch (provider) {
    case "anthropic":
      return anthropic(env, model, system, turns, tools);
    case "google":
      return google(env, model, system, turns, tools);
    default:
      return openaiCompatible(env, provider, model, system, turns, tools);
  }
}

function openaiBase(env: Env, provider: Provider): { url: string; key: string } {
  switch (provider) {
    case "openrouter":
      return { url: "https://openrouter.ai/api/v1", key: env.OPENROUTER_API_KEY ?? "" };
    case "ollama":
      return { url: `${(env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "")}/v1`, key: "ollama" };
    default:
      return { url: "https://api.openai.com/v1", key: env.OPENAI_API_KEY ?? "" };
  }
}

function openaiMessages(system: string, turns: Turn[]) {
  const messages: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const turn of turns) {
    if (turn.role === "user") {
      messages.push({ role: "user", content: turn.text });
    } else if (turn.role === "assistant") {
      const message: Record<string, unknown> = { role: "assistant", content: turn.text ?? null };
      if (turn.toolCalls?.length) {
        message.tool_calls = turn.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: JSON.stringify(call.args) },
        }));
      }
      messages.push(message);
    } else {
      messages.push({ role: "tool", tool_call_id: turn.id, content: turn.text });
    }
  }
  return messages;
}

async function openaiCompatible(
  env: Env,
  provider: Provider,
  model: string,
  system: string,
  turns: Turn[],
  tools: ToolDef[],
): Promise<ModelResult> {
  const { url, key } = openaiBase(env, provider);
  if (!key) throw new Error(`falta la clave del proveedor ${provider}`);

  const response = await fetch(`${url}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: openaiMessages(system, turns),
      ...(tools.length
        ? { tools: tools.map((tool) => ({ type: "function", function: tool })), tool_choice: "auto" }
        : {}),
    }),
  });

  if (!response.ok) throw new Error(`${provider} ${response.status}: ${(await response.text()).slice(0, 300)}`);

  const data = (await response.json()) as {
    choices?: {
      message?: {
        content?: string | null;
        tool_calls?: { id: string; function: { name: string; arguments: string } }[];
      };
    }[];
  };

  const message = data.choices?.[0]?.message;
  return {
    text: message?.content ?? undefined,
    toolCalls: (message?.tool_calls ?? []).map((call) => ({
      id: call.id,
      name: call.function.name,
      args: safeJson(call.function.arguments),
    })),
  };
}

async function anthropic(
  env: Env,
  model: string,
  system: string,
  turns: Turn[],
  tools: ToolDef[],
): Promise<ModelResult> {
  if (!env.ANTHROPIC_API_KEY) throw new Error("falta ANTHROPIC_API_KEY");

  const messages = turns.map((turn) => {
    if (turn.role === "user") return { role: "user", content: [{ type: "text", text: turn.text }] };
    if (turn.role === "tool") {
      return {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: turn.id, content: turn.text }],
      };
    }
    const content: Record<string, unknown>[] = [];
    if (turn.text) content.push({ type: "text", text: turn.text });
    for (const call of turn.toolCalls ?? []) {
      content.push({ type: "tool_use", id: call.id, name: call.name, input: call.args });
    }
    return { role: "assistant", content };
  });

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system,
      messages,
      ...(tools.length
        ? {
            tools: tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.parameters,
            })),
          }
        : {}),
    }),
  });

  if (!response.ok) throw new Error(`anthropic ${response.status}: ${(await response.text()).slice(0, 300)}`);

  const data = (await response.json()) as {
    content?: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[];
  };

  const blocks = data.content ?? [];
  return {
    text: blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n").trim() || undefined,
    toolCalls: blocks
      .filter((b) => b.type === "tool_use")
      .map((b) => ({ id: b.id ?? crypto.randomUUID(), name: b.name ?? "", args: b.input ?? {} })),
  };
}

async function google(
  env: Env,
  model: string,
  system: string,
  turns: Turn[],
  tools: ToolDef[],
): Promise<ModelResult> {
  if (!env.GOOGLE_API_KEY) throw new Error("falta GOOGLE_API_KEY");

  const contents = turns.map((turn) => {
    if (turn.role === "user") return { role: "user", parts: [{ text: turn.text }] };
    if (turn.role === "tool") {
      return { role: "user", parts: [{ functionResponse: { name: turn.name, response: { result: turn.text } } }] };
    }
    const parts: Record<string, unknown>[] = [];
    if (turn.text) parts.push({ text: turn.text });
    for (const call of turn.toolCalls ?? []) parts.push({ functionCall: { name: call.name, args: call.args } });
    return { role: "model", parts };
  });

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GOOGLE_API_KEY}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        ...(tools.length ? { tools: [{ functionDeclarations: tools }] } : {}),
      }),
    },
  );

  if (!response.ok) throw new Error(`google ${response.status}: ${(await response.text()).slice(0, 300)}`);

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string; functionCall?: { name: string; args: Record<string, unknown> } }[] } }[];
  };

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return {
    text: parts.map((p) => p.text ?? "").join("").trim() || undefined,
    toolCalls: parts
      .filter((p) => p.functionCall)
      .map((p) => ({
        id: crypto.randomUUID(),
        name: p.functionCall!.name,
        args: p.functionCall!.args ?? {},
      })),
  };
}

function safeJson(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}
