import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { euros, supabase } from "../lib/supabase";

interface Row {
  supplier: string;
  category: string;
  amount_cents: number;
  paid_at: string;
}

export default function Home() {
  const [rows, setRows] = useState<Row[]>([]);
  const [contacts, setContacts] = useState(0);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const start = new Date();
    const first = new Date(start.getFullYear(), start.getMonth(), 1).toISOString().slice(0, 10);

    Promise.all([
      supabase.from("expenses").select("supplier, category, amount_cents, paid_at").gte("paid_at", first),
      supabase.from("contacts").select("id", { count: "exact", head: true }),
      supabase.from("expenses").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]).then(([expenses, contactCount, pendingCount]) => {
      setRows((expenses.data as Row[]) ?? []);
      setContacts(contactCount.count ?? 0);
      setPending(pendingCount.count ?? 0);
      setLoading(false);
    });
  }, []);

  const total = rows.reduce((sum, row) => sum + row.amount_cents, 0);
  const byCategory = new Map<string, number>();
  for (const row of rows) byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.amount_cents);
  const top = [...byCategory].sort((a, b) => b[1] - a[1]).slice(0, 5);

  const month = new Date().toLocaleDateString("es-ES", { month: "long", year: "numeric" });

  return (
    <div className="space-y-6">
      <section className="card">
        <p className="text-xs uppercase tracking-wide text-neutral-500">Gasto de {month}</p>
        <p className="mt-2 text-4xl font-semibold tabular-nums">{loading ? "—" : euros(total)}</p>
        <p className="mt-1 text-sm text-neutral-500">{rows.length} movimientos este mes</p>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Contactos</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{contacts}</p>
        </div>
        <div className="card">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Pagos pendientes</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{pending}</p>
        </div>
        <Link to="/chatcerbero" className="card transition hover:border-neutral-700">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Pregúntale a</p>
          <p className="mt-1 text-2xl font-semibold">Chatcerbero</p>
          <p className="mt-1 text-xs text-neutral-500">"¿Cuánto llevo en luz este año?"</p>
        </Link>
      </section>

      <section className="card">
        <h2 className="mb-4 text-sm font-medium text-neutral-300">Dónde se va el dinero</h2>
        {top.length === 0 ? (
          <p className="text-sm text-neutral-500">Sin gastos este mes todavía.</p>
        ) : (
          <ul className="space-y-3">
            {top.map(([category, cents]) => (
              <li key={category}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="capitalize text-neutral-300">{category}</span>
                  <span className="tabular-nums text-neutral-400">{euros(cents)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-neutral-800">
                  <div
                    className="h-1.5 rounded-full bg-neutral-300"
                    style={{ width: `${Math.max(4, (cents / total) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
