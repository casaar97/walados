# AGENTS.md

Rules for this repository.

## What this is

WaladOS is the household web app: contacts, expenses, invoices and a chat over the data.
It runs on Cloudflare Workers and stores everything in Supabase.

## Hard rules

- Money is stored as integer cents. Never a float, never a decimal string in the database.
- Every table row belongs to a `household_id`. A new table without it breaks the model.
- Every table has RLS enabled and a policy using `public.current_household_id()`.
  A table without RLS is a data leak between households.
- The Worker never uses the `service_role` key. It forwards the user JWT so RLS applies.
- LLM keys live in Worker secrets. They never reach the browser.
- A written change (an expense, a contact) is confirmed by the user before it is saved.

## Layout

| Path | Content |
|---|---|
| `supabase/migrations/` | SQL. One file per change, numbered. |
| `worker/` | Hono app: auth, chat, PDF extraction, tools. |
| `worker/llm.ts` | One adapter per provider. Add a provider here. |
| `worker/tools.ts` | Tools the chat can call. Add a tool here. |
| `src/pages/` | One file per screen. |
| `src/lib/supabase.ts` | Client, money helpers. |

## Style

- Spanish in the interface. English in code, comments and commits.
- Short files. A page stays under 200 lines.
- No new dependency without a reason written in the commit body.
