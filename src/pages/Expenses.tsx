import { useEffect, useMemo, useState } from "react";
import { euros, supabase, toCents } from "../lib/supabase";

interface Expense {
  id: string;
  supplier: string;
  description: string | null;
  category: string;
  amount_cents: number;
  paid_at: string;
  status: "paid" | "pending";
  recurrence: string;
}

const CATEGORIES = [
  "luz",
  "agua",
  "gas",
  "internet",
  "comunidad",
  "hipoteca",
  "seguros",
  "jardineria",
  "fontaneria",
  "limpieza",
  "supermercado",
  "otros",
];

const today = () => new Date().toISOString().slice(0, 10);

const EMPTY = { supplier: "", amount: "", category: "otros", paid_at: today(), status: "paid", description: "" };

export default function Expenses() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [error, setError] = useState("");

  async function load() {
    const start = `${month}-01`;
    const [year, monthNumber] = month.split("-").map(Number);
    const end = new Date(year, monthNumber, 0).toISOString().slice(0, 10);
    const { data } = await supabase
      .from("expenses")
      .select("*")
      .gte("paid_at", start)
      .lte("paid_at", end)
      .order("paid_at", { ascending: false });
    setExpenses((data as Expense[]) ?? []);
  }

  useEffect(() => {
    load();
  }, [month]);

  const total = useMemo(() => expenses.reduce((sum, row) => sum + row.amount_cents, 0), [expenses]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const amount = Number(form.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Importe inválido");
      return;
    }
    const { error } = await supabase.from("expenses").insert({
      supplier: form.supplier.trim(),
      description: form.description.trim() || null,
      category: form.category,
      amount_cents: toCents(amount),
      paid_at: form.paid_at,
      status: form.status,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setForm({ ...EMPTY, paid_at: today() });
    setOpen(false);
    load();
  }

  async function remove(id: string) {
    await supabase.from("expenses").delete().eq("id", id);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <button className="btn whitespace-nowrap" onClick={() => setOpen(!open)}>
          {open ? "Cerrar" : "Añadir"}
        </button>
      </div>

      <div className="card flex items-baseline justify-between">
        <span className="text-xs uppercase tracking-wide text-neutral-500">Total del mes</span>
        <span className="text-2xl font-semibold tabular-nums">{euros(total)}</span>
      </div>

      {open && (
        <form className="card grid gap-3 sm:grid-cols-2" onSubmit={save}>
          <div>
            <label className="label">Proveedor</label>
            <input
              className="input"
              required
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Importe (€)</label>
            <input
              className="input"
              required
              inputMode="decimal"
              placeholder="42,50"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Categoría</label>
            <select
              className="input"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {CATEGORIES.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Fecha</label>
            <input
              className="input"
              type="date"
              value={form.paid_at}
              onChange={(e) => setForm({ ...form, paid_at: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Estado</label>
            <select
              className="input"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="paid">Pagado</option>
              <option value="pending">Pendiente</option>
            </select>
          </div>
          <div>
            <label className="label">Detalle</label>
            <input
              className="input"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          {error && <p className="text-sm text-red-400 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <button className="btn w-full">Guardar gasto</button>
          </div>
        </form>
      )}

      <ul className="divide-y divide-neutral-800 overflow-hidden rounded-2xl border border-neutral-800">
        {expenses.map((expense) => (
          <li key={expense.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{expense.supplier}</p>
              <p className="text-xs text-neutral-500">
                {new Date(expense.paid_at).toLocaleDateString("es-ES")} · {expense.category}
                {expense.status === "pending" && " · pendiente"}
              </p>
            </div>
            <span className="text-sm tabular-nums">{euros(expense.amount_cents)}</span>
            <button className="text-xs text-neutral-600 hover:text-red-400" onClick={() => remove(expense.id)}>
              ✕
            </button>
          </li>
        ))}
      </ul>

      {expenses.length === 0 && <p className="text-sm text-neutral-500">Sin gastos en este mes.</p>}
    </div>
  );
}
