import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

interface Message {
  role: "user" | "assistant";
  content: string;
}

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("openai");
  const [model, setModel] = useState("gpt-4o-mini");
  const [providers, setProviders] = useState<string[]>([]);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const response = await fetch("/api/settings", { headers: { authorization: `Bearer ${token}` } });
      if (!response.ok) return;
      const settings = (await response.json()) as {
        provider: string;
        model: string;
        providers?: string[];
      };
      setProvider(settings.provider);
      setModel(settings.model);
      setProviders(settings.providers ?? []);
    })();
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;

    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError("");

    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setError("Sesión caducada. Vuelve a entrar.");
      setBusy(false);
      return;
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: next, provider, model }),
      });
      const json = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok) throw new Error(json.error ?? "error del servidor");
      setMessages([...next, { role: "assistant", content: json.reply ?? "" }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(nextProvider: string, nextModel: string) {
    setProvider(nextProvider);
    setModel(nextModel);
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ provider: nextProvider, model: nextModel }),
    });
  }

  return (
    <div className="flex h-[calc(100dvh-13rem)] min-h-96 flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <select className="input w-auto" value={provider} onChange={(e) => saveSettings(e.target.value, model)}>
          {(providers.length ? providers : [provider]).map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <input
          className="input w-auto"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          onBlur={() => saveSettings(provider, model)}
          placeholder="modelo"
        />
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <div className="card text-sm text-neutral-400">
            <p className="mb-2 font-medium text-neutral-200">Chatcerbero</p>
            <p>Pregúntame por los datos de casa. Por ejemplo:</p>
            <ul className="mt-2 space-y-1 text-neutral-500">
              <li>· ¿Cuánto gasté en luz el mes pasado?</li>
              <li>· ¿Quién era el fontanero?</li>
              <li>· Apunta 42,50 € de jardinería a Pepe.</li>
            </ul>
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${
              message.role === "user"
                ? "ml-auto bg-neutral-100 text-neutral-900"
                : "bg-neutral-900 text-neutral-100"
            }`}
          >
            {message.content}
          </div>
        ))}

        {busy && <p className="text-xs text-neutral-500">Chatcerbero está mirando…</p>}
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div ref={bottom} />
      </div>

      <form className="mt-3 flex gap-2" onSubmit={send}>
        <input
          className="input"
          placeholder="Escribe tu pregunta"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
        />
        <button className="btn" disabled={busy || !input.trim()}>
          Enviar
        </button>
      </form>
    </div>
  );
}
