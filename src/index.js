const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const period = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
const todayStr = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const periodLabel = (p) => `${MESES[Number(p.slice(5, 7)) - 1] || p} ${p.slice(0, 4)}`;
const fdt = (s) => { if (!s) return ""; const d = new Date(String(s).replace(" ", "T") + "Z"); if (isNaN(d)) return String(s).slice(0, 10); const x = new Date(d - 3 * 3600e3); const p2 = (n) => String(n).padStart(2, "0"); return `${p2(x.getUTCDate())}/${p2(x.getUTCMonth() + 1)} ${p2(x.getUTCHours())}:${p2(x.getUTCMinutes())}`; };
// días de atraso del período p respecto del día de vencimiento (>0 vencido, 0 hoy, <0 faltan)
const overdueDays = (p, dd) => { const [y, m] = p.split("-").map(Number); const [ty, tm, td] = todayStr().split("-").map(Number); return Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, dd)) / 864e5); };

// ---------- Configuración ----------
const DEF = {
  fee_pct: "10", fee_concept: "alquiler",
  concepts: "🏠 Alquiler\n💡 Luz\n🔥 Gas\n🏢 Expensas\n💧 Agua",
  due_day: "10", pending_months: "3",
  filename_tpl: "{inquilino} - {concepto} - {mes} - {año}", max_mb: "10",
  admin_email: "", notify_on: "1", mail_from: "Rendi <onboarding@resend.dev>",
  claim_tpl: "Hola {nombre}, te escribo de la administración. Todavía no vemos cargado {concepto} de {mes} {año}. ¿Podés subirlo en {link}? ¡Gracias!",
};
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
function parseConcepts(text) {
  const out = [], seen = new Set();
  for (const line of String(text || "").split(/\r?\n/)) {
    const l = line.trim(); if (!l) continue;
    const m = l.match(/^([^\p{L}\p{N}\s]+)\s+(.+)$/u);
    const label = (m ? m[2] : l).trim().slice(0, 30), k = slug(label);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push({ k, label, icon: m ? m[1] : "📄" });
  }
  return out;
}
async function loadSettings(env) {
  const { results } = await env.DB.prepare("SELECT k,v FROM settings").all();
  const raw = { ...DEF, ...Object.fromEntries(results.map((r) => [r.k, r.v])) };
  let list = parseConcepts(raw.concepts); if (!list.length) list = parseConcepts(DEF.concepts);
  const S = { ...raw, list, cs: list.map((x) => x.k), label: Object.fromEntries(list.map((x) => [x.k, x.label])), icon: Object.fromEntries(list.map((x) => [x.k, x.icon])) };
  S.fee_pct = Math.min(100, Math.max(0, Number(raw.fee_pct) || 0));
  S.due_day = Math.min(28, Math.max(1, Number(raw.due_day) || 10));
  S.pending_months = Math.min(12, Math.max(1, Number(raw.pending_months) || 3));
  S.max_mb = Math.min(25, Math.max(1, Number(raw.max_mb) || 10));
  if (!S.cs.includes(S.fee_concept)) S.fee_concept = S.cs[0];
  S.L = (c) => S.label[c] || c;
  S.I = (c) => S.icon[c] || "📄";
  S.tcs = (t) => (t && t.concepts ? S.cs.filter((c) => t.concepts.split(",").includes(c)) : S.cs);
  return S;
}
const feePctFor = (t, S) => (t.fee_pct != null && t.fee_pct !== "" && Number.isFinite(Number(t.fee_pct)) ? Number(t.fee_pct) : S.fee_pct);
function split(r, t, S) {
  if (r.concept !== S.fee_concept || r.amount == null) return null;
  const pc = feePctFor(t, S), g = Math.round(r.amount * pc) / 100;
  return { pc, g, o: Math.round((r.amount - g) * 100) / 100 };
}
const fill = (tpl, vars) => String(tpl).replace(/\{([^{}]+)\}/g, (_, k) => vars[k] ?? "");
const ascii = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
function dlName(S, t, r) {
  const [y, m] = r.period.split("-");
  const base = fill(S.filename_tpl, { inquilino: t.name, concepto: S.L(r.concept), mes: MESES[Number(m) - 1] || m, mm: m, "año": y, anio: y, unidad: t.unit || "", usuario: t.username })
    .replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim() || "comprobante";
  const ext = ((r.filename || r.r2_key || "").match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
  return base + ext;
}
const attach = (n) => `attachment; filename="${ascii(n)}"; filename*=UTF-8''${encodeURIComponent(n).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`;

async function notify(env, S, origin, t, concept, p, action) {
  if (S.notify_on !== "1" || !S.admin_email || !env.RESEND_API_KEY) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: S.mail_from, to: [S.admin_email],
        subject: `Rendi · ${t.name} ${action} ${S.L(concept)} (${periodLabel(p)})`,
        html: `<p><b>${esc(t.name)}</b>${t.unit ? ` (${esc(t.unit)})` : ""} ${action} <b>${esc(S.L(concept))}</b> de ${esc(periodLabel(p))}.</p><p><a href="${esc(origin)}/admin?p=${p}">Abrir el panel</a></p>`,
      }),
    });
  } catch (e) { /* el aviso es best-effort */ }
}

async function pbkdf2(pass, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, k, 256));
}
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

const CSS = `
:root{--bg:#fff7ed;--card:#fff;--soft:#fff7ed;--soft2:#ffedd5;--brand:#ea580c;--brand-d:#c2410c;--brand-l:#ffedd5;--acc:#c2410c;--ok:#15803d;--ok-l:#dcfce7;--warn:#b45309;--warn-l:#fef3c7;--tx:#1f2937;--mu:#78716c;--bd:#f1e4d6;--bd2:#fdba74;--done:#f6fdf7;--err:#b91c1c;--err-bg:#fef2f2;--err-bd:#fecaca}
body.a{--bg:#0b1120;--card:#131c31;--soft:#17223b;--soft2:#1f2b47;--brand:#6366f1;--brand-d:#4f46e5;--brand-l:rgba(99,102,241,.18);--acc:#a5b4fc;--ok:#4ade80;--ok-l:rgba(74,222,128,.15);--warn:#fbbf24;--warn-l:rgba(251,191,36,.15);--tx:#e2e8f0;--mu:#94a3b8;--bd:#243049;--bd2:#334155;--done:#10261c;--err:#fca5a5;--err-bg:rgba(239,68,68,.12);--err-bd:rgba(239,68,68,.35)}
input,select,textarea{color:var(--tx)}
.logo i{background:var(--brand)}
/* ---- inquilino ---- */
.tbar{display:flex;align-items:center;gap:.8rem;max-width:560px;margin:0 auto;padding:.9rem 1rem}
.tbar .who{margin-left:auto;color:var(--mu);font-size:.9rem}.tbar .tlink{color:var(--acc);font-weight:700;text-decoration:none;font-size:.9rem}.tbar .logo+.tlink{margin-left:auto}
body.t main{max-width:560px;margin:0 auto;padding:.4rem 1rem 6.5rem}
.tabs{position:fixed;bottom:0;left:0;right:0;background:var(--card);border-top:1px solid var(--bd);display:flex;justify-content:center;gap:.3rem;padding:.35rem .5rem calc(.35rem + env(safe-area-inset-bottom));z-index:9}
.tabs a{flex:1;max-width:180px;text-align:center;text-decoration:none;color:var(--mu);font-weight:700;font-size:.78rem;padding:.35rem 0;border-radius:12px}
.tabs a i{display:block;font-style:normal;font-size:1.3rem}.tabs a.on{color:var(--acc);background:var(--brand-l)}
body.t .card{border-radius:22px;padding:1.1rem 1.2rem}
.greet h1{font-size:1.9rem;margin:.2rem 0}
.bigp{display:flex;align-items:center;gap:1rem}.bigp b{font-size:2.6rem;line-height:1;color:var(--acc)}.bigp span{color:var(--mu)}
.slot .ico{width:54px;height:54px;border-radius:16px;background:var(--brand-l);display:grid;place-items:center;font-size:1.7rem;flex:none}
.slot.done .ico{background:var(--ok-l)}
.slot details{border:0;padding:0;background:none;margin:.7rem 0 0}
.slot summary{list-style:none;display:block;text-align:center;border-radius:14px;padding:.75rem 1rem;font-weight:800;cursor:pointer;background:var(--brand);color:#fff}
.slot summary::-webkit-details-marker{display:none}.slot summary.sec{background:var(--card);color:var(--acc);border:1px solid var(--bd2);font-weight:700;padding:.55rem 1rem}
.slot details form{margin-top:.6rem}
ul.hl{list-style:none;padding:0;margin:.4rem 0 0}.hl li{display:flex;justify-content:space-between;align-items:center;gap:.5rem;padding:.5rem 0;border-bottom:1px solid var(--bd)}.hl li:last-child{border:0}
.hl a{color:var(--ok);font-weight:700;text-decoration:none;background:var(--ok-l);padding:.15rem .55rem;border-radius:8px;margin-left:.2rem}
.hl .miss{color:var(--bd2)}
/* ---- administración ---- */
.shell{display:flex;min-height:100vh}
.side{width:220px;flex:none;background:#080d19;border-right:1px solid var(--bd);padding:1rem .8rem;position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:1.2rem}
.side .logo{padding:.2rem .4rem;color:var(--tx)}
.snav a{display:flex;align-items:center;gap:.6rem;padding:.6rem .8rem;border-radius:10px;color:var(--mu);text-decoration:none;font-weight:600;margin:.1rem 0}
.snav a:hover{background:var(--soft);color:var(--tx)}.snav a.on{background:var(--brand-l);color:var(--acc)}
.sfoot{margin-top:auto;color:var(--mu);font-size:.75rem;padding:.4rem}
.col{flex:1;min-width:0}
.top{display:flex;justify-content:flex-end;align-items:center;gap:.4rem;padding:.6rem 1.5rem;border-bottom:1px solid var(--bd)}
.top .ic{font-size:1.3rem;text-decoration:none;padding:.25rem .5rem;border-radius:10px}.top .ic:hover,.top .ic.on{background:var(--brand-l)}
.top .out{color:var(--mu);text-decoration:none;font-weight:600;font-size:.9rem;padding:.3rem .6rem}
main.wide{max-width:1400px;margin:0 auto;padding:1.5rem}
body.a h1{font-size:1.5rem}
@media(max-width:820px){.shell{flex-direction:column}.side{width:auto;height:auto;position:static;flex-direction:row;align-items:center;overflow-x:auto;padding:.5rem;gap:.6rem}.snav{display:flex;gap:.2rem}.sfoot{display:none}.top{padding:.4rem .8rem}main.wide{padding:1rem}}

*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{background:var(--card);border-bottom:1px solid var(--bd);position:sticky;top:0;z-index:5}
.bar{max-width:880px;margin:0 auto;padding:.6rem 1rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap}
.logo{display:flex;align-items:center;gap:.5rem;font-weight:800;font-size:1.25rem;color:var(--acc);text-decoration:none}
.logo i{background:var(--brand);color:#fff;border-radius:10px;width:32px;height:32px;display:grid;place-items:center;font-style:normal;font-size:1.1rem}
nav{margin-left:auto;display:flex;gap:.25rem;flex-wrap:wrap}
nav a{padding:.4rem .8rem;border-radius:999px;color:var(--mu);text-decoration:none;font-weight:600;font-size:.95rem}
nav a:hover{background:var(--brand-l);color:var(--acc)}
nav a.on{background:var(--brand-l);color:var(--acc)}
main{max-width:880px;margin:0 auto;padding:1.25rem 1rem 3rem}
h1{font-size:1.6rem;margin:.2rem 0 .2rem}h2{font-size:1.2rem;margin:1.5rem 0 .5rem}
.sub{color:var(--mu);margin:0 0 1rem}
.card{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:1rem 1.1rem;margin:.75rem 0;box-shadow:0 1px 2px rgba(0,0,0,.03)}
.card.done{border-color:var(--ok);background:var(--done)}
.row{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap}
.ico{font-size:1.6rem}.grow{flex:1}.name{font-weight:700;font-size:1.05rem}
.badge{display:inline-block;padding:.15rem .6rem;border-radius:999px;font-size:.8rem;font-weight:700}
.badge.ok{background:var(--ok-l);color:var(--ok)}.badge.no{background:var(--warn-l);color:var(--warn)}
.progress{height:10px;background:var(--brand-l);border-radius:99px;overflow:hidden;margin:.5rem 0 1rem}
.progress b{display:block;height:100%;background:var(--brand);border-radius:99px}
input,button,.btn{font:inherit}
input[type=text],input[type=password],input[type=number],input:not([type]){width:100%;padding:.65rem .8rem;border:1px solid var(--bd);border-radius:10px;background:var(--card);margin:.25rem 0}
input:focus{outline:2px solid var(--brand);border-color:transparent}
input[type=file]{width:100%;margin:.4rem 0;padding:.4rem;border:1px dashed var(--bd2);border-radius:10px;background:var(--brand-l)}
input[type=file]::file-selector-button{background:var(--brand);color:#fff;border:0;border-radius:8px;padding:.45rem .8rem;margin-right:.7rem;font-weight:600;cursor:pointer}
button,.btn{background:var(--brand);color:#fff;border:0;border-radius:10px;padding:.65rem 1.1rem;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}
button:hover,.btn:hover{background:var(--brand-d)}
button:disabled{opacity:.6}
.btn.sec{background:var(--card);color:var(--acc);border:1px solid var(--bd2)}
.grid{display:grid;gap:.5rem}@media(min-width:640px){.grid.two{grid-template-columns:1fr 1fr}.grid.f{grid-template-columns:2fr 2fr 1.5fr 1.5fr auto;align-items:end}}
.tw{overflow-x:auto;border:1px solid var(--bd);border-radius:16px;background:var(--card)}
table{border-collapse:collapse;width:100%;min-width:560px}th,td{padding:.65rem .7rem;text-align:center;border-bottom:1px solid var(--bd)}
th:first-child,td:first-child{text-align:left}th{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;color:var(--mu);background:var(--soft)}
tr:last-child td{border-bottom:0}
td a{color:var(--ok);font-weight:700;text-decoration:none;background:var(--ok-l);padding:.15rem .5rem;border-radius:8px;white-space:nowrap}
td .miss{color:var(--bd2)}.small{font-size:.85rem;color:var(--mu)}
.steps{counter-reset:s;list-style:none;padding:0}
.steps li{counter-increment:s;position:relative;padding:.8rem 1rem .8rem 3.2rem;background:var(--card);border:1px solid var(--bd);border-radius:14px;margin:.6rem 0}
.steps li:before{content:counter(s);position:absolute;left:.9rem;top:.75rem;width:1.6rem;height:1.6rem;border-radius:50%;background:var(--brand);color:#fff;font-weight:800;display:grid;place-items:center;font-size:.9rem}
details{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:.7rem 1rem;margin:.5rem 0}summary{font-weight:700;cursor:pointer}
.err{background:var(--err-bg);color:var(--err);border:1px solid var(--err-bd);border-radius:10px;padding:.6rem .8rem;margin:.6rem 0}
.hero{max-width:420px;margin:2rem auto}
.hero .card{padding:1.4rem}.center{text-align:center}
.tip{background:var(--brand-l);border-radius:12px;padding:.7rem 1rem;color:var(--acc);margin:.8rem 0}

select{padding:.6rem .7rem;border:1px solid var(--bd);border-radius:10px;background:var(--card);font:inherit;max-width:100%}
.filters{display:flex;gap:.6rem;flex-wrap:wrap;align-items:end;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:.8rem 1rem;margin:.8rem 0}
.filters label{display:block;font-size:.75rem;color:var(--mu);font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:.15rem}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.6rem;margin:.8rem 0}
.kpi{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:.8rem 1rem}
.kpi b{display:block;font-size:1.7rem;line-height:1.2}.kpi span{color:var(--mu);font-size:.85rem}
.kpi.good b{color:var(--ok)}.kpi.warn b{color:var(--warn)}
.two{display:grid;gap:.8rem}@media(min-width:760px){.two{grid-template-columns:1fr 1fr}}
.bars .b{display:grid;grid-template-columns:90px 1fr 50px;gap:.5rem;align-items:center;margin:.35rem 0;font-size:.9rem}
.bars .t{height:12px;background:var(--soft2);border-radius:99px;overflow:hidden}.bars .t i{display:block;height:100%;background:var(--brand);border-radius:99px}
.trend{display:flex;gap:.5rem;align-items:flex-end;height:130px;margin-top:.4rem}
.trend .c{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;font-size:.72rem;color:var(--mu)}
.trend .c i{display:block;width:100%;max-width:46px;background:var(--brand);border-radius:8px 8px 0 0;min-height:3px}
.trend .c.cur i{background:#818cf8}
.note{font-size:.85rem;color:var(--tx);background:var(--soft);border-radius:8px;padding:.3rem .5rem;margin-top:.3rem}
.stat-ok{color:var(--ok);font-weight:700}.stat-no{color:var(--warn);font-weight:700}
td.l{text-align:left}
a.kpi{text-decoration:none;color:inherit;display:block}a.kpi:hover{border-color:var(--acc)}
.btn.sm{padding:.3rem .65rem;font-size:.85rem;border-radius:8px}.act{display:flex;gap:.3rem;flex-wrap:wrap;justify-content:center}
.badge.red{background:var(--err-bg);color:var(--err)}.badge.gr{background:var(--soft2);color:var(--mu)}
textarea{width:100%;padding:.65rem .8rem;border:1px solid var(--bd);border-radius:10px;font:inherit;margin:.25rem 0;min-height:90px}
.ck{display:flex;gap:.5rem;flex-wrap:wrap}.ck label{display:flex;align-items:center;gap:.3rem;background:var(--card);border:1px solid var(--bd);border-radius:999px;padding:.25rem .7rem;font-size:.9rem}
h3{font-size:1rem;margin:1rem 0 .2rem;color:var(--acc)}.split{font-size:.78rem;color:var(--mu);margin-top:.15rem;line-height:1.3}
tr.tot td{font-weight:800;background:var(--soft)}ul.rec{list-style:none;padding:0;margin:.3rem 0 0}ul.rec li{padding:.3rem 0;border-bottom:1px solid var(--bd);font-size:.9rem}ul.rec li:last-child{border:0}
code{background:var(--soft2);padding:.1rem .35rem;border-radius:6px;font-size:.9em}
`;
const SCRIPT = `document.addEventListener('submit',e=>{const b=e.target.querySelector('button');if(b&&e.target.method!=='get'){b.disabled=true;b.textContent='Enviando…'}});`;
const SCRIPT_ADMIN = `document.addEventListener('click',e=>{const a=e.target.closest('a[data-claim]');if(!a)return;const f=new FormData();f.append('beacon','1');for(const k in a.dataset)f.append(k,a.dataset[k]);navigator.sendBeacon('/admin/reclamo',f);setTimeout(()=>location.reload(),1500)});`;

const doc = (cls, title, inner, status = 200, headers = {}) => new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="${cls === "a" ? "#0b1120" : "#ea580c"}"><title>${esc(title)} · Rendi</title><style>${CSS}</style></head><body class="${cls}">${inner}<script>${SCRIPT}${cls === "a" ? SCRIPT_ADMIN : ""}</script></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const TABS = [["/mi", "📄", "Este mes", "mi"], ["/historial", "🗂", "Historial", "hist"], ["/ayuda", "❓", "Ayuda", "ayuda"]];
function tlayout(title, body, { on = "", name = "", bare = false, status = 200 } = {}) {
  const top = `<header class="tbar"><a class="logo" href="${bare ? "/" : "/mi"}"><i>R</i>Rendi</a>${bare ? `<a class="tlink" href="/ayuda">¿Cómo funciona?</a>` : `<span class="who">${esc(name)}</span><a class="tlink" href="/salir">Salir</a>`}</header>`;
  const tabs = bare ? "" : `<nav class="tabs">${TABS.map(([h, i, t, k]) => `<a href="${h}"${k === on ? ' class="on"' : ""}><i>${i}</i>${t}</a>`).join("")}</nav>`;
  return doc("t", title, `${top}<main>${body}</main>${tabs}`, status);
}
const ANAV = [["/admin", "📊", "Panel", "panel"], ["/admin/pendientes", "⏰", "Pendientes", "pend"], ["/admin/cargar", "➕", "Cargar", "cargar"], ["/admin/inquilinos", "👥", "Inquilinos", "inq"], ["/admin/ayuda", "❓", "Ayuda", "ayuda"]];
function alayout(title, body, on = "", status = 200) {
  const side = `<aside class="side"><a class="logo" href="/admin"><i>R</i>Rendi</a><div class="snav">${ANAV.map(([h, i, t, k]) => `<a href="${h}"${k === on ? ' class="on"' : ""}><span>${i}</span>${t}</a>`).join("")}</div><div class="sfoot">Administración</div></aside>`;
  const top = `<div class="top"><a class="ic${on === "config" ? " on" : ""}" href="/admin/config" title="Ajustes" aria-label="Ajustes">⚙️</a><a class="out" href="/salir">Salir</a></div>`;
  return doc("a", title, `<div class="shell">${side}<div class="col">${top}<main class="wide">${body}</main></div></div>`, status);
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
const splitHtml = (sp) => (sp ? `<div class="split">Dueño ${money(sp.o)} · Gestión ${money(sp.g)} (${sp.pc}%)</div>` : "");

const loginForm = (err) => `<div class="hero"><div class="card"><div class="center"><div class="ico">🧾</div><h1>Tus comprobantes, ordenados</h1><p class="sub">Ingresá con tu usuario. La administración entra con el mismo formulario.</p></div>
${err ? `<div class="err">${err}</div>` : ""}
<form method="post" action="/login"><label class="small">Usuario</label><input name="u" autocapitalize="none" autocomplete="username" required>
<label class="small">Contraseña</label><input name="p" type="password" autocomplete="current-password" required>
<button style="width:100%;margin-top:.6rem">Entrar</button></form>
<p class="small center" style="margin-top:1rem">¿Primera vez? Pedile tus datos de acceso a la administración.</p></div></div>`;

const ayudaInquilino = (S) => `<h1>Cómo funciona</h1><p class="sub">Subir tus comprobantes lleva un minuto por mes.</p>
<ol class="steps">
<li><b>Ingresá</b> con tu usuario y contraseña. Te quedás conectado en tu celular durante 30 días.</li>
<li><b>Elegí la casilla</b> que corresponde: ${S.list.map((x) => `${x.icon} ${esc(x.label)}`).join(", ")}.</li>
<li><b>Subí el comprobante</b>: sacale una foto o elegí un PDF (hasta ${S.max_mb} MB). Si querés, anotá el monto y una observación para la administración.</li>
<li><b>Listo</b>: la casilla se pone en verde ✔. Podés <b>reemplazar</b> el archivo o editar el monto y la observación cuando quieras durante el mes.</li>
</ol>
<div class="tip">Cada mes arranca con las casillas vacías. Los meses anteriores están en la pestaña “Historial”. Con “⬇ Descargar” te bajás cada comprobante con un nombre ordenado.</div>
<h2>Preguntas frecuentes</h2>
<details><summary>¿Puedo usarlo desde el celular?</summary><p>Sí, está pensado para eso. Al tocar “Elegir archivo” podés abrir la cámara.</p></details>
<details><summary>¿Quién ve mis comprobantes?</summary><p>Solo vos y la administración.</p></details>
<details><summary>¿Para qué sirve la observación?</summary><p>Para avisar algo: “pagué en dos partes”, “la factura llegó con aumento”, etc. La administración la ve junto al comprobante.</p></details>
<details><summary>No uso mucho el celular / la computadora</summary><p>Mandale el comprobante a la administración (por WhatsApp o como te quede cómodo): lo carga por vos.</p></details>
<details><summary>Un servicio no me corresponde este mes</summary><p>Avisale a la administración, que puede sacarlo de tu lista.</p></details>
<details><summary>Me olvidé la contraseña</summary><p>Pedile a la administración que te genere una nueva.</p></details>
<p><a class="btn" href="/mi">Ir a mis comprobantes</a></p>`;

const ayudaAdmin = (origin) => `<h1>Cómo funciona (administración)</h1><p class="sub">Guía rápida para el cierre mensual.</p>
<ol class="steps">
<li><b>Entrá</b> con el usuario <code>admin</code>. Los inquilinos ven solo lo suyo.</li>
<li><b>Creá a cada inquilino</b> en “Inquilinos” y completá su ficha (✏️): mail, WhatsApp, honorarios propios y qué conceptos le corresponden.</li>
<li><b>Pasale los datos</b>: la dirección <code>${esc(origin)}</code>, su usuario y su contraseña.</li>
<li><b>Seguí el avance</b> en el Panel: filtros por mes, inquilino, concepto y estado. Ahí ves también cuánto del alquiler es del dueño y cuánto de la gestión.</li>
<li><b>Reclamá</b> desde “⏰ Pendientes”: botón de WhatsApp o mail con el mensaje armado, y queda registrado cuántas veces reclamaste.</li>
<li><b>Cargá por ellos</b> desde “➕ Cargar” cuando un inquilino te manda el comprobante por otro medio.</li>
<li><b>Cerrá el mes</b> con “⬇ CSV” (incluye honorarios y dueño) o descargá cada comprobante con nombre ordenado.</li>
</ol>
<div class="tip">Todo se personaliza en la ⚙️ de arriba a la derecha: porcentaje de honorarios, conceptos, día de vencimiento, formato del nombre de descarga, mensaje de reclamo y avisos por mail.</div>
<h2>Importante</h2>
<details><summary>Dónde se guardan los archivos</summary><p>Por ahora en el almacenamiento de Rendi (Cloudflare). El volcado automático a Drive y planilla es un paso futuro.</p></details>
<details><summary>Avisos por mail</summary><p>Se envían a la casilla que pongas en Config cuando el servicio de mail esté conectado. Mientras tanto ves las últimas cargas en el Panel.</p></details>
<details><summary>Renombrar o quitar un concepto</summary><p>Los comprobantes ya cargados quedan asociados al nombre anterior: si lo renombrás, aparecen como concepto aparte en el historial.</p></details>
<p><a class="btn" href="/admin">Ir al panel</a></p>`;

async function pendingList(env, S, tenants) {
  const months = monthsBack(S.pending_months), from = months[months.length - 1];
  const { results: recs } = await env.DB.prepare("SELECT tenant_id,period,concept FROM receipts WHERE period>=?").bind(from).all();
  const have = new Set(recs.map((r) => `${r.tenant_id}|${r.period}|${r.concept}`));
  const { results: cl } = await env.DB.prepare("SELECT tenant_id,period,concept,COUNT(*) n,MAX(sent_at) last FROM claims WHERE period>=? GROUP BY tenant_id,period,concept").bind(from).all();
  const claims = Object.fromEntries(cl.map((c) => [`${c.tenant_id}|${c.period}|${c.concept}`, c]));
  const out = [];
  for (const p of months) {
    const days = overdueDays(p, S.due_day);
    for (const t of tenants) {
      if ((t.created_at || "").slice(0, 7) > p) continue;
      for (const c of S.tcs(t)) {
        const k = `${t.id}|${p}|${c}`;
        if (!have.has(k)) out.push({ t, p, c, days, claim: claims[k] || null });
      }
    }
  }
  return out.sort((a, b) => b.days - a.days || a.t.name.localeCompare(b.t.name));
}
const TCOLS = "id,name,unit,username,created_at,email,phone,fee_pct,concepts";

const TENANT_SQL = `SELECT ${TCOLS} FROM tenants ORDER BY name`;

export default {
  async fetch(req, env, ctx) {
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
        return tlayout("Ingresar", loginForm("Usuario o contraseña incorrectos."), { bare: true, status: 401 });
      }
      if (await isAdmin(req, env)) return redirect("/admin");
      if (await tenantFromCookie(req, env)) return redirect("/mi");
      return tlayout("Ingresar", loginForm(), { bare: true });
    }
    if (path === "/salir") return redirect("/", { "set-cookie": "s=; Path=/; Max-Age=0" });
    if (path === "/ayuda") {
      const t = await tenantFromCookie(req, env);
      return tlayout("Cómo funciona", ayudaInquilino(await loadSettings(env)), { on: "ayuda", name: t?.name, bare: !t });
    }

    // ---------- Vista INQUILINO ----------
    if (path === "/mi" || path === "/historial") {
      if (await isAdmin(req, env)) return redirect("/admin");
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const S = await loadSettings(env);
      const cs = S.tcs(t);
      const cur = period();
      const { results: all } = await env.DB.prepare("SELECT * FROM receipts WHERE tenant_id=? ORDER BY period DESC").bind(t.id).all();
      const links = (d) => (d.r2_key ? `<a class="btn sec sm" href="/archivo/${d.id}" target="_blank">Ver</a><a class="btn sec sm" href="/archivo/${d.id}?dl=1">⬇ Descargar</a>` : `<span class="small">Cargado por la administración</span>`);

      if (path === "/historial") {
        const periods = [...new Set([cur, ...all.map((r) => r.period)])].sort().reverse();
        const cards = periods.map((pp) => {
          const rs = all.filter((r) => r.period === pp);
          const n = cs.filter((c) => rs.some((r) => r.concept === c)).length;
          const rows = cs.map((c) => {
            const r = rs.find((x) => x.concept === c);
            if (!r) return `<li><span>${S.I(c)} ${esc(S.L(c))}</span><span class="miss">—</span></li>`;
            return `<li><span>${S.I(c)} ${esc(S.L(c))}${r.amount != null ? ` <span class="small">· ${money(r.amount)}</span>` : ""}${noteHtml(r.note)}</span><span>${r.r2_key ? `<a href="/archivo/${r.id}" target="_blank">Ver</a><a href="/archivo/${r.id}?dl=1">⬇</a>` : "✔"}</span></li>`;
          }).join("");
          return `<div class="card"><div class="row"><b class="grow">${periodLabel(pp)}${pp === cur ? ` <span class="small">(actual)</span>` : ""}</b><span class="badge ${n === cs.length ? "ok" : "no"}">${n}/${cs.length}</span></div><ul class="hl">${rows}</ul></div>`;
        }).join("");
        return tlayout("Historial", `<div class="greet"><h1>Historial</h1><p class="sub">Tus comprobantes de cada mes. Podés bajarlos cuando quieras.</p></div>${cards}`, { on: "hist", name: t.name });
      }

      const done = Object.fromEntries(all.filter((r) => r.period === cur).map((r) => [r.concept, r]));
      const n = cs.filter((c) => done[c]).length;
      const left = -overdueDays(cur, S.due_day);
      const dueTxt = n === cs.length ? "¡Todo listo este mes! 🎉" : left > 0 ? `Vence el ${S.due_day}: faltan ${left} día${left === 1 ? "" : "s"}` : left === 0 ? `Vence hoy (día ${S.due_day})` : `Venció el ${S.due_day}: hace ${-left} día${left === -1 ? "" : "s"}`;
      const slots = cs.map((c) => {
        const d = done[c];
        return `<div class="card slot${d ? " done" : ""}"><div class="row"><span class="ico">${d ? "✅" : S.I(c)}</span><div class="grow"><div class="name">${esc(S.L(c))}</div><div class="small">${d ? `${d.r2_key ? esc(d.filename) : "Registrado por la administración"}${d.amount != null ? ` · ${money(d.amount)}` : ""}` : "Todavía no lo cargaste"}</div></div><span class="badge ${d ? "ok" : "no"}">${d ? "Recibido" : "Pendiente"}</span></div>
${noteHtml(d?.note)}${d?.r2_key ? `<div class="row" style="margin-top:.6rem">${links(d)}</div>` : ""}
<details><summary class="${d ? "sec" : ""}">${d ? "Reemplazar o editar" : "📤 Subir comprobante"}</summary><form method="post" action="/subir" enctype="multipart/form-data"><input type="hidden" name="concept" value="${c}">
<input type="file" name="file" accept="image/*,application/pdf"${d ? "" : " required"}>
<input type="number" name="amount" step="0.01" placeholder="Monto pagado (opcional)" value="${d?.amount ?? ""}">
<input name="note" maxlength="300" placeholder="Observación (opcional)" value="${esc(d?.note || "")}">
<button style="width:100%;margin-top:.3rem">${d ? "Guardar cambios" : "Subir"}</button></form></details></div>`;
      }).join("");
      return tlayout("Mis comprobantes", `<div class="greet"><h1>Hola, ${esc(t.name.split(" ")[0])} 👋</h1><p class="sub">${esc(periodLabel(cur))}${t.unit ? ` · ${esc(t.unit)}` : ""}</p></div>
<div class="card"><div class="bigp"><b>${n}/${cs.length}</b><span>comprobantes cargados<br>${dueTxt}</span></div><div class="progress" style="margin:.8rem 0 0"><b style="width:${pct(n, cs.length)}%"></b></div></div>${slots}`, { on: "mi", name: t.name });
    }

    if (path.startsWith("/archivo/")) {
      const t = await tenantFromCookie(req, env);
      const adm = await isAdmin(req, env);
      if (!t && !adm) return redirect("/");
      const r = await env.DB.prepare("SELECT r.*, t.name, t.unit, t.username FROM receipts r JOIN tenants t ON t.id=r.tenant_id WHERE r.id=?").bind(path.split("/").pop()).first();
      if (!r || !r.r2_key || (!adm && r.tenant_id !== t.id)) return new Response("No encontrado", { status: 404 });
      const o = await env.FILES.getWithMetadata(r.r2_key, "arrayBuffer");
      if (!o?.value) return new Response("No encontrado", { status: 404 });
      const S = await loadSettings(env);
      const n = dlName(S, r, r);
      const disp = q.get("dl") ? attach(n) : attach(n).replace("attachment", "inline");
      return new Response(o.value, { headers: { "content-type": o.metadata?.contentType || "application/octet-stream", "content-disposition": disp } });
    }

    if (path === "/subir" && req.method === "POST") {
      const t = await tenantFromCookie(req, env);
      if (!t) return redirect("/");
      const S = await loadSettings(env);
      const f = await req.formData();
      const concept = String(f.get("concept"));
      const file = f.get("file");
      const bad = (m) => tlayout("Error", `<div class="err">${m}</div><a class="btn" href="/mi">Volver</a>`, { on: "mi", name: t.name, status: 400 });
      if (!S.tcs(t).includes(concept)) return bad("Concepto inválido.");
      const p = period();
      const existing = await env.DB.prepare("SELECT id FROM receipts WHERE tenant_id=? AND period=? AND concept=?").bind(t.id, p, concept).first();
      const hasFile = file && typeof file === "object" && file.size > 0;
      if (!hasFile && !existing) return bad("Elegí un archivo para subir.");
      if (hasFile && file.size > S.max_mb * 1024 * 1024) return bad(`El archivo supera los ${S.max_mb} MB.`);
      const amt = f.get("amount") ? Number(f.get("amount")) : null;
      const note = String(f.get("note") || "").trim().slice(0, 300) || null;
      if (hasFile) {
        const ext = (file.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
        const key = `${p}/${t.username}/${concept}${ext}`;
        await env.FILES.put(key, await file.arrayBuffer(), { metadata: { contentType: file.type } });
        await env.DB.prepare(`INSERT INTO receipts(tenant_id,period,concept,amount,r2_key,filename,note,source) VALUES(?,?,?,?,?,?,?,'inquilino')
          ON CONFLICT(tenant_id,period,concept) DO UPDATE SET amount=excluded.amount,r2_key=excluded.r2_key,filename=excluded.filename,note=excluded.note,source='inquilino',uploaded_at=CURRENT_TIMESTAMP`)
          .bind(t.id, p, concept, amt, key, file.name, note).run();
      } else {
        await env.DB.prepare("UPDATE receipts SET amount=?, note=?, uploaded_at=CURRENT_TIMESTAMP WHERE id=?").bind(amt, note, existing.id).run();
      }
      const job = notify(env, S, url.origin, t, concept, p, hasFile ? "cargó" : "actualizó");
      if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
      return redirect("/mi");
    }

    // ---------- Vista ADMIN ----------
    if (path.startsWith("/admin")) {
      if (!(await isAdmin(req, env))) return req.headers.get("authorization") ? adminChallenge() : redirect("/");
      const S = await loadSettings(env);
      const A = (title, body, on) => alayout(title, body, on);
      const errPage = (m, back = "/admin") => alayout("Error", `<div class="err">${m}</div><a class="btn" href="${back}">Volver</a>`, "", 400);
      if (path === "/admin/ayuda") return A("Cómo funciona", ayudaAdmin(url.origin), "ayuda");
      const tenants = (await env.DB.prepare(TENANT_SQL).all()).results;
      const byUser = Object.fromEntries(tenants.map((t) => [t.username, t]));

      // ---- Configuración ----
      if (path === "/admin/config") {
        if (req.method === "POST") {
          const f = await req.formData();
          const g = (k) => String(f.get(k) ?? "").trim();
          const list = parseConcepts(g("concepts"));
          if (!list.length) return errPage("Tiene que haber al menos un concepto.", "/admin/config");
          const vals = {
            concepts: list.map((x) => `${x.icon === "📄" ? "" : x.icon + " "}${x.label}`).join("\n"),
            fee_pct: String(Math.min(100, Math.max(0, Number(g("fee_pct")) || 0))),
            fee_concept: list.some((x) => x.k === g("fee_concept")) ? g("fee_concept") : list[0].k,
            due_day: String(Math.min(28, Math.max(1, Number(g("due_day")) || 10))),
            pending_months: String(Math.min(12, Math.max(1, Number(g("pending_months")) || 3))),
            filename_tpl: g("filename_tpl") || DEF.filename_tpl,
            max_mb: String(Math.min(25, Math.max(1, Number(g("max_mb")) || 10))),
            admin_email: g("admin_email"),
            notify_on: f.get("notify_on") ? "1" : "0",
            mail_from: g("mail_from") || DEF.mail_from,
            claim_tpl: g("claim_tpl") || DEF.claim_tpl,
          };
          for (const [k, v] of Object.entries(vals)) await env.DB.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, v).run();
          return redirect("/admin/config?ok=1");
        }
        const ej = dlName(S, { name: "Ana Pérez", unit: "2B", username: "ana" }, { period: period(), concept: S.fee_concept, filename: "x.pdf" });
        const mailOn = !!env.RESEND_API_KEY;
        return A("Configuración", `<h1>Configuración</h1><p class="sub">Todos los parámetros de Rendi en un solo lugar.</p>${q.get("ok") ? `<div class="tip">✔ Cambios guardados.</div>` : ""}
<form method="post" action="/admin/config">
<div class="card"><h3>💰 Honorarios de la gestión</h3>
<div class="grid two"><div><label class="small">Porcentaje que se queda la gestión</label><input type="number" name="fee_pct" step="0.01" min="0" max="100" value="${S.fee_pct}"></div>
<div><label class="small">Se calcula sobre el concepto</label>${select("fee_concept", S.list.map((x) => [x.k, x.label]), S.fee_concept)}</div></div>
<p class="small">Es el valor general; cada inquilino puede tener uno propio en su ficha. Se aplica al monto que declara el inquilino (o que cargás vos).</p></div>
<div class="card"><h3>🧾 Conceptos</h3><textarea name="concepts" rows="6">${esc(S.list.map((x) => `${x.icon === "📄" ? "" : x.icon + " "}${x.label}`).join("\n"))}</textarea>
<p class="small">Uno por línea; podés empezar con un emoji (ej: <code>🛗 Ascensor</code>). Si renombrás uno, lo ya cargado queda con el nombre anterior.</p></div>
<div class="card"><h3>⏰ Vencimientos y pendientes</h3>
<div class="grid two"><div><label class="small">Día del mes en que vencen los comprobantes</label><input type="number" name="due_day" min="1" max="28" value="${S.due_day}"></div>
<div><label class="small">Meses a revisar en “Pendientes”</label><input type="number" name="pending_months" min="1" max="12" value="${S.pending_months}"></div></div>
<label class="small">Mensaje de reclamo</label><textarea name="claim_tpl" rows="4">${esc(S.claim_tpl)}</textarea>
<p class="small">Variables: <code>{nombre}</code> <code>{concepto}</code> <code>{mes}</code> <code>{año}</code> <code>{link}</code></p></div>
<div class="card"><h3>📎 Archivos</h3>
<label class="small">Nombre al descargar un comprobante</label><input name="filename_tpl" value="${esc(S.filename_tpl)}">
<p class="small">Variables: <code>{inquilino}</code> <code>{concepto}</code> <code>{mes}</code> <code>{mm}</code> <code>{año}</code> <code>{unidad}</code> <code>{usuario}</code>. Ejemplo: <b>${esc(ej)}</b></p>
<label class="small">Tamaño máximo por archivo (MB, hasta 25)</label><input type="number" name="max_mb" min="1" max="25" value="${S.max_mb}"></div>
<div class="card"><h3>✉️ Avisos por mail</h3>
<label class="small">Mail de la administración (recibe los avisos)</label><input type="email" name="admin_email" value="${esc(S.admin_email)}" style="width:100%;padding:.65rem .8rem;border:1px solid var(--bd);border-radius:10px">
<label class="row" style="margin:.5rem 0"><input type="checkbox" name="notify_on" value="1"${S.notify_on === "1" ? " checked" : ""} style="width:auto"> Avisarme cuando un inquilino cargue algo</label>
<label class="small">Remitente</label><input name="mail_from" value="${esc(S.mail_from)}">
<div class="${mailOn ? "tip" : "err"}">${mailOn ? "✔ Servicio de mail conectado: los avisos se envían." : "Servicio de mail todavía no conectado: no se envían avisos. Mientras tanto, las últimas cargas aparecen en el Panel."}</div></div>
<button style="width:100%">Guardar configuración</button></form>`, "config");
      }

      // ---- Alta / edición de inquilinos ----
      if (path === "/admin/tenant" && req.method === "POST") {
        const f = await req.formData();
        const u = String(f.get("u")).trim().toLowerCase();
        if (u === "admin") return errPage("El usuario “admin” está reservado.", "/admin/inquilinos");
        const salt = crypto.randomUUID();
        try {
          await env.DB.prepare("INSERT INTO tenants(name,unit,username,salt,pass_hash,email,phone) VALUES(?,?,?,?,?,?,?)")
            .bind(String(f.get("name")), String(f.get("unit")), u, salt, await pbkdf2(String(f.get("p")), salt), String(f.get("email") || "").trim() || null, String(f.get("phone") || "").replace(/[^\d]/g, "") || null).run();
        } catch (e) { return errPage("Ese usuario ya existe. Elegí otro.", "/admin/inquilinos"); }
        return redirect(`/admin/inquilino?u=${encodeURIComponent(u)}`);
      }
      if (path === "/admin/inquilino") {
        const key = (req.method === "POST" ? (await req.clone().formData()).get("u") : q.get("u")) || "";
        const t = byUser[String(key)];
        if (!t) return errPage("Inquilino no encontrado.", "/admin/inquilinos");
        if (req.method === "POST") {
          const f = await req.formData();
          const feeRaw = String(f.get("fee_pct") || "").trim();
          const fee = feeRaw !== "" && Number.isFinite(Number(feeRaw)) ? Math.min(100, Math.max(0, Number(feeRaw))) : null;
          const sel = f.getAll("cs").map(String).filter((c) => S.cs.includes(c));
          const csV = sel.length === 0 || sel.length === S.cs.length ? null : sel.join(",");
          await env.DB.prepare("UPDATE tenants SET name=?,unit=?,email=?,phone=?,fee_pct=?,concepts=? WHERE id=?")
            .bind(String(f.get("name") || t.name).trim(), String(f.get("unit") || "").trim(), String(f.get("email") || "").trim() || null, String(f.get("phone") || "").trim() || null, fee, csV, t.id).run();
          const np = String(f.get("p") || "");
          if (np) { const salt = crypto.randomUUID(); await env.DB.prepare("UPDATE tenants SET salt=?,pass_hash=? WHERE id=?").bind(salt, await pbkdf2(np, salt), t.id).run(); }
          return redirect(`/admin/inquilino?u=${encodeURIComponent(t.username)}&ok=1`);
        }
        const mine = S.tcs(t);
        return A("Ficha de inquilino", `<h1>${esc(t.name)}</h1><p class="sub">Usuario <code>${esc(t.username)}</code></p>${q.get("ok") ? `<div class="tip">✔ Cambios guardados.</div>` : ""}
<form class="card" method="post" action="/admin/inquilino"><input type="hidden" name="u" value="${esc(t.username)}">
<div class="grid two"><div><label class="small">Nombre</label><input name="name" value="${esc(t.name)}" required></div><div><label class="small">Unidad / dirección</label><input name="unit" value="${esc(t.unit)}"></div>
<div><label class="small">Mail (para reclamos)</label><input name="email" type="text" value="${esc(t.email)}"></div><div><label class="small">WhatsApp (con código de país, ej: 5491112345678)</label><input name="phone" value="${esc(t.phone)}"></div>
<div><label class="small">Honorarios propios % (vacío = general ${S.fee_pct}%)</label><input type="number" name="fee_pct" step="0.01" min="0" max="100" value="${t.fee_pct ?? ""}"></div>
<div><label class="small">Nueva contraseña (vacío = no cambiar)</label><input name="p" autocomplete="off"></div></div>
<label class="small">Conceptos que le corresponden</label><div class="ck">${S.list.map((x) => `<label><input type="checkbox" name="cs" value="${x.k}" style="width:auto"${mine.includes(x.k) ? " checked" : ""}> ${x.icon} ${esc(x.label)}</label>`).join("")}</div>
<p><button>Guardar</button> <a class="btn sec" href="/admin/inquilinos">Volver</a></p></form>`, "inq");
      }
      if (path === "/admin/inquilinos") {
        const rows = tenants.map((t) => `<tr><td class="l"><b>${esc(t.name)}</b></td><td class="l">${esc(t.unit)}</td><td class="l"><code>${esc(t.username)}</code></td><td class="l small">${esc(t.email || "")}${t.email && t.phone ? "<br>" : ""}${esc(t.phone || "")}</td><td>${feePctFor(t, S)}%${t.fee_pct != null ? " ✱" : ""}</td><td>${t.concepts ? S.tcs(t).length + "/" + S.cs.length : "todos"}</td><td><a href="/admin/inquilino?u=${encodeURIComponent(t.username)}">✏️ Editar</a></td></tr>`).join("");
        return A("Inquilinos", `<h1>Inquilinos</h1><p class="sub">${tenants.length} cargado${tenants.length === 1 ? "" : "s"}. Pasales la dirección <code>${esc(url.origin)}</code>, su usuario y su contraseña. ✱ = honorarios propios.</p>
<div class="tw"><table><tr><th>Nombre</th><th>Unidad</th><th>Usuario</th><th>Contacto</th><th>Honorarios</th><th>Conceptos</th><th></th></tr>${rows || `<tr><td class="l" colspan="7">Todavía no hay inquilinos.</td></tr>`}</table></div>
<h2>Nuevo inquilino</h2>
<form class="card" method="post" action="/admin/tenant"><div class="grid two"><div><label class="small">Nombre</label><input name="name" required></div><div><label class="small">Unidad / dirección</label><input name="unit"></div><div><label class="small">Usuario</label><input name="u" autocapitalize="none" required></div><div><label class="small">Contraseña inicial</label><input name="p" required></div><div><label class="small">Mail</label><input name="email" type="text" autocapitalize="none"></div><div><label class="small">Celular / WhatsApp (con código de país, ej: 5491112345678)</label><input name="phone" inputmode="tel"></div></div><p class="small">Alcanza con uno de los dos para poder reclamar; si cargás ambos, elegís por cuál cada vez. Honorarios y conceptos se ajustan en la ficha.</p><button>Crear</button></form>`, "inq");
      }

      // ---- Carga manual (por el admin) ----
      if (path === "/admin/cargar") {
        if (req.method === "POST") {
          const f = await req.formData();
          const t = byUser[String(f.get("u"))];
          const concept = String(f.get("concept")), p = String(f.get("period"));
          const back = (m) => errPage(m, "/admin/cargar");
          if (!t) return back("Elegí un inquilino.");
          if (!S.cs.includes(concept) || !/^\d{4}-\d{2}$/.test(p)) return back("Concepto o período inválido.");
          const file = f.get("file");
          const hasFile = file && typeof file === "object" && file.size > 0;
          if (hasFile && file.size > S.max_mb * 1024 * 1024) return back(`El archivo supera los ${S.max_mb} MB.`);
          const amt = f.get("amount") ? Number(f.get("amount")) : null;
          const note = String(f.get("note") || "").trim().slice(0, 300) || null;
          const existing = await env.DB.prepare("SELECT id FROM receipts WHERE tenant_id=? AND period=? AND concept=?").bind(t.id, p, concept).first();
          if (hasFile) {
            const ext = (file.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
            const key = `${p}/${t.username}/${concept}${ext}`;
            await env.FILES.put(key, await file.arrayBuffer(), { metadata: { contentType: file.type } });
            await env.DB.prepare(`INSERT INTO receipts(tenant_id,period,concept,amount,r2_key,filename,note,source) VALUES(?,?,?,?,?,?,?,'admin')
              ON CONFLICT(tenant_id,period,concept) DO UPDATE SET amount=excluded.amount,r2_key=excluded.r2_key,filename=excluded.filename,note=excluded.note,source='admin',uploaded_at=CURRENT_TIMESTAMP`)
              .bind(t.id, p, concept, amt, key, file.name, note).run();
          } else if (existing) {
            await env.DB.prepare("UPDATE receipts SET amount=?, note=?, uploaded_at=CURRENT_TIMESTAMP WHERE id=?").bind(amt, note, existing.id).run();
          } else {
            await env.DB.prepare("INSERT INTO receipts(tenant_id,period,concept,amount,r2_key,filename,note,source) VALUES(?,?,?,?,'',NULL,?,'admin')").bind(t.id, p, concept, amt, note).run();
          }
          return redirect(`/admin/cargar?ok=${encodeURIComponent(`${t.name} · ${S.L(concept)} · ${periodLabel(p)}`)}`);
        }
        const pt = byUser[q.get("t")]?.username || "", pp = /^\d{4}-\d{2}$/.test(q.get("p") || "") ? q.get("p") : period(), pc = S.cs.includes(q.get("c")) ? q.get("c") : S.cs[0];
        const months = [...new Set([...monthsBack(12), pp])].sort().reverse();
        return A("Cargar comprobante", `<h1>Cargar por un inquilino</h1><p class="sub">Para quienes te mandan el comprobante por WhatsApp o en papel. Si no tenés archivo, podés registrar solo el monto y la observación.</p>${q.get("ok") ? `<div class="tip">✔ Guardado: ${esc(q.get("ok"))}.</div>` : ""}
<form class="card" method="post" action="/admin/cargar" enctype="multipart/form-data">
<div class="grid two"><div><label class="small">Inquilino</label>${select("u", [["", "Elegir…"], ...tenants.map((t) => [t.username, `${t.name}${t.unit ? " · " + t.unit : ""}`])], pt)}</div>
<div><label class="small">Mes</label>${select("period", months.map((m) => [m, periodLabel(m)]), pp)}</div>
<div><label class="small">Concepto</label>${select("concept", S.list.map((x) => [x.k, `${x.icon} ${x.label}`]), pc)}</div>
<div><label class="small">Monto (opcional)</label><input type="number" name="amount" step="0.01"></div></div>
<label class="small">Comprobante (foto o PDF, opcional)</label><input type="file" name="file" accept="image/*,application/pdf">
<label class="small">Observación</label><input name="note" maxlength="300" placeholder="Ej: lo mandó por WhatsApp">
<button>Guardar</button></form>`, "cargar");
      }

      // ---- Pendientes y reclamos ----
      if (path === "/admin/reclamo" && req.method === "POST") {
        const f = await req.formData();
        const t = byUser[String(f.get("u"))];
        const p = String(f.get("p")), c = String(f.get("c")), ch = ["whatsapp", "mail", "manual"].includes(String(f.get("ch"))) ? String(f.get("ch")) : "manual";
        if (t && /^\d{4}-\d{2}$/.test(p) && S.cs.includes(c)) await env.DB.prepare("INSERT INTO claims(tenant_id,period,concept,channel) VALUES(?,?,?,?)").bind(t.id, p, c, ch).run();
        return f.get("beacon") ? new Response(null, { status: 204 }) : redirect("/admin/pendientes");
      }
      if (path === "/admin/pendientes") {
        const ft = byUser[q.get("t")] ? q.get("t") : "", onlyLate = q.get("v") === "1";
        let list = await pendingList(env, S, tenants);
        if (ft) list = list.filter((x) => x.t.username === ft);
        if (onlyLate) list = list.filter((x) => x.days > 0);
        const late = list.filter((x) => x.days > 0).length;
        const rows = list.map((x) => {
          const msg = fill(S.claim_tpl, { nombre: x.t.name, concepto: S.L(x.c), mes: MESES[Number(x.p.slice(5)) - 1], "año": x.p.slice(0, 4), link: url.origin });
          const d = (ch) => `data-claim="1" data-u="${esc(x.t.username)}" data-p="${x.p}" data-c="${x.c}" data-ch="${ch}"`;
          const digits = (x.t.phone || "").replace(/\D/g, "");
          const act = [
            digits ? `<a class="btn sm" ${d("whatsapp")} target="_blank" href="https://wa.me/${digits}?text=${encodeURIComponent(msg)}">💬 WhatsApp</a>` : "",
            x.t.email ? `<a class="btn sm sec" ${d("mail")} href="mailto:${esc(x.t.email)}?subject=${encodeURIComponent(`Falta ${S.L(x.c)} de ${periodLabel(x.p)}`)}&body=${encodeURIComponent(msg)}">✉️ Mail</a>` : "",
            `<form method="post" action="/admin/reclamo" style="display:inline"><input type="hidden" name="u" value="${esc(x.t.username)}"><input type="hidden" name="p" value="${x.p}"><input type="hidden" name="c" value="${x.c}"><input type="hidden" name="ch" value="manual"><button class="btn sm sec" title="Marcar como reclamado">✔ Reclamado</button></form>`,
            `<a class="btn sm sec" href="/admin/cargar?t=${encodeURIComponent(x.t.username)}&p=${x.p}&c=${x.c}">➕ Cargar</a>`,
          ].join("");
          const st = x.days > 0 ? `<span class="badge red">Vencido hace ${x.days} d</span>` : x.days === 0 ? `<span class="badge no">Vence hoy</span>` : `<span class="badge gr">Vence en ${-x.days} d</span>`;
          const cl = x.claim ? `${x.claim.n}× · ${fdt(x.claim.last)}` : `<span class="miss">—</span>`;
          return `<tr><td class="l"><b>${esc(x.t.name)}</b><br><span class="small">${esc(x.t.unit)}</span></td><td class="l">${S.I(x.c)} ${esc(S.L(x.c))}</td><td>${periodLabel(x.p)}</td><td>${st}</td><td class="small">${cl}</td><td><div class="act">${act}</div></td></tr>`;
        }).join("");
        return A("Pendientes", `<h1>Pendientes</h1><p class="sub">Comprobantes que faltan (últimos ${S.pending_months} meses). Vencen el día ${S.due_day} de cada mes.</p>
<form class="filters" method="get"><div><label>Inquilino</label>${select("t", [["", "Todos"], ...tenants.map((t) => [t.username, t.name])], ft)}</div><div><label>Mostrar</label>${select("v", [["", "Todos los pendientes"], ["1", "Solo vencidos"]], onlyLate ? "1" : "")}</div><button>Aplicar</button><a class="btn sec" href="/admin/pendientes">Limpiar</a></form>
<div class="kpis"><div class="kpi ${late ? "warn" : "good"}"><b>${late}</b><span>vencidos sin cargar</span></div><div class="kpi"><b>${list.length}</b><span>pendientes en total</span></div></div>
<div class="tw"><table style="min-width:760px"><tr><th>Inquilino</th><th>Concepto</th><th>Mes</th><th>Estado</th><th>Reclamos</th><th>Acciones</th></tr>${rows || `<tr><td class="l" colspan="6">🎉 No hay pendientes.</td></tr>`}</table></div>
<p class="small">💬 WhatsApp y ✉️ Mail abren el mensaje ya armado (se edita en Config) y quedan registrados como reclamo. Si falta el contacto, completalo en la ficha del inquilino.</p>`, "pend");
      }

      // ---- Panel con filtros ----
      const allMode = q.get("p") === "all";
      const p = allMode ? "all" : /^\d{4}-\d{2}$/.test(q.get("p") || "") ? q.get("p") : period();
      const ft = byUser[q.get("t")] ? q.get("t") : "";
      const fc = S.cs.includes(q.get("c")) ? q.get("c") : "";
      const fs = ["ok", "falta"].includes(q.get("s")) ? q.get("s") : "";
      const shownT = ft ? tenants.filter((t) => t.username === ft) : tenants;
      const shownC = fc ? [fc] : S.cs;
      const cOf = (t) => S.tcs(t).filter((c) => !fc || c === fc);
      const sql = `SELECT r.*, t.name, t.unit, t.username, t.fee_pct FROM receipts r JOIN tenants t ON t.id=r.tenant_id`;
      const recsAll = (await (allMode ? env.DB.prepare(sql + " ORDER BY r.period DESC, t.name") : env.DB.prepare(sql + " WHERE r.period=? ORDER BY t.name").bind(p)).all()).results;
      const recs = recsAll.filter((r) => (!ft || r.username === ft) && (!fc || r.concept === fc));
      const key = (u, c) => `${u}|${c}`;
      const map = Object.fromEntries(recs.map((r) => [key(r.username, r.concept), r]));

      let rows;
      if (allMode) rows = recs.map((r) => ({ t: r, c: r.concept, r, period: r.period }));
      else rows = shownT.flatMap((t) => cOf(t).map((c) => ({ t, c, r: map[key(t.username, c)] || null, period: p })));
      if (fs === "ok") rows = rows.filter((x) => x.r);
      if (fs === "falta") rows = rows.filter((x) => !x.r);

      if (path === "/admin/export") {
        const out = [["periodo", "inquilino", "unidad", "concepto", "estado", "monto", "honorarios_pct", "honorarios_gestion", "al_dueno", "observacion", "archivo", "origen", "subido"],
          ...rows.map((x) => { const sp = x.r ? split(x.r, x.t, S) : null; return [x.period, x.t.name, x.t.unit, S.L(x.c), x.r ? "Cargado" : "Falta", x.r?.amount ?? "", sp?.pc ?? "", sp?.g ?? "", sp?.o ?? "", x.r?.note ?? "", x.r ? (x.r.r2_key ? "Si" : "No") : "", x.r?.source ?? "", x.r?.uploaded_at ?? ""]; })];
        return new Response("﻿" + out.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="rendi-${p}.csv"` } });
      }

      // KPIs
      const loaded = recs.length;
      const total = recs.reduce((a, r) => a + (r.amount || 0), 0);
      const conObs = recs.filter((r) => r.note).length;
      const feeRecs = recs.map((r) => ({ r, sp: split(r, r, S) })).filter((x) => x.sp);
      const rent = feeRecs.reduce((a, x) => a + x.r.amount, 0), mgmt = feeRecs.reduce((a, x) => a + x.sp.g, 0), owner = Math.round((rent - mgmt) * 100) / 100;
      const lateN = (await pendingList(env, S, tenants)).filter((x) => x.days > 0).length;
      let kpis;
      if (allMode) {
        kpis = `<div class="kpi"><b>${loaded}</b><span>comprobantes cargados</span></div><div class="kpi"><b>${money(total)}</b><span>monto declarado</span></div><div class="kpi"><b>${new Set(recs.map((r) => r.period)).size}</b><span>meses con actividad</span></div><div class="kpi ${conObs ? "warn" : ""}"><b>${conObs}</b><span>con observación</span></div>`;
      } else {
        const expected = shownT.reduce((a, t) => a + cOf(t).length, 0);
        const alDia = shownT.filter((t) => cOf(t).length && cOf(t).every((c) => map[key(t.username, c)])).length;
        const pc = pct(loaded, expected);
        kpis = `<div class="kpi ${pc === 100 ? "good" : "warn"}"><b>${pc}%</b><span>completitud (${loaded} de ${expected})</span></div><div class="kpi"><b>${alDia}/${shownT.length}</b><span>inquilinos al día</span></div><div class="kpi"><b>${money(total)}</b><span>monto declarado</span></div><div class="kpi ${conObs ? "warn" : ""}"><b>${conObs}</b><span>con observación</span></div>`;
      }
      kpis += `<a class="kpi ${lateN ? "warn" : "good"}" href="/admin/pendientes"><b>${lateN}</b><span>vencidos sin cargar →</span></a>`;
      const feeKpis = feeRecs.length ? `<h2>${esc(S.L(S.fee_concept))}: dueño y gestión</h2><div class="kpis"><div class="kpi"><b>${money(rent)}</b><span>${esc(S.L(S.fee_concept))} cobrado</span></div><div class="kpi good"><b>${money(owner)}</b><span>para el dueño</span></div><div class="kpi"><b>${money(mgmt)}</b><span>honorarios de la gestión</span></div></div>` : "";

      // Gráficos (solo en vista de un mes)
      let charts = "";
      if (!allMode) {
        const bars = shownC.map((c) => { const tl = shownT.filter((t) => cOf(t).includes(c)); const n = tl.filter((t) => map[key(t.username, c)]).length; return `<div class="b"><span>${S.I(c)} ${esc(S.L(c))}</span><div class="t"><i style="width:${pct(n, tl.length)}%"></i></div><b>${n}/${tl.length}</b></div>`; }).join("");
        const ms = monthsBack(6).reverse();
        const { results: tr } = await env.DB.prepare("SELECT r.period, r.concept, t.username FROM receipts r JOIN tenants t ON t.id=r.tenant_id WHERE r.period>=?").bind(ms[0]).all();
        const cnt = {};
        for (const r of tr) { const tt = byUser[r.username]; if (tt && (!ft || r.username === ft) && cOf(tt).includes(r.concept)) cnt[r.period] = (cnt[r.period] || 0) + 1; }
        const exp = shownT.reduce((a, t) => a + cOf(t).length, 0);
        const trend = ms.map((m) => { const v = pct(cnt[m] || 0, exp); return `<div class="c${m === p ? " cur" : ""}"><span>${v}%</span><i style="height:${Math.max(v, 2)}%"></i><span>${MESES[Number(m.slice(5)) - 1].slice(0, 3)}</span></div>`; }).join("");
        charts = `<div class="two"><div class="card"><b>Avance por concepto</b><div class="bars">${bars}</div></div><div class="card"><b>Completitud últimos 6 meses</b><div class="trend">${trend}</div></div></div>`;
      }

      // Matriz (solo un mes)
      let matrix = "";
      if (!allMode) {
        let mt = shownT;
        if (fs === "ok") mt = mt.filter((t) => cOf(t).every((c) => map[key(t.username, c)]));
        if (fs === "falta") mt = mt.filter((t) => cOf(t).some((c) => !map[key(t.username, c)]));
        const mrows = mt.map((t) => { const cc = cOf(t); const n = cc.filter((c) => map[key(t.username, c)]).length; return `<tr><td class="l"><b>${esc(t.name)}</b><br><span class="small">${esc(t.unit)}</span></td>${shownC.map((c) => { if (!cc.includes(c)) return `<td><span class="miss">n/a</span></td>`; const r = map[key(t.username, c)]; return `<td>${r ? `<a href="${r.r2_key ? `/archivo/${r.id}` : "#"}" ${r.r2_key ? 'target="_blank"' : ""}>✔${r.amount != null ? " " + money(r.amount) : ""}${r.note ? " 💬" : ""}</a>${splitHtml(split(r, r, S))}` : `<span class="miss">—</span>`}</td>`; }).join("")}<td><span class="badge ${n === cc.length ? "ok" : "no"}">${n}/${cc.length}</span></td></tr>`; }).join("");
        matrix = `<h2>Resumen por inquilino</h2><div class="tw"><table><tr><th>Inquilino</th>${shownC.map((c) => `<th>${S.I(c)} ${esc(S.L(c))}</th>`).join("")}<th>Avance</th></tr>${mrows || `<tr><td class="l" colspan="${shownC.length + 2}">Sin resultados con estos filtros.</td></tr>`}</table></div>`;
      }

      // Liquidación dueño / gestión
      let liq = "";
      if (feeRecs.length) {
        const lr = feeRecs.map(({ r, sp }) => `<tr><td class="l">${allMode ? `<span class="small">${periodLabel(r.period)}</span><br>` : ""}<b>${esc(r.name)}</b></td><td>${money(r.amount)}</td><td>${sp.pc}%</td><td>${money(sp.g)}</td><td><b>${money(sp.o)}</b></td></tr>`).join("");
        liq = `<h2>Liquidación de ${esc(S.L(S.fee_concept))}</h2><div class="tw"><table><tr><th>Inquilino</th><th>${esc(S.L(S.fee_concept))}</th><th>%</th><th>Gestión</th><th>Dueño</th></tr>${lr}<tr class="tot"><td class="l">Total</td><td>${money(rent)}</td><td></td><td>${money(mgmt)}</td><td>${money(owner)}</td></tr></table></div>`;
      }

      // Detalle
      const drows = rows.map((x) => `<tr><td class="l">${allMode ? `<span class="small">${periodLabel(x.period)}</span><br>` : ""}<b>${esc(x.t.name)}</b></td><td class="l">${S.I(x.c)} ${esc(S.L(x.c))}</td><td><span class="${x.r ? "stat-ok" : "stat-no"}">${x.r ? "✔ Cargado" : "Falta"}</span>${x.r?.source === "admin" ? `<br><span class="small">por admin</span>` : ""}</td><td>${x.r?.amount != null ? money(x.r.amount) : "—"}</td><td class="l">${x.r?.note ? esc(x.r.note) : `<span class="miss">—</span>`}</td><td class="small">${x.r ? esc((x.r.uploaded_at || "").slice(0, 10)) : ""}</td><td>${x.r ? (x.r.r2_key ? `<div class="act"><a href="/archivo/${x.r.id}" target="_blank">Ver</a><a href="/archivo/${x.r.id}?dl=1">⬇</a></div>` : `<span class="small">sin archivo</span>`) : `<a href="/admin/cargar?t=${encodeURIComponent(x.t.username)}&p=${x.period}&c=${x.c}">➕</a>`}</td></tr>`).join("");
      const warnFalta = allMode && fs === "falta" ? `<div class="tip">Para ver faltantes elegí un mes puntual en “Período”.</div>` : "";
      const detail = `<h2>Detalle de comprobantes <span class="small">(${rows.length})</span></h2>${warnFalta}<div class="tw"><table><tr><th>Inquilino</th><th>Concepto</th><th>Estado</th><th>Monto</th><th>Observación</th><th>Subido</th><th></th></tr>${drows || `<tr><td class="l" colspan="7">Sin resultados con estos filtros.</td></tr>`}</table></div>`;

      const recent = (await env.DB.prepare("SELECT r.concept,r.period,r.source,r.uploaded_at,t.name FROM receipts r JOIN tenants t ON t.id=r.tenant_id ORDER BY r.uploaded_at DESC, r.id DESC LIMIT 5").all()).results;
      const recentHtml = recent.length ? `<div class="card"><b>🔔 Últimas cargas</b><ul class="rec">${recent.map((r) => `<li><span class="small">${fdt(r.uploaded_at)}</span> · <b>${esc(r.name)}</b> · ${S.I(r.concept)} ${esc(S.L(r.concept))} (${periodLabel(r.period)})${r.source === "admin" ? ` <span class="small">· por admin</span>` : ""}</li>`).join("")}</ul></div>` : "";

      const pOpts = [["all", "Todos los meses"], ...[...new Set([...monthsBack(12), p === "all" ? null : p].filter(Boolean))].sort().reverse().map((m) => [m, periodLabel(m)])];
      const filters = `<form class="filters" method="get"><div><label>Período</label>${select("p", pOpts, p)}</div><div><label>Inquilino</label>${select("t", [["", "Todos"], ...tenants.map((t) => [t.username, t.name])], ft)}</div><div><label>Concepto</label>${select("c", [["", "Todos"], ...S.list.map((x) => [x.k, x.label])], fc)}</div><div><label>Estado</label>${select("s", [["", "Todos"], ["ok", "Cargados"], ["falta", "Faltantes"]], fs)}</div><button>Aplicar</button><a class="btn sec" href="/admin">Limpiar</a><a class="btn sec" href="/admin/export?${esc(q.toString())}">⬇ CSV</a></form>`;
      const empty = tenants.length ? "" : `<div class="tip">Todavía no hay inquilinos. Creá el primero en <a href="/admin/inquilinos">Inquilinos</a>.</div>`;
      return A("Panel", `<h1>Panel · ${allMode ? "Todos los meses" : periodLabel(p)}</h1><p class="sub">Estado de los comprobantes cargados por los inquilinos.</p>${empty}${recentHtml}${filters}<div class="kpis">${kpis}</div>${feeKpis}${charts}${matrix}${liq}${detail}`, "panel");
    }
    return tlayout("No encontrado", `<div class="hero center"><h1>Página no encontrada</h1><a class="btn" href="/">Ir al inicio</a></div>`, { bare: true, status: 404 });
  },
};
