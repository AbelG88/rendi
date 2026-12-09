# Rendi

Portal para que los inquilinos suban cada mes sus comprobantes (alquiler, luz, gas, expensas, agua) en casillas fijas. El administrador ve el estado del cierre y exporta un CSV.

Stack: Cloudflare Worker + D1 (datos) + KV (archivos).

## Desplegar

```bash
npx wrangler d1 create rendi          # copiar database_id a wrangler.jsonc
npx wrangler kv namespace create FILES   # copiar id a wrangler.jsonc
npx wrangler d1 execute rendi --remote --file=schema.sql
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler deploy
```

Admin: `/admin` (usuario cualquiera, contraseña = `ADMIN_PASSWORD`).
