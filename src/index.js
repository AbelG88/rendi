const CONCEPTS = ["alquiler", "luz", "gas", "expensas", "agua"];
const ICON = { alquiler: "🏠", luz: "💡", gas: "🔥", expensas: "🏢", agua: "💧" };
const LABEL = { alquiler: "Alquiler", luz: "Luz", gas: "Gas", expensas: "Expensas", agua: "Agua" };
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const period = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
const periodLabel = (p) => `${MESES[Number(p.slice(5, 7)) - 1] || p} ${p.slice(0, 4)}`;

async function pbkdf2(pass, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, k, 256));
}
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

const CSS = `
:root{--bg:#f4f5fb;--card:#fff;--brand:#4f46e5;--brand-d:#4338ca;--brand-l:#eef2ff;--ok:#15803d;--ok-l:#dcfce7;--warn:#b45309;--warn-l:#fef3c7;--tx:#111827;--mu:#6b7280;--bd:#e5e7eb}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{background:var(--card);border-bottom:1px solid var(--bd);position:sticky;top:0;z-index:5}
.bar{max-width:880px;margin:0 auto;padding:.6rem 1rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap}
.logo{display:flex;align-items:center;gap:.5rem;font-weight:800;font-size:1.25rem;color:var(--brand);text-decoration:none}
.logo i{background:var(--brand);color:#fff;border-radius:10px;width:32px;height:32px;display:grid;place-items:center;font-style:normal;font-size:1.1rem}
nav{margin-left:auto;display:flex;gap:.25rem;flex-wrap:wrap}
nav a{padding:.4rem .8rem;border-radius:999px;color:var(--mu);text-decoration:none;font-weight:600;font-size:.95rem}
nav a:hover{background:var(--brand-l);color:var(--brand)}
nav a.on{background:var(--brand-l);color:var(--brand)}
main{max-width:880px;margin:0 auto;padding:1.25rem 1rem 3rem}
h1{font-size:1.6rem;margin:.2rem 0 .2rem}h2{font-size:1.2rem;margin:1.5rem 0 .5rem}
.sub{color:var(--mu);margin:0 0 1rem}
.card{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:1rem 1.1rem;margin:.75rem 0;box-shadow:0 1px 2px rgba(0,0,0,.03)}
.card.done{border-color:#86efac;background:#f7fef9}
.row{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}
.ico{font-size:1.6rem}.grow{flex:1}.name{font-weight:700;font-size:1.05rem}
.badge{display:inline-block;padding:.15rem .6rem;border-radius:999px;font-size:.8rem;font-weight:700}
.badge.ok{background:var(--ok-l);color:var(--ok)}.badge.no{background:var(--warn-l);color:var(--warn)}
.progress{height:10px;background:#e0e7ff;border-radius:99px;overflow:hidden;margin:.5rem 0 1rem}
.progress b{display:block;height:100%;background:var(--brand);border-radius:99px}
input,button,.btn{font:inherit}
input[type=text],input[type=password],input[type=number],input:not([type]){width:100%;padding:.65rem .8rem;border:1px solid var(--bd);border-radius:10px;background:#fff;margin:.25rem 0}
input:focus{outline:2px solid var(--brand);border-color:transparent}
input[type=file]{width:100%;margin:.4rem 0;padding:.4rem;border:1px dashed #c7d2fe;border-radius:10px;background:var(--brand-l)}
input[type=file]::file-selector-button{background:var(--brand);color:#fff;border:0;border-radius:8px;padding:.45rem .8rem;margin-right:.7rem;font-weight:600;cursor:pointer}
button,.btn{background:var(--brand);color:#fff;border:0;border-radius:10px;padding:.65rem 1.1rem;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}
button:hover,.btn:hover{background:var(--brand-d)}
button:disabled{opacity:.6}
.btn.sec{background:#fff;color:var(--brand);border:1px solid #c7d2fe}
.grid{display:grid;gap:.5rem}@media(min-width:640px){.grid.two{grid-template-columns:1fr 1fr}.grid.f{grid-template-columns:2fr 2fr 1.5fr 1.5fr auto;align-items:end}}
.tw{overflow-x:auto;border:1px solid var(--bd);border-radius:16px;background:#fff}
table{border-collapse:collapse;width:100%;min-width:560px}th,td{padding:.65rem .7rem;text-align:center;border-bottom:1px solid var(--bd)}
th:first-child,td:first-child{text-align:left}th{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;color:var(--mu);background:#fafafa}
tr:last-child td{border-bottom:0}
td a{color:var(--ok);font-weight:700;text-decoration:none;background:var(--ok-l);padding:.15rem .5rem;border-radius:8px;white-space:nowrap}
td .miss{color:#d1d5db}.small{font-size:.85rem;color:var(--mu)}
.steps{counter-reset:s;list-style:none;padding:0}
.steps li{counter-increment:s;position:relative;padding:.8rem 1rem .8rem 3.2rem;background:#fff;border:1px solid var(--bd);border-radius:14px;margin:.6rem 0}
.steps li:before{content:counter(s);position:absolute;left:.9rem;top:.75rem;width:1.6rem;height:1.6rem;border-radius:50%;background:var(--brand);color:#fff;font-weight:800;display:grid;place-items:center;font-size:.9rem}
details{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:.7rem 1rem;margin:.5rem 0}summary{font-weight:700;cursor:pointer}
.err{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;border-radius:10px;padding:.6rem .8rem;margin:.6rem 0}
.hero{max-width:420px;margin:2rem auto}
.hero .card{padding:1.4rem}.center{text-align:center}
.tip{background:var(--brand-l);border-radius:12px;padding:.7rem 1rem;color:#3730a3;margin:.8rem 0}
code{background:#f3f4f6;padding:.1rem .35rem;border-radius:6px;font-size:.9em}
`;
const SCRIPT = `document.addEventListener('submit',e=>{const b=e.target.querySelector('button');if(b){b.disabled=true;b.textContent='Enviando…'}});`;

function layout(title, body, { nav = [], status = 200, headers = {}, home = "/" } = {}) {
  const links = nav.map(([href, text, on]) => `<a href="${href}"${on ? ' class="on"' : ""}>${text}</a>`).join("");
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#4f46e5"><title>${esc(title)} · Rendi</title><style>${CSS}</style></head><body>
<header><div class="bar"><a class="logo" href="${home}"><i>R</i>Rendi</a><nav>${links}</nav></div></header><main>${body}</main><script>${SCRIPT}</script></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
}
const redirect = (to, headers = {}) => new Response(null, { status: 302, headers: { location: to, ...headers } });
const tenantNav = (on) => [["/mi", "📄 Mis comprobantes", on === "mi"], ["/ayuda", "❓ Cómo funciona", on === "ayuda"], ["/salir", "Salir"]];
const adminNav = (on) => [["/admin", "📊 Cierre del mes", on === "cierre"], ["/admin/ayuda", "❓ Cómo funciona", on === "ayuda"]];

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
const adminChallenge = () => new Response("Admin", { status: 401, headers: { "www-authenticate": 'Basic realm="Rendi admin"' } });

const loginForm = (err) => `<div class="hero"><div class="card"><div class="center"><div class="ico">🧾</div><h1>Tus comprobantes, ordenados</h1><p class="sub">Ingresá con el usuario que te dio la administración.</p></div>
${err ? `<div class="err">${err}</div>` : ""}
<form method="post" action="/login"><label class="small">Usuario</label><input name="u" autocapitalize="none" autocomplete="username" required>
<label class="small">Contraseña</label><input name="p" type="password" autocomplete="current-password" required>
<button style="width:100%;margin-top:.6rem">Entrar</button></form>
<p class="small center" style="margin-top:1rem">¿Primera vez? Pedile tus datos de acceso a la administración.</p></div></div>`;

const ayudaInquilino = () => `<h1>Cómo funciona</h1><p class="sub">Subir tus comprobantes lleva un minuto por mes.</p>
<ol class="steps">
<li><b>Ingresá</b> con tu usuario y contraseña. Te quedás conectado en tu celular durante 30 días.</li>
<li><b>Elegí la casilla</b> que corresponde: 🏠 Alquiler, 💡 Luz, 🔥 Gas, 🏢 Expensas o 💧 Agua.</li>
<li><b>Subí el comprobante</b>: sacale una foto o elegí un PDF (hasta 10 MB). Si querés, anotá el monto pagado.</li>
<li><b>Listo</b>: la casilla se pone en verde ✔. Si te equivocaste, podés <b>reemplazarlo</b> subiendo otro.</li>
</ol>
<div class="tip">Cada mes arranca con las casillas vacías. Cuando termines las 5, la barra de avance se completa.</div>
<h2>Preguntas frecuentes</h2>
<details><summary>¿Puedo usarlo desde el celular?</summary><p>Sí, está pensado para eso. Al tocar “Elegir archivo” podés abrir la cámara.</p></details>
<details><summary>¿Quién ve mis comprobantes?</summary><p>Solo vos y la administración.</p></details>
<details><summary>Un servicio no me corresponde este mes</summary><p>Dejá esa casilla vacía y avisale a la administración.</p></details>
<details><summary>Me olvidé la contraseña</summary><p>Pedile a la administración que te genere una nueva.</p></details>
<p><a class="btn" href="/mi">Ir a mis comprobantes</a></p>`;

const ayudaAdmin = (origin) => `<h1>Cómo funciona (administración)</h1><p class="sub">Guía rápida para el cierre mensual.</p>
<ol class="steps">
<li><b>Creá a cada inquilino</b> en “Cierre del mes”, abajo de todo: nombre, unidad, usuario y una contraseña inicial.</li>
<li><b>Pasale los datos</b>: la dirección <code>${esc(origin)}</code>, su usuario y su contraseña.</li>
<li><b>Los inquilinos suben</b> cada mes sus comprobantes en 5 casillas (alquiler, luz, gas, expensas, agua).</li>
<li><b>Seguí el avance</b> en “Cierre del mes”: ✔ verde = recibido, guion = falta. Tocá un ✔ para abrir el comprobante.</li>
<li><b>Cerrá el mes</b> con “Exportar CSV” y llevalo a tu Excel. Podés ver meses anteriores cambiando el período (formato <code>2026-12</code>).</li>
</ol>
<div class="tip">Si un inquilino sube un archivo equivocado, puede reemplazarlo solo. El monto es opcional y lo carga el propio inquilino.</div>
<h2>Importante</h2>
<details><summary>Dónde se guardan los archivos</summary><p>Por ahora en el almacenamiento de Rendi (Cloudflare). El volcado automático a Drive y planilla es el próximo paso.</p></details>
<details><summary>Cambiar una contraseña</summary><p>Todavía no hay pantalla para eso: se resuelve a mano por ahora.</p></details>
<p><a class="btn" href="/admin">Ir al cierre del mes</a></p>`;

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
        return layout("Ingresar", loginForm("Usuario o contraseña incorrectos."), { status: 401 });
      }
      return layout("Ingresar", loginForm(), { nav: [["/ayuda", "❓ Cómo funciona"]] });
    }
    if (path === "/ayuda") {
      const t = await tenantFromCookie(req, env);
      return layout("Cómo funciona", ayudaInquilino(), { nav: t ? tenantNav("ayuda") : [["/", "Ingresar"]] });
    }
    if (path === "/mi") {
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const p = period();
      const { results } = await env.DB.prepare("SELECT concept,amount,filename FROM receipts WHERE tenant_id=? AND period=?").bind(t.id, p).all();
      const done = Object.fromEntries(results.map((r) => [r.concept, r]));
      const n = CONCEPTS.filter((c) => done[c]).length;
      const slots = CONCEPTS.map((c) => `<form class="card${done[c] ? " done" : ""}" method="post" action="/subir" enctype="multipart/form-data">
<div class="row"><span class="ico">${ICON[c]}</span><div class="grow"><div class="name">${LABEL[c]}</div>${done[c] ? `<div class="small">${esc(done[c].filename)}${done[c].amount != null ? ` · $${esc(done[c].amount)}` : ""}</div>` : ""}</div>
<span class="badge ${done[c] ? "ok" : "no"}">${done[c] ? "✔ Recibido" : "Pendiente"}</span></div>
<input type="hidden" name="concept" value="${c}">
<input type="file" name="file" accept="image/*,application/pdf" required>
<div class="row"><input type="number" name="amount" step="0.01" placeholder="Monto pagado (opcional)" style="flex:1;min-width:150px"><button>${done[c] ? "Reemplazar" : "Subir"}</button></div></form>`).join("");
      return layout("Mis comprobantes", `<h1>Hola, ${esc(t.name)} 👋</h1><p class="sub">${periodLabel(p)}${t.unit ? " · " + esc(t.unit) : ""}</p>
<div class="small"><b>${n} de ${CONCEPTS.length}</b> comprobantes cargados</div><div class="progress"><b style="width:${(n / CONCEPTS.length) * 100}%"></b></div>${slots}`, { nav: tenantNav("mi") });
    }
    if (path === "/subir" && req.method === "POST") {
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const f = await req.formData();
      const concept = String(f.get("concept"));
      const file = f.get("file");
      const bad = (m) => layout("Error", `<div class="err">${m}</div><a class="btn" href="/mi">Volver</a>`, { nav: tenantNav("mi"), status: 400 });
      if (!CONCEPTS.includes(concept) || !file || !file.size) return bad("No se pudo leer el archivo. Probá de nuevo.");
      if (file.size > 10 * 1024 * 1024) return bad("El archivo supera los 10 MB.");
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
      if (path === "/admin/ayuda") return layout("Cómo funciona", ayudaAdmin(url.origin), { nav: adminNav("ayuda"), home: "/admin" });
      if (path === "/admin/tenant" && req.method === "POST") {
        const f = await req.formData();
        const salt = crypto.randomUUID();
        try {
          await env.DB.prepare("INSERT INTO tenants(name,unit,username,salt,pass_hash) VALUES(?,?,?,?,?)")
            .bind(String(f.get("name")), String(f.get("unit")), String(f.get("u")).trim().toLowerCase(), salt, await pbkdf2(String(f.get("p")), salt)).run();
        } catch (e) {
          return layout("Error", `<div class="err">Ese usuario ya existe. Elegí otro.</div><a class="btn" href="/admin">Volver</a>`, { nav: adminNav("cierre"), home: "/admin", status: 400 });
        }
        return redirect("/admin");
      }
      if (path.startsWith("/admin/file/")) {
        const r = await env.DB.prepare("SELECT r2_key,filename FROM receipts WHERE id=?").bind(path.split("/").pop()).first();
        const o = r && (await env.FILES.getWithMetadata(r.r2_key, "arrayBuffer"));
        if (!o) return new Response("No encontrado", { status: 404 });
        return new Response(o.value, { headers: { "content-type": o.metadata?.contentType || "application/octet-stream", "content-disposition": `inline; filename="${encodeURIComponent(r.filename)}"` } });
      }
      const p = /^\d{4}-\d{2}$/.test(url.searchParams.get("p") || "") ? url.searchParams.get("p") : period();
      const { results } = await env.DB.prepare(`SELECT t.name,t.unit,t.username,r.id,r.concept,r.amount,r.uploaded_at FROM tenants t LEFT JOIN receipts r ON r.tenant_id=t.id AND r.period=? ORDER BY t.name`).bind(p).all();
      if (path === "/admin/export") {
        const rows = [["inquilino", "unidad", "concepto", "monto", "subido"], ...results.filter((r) => r.id).map((r) => [r.name, r.unit, r.concept, r.amount ?? "", r.uploaded_at])];
        return new Response("﻿" + rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="cierre-${p}.csv"` } });
      }
      const by = {};
      for (const r of results) { (by[r.username] ||= { name: r.name, unit: r.unit, c: {} }); if (r.id) by[r.username].c[r.concept] = r; }
      const list = Object.values(by);
      const rows = list.map((t) => { const n = CONCEPTS.filter((c) => t.c[c]).length; return `<tr><td><b>${esc(t.name)}</b><br><span class="small">${esc(t.unit)}</span></td>${CONCEPTS.map((c) => `<td>${t.c[c] ? `<a href="/admin/file/${t.c[c].id}" target="_blank">✔${t.c[c].amount != null ? " $" + esc(t.c[c].amount) : ""}</a>` : `<span class="miss">—</span>`}</td>`).join("")}<td><span class="badge ${n === CONCEPTS.length ? "ok" : "no"}">${n}/${CONCEPTS.length}</span></td></tr>`; }).join("");
      const empty = list.length ? "" : `<div class="tip">Todavía no hay inquilinos. Creá el primero en el formulario de abajo. Si es tu primera vez, mirá <a href="/admin/ayuda">Cómo funciona</a>.</div>`;
      return layout("Cierre del mes", `<h1>Cierre de ${periodLabel(p)}</h1><p class="sub">Estado de los comprobantes de cada inquilino.</p>
<form class="row" style="margin-bottom:.8rem"><input name="p" value="${esc(p)}" pattern="\\d{4}-\\d{2}" title="Formato AAAA-MM" style="width:130px"><button class="btn sec" style="background:#fff;color:var(--brand);border:1px solid #c7d2fe">Ver período</button><a class="btn" href="/admin/export?p=${esc(p)}">⬇ Exportar CSV</a></form>${empty}
<div class="tw"><table><tr><th>Inquilino</th>${CONCEPTS.map((c) => `<th>${ICON[c]} ${LABEL[c]}</th>`).join("")}<th>Avance</th></tr>${rows}</table></div>
<h2>Nuevo inquilino</h2>
<form class="card" method="post" action="/admin/tenant"><div class="grid f"><div><label class="small">Nombre</label><input name="name" required></div><div><label class="small">Unidad / dirección</label><input name="unit"></div><div><label class="small">Usuario</label><input name="u" autocapitalize="none" required></div><div><label class="small">Contraseña inicial</label><input name="p" required></div><button>Crear</button></div></form>`, { nav: adminNav("cierre"), home: "/admin" });
    }
    return layout("No encontrado", `<div class="hero center"><h1>Página no encontrada</h1><a class="btn" href="/">Ir al inicio</a></div>`, { status: 404 });
  },
};
