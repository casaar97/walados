import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    const action =
      mode === "signin"
        ? supabase.auth.signInWithPassword({ email, password })
        : supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: `${window.location.origin}/` },
          });

    const { error, data } = await action;
    setBusy(false);
    if (error) setError(error.message);
    else if (mode === "signup" && !data.session) setNotice("Revisa el correo para confirmar la cuenta.");
  }

  return (
    <div className="mx-auto grid min-h-full max-w-sm place-items-center px-4">
      <form className="card w-full space-y-4" onSubmit={submit}>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">WaladOS</p>
          <h1 className="mt-1 text-2xl font-semibold">Tu casa, en orden</h1>
        </div>

        <div>
          <label className="label">Email</label>
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">Contraseña</label>
          <input
            className="input"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {notice && <p className="text-sm text-emerald-400">{notice}</p>}

        <button className="btn w-full" disabled={busy}>
          {busy ? "Un momento…" : mode === "signin" ? "Entrar" : "Crear cuenta"}
        </button>

        <button
          type="button"
          className="w-full text-xs text-neutral-500 hover:text-neutral-300"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? "No tengo cuenta" : "Ya tengo cuenta"}
        </button>
      </form>
    </div>
  );
}
