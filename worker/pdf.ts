import { extractText, getDocumentProxy } from "unpdf";
import { completeText, type Env, type Provider } from "./llm";

export interface ExtractedInvoice {
  proveedor?: string;
  fecha?: string;
  base_cents?: number;
  vat_cents?: number;
  total_cents?: number;
  categoria?: string;
}

const PROMPT = `Eres un extractor de facturas espanolas. Devuelve SOLO un objeto JSON valido, sin texto alrededor.
Claves: proveedor (string), fecha (YYYY-MM-DD), base_cents (entero, sin IVA), vat_cents (entero),
total_cents (entero), categoria (string corta en minusculas).
Importes en centimos. Si un dato no aparece, omitelo. No inventes.`;

/** Saca el texto de un PDF. Funciona con capa de texto; un escaneo devuelve poco o nada. */
export async function pdfToText(bytes: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return (Array.isArray(text) ? text.join("\n") : text).slice(0, 20_000);
}

/** Pide al modelo que convierta el texto en campos. Devuelve lo que se haya podido leer. */
export async function readInvoice(
  env: Env,
  provider: Provider,
  model: string,
  text: string,
): Promise<ExtractedInvoice> {
  if (text.trim().length < 30) {
    return {};
  }
  const raw = await completeText(env, provider, model, PROMPT, text);
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) return {};
  try {
    return JSON.parse(raw.slice(start, end + 1)) as ExtractedInvoice;
  } catch {
    return {};
  }
}
