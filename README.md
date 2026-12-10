# WaladOS

El sistema operativo de casa. Contactos, gastos y facturas en un sitio, con un chat que
sabe leerlos.

- **Inicio** — gasto del mes, dónde se va el dinero, pagos pendientes.
- **Contactos** — fontanero, jardinero, quien sea, con teléfono y notas.
- **Gastos** — alta manual, categorías, meses, estado pagado o pendiente.
- **Chatcerbero** — preguntas en lenguaje natural sobre tus propios datos.

## Cómo está montado

```
navegador ──▶ Cloudflare Workers (Hono + React)
                    │
                    ├──▶ Supabase (Postgres + Auth + RLS + Storage)
                    └──▶ proveedor LLM (chat y lectura de facturas)
```

- El navegador habla con Supabase directamente. La seguridad la ponen las políticas RLS,
  no el servidor.
- El Worker solo existe para dos cosas: esconder las claves de los modelos y sacar el
  texto de los PDF.
- Los datos de un hogar son invisibles para los demás. Todo lleva `household_id` y una
  política RLS.
- Los importes se guardan en **céntimos, enteros**. Nunca en coma flotante.

## Stack

React 19 · Vite · Tailwind 4 · Hono · Cloudflare Workers · Supabase · unpdf

## Arrancar

Lee [SETUP.md](./SETUP.md). Son tres cosas que solo puede hacer el dueño de las cuentas.

```bash
cp .env.example .env    # rellena URL y anon key de Supabase
npm install
npm run dev
```

## Proveedores de LLM

`openai`, `anthropic`, `google`, `openrouter` y `ollama` (local). Se elige en la propia
pantalla de Chatcerbero y se guarda por hogar. Las claves van como secretos del Worker:

```bash
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put GOOGLE_API_KEY
npx wrangler secret put OPENROUTER_API_KEY
```

## Estado

Fase 0 y 1 hechas: esquema, RLS, auth, contactos, gastos, resumen y chat con herramientas.
Pendiente: subida de facturas a Storage, lectura de PDF en pantalla con revisión, gastos
recurrentes y avisos de vencimiento.
