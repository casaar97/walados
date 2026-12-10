import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import Login from "./pages/Login";
import Home from "./pages/Home";
import Contacts from "./pages/Contacts";
import Expenses from "./pages/Expenses";
import Chat from "./pages/Chat";

export interface Profile {
  full_name: string | null;
  household_id: string | null;
  households?: { name: string; invite_code: string } | null;
}

const NAV = [
  { to: "/", label: "Inicio", icon: "◉" },
  { to: "/contactos", label: "Contactos", icon: "☎" },
  { to: "/gastos", label: "Gastos", icon: "€" },
  { to: "/chatcerbero", label: "Chatcerbero", icon: "✦" },
];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const location = useLocation();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      return;
    }
    supabase
      .from("profiles")
      .select("full_name, household_id, households(name, invite_code)")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => setProfile((data as Profile | null) ?? null));
  }, [session, location.pathname]);

  if (loading) return <div className="grid h-full place-items-center text-neutral-500">Cargando…</div>;
  if (!session) return <Login />;
  if (!profile?.household_id) return <Onboarding onDone={() => setProfile(null)} />;

  return (
    <div className="mx-auto flex min-h-full max-w-5xl flex-col px-4 pb-24 pt-6 sm:px-6 md:pb-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">WaladOS</p>
          <h1 className="text-xl font-semibold">{profile.households?.name ?? "Mi casa"}</h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-neutral-500 sm:block">{session.user.email}</span>
          <button className="btn-ghost" onClick={() => supabase.auth.signOut()}>
            Salir
          </button>
        </div>
      </header>

      <nav className="mb-6 hidden gap-1 md:flex">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) =>
              `rounded-xl px-3 py-2 text-sm transition ${
                isActive ? "bg-neutral-800 text-white" : "text-neutral-400 hover:text-white"
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/contactos" element={<Contacts />} />
          <Route path="/gastos" element={<Expenses />} />
          <Route path="/chatcerbero" element={<Chat />} />
        </Routes>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-neutral-800 bg-neutral-950/95 backdrop-blur md:hidden">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-1 py-3 text-xs ${
                isActive ? "text-white" : "text-neutral-500"
              }`
            }
          >
            <span className="text-base">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function Onboarding({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("Mi casa");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    const { error } =
      mode === "create"
        ? await supabase.rpc("create_household", { house_name: name })
        : await supabase.rpc("join_household", { code });
    setBusy(false);
    if (error) setError(error.message);
    else onDone();
  }

  return (
    <div className="mx-auto grid min-h-full max-w-md place-items-center px-4">
      <div className="card w-full space-y-4">
        <h2 className="text-lg font-semibold">Tu hogar</h2>
        <p className="text-sm text-neutral-400">
          Crea un hogar nuevo o entra en uno con el código de invitación que te pasen.
        </p>
        <div className="flex gap-2">
          <button
            className={mode === "create" ? "btn flex-1" : "btn-ghost flex-1"}
            onClick={() => setMode("create")}
          >
            Crear
          </button>
          <button
            className={mode === "join" ? "btn flex-1" : "btn-ghost flex-1"}
            onClick={() => setMode("join")}
          >
            Unirme
          </button>
        </div>
        {mode === "create" ? (
          <div>
            <label className="label">Nombre</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        ) : (
          <div>
            <label className="label">Código</label>
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className="btn w-full" disabled={busy} onClick={submit}>
          {busy ? "Guardando…" : "Entrar"}
        </button>
        <button className="text-xs text-neutral-500" onClick={() => supabase.auth.signOut()}>
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
