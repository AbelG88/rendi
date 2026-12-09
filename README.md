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

## Funciones

- Panel con filtros, honorarios (dueño vs gestión), liquidación y CSV.
- Pendientes con reclamos por WhatsApp / mail y conteo de reclamos.
- Carga manual desde el admin (con o sin archivo).
- Descarga de comprobantes con nombre `{inquilino} - {concepto} - {mes} - {año}` (editable).
- Config (`/admin/config`): % de honorarios, conceptos, vencimiento, mensaje de reclamo, nombre de archivo, mail de avisos.
- Avisos por mail: se envían vía Resend si existe el secret `RESEND_API_KEY` (`npx wrangler secret put RESEND_API_KEY`). Sin él, no se envía nada.

Migraciones en `migrations/` (aplicar en orden sobre una base existente).
