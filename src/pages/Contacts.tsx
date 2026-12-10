import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

interface Contact {
  id: string;
  name: string;
  trade: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

const EMPTY = { name: "", trade: "", phone: "", email: "", notes: "" };

export default function Contacts() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const { data } = await supabase.from("contacts").select("*").order("name");
    setContacts((data as Contact[]) ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(() => {
    const text = filter.trim().toLowerCase();
    if (!text) return contacts;
    return contacts.filter((contact) =>
      [contact.name, contact.trade, contact.phone].some((value) => value?.toLowerCase().includes(text)),
    );
  }, [contacts, filter]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const { error } = await supabase.from("contacts").insert({
      name: form.name.trim(),
      trade: form.trade.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      notes: form.notes.trim() || null,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setForm(EMPTY);
    setOpen(false);
    load();
  }

  async function remove(id: string) {
    await supabase.from("contacts").delete().eq("id", id);
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3">
        <input
          className="input"
          placeholder="Buscar por nombre u oficio"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button className="btn whitespace-nowrap" onClick={() => setOpen(!open)}>
          {open ? "Cerrar" : "Añadir"}
        </button>
      </div>

      {open && (
        <form className="card grid gap-3 sm:grid-cols-2" onSubmit={save}>
          <div>
            <label className="label">Nombre</label>
            <input
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Oficio</label>
            <input
              className="input"
              placeholder="Fontanero, jardinero…"
              value={form.trade}
              onChange={(e) => setForm({ ...form, trade: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Teléfono</label>
            <input
              className="input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Email</label>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Notas</label>
            <textarea
              className="input"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          {error && <p className="text-sm text-red-400 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <button className="btn w-full">Guardar contacto</button>
          </div>
        </form>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {visible.map((contact) => (
          <li key={contact.id} className="card flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{contact.name}</p>
                {contact.trade && <p className="text-xs uppercase tracking-wide text-neutral-500">{contact.trade}</p>}
              </div>
              <button className="text-xs text-neutral-600 hover:text-red-400" onClick={() => remove(contact.id)}>
                Borrar
              </button>
            </div>
            {contact.phone && (
              <a className="text-sm text-neutral-300 hover:text-white" href={`tel:${contact.phone}`}>
                {contact.phone}
              </a>
            )}
            {contact.email && (
              <a className="truncate text-sm text-neutral-400 hover:text-white" href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
            )}
            {contact.notes && <p className="text-sm text-neutral-500">{contact.notes}</p>}
          </li>
        ))}
      </ul>

      {visible.length === 0 && <p className="text-sm text-neutral-500">Todavía no hay contactos.</p>}
    </div>
  );
}
