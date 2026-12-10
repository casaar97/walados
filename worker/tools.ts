import type { SupabaseClient } from "@supabase/supabase-js";
import type { ToolDef } from "./llm";

export const TOOLS: ToolDef[] = [
  {
    name: "buscar_contactos",
    description: "Busca contactos del hogar por nombre u oficio. Devuelve telefono, email y notas.",
    parameters: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte del nombre o del oficio. Vacio devuelve todos." },
      },
      required: ["texto"],
    },
  },
  {
    name: "listar_gastos",
    description: "Lista gastos entre dos fechas. Importes en euros.",
    parameters: {
      type: "object",
      properties: {
        desde: { type: "string", description: "Fecha ISO YYYY-MM-DD. Opcional." },
        hasta: { type: "string", description: "Fecha ISO YYYY-MM-DD. Opcional." },
        categoria: { type: "string", description: "Categoria exacta del gasto. Opcional." },
        limite: { type: "number", description: "Maximo de filas. Por defecto 50." },
      },
    },
  },
  {
    name: "resumen_gastos",
    description: "Suma los gastos por categoria entre dos fechas y devuelve el total.",
    parameters: {
      type: "object",
      properties: {
        desde: { type: "string", description: "Fecha ISO YYYY-MM-DD. Opcional." },
        hasta: { type: "string", description: "Fecha ISO YYYY-MM-DD. Opcional." },
      },
    },
  },
  {
    name: "crear_gasto",
    description: "Crea un gasto. Usalo solo cuando el usuario pida apuntarlo de forma explicita.",
    parameters: {
      type: "object",
      properties: {
        proveedor: { type: "string", description: "Quien cobra." },
        importe_euros: { type: "number", description: "Importe total en euros, con decimales." },
        categoria: { type: "string", description: "luz, agua, gas, internet, comunidad, jardineria, fontaneria, otros..." },
        fecha: { type: "string", description: "Fecha ISO YYYY-MM-DD. Por defecto hoy." },
        descripcion: { type: "string", description: "Detalle corto. Opcional." },
      },
      required: ["proveedor", "importe_euros"],
    },
  },
];

const SYSTEM = `Eres Chatcerbero, el asistente de WaladOS, la app de casa del usuario.
Contestas en espanol de Espana, breve y directo.
Solo hablas de los datos del hogar: contactos, gastos, facturas y la propia app.
Usa las herramientas para leer datos reales. Nunca inventes un contacto ni un importe.
Si una herramienta devuelve vacio, dilo. No rellenes huecos.
Los importes van en centimos en la base de datos y en euros en tus respuestas.
Antes de crear un gasto, repite proveedor e importe en una linea y espera confirmacion,
salvo que el usuario ya lo haya confirmado en el mensaje.`;

export function systemPrompt(householdName: string): string {
  return `${SYSTEM}\nHogar actual: ${householdName}.`;
}

export async function runTool(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case "buscar_contactos": {
      const text = String(args.texto ?? "").trim();
      let query = db.from("contacts").select("name, trade, phone, email, notes").order("name").limit(20);
      if (text) query = query.or(`name.ilike.%${text}%,trade.ilike.%${text}%`);
      const { data, error } = await query;
      if (error) throw error;
      return JSON.stringify(data ?? []);
    }

    case "listar_gastos": {
      const limit = Math.min(Number(args.limite ?? 50) || 50, 200);
      let query = db
        .from("expenses")
        .select("supplier, description, category, amount_cents, paid_at, status, recurrence")
        .order("paid_at", { ascending: false })
        .limit(limit);
      if (args.desde) query = query.gte("paid_at", String(args.desde));
      if (args.hasta) query = query.lte("paid_at", String(args.hasta));
      if (args.categoria) query = query.eq("category", String(args.categoria));
      const { data, error } = await query;
      if (error) throw error;
      return JSON.stringify(
        (data ?? []).map((row) => ({ ...row, amount_eur: (row.amount_cents as number) / 100 })),
      );
    }

    case "resumen_gastos": {
      let query = db.from("expenses").select("category, amount_cents, paid_at");
      if (args.desde) query = query.gte("paid_at", String(args.desde));
      if (args.hasta) query = query.lte("paid_at", String(args.hasta));
      const { data, error } = await query;
      if (error) throw error;
      const byCategory = new Map<string, number>();
      let total = 0;
      for (const row of data ?? []) {
        const cents = Number(row.amount_cents ?? 0);
        total += cents;
        byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + cents);
      }
      return JSON.stringify({
        total_eur: total / 100,
        por_categoria: Object.fromEntries([...byCategory].map(([k, v]) => [k, v / 100])),
      });
    }

    case "crear_gasto": {
      const euros = Number(args.importe_euros);
      if (!Number.isFinite(euros) || euros <= 0) throw new Error("importe invalido");
      const { data, error } = await db
        .from("expenses")
        .insert({
          supplier: String(args.proveedor ?? "sin proveedor"),
          description: args.descripcion ? String(args.descripcion) : null,
          category: String(args.categoria ?? "otros"),
          amount_cents: Math.round(euros * 100),
          paid_at: args.fecha ? String(args.fecha) : new Date().toISOString().slice(0, 10),
        })
        .select("id, supplier, amount_cents, paid_at")
        .single();
      if (error) throw error;
      return JSON.stringify(data);
    }

    default:
      throw new Error(`herramienta desconocida: ${name}`);
  }
}
