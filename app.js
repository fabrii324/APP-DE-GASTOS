'use strict';
/* Mi Bolsillo — app de gastos personales. Todo se guarda en tu teléfono (localStorage). */

const KEY = 'mibolsillo.v1';
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, signed) => {
  const a = Math.abs(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sg = n < 0 ? '−' : (signed && n > 0 ? '+' : '');
  return sg + '$' + a;
};
const parseAmt = v => { const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

/* ---------- Estado ---------- */
function defaults() {
  return {
    v: 1,
    accounts: [{ id: 'a1', name: 'Banco', open: 0 }, { id: 'a2', name: 'Efectivo', open: 0 }],
    cats: [
      { id: 'g1', name: 'Comida', type: 'g', budget: 0 }, { id: 'g2', name: 'Transporte', type: 'g', budget: 0 },
      { id: 'g3', name: 'Internet', type: 'g', budget: 0 }, { id: 'g4', name: 'Renta', type: 'g', budget: 0 },
      { id: 'g5', name: 'Salud', type: 'g', budget: 0 }, { id: 'g6', name: 'Ocio', type: 'g', budget: 0 },
      { id: 'g7', name: 'Otros gastos', type: 'g', budget: 0 },
      { id: 'i1', name: 'Sueldo', type: 'i', budget: 0 }, { id: 'i2', name: 'Otros ingresos', type: 'i', budget: 0 }
    ],
    tx: [], rec: [], goals: [],
    ui: { theme: 'auto', size: 100 }
  };
}
let memoryOnly = null;
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); return Object.assign(defaults(), s, { ui: Object.assign(defaults().ui, s.ui || {}) }); }
  } catch (e) { /* sin almacenamiento */ }
  return defaults();
}
let S = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); memoryOnly = false; }
  catch (e) { if (!memoryOnly) { memoryOnly = true; toast('No se pudo guardar en este navegador'); } }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- Cálculos ---------- */
const acc = id => S.accounts.find(a => a.id === id);
const cat = id => S.cats.find(c => c.id === id);
const goal = id => S.goals.find(g => g.id === id);
function balance(id) {
  let b = (acc(id) || {}).open || 0;
  for (const t of S.tx) {
    if (t.type === 'ingreso' && t.acc === id) b += t.amt;
    else if (t.type === 'gasto' && t.acc === id) b -= t.amt;
    else if (t.type === 'meta' && t.acc === id) b -= t.amt;
    else if (t.type === 'transfer') { if (t.acc === id) b -= t.amt; if (t.to === id) b += t.amt; }
  }
  return Math.round(b * 100) / 100;
}
const goalSaved = id => Math.round(S.tx.filter(t => t.type === 'meta' && t.goal === id).reduce((s, t) => s + t.amt, 0) * 100) / 100;
const monthOf = off => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + off); return d; };
const mkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthLabel = d => { const s = d.toLocaleDateString('es', { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const txOfMonth = k => S.tx.filter(t => t.date.slice(0, 7) === k);
const sum = (arr, f) => Math.round(arr.reduce((s, t) => s + f(t), 0) * 100) / 100;
function spentInCat(catId, k) { return sum(S.tx.filter(t => t.type === 'gasto' && t.cat === catId && t.date.slice(0, 7) === k), t => t.amt); }
function dateLabel(d) {
  const t = today(); const y = new Date(); y.setDate(y.getDate() - 1);
  if (d === t) return 'Hoy'; if (d === ymd(y)) return 'Ayer';
  const [yy, mm, dd] = d.split('-').map(Number);
  return new Date(yy, mm - 1, dd).toLocaleDateString('es', { day: 'numeric', month: 'short' });
}
const TYPE_TITLE = { gasto: 'Saqué plata', ingreso: 'Entró plata', transfer: 'Moví plata', meta: 'Aparté para una meta' };

/* Gastos recurrentes: crea el gasto del mes cuando llega el día */
function applyRecurring() {
  const now = new Date(); const cur = mkey(now); let changed = false;
  for (const r of S.rec) {
    let [y, m] = r.last.split('-').map(Number);
    for (let guard = 0; guard < 36; guard++) {
      m++; if (m > 12) { m = 1; y++; }
      const k = `${y}-${pad(m)}`;
      if (k > cur) break;
      const day = Math.min(r.day, 28);
      if (k === cur && now.getDate() < day) break;
      S.tx.push({ id: uid(), type: 'gasto', amt: r.amt, cat: r.cat, acc: r.acc, date: `${k}-${pad(day)}`, note: r.name, rec: r.id });
      r.last = k; changed = true;
    }
  }
  if (changed) save();
}

/* ---------- Iconos ---------- */
const ICON = {
  inicio: '<path d="M4 4h16v9a8 8 0 01-16 0z"/><path d="M8 9l4 3 4-3"/>',
  mov: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  res: '<path d="M5 20v-8M12 20V4M19 20v-5"/>',
  aj: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'
};
const svg = (p, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

/* ---------- Navegación ---------- */
let view = 'inicio', sub = null, off = 0, menuOpen = false;
function go(v, s = null) { view = v; sub = s; off = 0; menuOpen = false; render(); window.scrollTo(0, 0); }

function render() {
  applyTheme();
  const app = $('#app');
  const blue = view === 'mov' && !menuOpen;
  app.className = blue ? 'blue' : '';
  document.body.classList.toggle('blue-bg', blue);
  let html = '';
  if (view === 'inicio') html = vInicio();
  else if (view === 'mov') html = vMov();
  else if (view === 'res') html = vRes();
  else html = vAjustes();
  html += navHtml();
  if (menuOpen) html += menuHtml();
  app.innerHTML = html;
  const tc = document.querySelector('meta[name=theme-color]');
  if (tc) tc.content = blue ? '#2F45D6' : (document.documentElement.dataset.mode === 'dark' ? '#0E1226' : '#F4F6FB');
}

function navHtml() {
  const it = (k, label) => `<button class="it ${view === k && !menuOpen ? 'on' : ''}" data-act="go" data-v="${k}" aria-label="${label}" ${view === k ? 'aria-current="page"' : ''}><span class="ic">${svg(ICON[k])}</span><span>${label}</span></button>`;
  const plusIcon = menuOpen ? '<path d="M6 6l12 12M18 6L6 18"/>' : '<path d="M12 5v14M5 12h14"/>';
  return `<nav class="nav" aria-label="Principal" style="z-index:20">${it('inicio', 'Inicio')}${it('mov', 'Movimientos')}
    <button class="plus" data-act="menu" aria-label="${menuOpen ? 'Cerrar' : 'Anotar'}">${`<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">${plusIcon}</svg>`}</button>
    ${it('res', 'Resumen')}${it('aj', 'Ajustes')}</nav>`;
}

function menuHtml() {
  const b = (k, t, s, i) => `<button class="big-btn b${i}" data-act="new" data-t="${k}"><b>${t}</b><span>${s}</span></button>`;
  return `<div class="menu" role="dialog" aria-label="Anotar"><div class="inner">
    <div class="top"><div><h1>¿Qué pasó?</h1><p>Elige qué quieres anotar</p></div></div>
    ${b('gasto', 'Saqué plata', 'Un gasto', 0)}${b('ingreso', 'Entró plata', 'Un ingreso', 1)}
    ${b('transfer', 'Moví plata', 'Entre tus cuentas', 2)}${b('meta', 'Aparté para una meta', 'Un aporte de ahorro', 3)}
  </div></div>`;
}

/* ---------- Inicio ---------- */
function txTitle(t) {
  if (t.type === 'gasto' || t.type === 'ingreso') return (cat(t.cat) || {}).name || 'Sin categoría';
  if (t.type === 'transfer') return `${(acc(t.acc) || {}).name || '?'} → ${(acc(t.to) || {}).name || '?'}`;
  return 'Meta: ' + ((goal(t.goal) || {}).name || 'sin meta');
}
function txAmt(t) {
  if (t.type === 'gasto' || t.type === 'meta') return money(-t.amt);
  if (t.type === 'ingreso') return money(t.amt, true);
  return money(t.amt);
}
function txRow(t, showDate) {
  const sub = [showDate ? dateLabel(t.date) : '', t.type === 'transfer' ? 'Transferencia' : (acc(t.acc) || {}).name, t.note].filter(Boolean).join(' · ');
  return `<button class="row" data-act="edit" data-id="${t.id}"><span class="l"><b>${esc(txTitle(t))}</b><span>${esc(sub)}</span></span><span class="r">${txAmt(t)}</span></button>`;
}
const sorted = arr => arr.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

function vInicio() {
  const total = sum(S.accounts, a => balance(a.id));
  const k = mkey(new Date()); const mt = txOfMonth(k);
  const saved = sum(mt, t => t.type === 'ingreso' ? t.amt : t.type === 'gasto' ? -t.amt : 0);
  const cards = S.accounts.slice(0, 4).map((a, i) => `<button class="acard c${i % 4}" data-act="goaj" data-k="cuentas" aria-label="Cuenta ${esc(a.name)}"><span>${esc(a.name)}</span><b>${money(balance(a.id))}</b></button>`).join('');
  const recent = sorted(S.tx).slice(0, 5).map(t => txRow(t, true)).join('');
  return `<div class="top"><h1 class="small">Mi Bolsillo</h1></div>
  <div class="stack">${cards}</div>
  <div class="pocket"><svg viewBox="0 0 390 270" aria-hidden="true"><path d="M14 0 Q195 62 376 0 L376 160 Q376 210 320 222 L195 266 L70 222 Q14 210 14 160 Z" fill="#2F45D6"/><path d="M28 18 Q195 76 362 18 L362 158 Q362 198 316 209 L195 251 L74 209 Q28 198 28 158 Z" fill="none" stroke="#D6F25A" stroke-width="2" stroke-dasharray="7 6"/></svg>
    <div class="txt"><small>En tu bolsillo hay</small><div class="big">${money(total)}</div><div class="save ${saved < 0 ? 'neg' : ''}">${money(saved)} ${saved < 0 ? 'este mes' : 'guardados este mes'}</div></div></div>
  <div class="sec-title">Últimos movimientos</div>
  ${recent || '<div class="empty">Aún no hay movimientos.<br>Toca el botón + para anotar el primero.</div>'}`;
}

/* ---------- Movimientos ---------- */
function vMov() {
  const d = monthOf(off); const list = sorted(txOfMonth(mkey(d)));
  let body = '';
  if (!list.length) body = '<div class="empty">Sin movimientos en este mes.</div>';
  else {
    const days = {}; list.forEach(t => (days[t.date] = days[t.date] || []).push(t));
    body = Object.keys(days).sort().reverse().map(day => {
      const net = sum(days[day], t => t.type === 'ingreso' ? t.amt : t.type === 'gasto' || t.type === 'meta' ? -t.amt : 0);
      return `<div class="dayhead"><span>${dateLabel(day)}</span><span>${net === 0 ? '' : money(net, true)}</span></div>${days[day].map(t => txRow(t, false)).join('')}`;
    }).join('');
  }
  return `<div class="top"><div><h1>Movimientos</h1><p>Tu cinta de ${monthLabel(d).toLowerCase()}</p></div>
    <div class="monthnav"><button data-act="mo" data-d="-1" aria-label="Mes anterior">‹</button><button data-act="mo" data-d="1" aria-label="Mes siguiente" ${off >= 0 ? 'disabled style="opacity:.4"' : ''}>›</button></div></div>
    <div class="receipt">${body}</div>`;
}

/* ---------- Resumen ---------- */
function vRes() {
  const d = monthOf(off), k = mkey(d);
  const gastos = txOfMonth(k).filter(t => t.type === 'gasto');
  const total = sum(gastos, t => t.amt);
  const byCat = {};
  gastos.forEach(t => byCat[t.cat] = (byCat[t.cat] || 0) + t.amt);
  S.cats.filter(c => c.type === 'g' && c.budget > 0 && !(c.id in byCat)).forEach(c => byCat[c.id] = 0);
  const items = Object.keys(byCat).map(id => ({ id, amt: Math.round(byCat[id] * 100) / 100, c: cat(id) })).sort((a, b) => b.amt - a.amt);
  const cups = items.map(i => {
    const budget = i.c ? i.c.budget : 0;
    const pctTot = total ? Math.round(i.amt / total * 100) : 0;
    const fill = budget > 0 ? Math.min(100, i.amt / budget * 100) : pctTot;
    const over = budget > 0 && i.amt > budget;
    const line = budget > 0 ? (over ? `Te pasaste ${money(i.amt - budget)}` : `${Math.round(i.amt / budget * 100)}% de ${money(budget)}`) : `${pctTot}% del gasto`;
    return `<div class="cup ${over ? 'over' : ''}"><div class="fill" style="height:${Math.max(fill, i.amt > 0 ? 4 : 0)}%"></div><div class="stitch"></div>
      <span class="nm">${esc(i.c ? i.c.name : 'Sin categoría')}</span><span class="am">${money(i.amt)}</span><span class="pc">${line}</span></div>`;
  }).join('');
  const goals = S.goals.map(g => {
    const sv = goalSaved(g.id), p = g.target > 0 ? Math.min(100, sv / g.target * 100) : 0;
    return `<button class="goal" data-act="addgoal" data-id="${g.id}"><small>Meta: ${esc(g.name)}</small><span class="big">${money(sv)} de ${money(g.target)}</span><div class="bar"><i style="width:${p}%"></i></div><span class="pc">${sv >= g.target ? '¡Meta cumplida!' : 'Te faltan ' + money(g.target - sv)}</span></button>`;
  }).join('');
  return `<div class="top"><div><h1>Resumen</h1><p>Cuánto se llevó cada gasto · ${money(total)} en total</p></div>
    <div class="monthnav dark"><button data-act="mo" data-d="-1" aria-label="Mes anterior">‹</button><button data-act="mo" data-d="1" aria-label="Mes siguiente" ${off >= 0 ? 'disabled style="opacity:.4"' : ''}>›</button></div></div>
    <p class="note" style="margin-top:-6px">${monthLabel(d)}</p>
    ${cups ? `<div class="grid">${cups}</div>` : '<div class="empty">Sin gastos en este mes.</div>'}
    ${goals}
    ${S.goals.length ? '' : '<div class="tip">Crea una meta de ahorro en <b>Ajustes → Metas de ahorro</b> para verla aquí.</div>'}`;
}

/* ---------- Ajustes ---------- */
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function rowA(act, k, t, s, extra = '') { return `<button class="row" data-act="${act}" data-k="${k}"><span class="l"><b>${t}</b><span>${s}</span></span><span class="chev">${extra || '›'}</span></button>`; }

function vAjustes() {
  if (sub) return vSub();
  return `<div class="top"><div><h1>Ajustes</h1><p>Ordena tu bolsillo</p></div></div>
  <div class="tab">Tu dinero</div><div class="tabline"></div>
  ${rowA('goaj', 'cuentas', 'Cuentas', 'Saldos e historial')}
  ${rowA('goaj', 'cats', 'Categorías y presupuestos', 'Límites y alertas')}
  ${rowA('goaj', 'rec', 'Gastos recurrentes', 'Renta y suscripciones')}
  ${rowA('goaj', 'metas', 'Metas de ahorro', 'Progreso y aportes')}
  <div class="tab">Tus datos</div><div class="tabline"></div>
  ${rowA('backup', 'out', 'Guardar respaldo', 'Descarga una copia completa')}
  ${rowA('backup', 'in', 'Restaurar respaldo', 'Desde una copia guardada')}
  ${rowA('csv', 'out', 'Exportar CSV', 'Guardar o compartir')}
  ${rowA('csv', 'in', 'Importar CSV', 'Desde una copia')}
  <div class="tab">La app</div><div class="tabline"></div>
  ${rowA('look', '', 'Apariencia y accesibilidad', 'Tema y tamaño del texto')}
  ${isStandalone() ? '' : '<div class="tip"><b>Instálala en tu iPhone:</b> en Safari toca Compartir y luego «Añadir a pantalla de inicio». Así abre sin internet y no se borran tus datos.</div>'}
  <div class="tip">Tus datos viven solo en este teléfono. Haz un respaldo de vez en cuando.</div>`;
}

function vSub() {
  const back = '<button class="backbtn" data-act="goaj" data-k="">‹ Ajustes</button>';
  if (sub === 'cuentas') {
    const rows = S.accounts.map(a => `<button class="row" data-act="addacc" data-id="${a.id}"><span class="l"><b>${esc(a.name)}</b><span>Saldo inicial ${money(a.open)}</span></span><span class="r">${money(balance(a.id))}</span></button>`).join('');
    return `${back}<div class="top"><div><h1>Cuentas</h1><p>Saldos e historial</p></div></div>${rows}<button class="addbtn" data-act="addacc">+ Nueva cuenta</button>`;
  }
  if (sub === 'cats') {
    const mk = mkey(new Date());
    const rows = S.cats.map(c => `<button class="row" data-act="addcat" data-id="${c.id}"><span class="l"><b>${esc(c.name)}<span class="pill">${c.type === 'g' ? 'Gasto' : 'Ingreso'}</span></b><span>${c.type === 'g' ? (c.budget > 0 ? 'Límite mensual ' + money(c.budget) + ' · gastado ' + money(spentInCat(c.id, mk)) : 'Sin límite') : 'Categoría de ingreso'}</span></span><span class="chev">›</span></button>`).join('');
    return `${back}<div class="top"><div><h1>Categorías</h1><p>Límites y alertas</p></div></div>${rows}<button class="addbtn" data-act="addcat">+ Nueva categoría</button>`;
  }
  if (sub === 'rec') {
    const rows = S.rec.map(r => `<button class="row" data-act="addrec" data-id="${r.id}"><span class="l"><b>${esc(r.name)}</b><span>Cada mes, el día ${r.day} · ${esc((cat(r.cat) || {}).name || 'Sin categoría')} · ${esc((acc(r.acc) || {}).name || '')}</span></span><span class="r">${money(-r.amt)}</span></button>`).join('');
    return `${back}<div class="top"><div><h1>Recurrentes</h1><p>Renta y suscripciones</p></div></div>${rows || '<div class="empty">Aún no tienes gastos recurrentes.</div>'}<button class="addbtn" data-act="addrec">+ Nuevo recurrente</button><p class="note" style="margin-top:12px">Se anotan solos al abrir la app cuando llega el día.</p>`;
  }
  if (sub === 'metas') {
    const rows = S.goals.map(g => `<button class="row" data-act="addgoal" data-id="${g.id}"><span class="l"><b>${esc(g.name)}</b><span>Meta ${money(g.target)}</span></span><span class="r">${money(goalSaved(g.id))}</span></button>`).join('');
    return `${back}<div class="top"><div><h1>Metas</h1><p>Progreso y aportes</p></div></div>${rows || '<div class="empty">Aún no tienes metas.</div>'}<button class="addbtn" data-act="addgoal">+ Nueva meta</button>`;
  }
  return back;
}

/* ---------- Hojas / formularios ---------- */
let onSubmit = null, onConfirm = null;
function openSheet(html, submit) {
  onSubmit = submit || null;
  const s = $('#sheet'); s.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`; s.hidden = false;
  const f = s.querySelector('input:not([type=hidden]),select'); if (f && !/Mobi|iPhone|iPad/.test(navigator.userAgent)) f.focus();
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; onSubmit = null; onConfirm = null; }
function confirmSheet(title, text, label, fn) {
  onConfirm = fn;
  openSheet(`<h2>${title}</h2><p class="note">${text}</p><div class="btns"><button class="btn alt" data-act="close" type="button">Cancelar</button><button class="btn" data-act="yes" type="button">${label}</button></div>`);
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
const opts = (arr, sel, f = x => x.name) => arr.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(f(x))}</option>`).join('');
const field = (label, name, val, extra = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(val ?? '')}" ${extra}></label>`;
const sel = (label, name, options) => `<label class="field"><span>${label}</span><select name="${name}">${options}</select></label>`;

function txForm(type, id) {
  const t = id ? S.tx.find(x => x.id === id) : null;
  type = t ? t.type : type;
  if (type === 'meta' && !S.goals.length) { openSheet(`<h2>Aparté para una meta</h2><p class="note">Primero crea una meta de ahorro.</p><div class="btns"><button class="btn alt" data-act="close" type="button">Cerrar</button><button class="btn lime" data-act="addgoal" type="button">Crear meta</button></div>`); return; }
  const v = t || { type, date: today(), acc: S.accounts[0].id, to: (S.accounts[1] || S.accounts[0]).id, cat: (S.cats.find(c => c.type === (type === 'ingreso' ? 'i' : 'g')) || {}).id, goal: (S.goals[0] || {}).id };
  let h = `<h2>${t ? 'Editar · ' : ''}${TYPE_TITLE[type]}</h2><form data-form="tx"><input type="hidden" name="type" value="${type}">`;
  h += `<label class="field amount"><span>Monto</span><input name="amt" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${t ? String(t.amt).replace('.', ',') : ''}" required></label>`;
  if (type === 'gasto' || type === 'ingreso') h += sel('Categoría', 'cat', opts(S.cats.filter(c => c.type === (type === 'gasto' ? 'g' : 'i')), v.cat));
  if (type === 'meta') h += sel('Meta', 'goal', opts(S.goals, v.goal));
  h += sel(type === 'transfer' || type === 'meta' ? 'Desde la cuenta' : 'Cuenta', 'acc', opts(S.accounts, v.acc));
  if (type === 'transfer') h += sel('Hacia la cuenta', 'to', opts(S.accounts, v.to));
  h += field('Fecha', 'date', v.date, 'type="date" required') + field('Nota (opcional)', 'note', v.note, 'maxlength="60" autocomplete="off"');
  h += `<div class="btns">${t ? '<button class="btn danger" data-act="deltx" data-id="' + t.id + '" type="button">Eliminar</button>' : '<button class="btn alt" data-act="close" type="button">Cancelar</button>'}<button class="btn" type="submit">Guardar</button></div></form>`;
  openSheet(h, fd => {
    const amt = parseAmt(fd.amt); if (!(amt > 0)) return toast('Escribe un monto mayor a 0');
    if (type === 'transfer' && fd.acc === fd.to) return toast('Elige dos cuentas distintas');
    const rec = { id: t ? t.id : uid(), type, amt, acc: fd.acc, date: fd.date || today(), note: (fd.note || '').trim() };
    if (type === 'gasto' || type === 'ingreso') rec.cat = fd.cat;
    if (type === 'transfer') rec.to = fd.to;
    if (type === 'meta') rec.goal = fd.goal;
    if (t) S.tx[S.tx.indexOf(t)] = Object.assign({}, t, rec, t.rec ? { rec: t.rec } : {}); else S.tx.push(rec);
    save(); closeSheet(); menuOpen = false; render();
    if (type === 'gasto') {
      const c = cat(rec.cat), k = rec.date.slice(0, 7);
      if (c && c.budget > 0) { const sp = spentInCat(c.id, k); if (sp > c.budget) toast(`Te pasaste del límite de ${c.name}: ${money(sp)} de ${money(c.budget)}`); else if (sp >= c.budget * 0.8) toast(`Vas en ${Math.round(sp / c.budget * 100)}% del límite de ${c.name}`); else toast('Guardado'); } else toast('Guardado');
    } else if (type === 'meta') { const g = goal(rec.goal); toast(goalSaved(g.id) >= g.target ? '¡Meta cumplida!' : 'Aporte guardado'); } else toast('Guardado');
  });
}

function accForm(id) {
  const a = id ? acc(id) : null;
  openSheet(`<h2>${a ? 'Editar cuenta' : 'Nueva cuenta'}</h2><form data-form="acc">${field('Nombre', 'name', a ? a.name : '', 'maxlength="30" required autocomplete="off"')}${field('Saldo inicial', 'open', a ? String(a.open).replace('.', ',') : '0', 'inputmode="decimal"')}
  <div class="btns">${a ? '<button class="btn danger" data-act="delacc" data-id="' + a.id + '" type="button">Eliminar</button>' : '<button class="btn alt" data-act="close" type="button">Cancelar</button>'}<button class="btn" type="submit">Guardar</button></div></form>`, fd => {
    const name = fd.name.trim(); const open = parseAmt(fd.open || '0'); if (!name) return toast('Escribe un nombre'); if (isNaN(open)) return toast('Saldo inicial no válido');
    if (a) { a.name = name; a.open = open; } else S.accounts.push({ id: uid(), name, open });
    save(); closeSheet(); render();
  });
}
function catForm(id) {
  const c = id ? cat(id) : null;
  openSheet(`<h2>${c ? 'Editar categoría' : 'Nueva categoría'}</h2><form data-form="cat">${field('Nombre', 'name', c ? c.name : '', 'maxlength="30" required autocomplete="off"')}
  ${sel('Tipo', 'type', `<option value="g" ${!c || c.type === 'g' ? 'selected' : ''}>Gasto</option><option value="i" ${c && c.type === 'i' ? 'selected' : ''}>Ingreso</option>`)}
  ${field('Límite mensual (0 = sin límite)', 'budget', c ? String(c.budget).replace('.', ',') : '0', 'inputmode="decimal"')}
  <div class="btns">${c ? '<button class="btn danger" data-act="delcat" data-id="' + c.id + '" type="button">Eliminar</button>' : '<button class="btn alt" data-act="close" type="button">Cancelar</button>'}<button class="btn" type="submit">Guardar</button></div></form>`, fd => {
    const name = fd.name.trim(); const b = parseAmt(fd.budget || '0'); if (!name) return toast('Escribe un nombre'); if (isNaN(b) || b < 0) return toast('Límite no válido');
    if (c) { c.name = name; c.type = fd.type; c.budget = fd.type === 'g' ? b : 0; } else S.cats.push({ id: uid(), name, type: fd.type, budget: fd.type === 'g' ? b : 0 });
    save(); closeSheet(); render();
  });
}
function recForm(id) {
  const r = id ? S.rec.find(x => x.id === id) : null;
  openSheet(`<h2>${r ? 'Editar recurrente' : 'Nuevo recurrente'}</h2><form data-form="rec">${field('Nombre', 'name', r ? r.name : '', 'maxlength="40" required autocomplete="off" placeholder="Ej: Renta"')}
  ${field('Monto', 'amt', r ? String(r.amt).replace('.', ',') : '', 'inputmode="decimal" required')}
  ${sel('Categoría', 'cat', opts(S.cats.filter(c => c.type === 'g'), r ? r.cat : ''))}${sel('Cuenta', 'acc', opts(S.accounts, r ? r.acc : ''))}
  ${field('Día del mes (1 a 28)', 'day', r ? r.day : 1, 'type="number" min="1" max="28" inputmode="numeric" required')}
  <div class="btns">${r ? '<button class="btn danger" data-act="delrec" data-id="' + r.id + '" type="button">Eliminar</button>' : '<button class="btn alt" data-act="close" type="button">Cancelar</button>'}<button class="btn" type="submit">Guardar</button></div></form>`, fd => {
    const amt = parseAmt(fd.amt), day = parseInt(fd.day, 10), name = fd.name.trim();
    if (!name) return toast('Escribe un nombre'); if (!(amt > 0)) return toast('Escribe un monto mayor a 0'); if (!(day >= 1 && day <= 28)) return toast('El día debe ser de 1 a 28');
    if (r) Object.assign(r, { name, amt, cat: fd.cat, acc: fd.acc, day });
    else { const p = monthOf(-1); S.rec.push({ id: uid(), name, amt, cat: fd.cat, acc: fd.acc, day, last: mkey(p) }); }
    save(); applyRecurring(); closeSheet(); render();
  });
}
function goalForm(id) {
  const g = id ? goal(id) : null;
  openSheet(`<h2>${g ? 'Editar meta' : 'Nueva meta'}</h2><form data-form="goal">${field('Nombre', 'name', g ? g.name : '', 'maxlength="40" required autocomplete="off" placeholder="Ej: Laptop nueva"')}
  ${field('Cuánto necesitas', 'target', g ? String(g.target).replace('.', ',') : '', 'inputmode="decimal" required')}
  ${g ? `<p class="note">Llevas ${money(goalSaved(g.id))}. Para aportar usa el botón + → «Aparté para una meta».</p>` : ''}
  <div class="btns">${g ? '<button class="btn danger" data-act="delgoal" data-id="' + g.id + '" type="button">Eliminar</button>' : '<button class="btn alt" data-act="close" type="button">Cancelar</button>'}<button class="btn" type="submit">Guardar</button></div></form>`, fd => {
    const name = fd.name.trim(), target = parseAmt(fd.target); if (!name) return toast('Escribe un nombre'); if (!(target > 0)) return toast('Escribe cuánto necesitas');
    if (g) { g.name = name; g.target = target; } else S.goals.push({ id: uid(), name, target });
    save(); closeSheet(); render();
  });
}
function lookForm() {
  const u = S.ui;
  openSheet(`<h2>Apariencia</h2><form data-form="look">${sel('Tema', 'theme', `<option value="auto" ${u.theme === 'auto' ? 'selected' : ''}>Automático (como tu teléfono)</option><option value="light" ${u.theme === 'light' ? 'selected' : ''}>Claro</option><option value="dark" ${u.theme === 'dark' ? 'selected' : ''}>Oscuro</option>`)}
  <label class="field"><span>Tamaño del texto: <b id="szv">${u.size}%</b></span><input type="range" name="size" min="90" max="140" step="5" value="${u.size}" aria-label="Tamaño del texto"></label>
  <div class="btns"><button class="btn" type="button" data-act="close">Listo</button></div></form>`);
}
function applyTheme() {
  const m = S.ui.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : S.ui.theme;
  document.documentElement.dataset.mode = m;
  document.documentElement.style.setProperty('--fs', S.ui.size);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.ui.theme === 'auto') render(); });

/* ---------- Archivos: respaldo y CSV ---------- */
async function shareOrDownload(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const csvCell = v => { v = String(v ?? ''); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function exportCSV() {
  const rows = [['fecha', 'tipo', 'monto', 'categoria', 'cuenta', 'destino', 'meta', 'nota']];
  sorted(S.tx).reverse().forEach(t => rows.push([t.date, t.type, String(t.amt).replace('.', ','), (cat(t.cat) || {}).name || '', (acc(t.acc) || {}).name || '', (acc(t.to) || {}).name || '', (goal(t.goal) || {}).name || '', t.note || '']));
  shareOrDownload(`mi-bolsillo-${today()}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\n'), 'text/csv');
}
function parseCSV(text) {
  text = text.replace(/^﻿/, ''); const delim = (text.split('\n')[0].match(/;/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}
function importCSV(text) {
  const rows = parseCSV(text); const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  const ix = n => head.indexOf(n); if (ix('fecha') < 0 || ix('tipo') < 0 || ix('monto') < 0) return toast('El archivo no tiene el formato esperado');
  const findAcc = n => { n = (n || '').trim(); if (!n) return null; let a = S.accounts.find(x => x.name.toLowerCase() === n.toLowerCase()); if (!a) { a = { id: uid(), name: n, open: 0 }; S.accounts.push(a); } return a.id; };
  const findCat = (n, type) => { n = (n || '').trim(); if (!n) return null; let c = S.cats.find(x => x.name.toLowerCase() === n.toLowerCase() && x.type === type); if (!c) { c = { id: uid(), name: n, type, budget: 0 }; S.cats.push(c); } return c.id; };
  const findGoal = n => { n = (n || '').trim(); if (!n) return null; let g = S.goals.find(x => x.name.toLowerCase() === n.toLowerCase()); if (!g) { g = { id: uid(), name: n, target: 1 }; S.goals.push(g); } return g.id; };
  const have = new Set(S.tx.map(t => [t.date, t.type, t.amt, t.acc, t.cat || '', t.to || '', t.goal || '', t.note || ''].join('|')));
  let n = 0, skipped = 0;
  for (const r of rows) {
    const g = k => (r[ix(k)] || '').trim(); const type = g('tipo');
    if (!TYPE_TITLE[type]) { skipped++; continue; }
    const amt = parseAmt(g('monto')); const date = g('fecha');
    if (!(amt > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { skipped++; continue; }
    const t = { id: uid(), type, amt, date, note: g('nota'), acc: findAcc(g('cuenta')) || S.accounts[0].id };
    if (type === 'gasto' || type === 'ingreso') t.cat = findCat(g('categoria'), type === 'gasto' ? 'g' : 'i') || (S.cats.find(c => c.type === (type === 'gasto' ? 'g' : 'i')) || {}).id;
    if (type === 'transfer') { t.to = findAcc(g('destino')); if (!t.to || t.to === t.acc) { skipped++; continue; } }
    if (type === 'meta') { t.goal = findGoal(g('meta')); if (!t.goal) { skipped++; continue; } }
    const sig = [t.date, t.type, t.amt, t.acc, t.cat || '', t.to || '', t.goal || '', t.note || ''].join('|');
    if (have.has(sig)) { skipped++; continue; } have.add(sig); S.tx.push(t); n++;
  }
  save(); render(); toast(`Importados: ${n}${skipped ? ' · omitidos: ' + skipped : ''}`);
}
function pickFile(accept, fn) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
  i.onchange = () => { const f = i.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => fn(String(r.result)); r.readAsText(f); };
  i.click();
}
function restoreBackup(text) {
  try {
    const d = JSON.parse(text); if (!d || !Array.isArray(d.accounts) || !Array.isArray(d.tx) || !Array.isArray(d.cats)) throw 0;
    confirmSheet('Restaurar respaldo', `Esto reemplaza lo que tienes ahora por la copia (${d.tx.length} movimientos).`, 'Restaurar', () => { S = Object.assign(defaults(), d, { ui: Object.assign(defaults().ui, d.ui || {}) }); save(); applyRecurring(); closeSheet(); go('inicio'); toast('Respaldo restaurado'); });
  } catch (e) { toast('Ese archivo no es un respaldo válido'); }
}

/* ---------- Eventos ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) { if (e.target.id === 'sheet') closeSheet(); return; }
  const a = el.dataset.act, id = el.dataset.id;
  switch (a) {
    case 'go': go(el.dataset.v); break;
    case 'goaj': view = 'aj'; sub = el.dataset.k || null; menuOpen = false; render(); window.scrollTo(0, 0); break;
    case 'menu': menuOpen = !menuOpen; render(); break;
    case 'new': txForm(el.dataset.t); break;
    case 'edit': txForm(null, id); break;
    case 'mo': off = Math.min(0, off + Number(el.dataset.d)); render(); break;
    case 'close': closeSheet(); break;
    case 'yes': { const f = onConfirm; onConfirm = null; if (f) f(); break; }
    case 'addacc': accForm(id); break;
    case 'addcat': catForm(id); break;
    case 'addrec': recForm(id); break;
    case 'addgoal': closeSheet(); goalForm(id); break;
    case 'look': lookForm(); break;
    case 'csv': el.dataset.k === 'out' ? exportCSV() : pickFile('.csv,text/csv,text/plain', importCSV); break;
    case 'backup': el.dataset.k === 'out' ? shareOrDownload(`mi-bolsillo-respaldo-${today()}.json`, JSON.stringify(S, null, 1), 'application/json') : pickFile('.json,application/json', restoreBackup); break;
    case 'deltx': confirmSheet('¿Eliminar este movimiento?', 'No se puede deshacer.', 'Eliminar', () => { S.tx = S.tx.filter(t => t.id !== id); save(); closeSheet(); render(); toast('Eliminado'); }); break;
    case 'delacc': {
      if (S.accounts.length < 2) { toast('Debes tener al menos una cuenta'); break; }
      if (S.tx.some(t => t.acc === id || t.to === id) || S.rec.some(r => r.acc === id)) { toast('Esta cuenta tiene movimientos; no se puede eliminar'); break; }
      confirmSheet('¿Eliminar cuenta?', 'No tiene movimientos.', 'Eliminar', () => { S.accounts = S.accounts.filter(x => x.id !== id); save(); closeSheet(); render(); }); break;
    }
    case 'delcat': confirmSheet('¿Eliminar categoría?', 'Los movimientos que la usan quedarán como «Sin categoría».', 'Eliminar', () => { S.cats = S.cats.filter(x => x.id !== id); save(); closeSheet(); render(); }); break;
    case 'delrec': confirmSheet('¿Eliminar recurrente?', 'Los gastos ya anotados se quedan.', 'Eliminar', () => { S.rec = S.rec.filter(x => x.id !== id); save(); closeSheet(); render(); }); break;
    case 'delgoal': confirmSheet('¿Eliminar meta?', 'Los aportes vuelven a tus cuentas.', 'Eliminar', () => { S.tx = S.tx.filter(t => t.goal !== id); S.goals = S.goals.filter(x => x.id !== id); save(); closeSheet(); render(); }); break;
  }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault(); if (onSubmit) onSubmit(Object.fromEntries(new FormData(f)));
});
document.addEventListener('input', e => {
  const f = e.target.closest('form[data-form=look]'); if (!f) return;
  const d = Object.fromEntries(new FormData(f)); S.ui.theme = d.theme; S.ui.size = Number(d.size); const v = $('#szv'); if (v) v.textContent = S.ui.size + '%';
  save(); applyTheme(); const bg = document.documentElement.dataset.mode; const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = bg === 'dark' ? '#0E1226' : '#F4F6FB';
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#sheet').hidden) closeSheet(); else if (menuOpen) { menuOpen = false; render(); } } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { applyRecurring(); if ($('#sheet').hidden) render(); } });

/* ---------- Arranque ---------- */
applyRecurring();
render();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
