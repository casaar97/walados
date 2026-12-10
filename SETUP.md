# Puesta en marcha

Tres cosas solo las puede hacer el dueño de las cuentas. Ninguna clave va por el chat.

## 1. Supabase

1. Crea un proyecto en <https://supabase.com/dashboard>. El plan gratis llega de sobra.
2. **Project Settings → API**: copia `Project URL` y `anon public key`.
3. Crea el fichero `.env` en la raíz:

```bash
cp .env.example .env
```

```dotenv
VITE_SUPABASE_URL=https://tuproyecto.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

4. Aplica el esquema. Necesita el CLI (`npm i -g supabase`) y la contraseña de la base de
   datos. No necesita Docker, porque va contra el proyecto alojado:

```bash
npx supabase link --project-ref tuproyecto
npx supabase db push
```

5. **Authentication → Providers → Email**: para probar rápido, desactiva
   "Confirm email". Si lo dejas activo, cada cuenta nueva tiene que confirmar por correo.

## 2. Secretos del Worker

En local van en `.dev.vars` (ignorado por git). En producción, con `wrangler secret put`.

```dotenv
# .dev.vars
SUPABASE_URL=https://tuproyecto.supabase.co
SUPABASE_ANON_KEY=eyJ...
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=...
OPENROUTER_API_KEY=sk-or-...
OLLAMA_BASE_URL=http://127.0.0.1:11434
```

Solo hace falta la clave del proveedor que vayas a usar.

## 3. Cloudflare

```bash
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put OPENAI_API_KEY
npm run deploy
```

Queda en `https://walados.<tu-subdominio>.workers.dev`.

### Tunnel

Cloudflare Tunnel solo sirve si algún día quieres publicar algo que corre **en tu casa**
(una impresora, un NAS). La app en Workers ya está publicada y no necesita túnel. Si lo
montas de todas formas:

```bash
cloudflared tunnel create walados
cloudflared tunnel route dns walados casa.tudominio.com
```

## Comprobar que la seguridad está bien

Con dos cuentas en hogares distintos, esta consulta tiene que devolver solo las filas del
hogar de quien pregunta:

```sql
select count(*) from public.expenses;
```

Si devuelve las del otro hogar, falta una política RLS. No lo dejes pasar.
