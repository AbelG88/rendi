const CONCEPTS = ["alquiler", "luz", "gas", "expensas", "agua"];
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const period = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);

async function pbkdf2(pass, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, k, 256));
}
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const page = (title, body, status = 200, headers = {}) =>
  new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:system-ui;max-width:720px;margin:1rem auto;padding:0 1rem}input,button{font:inherit;padding:.5rem;margin:.2rem 0}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:.4rem;text-align:left}.ok{color:#080}.no{color:#b00}form.slot{border:1px solid #ddd;border-radius:8px;padding:.6rem;margin:.6rem 0}</style></head><body>${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const redirect = (to, headers = {}) => new Response(null, { status: 302, headers: { location: to, ...headers } });

async function tenantFromCookie(req, env) {
  const m = (req.headers.get("cookie") || "").match(/s=([^;]+)/);
  if (!m) return null;
  const [id, exp, sig] = m[1].split(".");
  if (!id || Date.now() > Number(exp) || sig !== (await hmac(env.SESSION_SECRET, `${id}.${exp}`))) return null;
  return env.DB.prepare("SELECT * FROM tenants WHERE id=?").bind(id).first();
}
function isAdmin(req, env) {
  const h = req.headers.get("authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  const [, p] = atob(h.slice(6)).split(/:(.*)/s);
  return p && p === env.ADMIN_PASSWORD;
}
const adminChallenge = () => new Response("Admin", { status: 401, headers: { "www-authenticate": 'Basic realm="admin"' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;

    // ---- Inquilino ----
    if (path === "/" || path === "/login") {
      if (req.method === "POST") {
        const f = await req.formData();
        const t = await env.DB.prepare("SELECT * FROM tenants WHERE username=?").bind(String(f.get("u")).trim().toLowerCase()).first();
        if (t && (await pbkdf2(String(f.get("p")), t.salt)) === t.pass_hash) {
          const exp = Date.now() + 30 * 864e5;
          const sig = await hmac(env.SESSION_SECRET, `${t.id}.${exp}`);
          return redirect("/mi", { "set-cookie": `s=${t.id}.${exp}.${sig}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000` });
        }
        return page("Ingresar", `<h2>Ingresar</h2><p class="no">Usuario o contraseña incorrectos.</p>${loginForm()}`, 401);
      }
      return page("Ingresar", `<h2>Comprobantes de alquiler</h2>${loginForm()}`);
    }
    if (path === "/mi") {
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const p = period();
      const { results } = await env.DB.prepare("SELECT concept,amount,filename FROM receipts WHERE tenant_id=? AND period=?").bind(t.id, p).all();
      const done = Object.fromEntries(results.map((r) => [r.concept, r]));
      const slots = CONCEPTS.map((c) => `<form class="slot" method="post" action="/subir" enctype="multipart/form-data">
<b>${c[0].toUpperCase() + c.slice(1)}</b> ${done[c] ? `<span class="ok">✔ cargado (${esc(done[c].filename)}${done[c].amount != null ? `, $${esc(done[c].amount)}` : ""})</span>` : `<span class="no">pendiente</span>`}<br>
<input type="hidden" name="concept" value="${c}">
<input type="file" name="file" accept="image/*,application/pdf" required>
<input type="number" name="amount" step="0.01" placeholder="Monto (opcional)">
<button>${done[c] ? "Reemplazar" : "Subir"}</button></form>`).join("");
      return page("Mis comprobantes", `<h2>Hola, ${esc(t.name)}</h2><p>Período: <b>${p}</b></p>${slots}`);
    }
    if (path === "/subir" && req.method === "POST") {
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const f = await req.formData();
      const concept = String(f.get("concept"));
      const file = f.get("file");
      if (!CONCEPTS.includes(concept) || !file || !file.size) return page("Error", "<p>Datos inválidos.</p><a href='/mi'>Volver</a>", 400);
      if (file.size > 10 * 1024 * 1024) return page("Error", "<p>Máximo 10 MB.</p><a href='/mi'>Volver</a>", 400);
      const p = period();
      const ext = (file.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
      const key = `${p}/${t.username}/${concept}${ext}`;
      await env.FILES.put(key, await file.arrayBuffer(), { metadata: { contentType: file.type } });
      const amt = f.get("amount") ? Number(f.get("amount")) : null;
      await env.DB.prepare(`INSERT INTO receipts(tenant_id,period,concept,amount,r2_key,filename) VALUES(?,?,?,?,?,?)
        ON CONFLICT(tenant_id,period,concept) DO UPDATE SET amount=excluded.amount,r2_key=excluded.r2_key,filename=excluded.filename,uploaded_at=CURRENT_TIMESTAMP`)
        .bind(t.id, p, concept, amt, key, file.name).run();
      return redirect("/mi");
    }
    if (path === "/salir") return redirect("/", { "set-cookie": "s=; Path=/; Max-Age=0" });

    // ---- Admin ----
    if (path.startsWith("/admin")) {
      if (!isAdmin(req, env)) return adminChallenge();
      if (path === "/admin/tenant" && req.method === "POST") {
        const f = await req.formData();
        const salt = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO tenants(name,unit,username,salt,pass_hash) VALUES(?,?,?,?,?)")
          .bind(String(f.get("name")), String(f.get("unit")), String(f.get("u")).trim().toLowerCase(), salt, await pbkdf2(String(f.get("p")), salt)).run();
        return redirect("/admin");
      }
      if (path.startsWith("/admin/file/")) {
        const r = await env.DB.prepare("SELECT r2_key,filename FROM receipts WHERE id=?").bind(path.split("/").pop()).first();
        const o = r && (await env.FILES.getWithMetadata(r.r2_key, "arrayBuffer"));
        if (!o) return new Response("No encontrado", { status: 404 });
        return new Response(o.value, { headers: { "content-type": o.metadata?.contentType || "application/octet-stream", "content-disposition": `inline; filename="${r.filename}"` } });
      }
      const p = url.searchParams.get("p") || period();
      const { results } = await env.DB.prepare(`SELECT t.name,t.unit,t.username,r.id,r.concept,r.amount,r.uploaded_at FROM tenants t LEFT JOIN receipts r ON r.tenant_id=t.id AND r.period=? ORDER BY t.name`).bind(p).all();
      if (path === "/admin/export") {
        const rows = [["inquilino", "unidad", "concepto", "monto", "subido"], ...results.filter((r) => r.id).map((r) => [r.name, r.unit, r.concept, r.amount ?? "", r.uploaded_at])];
        return new Response(rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), { headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="cierre-${p}.csv"` } });
      }
      const by = {};
      for (const r of results) { (by[r.username] ||= { name: r.name, unit: r.unit, c: {} }); if (r.id) by[r.username].c[r.concept] = r; }
      const rows = Object.values(by).map((t) => `<tr><td>${esc(t.name)}<br><small>${esc(t.unit)}</small></td>${CONCEPTS.map((c) => `<td>${t.c[c] ? `<a href="/admin/file/${t.c[c].id}" target="_blank" class="ok">✔${t.c[c].amount != null ? " $" + esc(t.c[c].amount) : ""}</a>` : `<span class="no">—</span>`}</td>`).join("")}</tr>`).join("");
      return page("Admin", `<h2>Cierre ${esc(p)}</h2><form><input name="p" value="${esc(p)}" pattern="\\d{4}-\\d{2}"><button>Ver</button> <a href="/admin/export?p=${esc(p)}">Exportar CSV</a></form>
<table><tr><th>Inquilino</th>${CONCEPTS.map((c) => `<th>${c}</th>`).join("")}</tr>${rows}</table>
<h3>Nuevo inquilino</h3><form method="post" action="/admin/tenant"><input name="name" placeholder="Nombre" required><input name="unit" placeholder="Unidad / dirección"><input name="u" placeholder="Usuario" required><input name="p" placeholder="Contraseña" required><button>Crear</button></form>`);
    }
    return new Response("No encontrado", { status: 404 });
  },
};
const loginForm = () => `<form method="post" action="/login"><input name="u" placeholder="Usuario" autocapitalize="none" required><br><input name="p" type="password" placeholder="Contraseña" required><br><button>Entrar</button></form>`;
