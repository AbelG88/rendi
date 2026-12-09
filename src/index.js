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

select{padding:.6rem .7rem;border:1px solid var(--bd);border-radius:10px;background:#fff;font:inherit;max-width:100%}
.filters{display:flex;gap:.6rem;flex-wrap:wrap;align-items:end;background:#fff;border:1px solid var(--bd);border-radius:16px;padding:.8rem 1rem;margin:.8rem 0}
.filters label{display:block;font-size:.75rem;color:var(--mu);font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:.15rem}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.6rem;margin:.8rem 0}
.kpi{background:#fff;border:1px solid var(--bd);border-radius:16px;padding:.8rem 1rem}
.kpi b{display:block;font-size:1.7rem;line-height:1.2}.kpi span{color:var(--mu);font-size:.85rem}
.kpi.good b{color:var(--ok)}.kpi.warn b{color:var(--warn)}
.two{display:grid;gap:.8rem}@media(min-width:760px){.two{grid-template-columns:1fr 1fr}}
.bars .b{display:grid;grid-template-columns:90px 1fr 50px;gap:.5rem;align-items:center;margin:.35rem 0;font-size:.9rem}
.bars .t{height:12px;background:#e5e7eb;border-radius:99px;overflow:hidden}.bars .t i{display:block;height:100%;background:var(--brand);border-radius:99px}
.trend{display:flex;gap:.5rem;align-items:flex-end;height:130px;margin-top:.4rem}
.trend .c{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;font-size:.72rem;color:var(--mu)}
.trend .c i{display:block;width:100%;max-width:46px;background:var(--brand);border-radius:8px 8px 0 0;min-height:3px}
.trend .c.cur i{background:#818cf8}
.note{font-size:.85rem;color:#374151;background:#f9fafb;border-radius:8px;padding:.3rem .5rem;margin-top:.3rem}
.stat-ok{color:var(--ok);font-weight:700}.stat-no{color:var(--warn);font-weight:700}
td.l{text-align:left}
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


const adminChallenge = () => new Response("Admin", { status: 401, headers: { "www-authenticate": 'Basic realm="Rendi admin"' } });
const SESSION_DAYS = 30;
async function readSession(req, env) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)s=([^;]+)/);
  if (!m) return null;
  const [id, exp, sig] = m[1].split(".");
  if (!id || Date.now() > Number(exp) || sig !== (await hmac(env.SESSION_SECRET, `${id}.${exp}`))) return null;
  return id;
}
async function tenantFromCookie(req, env) {
  const id = await readSession(req, env);
  if (!id || id === "a") return null;
  return env.DB.prepare("SELECT * FROM tenants WHERE id=?").bind(id).first();
}
async function isAdmin(req, env) {
  if ((await readSession(req, env)) === "a") return true;
  const h = req.headers.get("authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  const [, p] = atob(h.slice(6)).split(/:(.*)/s);
  return !!p && p === env.ADMIN_PASSWORD;
}
async function sessionCookie(env, id) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const sig = await hmac(env.SESSION_SECRET, `${id}.${exp}`);
  return { "set-cookie": `s=${id}.${exp}.${sig}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}` };
}

const monthsBack = (n) => { const out = []; let [y, m] = period().split("-").map(Number); for (let i = 0; i < n; i++) { out.push(`${y}-${String(m).padStart(2, "0")}`); m--; if (m === 0) { m = 12; y--; } } return out; };
const select = (name, opts, cur) => `<select name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
const money = (n) => "$" + Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const noteHtml = (n) => (n ? `<div class="note">💬 ${esc(n)}</div>` : "");

const loginForm = (err) => `<div class="hero"><div class="card"><div class="center"><div class="ico">🧾</div><h1>Tus comprobantes, ordenados</h1><p class="sub">Ingresá con tu usuario. La administración entra con el mismo formulario.</p></div>
${err ? `<div class="err">${err}</div>` : ""}
<form method="post" action="/login"><label class="small">Usuario</label><input name="u" autocapitalize="none" autocomplete="username" required>
<label class="small">Contraseña</label><input name="p" type="password" autocomplete="current-password" required>
<button style="width:100%;margin-top:.6rem">Entrar</button></form>
<p class="small center" style="margin-top:1rem">¿Primera vez? Pedile tus datos de acceso a la administración.</p></div></div>`;

const ayudaInquilino = () => `<h1>Cómo funciona</h1><p class="sub">Subir tus comprobantes lleva un minuto por mes.</p>
<ol class="steps">
<li><b>Ingresá</b> con tu usuario y contraseña. Te quedás conectado en tu celular durante 30 días.</li>
<li><b>Elegí la casilla</b> que corresponde: 🏠 Alquiler, 💡 Luz, 🔥 Gas, 🏢 Expensas o 💧 Agua.</li>
<li><b>Subí el comprobante</b>: sacale una foto o elegí un PDF (hasta 10 MB). Si querés, anotá el monto y una observación para la administración.</li>
<li><b>Listo</b>: la casilla se pone en verde ✔. Podés <b>reemplazar</b> el archivo o editar el monto y la observación cuando quieras durante el mes.</li>
</ol>
<div class="tip">Cada mes arranca con las casillas vacías. Para ver meses anteriores usá el selector de período en “Mis comprobantes”.</div>
<h2>Preguntas frecuentes</h2>
<details><summary>¿Puedo usarlo desde el celular?</summary><p>Sí, está pensado para eso. Al tocar “Elegir archivo” podés abrir la cámara.</p></details>
<details><summary>¿Quién ve mis comprobantes?</summary><p>Solo vos y la administración.</p></details>
<details><summary>¿Para qué sirve la observación?</summary><p>Para avisar algo: “pagué en dos partes”, “la factura llegó con aumento”, etc. La administración la ve junto al comprobante.</p></details>
<details><summary>Un servicio no me corresponde este mes</summary><p>Dejá esa casilla vacía y escribí una observación en otra casilla, o avisale a la administración.</p></details>
<details><summary>Me olvidé la contraseña</summary><p>Pedile a la administración que te genere una nueva.</p></details>
<p><a class="btn" href="/mi">Ir a mis comprobantes</a></p>`;

const ayudaAdmin = (origin) => `<h1>Cómo funciona (administración)</h1><p class="sub">Guía rápida para el cierre mensual.</p>
<ol class="steps">
<li><b>Entrá</b> desde la pantalla de ingreso con el usuario <code>admin</code>. Verás este panel; los inquilinos ven solo lo suyo.</li>
<li><b>Creá a cada inquilino</b> en “Inquilinos”: nombre, unidad, usuario y contraseña inicial.</li>
<li><b>Pasale los datos</b>: la dirección <code>${esc(origin)}</code>, su usuario y su contraseña.</li>
<li><b>Seguí el avance</b> en el Panel: filtrá por mes, inquilino, concepto o estado (cargado / faltante). ✔ verde = recibido; tocá para abrir el comprobante.</li>
<li><b>Cerrá el mes</b> con “Exportar CSV”: respeta los filtros que tengas aplicados e incluye las observaciones.</li>
</ol>
<div class="tip">Con el período “Todos los meses” ves el historial completo de comprobantes cargados. Para ver quién falta, elegí un mes y el estado “Faltante”.</div>
<h2>Importante</h2>
<details><summary>Dónde se guardan los archivos</summary><p>Por ahora en el almacenamiento de Rendi (Cloudflare). El volcado automático a Drive y planilla es el próximo paso.</p></details>
<details><summary>Cambiar una contraseña</summary><p>Todavía no hay pantalla para eso: se resuelve a mano por ahora.</p></details>
<p><a class="btn" href="/admin">Ir al panel</a></p>`;

const tenantNav = (on) => [["/mi", "📄 Mis comprobantes", on === "mi"], ["/ayuda", "❓ Cómo funciona", on === "ayuda"], ["/salir", "Salir"]];
const adminNav = (on) => [["/admin", "📊 Panel", on === "panel"], ["/admin/inquilinos", "👥 Inquilinos", on === "inq"], ["/admin/ayuda", "❓ Cómo funciona", on === "ayuda"], ["/salir", "Salir"]];

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    const q = url.searchParams;

    // ---------- Ingreso (unificado) ----------
    if (path === "/" || path === "/login") {
      if (req.method === "POST") {
        const f = await req.formData();
        const u = String(f.get("u")).trim().toLowerCase();
        const pw = String(f.get("p"));
        if (u === "admin" && env.ADMIN_PASSWORD && pw === env.ADMIN_PASSWORD) return redirect("/admin", await sessionCookie(env, "a"));
        const t = await env.DB.prepare("SELECT * FROM tenants WHERE username=?").bind(u).first();
        if (t && (await pbkdf2(pw, t.salt)) === t.pass_hash) return redirect("/mi", await sessionCookie(env, t.id));
        return layout("Ingresar", loginForm("Usuario o contraseña incorrectos."), { status: 401 });
      }
      if (await isAdmin(req, env)) return redirect("/admin");
      if (await tenantFromCookie(req, env)) return redirect("/mi");
      return layout("Ingresar", loginForm(), { nav: [["/ayuda", "❓ Cómo funciona"]] });
    }
    if (path === "/salir") return redirect("/", { "set-cookie": "s=; Path=/; Max-Age=0" });
    if (path === "/ayuda") {
      const t = await tenantFromCookie(req, env);
      return layout("Cómo funciona", ayudaInquilino(), { nav: t ? tenantNav("ayuda") : [["/", "Ingresar"]] });
    }

    // ---------- Vista INQUILINO ----------
    if (path === "/mi") {
      if (await isAdmin(req, env)) return redirect("/admin");
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const cur = period();
      const { results: all } = await env.DB.prepare("SELECT * FROM receipts WHERE tenant_id=? ORDER BY period DESC").bind(t.id).all();
      const periods = [...new Set([cur, ...all.map((r) => r.period)])].sort().reverse();
      const p = periods.includes(q.get("p")) ? q.get("p") : cur;
      const editable = p === cur;
      const done = Object.fromEntries(all.filter((r) => r.period === p).map((r) => [r.concept, r]));
      const n = CONCEPTS.filter((c) => done[c]).length;
      const byPeriod = {};
      for (const r of all) (byPeriod[r.period] ||= {})[r.concept] = r;
      const mesesAlDia = Object.values(byPeriod).filter((m) => CONCEPTS.every((c) => m[c])).length;

      const slots = CONCEPTS.map((c) => {
        const d = done[c];
        const head = `<div class="row"><span class="ico">${ICON[c]}</span><div class="grow"><div class="name">${LABEL[c]}</div>${d ? `<div class="small">${esc(d.filename)}${d.amount != null ? ` · ${money(d.amount)}` : ""}</div>` : ""}</div><span class="badge ${d ? "ok" : "no"}">${d ? "✔ Recibido" : "Pendiente"}</span></div>`;
        if (!editable) return `<div class="card${d ? " done" : ""}">${head}${noteHtml(d?.note)}${d ? `<p style="margin:.5rem 0 0"><a class="btn sec" href="/archivo/${d.id}" target="_blank">Ver comprobante</a></p>` : ""}</div>`;
        return `<form class="card${d ? " done" : ""}" method="post" action="/subir" enctype="multipart/form-data">${head}
<input type="hidden" name="concept" value="${c}">
<input type="file" name="file" accept="image/*,application/pdf"${d ? "" : " required"}>
<div class="row"><input type="number" name="amount" step="0.01" placeholder="Monto pagado (opcional)" value="${d?.amount ?? ""}" style="flex:1;min-width:150px"></div>
<input name="note" maxlength="300" placeholder="Observación (opcional)" value="${esc(d?.note || "")}">
<div class="row">${d ? `<a class="btn sec" href="/archivo/${d.id}" target="_blank">Ver</a>` : ""}<button>${d ? "Guardar cambios" : "Subir"}</button></div></form>`;
      }).join("");

      const hist = periods.slice(0, 6).map((pp) => `<tr><td class="l"><a href="/mi?p=${pp}" style="color:inherit"><b>${periodLabel(pp)}</b></a></td>${CONCEPTS.map((c) => { const r = byPeriod[pp]?.[c]; return `<td>${r ? `<a href="/archivo/${r.id}" target="_blank" title="${esc(r.note || "")}">✔${r.note ? " 💬" : ""}</a>` : `<span class="miss">—</span>`}</td>`; }).join("")}</tr>`).join("");

      return layout("Mis comprobantes", `<h1>Hola, ${esc(t.name)} 👋</h1><p class="sub">${t.unit ? esc(t.unit) : "Tu panel de comprobantes"}</p>
<form class="filters"><div><label>Período</label>${select("p", periods.map((x) => [x, periodLabel(x) + (x === cur ? " (actual)" : "")]), p)}</div><button>Ver</button></form>
<div class="kpis"><div class="kpi ${n === 5 ? "good" : "warn"}"><b>${n}/${CONCEPTS.length}</b><span>cargados en ${periodLabel(p)}</span></div><div class="kpi"><b>${all.length}</b><span>comprobantes en total</span></div><div class="kpi"><b>${mesesAlDia}</b><span>meses completos</span></div></div>
<div class="progress"><b style="width:${pct(n, CONCEPTS.length)}%"></b></div>
${editable ? "" : `<div class="tip">Estás viendo un mes anterior (solo lectura). <a href="/mi">Volver al mes actual</a></div>`}${slots}
<h2>Mi historial</h2><div class="tw"><table><tr><th>Mes</th>${CONCEPTS.map((c) => `<th>${ICON[c]}</th>`).join("")}</tr>${hist}</table></div>`, { nav: tenantNav("mi") });
    }
    if (path.startsWith("/archivo/")) {
      const t = await tenantFromCookie(req, env);
      const adm = await isAdmin(req, env);
      if (!t && !adm) return redirect("/");
      const r = await env.DB.prepare("SELECT tenant_id,r2_key,filename FROM receipts WHERE id=?").bind(path.split("/").pop()).first();
      if (!r || (!adm && r.tenant_id !== t.id)) return new Response("No encontrado", { status: 404 });
      const o = await env.FILES.getWithMetadata(r.r2_key, "arrayBuffer");
      if (!o?.value) return new Response("No encontrado", { status: 404 });
      return new Response(o.value, { headers: { "content-type": o.metadata?.contentType || "application/octet-stream", "content-disposition": `inline; filename="${encodeURIComponent(r.filename || "comprobante")}"` } });
    }
    if (path === "/subir" && req.method === "POST") {
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const f = await req.formData();
      const concept = String(f.get("concept"));
      const file = f.get("file");
      const bad = (m) => layout("Error", `<div class="err">${m}</div><a class="btn" href="/mi">Volver</a>`, { nav: tenantNav("mi"), status: 400 });
      if (!CONCEPTS.includes(concept)) return bad("Concepto inválido.");
      const p = period();
      const existing = await env.DB.prepare("SELECT id FROM receipts WHERE tenant_id=? AND period=? AND concept=?").bind(t.id, p, concept).first();
      const hasFile = file && typeof file === "object" && file.size > 0;
      if (!hasFile && !existing) return bad("Elegí un archivo para subir.");
      if (hasFile && file.size > 10 * 1024 * 1024) return bad("El archivo supera los 10 MB.");
      const amt = f.get("amount") ? Number(f.get("amount")) : null;
      const note = String(f.get("note") || "").trim().slice(0, 300) || null;
      if (hasFile) {
        const ext = (file.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
        const key = `${p}/${t.username}/${concept}${ext}`;
        await env.FILES.put(key, await file.arrayBuffer(), { metadata: { contentType: file.type } });
        await env.DB.prepare(`INSERT INTO receipts(tenant_id,period,concept,amount,r2_key,filename,note) VALUES(?,?,?,?,?,?,?)
          ON CONFLICT(tenant_id,period,concept) DO UPDATE SET amount=excluded.amount,r2_key=excluded.r2_key,filename=excluded.filename,note=excluded.note,uploaded_at=CURRENT_TIMESTAMP`)
          .bind(t.id, p, concept, amt, key, file.name, note).run();
      } else {
        await env.DB.prepare("UPDATE receipts SET amount=?, note=? WHERE id=?").bind(amt, note, existing.id).run();
      }
      return redirect("/mi");
    }

    // ---------- Vista ADMIN ----------
    if (path.startsWith("/admin")) {
      if (!(await isAdmin(req, env))) return req.headers.get("authorization") ? adminChallenge() : redirect("/");
      if (path === "/admin/ayuda") return layout("Cómo funciona", ayudaAdmin(url.origin), { nav: adminNav("ayuda"), home: "/admin" });

      if (path === "/admin/tenant" && req.method === "POST") {
        const f = await req.formData();
        const u = String(f.get("u")).trim().toLowerCase();
        const err = (m) => layout("Error", `<div class="err">${m}</div><a class="btn" href="/admin/inquilinos">Volver</a>`, { nav: adminNav("inq"), home: "/admin", status: 400 });
        if (u === "admin") return err("El usuario “admin” está reservado.");
        const salt = crypto.randomUUID();
        try {
          await env.DB.prepare("INSERT INTO tenants(name,unit,username,salt,pass_hash) VALUES(?,?,?,?,?)")
            .bind(String(f.get("name")), String(f.get("unit")), u, salt, await pbkdf2(String(f.get("p")), salt)).run();
        } catch (e) { return err("Ese usuario ya existe. Elegí otro."); }
        return redirect("/admin/inquilinos");
      }
      const tenants = (await env.DB.prepare("SELECT id,name,unit,username,created_at FROM tenants ORDER BY name").all()).results;
      if (path === "/admin/inquilinos") {
        const rows = tenants.map((t) => `<tr><td class="l"><b>${esc(t.name)}</b></td><td class="l">${esc(t.unit)}</td><td class="l"><code>${esc(t.username)}</code></td><td class="l small">${esc((t.created_at || "").slice(0, 10))}</td></tr>`).join("");
        return layout("Inquilinos", `<h1>Inquilinos</h1><p class="sub">${tenants.length} cargado${tenants.length === 1 ? "" : "s"}. Pasales la dirección <code>${esc(url.origin)}</code>, su usuario y su contraseña.</p>
<div class="tw"><table><tr><th>Nombre</th><th>Unidad</th><th>Usuario</th><th>Alta</th></tr>${rows || `<tr><td class="l" colspan="4">Todavía no hay inquilinos.</td></tr>`}</table></div>
<h2>Nuevo inquilino</h2>
<form class="card" method="post" action="/admin/tenant"><div class="grid f"><div><label class="small">Nombre</label><input name="name" required></div><div><label class="small">Unidad / dirección</label><input name="unit"></div><div><label class="small">Usuario</label><input name="u" autocapitalize="none" required></div><div><label class="small">Contraseña inicial</label><input name="p" required></div><button>Crear</button></div></form>`, { nav: adminNav("inq"), home: "/admin" });
      }

      // ---- Panel con filtros ----
      const allMode = q.get("p") === "all";
      const p = allMode ? "all" : /^\d{4}-\d{2}$/.test(q.get("p") || "") ? q.get("p") : period();
      const ft = tenants.some((t) => t.username === q.get("t")) ? q.get("t") : "";
      const fc = CONCEPTS.includes(q.get("c")) ? q.get("c") : "";
      const fs = ["ok", "falta"].includes(q.get("s")) ? q.get("s") : "";
      const shownT = ft ? tenants.filter((t) => t.username === ft) : tenants;
      const shownC = fc ? [fc] : CONCEPTS;
      const sql = `SELECT r.*, t.name, t.unit, t.username FROM receipts r JOIN tenants t ON t.id=r.tenant_id`;
      const recsAll = (await (allMode ? env.DB.prepare(sql + " ORDER BY r.period DESC, t.name") : env.DB.prepare(sql + " WHERE r.period=? ORDER BY t.name").bind(p)).all()).results;
      const recs = recsAll.filter((r) => (!ft || r.username === ft) && (!fc || r.concept === fc));
      const key = (u, c) => `${u}|${c}`;
      const map = Object.fromEntries(recs.map((r) => [key(r.username, r.concept), r]));

      // filas de detalle
      let rows;
      if (allMode) rows = recs.map((r) => ({ t: r, c: r.concept, r, period: r.period }));
      else rows = shownT.flatMap((t) => shownC.map((c) => ({ t, c, r: map[key(t.username, c)] || null, period: p })));
      if (fs === "ok") rows = rows.filter((x) => x.r);
      if (fs === "falta") rows = rows.filter((x) => !x.r);

      if (path === "/admin/export") {
        const out = [["periodo", "inquilino", "unidad", "concepto", "estado", "monto", "observacion", "subido"], ...rows.map((x) => [x.period, x.t.name, x.t.unit, LABEL[x.c], x.r ? "Cargado" : "Falta", x.r?.amount ?? "", x.r?.note ?? "", x.r?.uploaded_at ?? ""])];
        return new Response("﻿" + out.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="rendi-${p}.csv"` } });
      }

      // KPIs
      const loaded = recs.length;
      const total = recs.reduce((a, r) => a + (r.amount || 0), 0);
      const conObs = recs.filter((r) => r.note).length;
      let kpis;
      if (allMode) {
        kpis = `<div class="kpi"><b>${loaded}</b><span>comprobantes cargados</span></div><div class="kpi"><b>${money(total)}</b><span>monto declarado</span></div><div class="kpi"><b>${new Set(recs.map((r) => r.period)).size}</b><span>meses con actividad</span></div><div class="kpi ${conObs ? "warn" : ""}"><b>${conObs}</b><span>con observación</span></div>`;
      } else {
        const expected = shownT.length * shownC.length;
        const alDia = shownT.filter((t) => shownC.every((c) => map[key(t.username, c)])).length;
        const pc = pct(loaded, expected);
        kpis = `<div class="kpi ${pc === 100 ? "good" : "warn"}"><b>${pc}%</b><span>completitud (${loaded} de ${expected})</span></div><div class="kpi"><b>${alDia}/${shownT.length}</b><span>inquilinos al día</span></div><div class="kpi"><b>${money(total)}</b><span>monto declarado</span></div><div class="kpi ${conObs ? "warn" : ""}"><b>${conObs}</b><span>con observación</span></div>`;
      }

      // Gráficos (solo en vista de un mes)
      let charts = "";
      if (!allMode) {
        const bars = shownC.map((c) => { const n = shownT.filter((t) => map[key(t.username, c)]).length; return `<div class="b"><span>${ICON[c]} ${LABEL[c]}</span><div class="t"><i style="width:${pct(n, shownT.length)}%"></i></div><b>${n}/${shownT.length}</b></div>`; }).join("");
        const ms = monthsBack(6).reverse();
        const { results: tr } = await env.DB.prepare("SELECT r.period, r.concept, t.username FROM receipts r JOIN tenants t ON t.id=r.tenant_id WHERE r.period>=?").bind(ms[0]).all();
        const cnt = {};
        for (const r of tr) if ((!ft || r.username === ft) && (!fc || r.concept === fc)) cnt[r.period] = (cnt[r.period] || 0) + 1;
        const exp = shownT.length * shownC.length;
        const trend = ms.map((m) => { const v = pct(cnt[m] || 0, exp); return `<div class="c${m === p ? " cur" : ""}"><span>${v}%</span><i style="height:${Math.max(v, 2)}%"></i><span>${MESES[Number(m.slice(5)) - 1].slice(0, 3)}</span></div>`; }).join("");
        charts = `<div class="two"><div class="card"><b>Avance por concepto</b><div class="bars">${bars}</div></div><div class="card"><b>Completitud últimos 6 meses</b><div class="trend">${trend}</div></div></div>`;
      }

      // Matriz (solo un mes)
      let matrix = "";
      if (!allMode) {
        let mt = shownT;
        if (fs === "ok") mt = mt.filter((t) => shownC.every((c) => map[key(t.username, c)]));
        if (fs === "falta") mt = mt.filter((t) => shownC.some((c) => !map[key(t.username, c)]));
        const mrows = mt.map((t) => { const n = shownC.filter((c) => map[key(t.username, c)]).length; return `<tr><td class="l"><b>${esc(t.name)}</b><br><span class="small">${esc(t.unit)}</span></td>${shownC.map((c) => { const r = map[key(t.username, c)]; return `<td>${r ? `<a href="/archivo/${r.id}" target="_blank">✔${r.amount != null ? " " + money(r.amount) : ""}${r.note ? " 💬" : ""}</a>` : `<span class="miss">—</span>`}</td>`; }).join("")}<td><span class="badge ${n === shownC.length ? "ok" : "no"}">${n}/${shownC.length}</span></td></tr>`; }).join("");
        matrix = `<h2>Resumen por inquilino</h2><div class="tw"><table><tr><th>Inquilino</th>${shownC.map((c) => `<th>${ICON[c]} ${LABEL[c]}</th>`).join("")}<th>Avance</th></tr>${mrows || `<tr><td class="l" colspan="${shownC.length + 2}">Sin resultados con estos filtros.</td></tr>`}</table></div>`;
      }

      // Detalle
      const drows = rows.map((x) => `<tr><td class="l">${allMode ? `<span class="small">${periodLabel(x.period)}</span><br>` : ""}<b>${esc(x.t.name)}</b></td><td class="l">${ICON[x.c]} ${LABEL[x.c]}</td><td><span class="${x.r ? "stat-ok" : "stat-no"}">${x.r ? "✔ Cargado" : "Falta"}</span></td><td>${x.r?.amount != null ? money(x.r.amount) : "—"}</td><td class="l">${x.r?.note ? esc(x.r.note) : `<span class="miss">—</span>`}</td><td class="small">${x.r ? esc((x.r.uploaded_at || "").slice(0, 10)) : ""}</td><td>${x.r ? `<a href="/archivo/${x.r.id}" target="_blank">Ver</a>` : ""}</td></tr>`).join("");
      const warnFalta = allMode && fs === "falta" ? `<div class="tip">Para ver faltantes elegí un mes puntual en “Período”.</div>` : "";
      const detail = `<h2>Detalle de comprobantes <span class="small">(${rows.length})</span></h2>${warnFalta}<div class="tw"><table><tr><th>Inquilino</th><th>Concepto</th><th>Estado</th><th>Monto</th><th>Observación</th><th>Subido</th><th></th></tr>${drows || `<tr><td class="l" colspan="7">Sin resultados con estos filtros.</td></tr>`}</table></div>`;

      const pOpts = [["all", "Todos los meses"], ...[...new Set([...monthsBack(12), p === "all" ? null : p].filter(Boolean))].sort().reverse().map((m) => [m, periodLabel(m)])];
      const filters = `<form class="filters"><div><label>Período</label>${select("p", pOpts, p)}</div><div><label>Inquilino</label>${select("t", [["", "Todos"], ...tenants.map((t) => [t.username, t.name])], ft)}</div><div><label>Concepto</label>${select("c", [["", "Todos"], ...CONCEPTS.map((c) => [c, LABEL[c]])], fc)}</div><div><label>Estado</label>${select("s", [["", "Todos"], ["ok", "Cargados"], ["falta", "Faltantes"]], fs)}</div><button>Aplicar</button><a class="btn sec" href="/admin">Limpiar</a><a class="btn sec" href="/admin/export?${esc(q.toString())}">⬇ CSV</a></form>`;
      const empty = tenants.length ? "" : `<div class="tip">Todavía no hay inquilinos. Creá el primero en <a href="/admin/inquilinos">Inquilinos</a>.</div>`;
      return layout("Panel", `<h1>Panel · ${allMode ? "Todos los meses" : periodLabel(p)}</h1><p class="sub">Estado de los comprobantes cargados por los inquilinos.</p>${empty}${filters}<div class="kpis">${kpis}</div>${charts}${matrix}${detail}`, { nav: adminNav("panel"), home: "/admin" });
    }
    return layout("No encontrado", `<div class="hero center"><h1>Página no encontrada</h1><a class="btn" href="/">Ir al inicio</a></div>`, { status: 404 });
  },
};
