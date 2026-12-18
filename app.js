import OBR, { buildShape } from 'https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm';
import { NS, NS_MINE, NS_ACTIVE, NS_ROOM, NS_ROOM_MINE, SECTIONS, esc, mergeUnit, renderUnit, emptyMine, effectiveItems } from './logic.js';

const app = document.getElementById('app');
const LS = { url: 'ttrpg.gasUrl', token: 'ttrpg.token', room: 'ttrpg.room', cache: 'ttrpg.cache' };
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ใช้ต่อได้โดยไม่จำ */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } }
};
const state = {
  isGm: false, units: {}, mine: {}, carriers: {}, active: '', selected: '', toast: '',
  ui: { open: {}, editing: '', confirmDel: '', itemCat: '' },
  gm: { rooms: [], msg: '', err: '', busy: false, open: !store.get(LS.token) } // ยังไม่ล็อกอิน = เปิดให้เห็นช่องกรอก, ล็อกอินแล้ว = พับไว้
};

// จำลิงก์เว็บแอปกับปาร์ตี้ไว้ที่ "ห้อง Owlbear" (ใช้ร่วมทุกซีน/ทุกเครื่องของแคมเปญนี้) — ไม่เก็บรหัสผ่าน; ห้อง Owlbear เก็บได้รวม <16kB เลยเก็บแค่สองค่านี้
async function pullRoomMeta() {
  try {
    const m = (await OBR.room.getMetadata())[NS_ROOM];
    if (m && m.url && !store.get(LS.url)) store.set(LS.url, m.url);
    if (m && m.room && !store.get(LS.room)) store.set(LS.room, m.room);
    return m || {};
  } catch (e) { return {}; }
}
async function pushRoomMeta() {
  if (!state.isGm) return;
  const url = store.get(LS.url), room = store.get(LS.room);
  if (!url) return;
  try { await OBR.room.setMetadata({ [NS_ROOM]: { url, room } }); } catch (e) { /* ไม่มีสิทธิ์เขียนห้อง: ใช้เครื่องนี้ต่อได้ */ }
}

// ของที่ผู้เล่นแก้ในแผง (mine) สำรองไว้ที่ห้อง Owlbear ให้ตามไปทุกเครื่อง/ทุกซีน — ห้องเก็บได้รวมไม่ถึง 16kB เลยเก็บแค่ ~12kB (ตัวที่แก้ล่าสุดก่อน เกินงบก็ข้าม)
let lastRoomMine = '';
async function pushRoomMine(cache) {
  if (!state.isGm) return;
  const ids = Object.keys(cache).filter((id) => cache[id].mt).sort((a, b) => cache[b].mt - cache[a].mt);
  const out = {}; let size = 2;
  for (const id of ids) { const n = new TextEncoder().encode(JSON.stringify(cache[id].mine)).length + id.length + 6; if (size + n > 12000) continue; out[id] = cache[id].mine; size += n; }
  const sig = JSON.stringify(out);
  if (sig === lastRoomMine) return;
  lastRoomMine = sig;
  try { await OBR.room.setMetadata({ [NS_ROOM_MINE]: out }); } catch (e) { /* ไม่มีสิทธิ์เขียนห้อง: ยังมีสำเนาในเครื่องนี้ */ }
}
async function pullRoomMine() {
  try {
    const all = (await OBR.room.getMetadata())[NS_ROOM_MINE] || {};
    const cache = loadCache(); let dirty = false;
    Object.keys(all).forEach((id) => {
      const m = all[id], mt = m._t || 0, c = cache[id];
      if (!c) { cache[id] = { unit: null, ut: 0, mine: m, mt, room: '', roomName: '' }; dirty = true; }
      else if (mt > c.mt) { c.mine = m; c.mt = mt; dirty = true; }
    });
    if (dirty) store.set(LS.cache, JSON.stringify(cache));
  } catch (e) { /* ไม่มีข้อมูลห้อง */ }
}

async function call(action, payload) {
  const url = store.get(LS.url);
  if (!url) throw new Error('ยังไม่ได้ใส่ลิงก์เว็บแอป (Apps Script)');
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload }) });
  const j = await r.json();
  if (!j.ok) throw new Error((j.error && j.error.message) || 'เกิดข้อผิดพลาด');
  return j.data;
}

function readCarriers(items) {
  state.units = {}; state.mine = {}; state.carriers = {};
  items.forEach((it) => {
    const m = it.metadata && it.metadata[NS];
    if (m && m.unit) {
      state.units[m.unit.id] = Object.assign({}, m.unit, { _room: m.roomId, _roomName: m.roomName || '' });
      state.mine[m.unit.id] = Object.assign(emptyMine(), it.metadata[NS_MINE] || {});
      state.carriers[m.unit.id] = it.id;
    }
  });
}

// ปาร์ตี้ที่แสดง: ที่ DM เลือกไว้ในฉาก → (DM) ห้องที่เลือกในเครื่องมือ → ห้องแรกที่มีข้อมูล
function activeRoom() {
  const rooms = Array.from(new Set(Object.values(state.units).map((u) => u._room)));
  if (state.active && rooms.indexOf(state.active) >= 0) return state.active;
  // DM ยังไม่ได้ตั้ง/เครื่องนี้ยังอ่านค่าไม่ทัน: ใช้ปาร์ตี้ที่ "ส่งล่าสุด" (ตรงกับที่ DM ส่งเข้าฉากล่าสุด) ไม่ใช่ตัวแรกในรายการ — กันผู้เล่นบางคนเห็นปาร์ตี้อื่น
  const newest = (r) => Math.max.apply(null, Object.values(state.units).filter((u) => u._room === r).map((u) => u._t || 0));
  return rooms.slice().sort((a, b) => newest(b) - newest(a))[0] || '';
}
function partyName() {
  const r = activeRoom(), u = Object.values(state.units).filter((x) => x._room === r)[0];
  return u ? (u._roomName || u._room) : '';
}
async function pullActive() {   // อ่านปาร์ตี้ที่ DM ตั้งไว้ในฉากใหม่ (ฉากอาจยังไม่พร้อมตอนเปิดแผงครั้งแรก)
  try { const md = await OBR.scene.getMetadata(); state.active = (md && md[NS_ACTIVE]) || ''; } catch (e) { /* ไม่มีฉาก */ }
}
function visibleUnits() {
  const r = activeRoom();
  return Object.values(state.units).filter((u) => u._room === r);
}

function partyPicker() {
  const rooms = {};
  Object.values(state.units).forEach((u) => { rooms[u._room] = u._roomName || u._room; });
  const ids = Object.keys(rooms);
  if (!state.isGm || ids.length < 2) return '';
  return `<div class="pick"><label for="party">ปาร์ตี้ที่แสดง</label><select id="party">${ids.map((id) => `<option value="${esc(id)}"${id === activeRoom() ? ' selected' : ''}>${esc(rooms[id])}</option>`).join('')}</select></div>`;
}

function gmPanel() {
  const g = state.gm, hasToken = !!store.get(LS.token);
  let h = `<details class="gm" id="gm"${g.open ? ' open' : ''}><summary>เครื่องมือ DM</summary>`;
  if (g.err) h += `<div class="err">${esc(g.err)}</div>`;
  if (g.msg) h += `<div class="ok">${esc(g.msg)}</div>`;
  h += `<div class="field"><span>ลิงก์เว็บแอป (Apps Script)</span><input type="url" id="gUrl" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(store.get(LS.url))}"></div>`;
  if (!hasToken) {
    h += `<div class="field"><span>ชื่อที่แสดง (DM)</span><input type="text" id="gName" autocomplete="off" autocapitalize="off" spellcheck="false"></div><div class="field"><span>รหัสผ่าน</span><input type="password" id="gPw" autocomplete="off"></div><button class="go" id="gLogin"${g.busy ? ' disabled' : ''}>เข้าสู่ระบบ</button>`;
  } else {
    h += `<div class="field"><span>ปาร์ตี้ (ห้อง) ที่จะส่ง</span><select id="gRoom">${g.rooms.map((r) => `<option value="${esc(r.id)}"${r.id === store.get(LS.room) ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>`;
    const rid = store.get(LS.room) || (g.rooms[0] && g.rooms[0].id) || '';
    const first = !Object.values(state.units).some((u) => u._room === rid);
    h += `<div class="field"><span>${first ? 'ส่งครั้งแรก: ส่งทุกส่วน' : 'ส่งเฉพาะส่วนที่เลือก'}</span>` + SECTIONS.map(([k, t]) => `<label class="row"><input type="checkbox" class="gSec" value="${k}" ${first || k === 'items' ? 'checked' : ''} ${first ? 'disabled' : ''}> ${t}</label>`).join('') + '</div>';
    h += `<button class="go" id="gSend"${g.busy ? ' disabled' : ''}>${g.busy ? 'กำลังส่ง…' : 'ส่งเข้าฉาก'}</button> <button id="gOut">ออกจากระบบ</button>`;
  }
  return h + '</details>';
}

// กำลังพิมพ์อยู่ = ห้ามวาดแผงใหม่ (ไม่งั้นช่องพิมพ์หลุดและข้อความหาย) แล้วค่อยวาดหลังพิมพ์เสร็จ
let pendingDraw = false;
const typing = () => { const a = document.activeElement; return !!(a && app.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox'); };
function redraw() { if (typing()) { pendingDraw = true; return; } draw(); }

function draw() {
  pendingDraw = false;
  const vis = visibleUnits();
  if (!vis.some((u) => u.id === state.selected)) state.selected = (vis[0] || {}).id || '';
  let h = partyPicker();
  if (vis.length) {
    h += `<div class="party-now">ปาร์ตี้: <b>${esc(partyName())}</b></div>`;
    h += `<div class="who" role="tablist" aria-label="เลือกตัวละคร">${vis.map((u) => `<button type="button" role="tab" class="wh${u.id === state.selected ? ' on' : ''}" aria-selected="${u.id === state.selected}" data-act="who" data-id="${esc(u.id)}"><b>${esc(u.name)}</b><small>${esc(u.class)} ${esc(u.level)}</small></button>`).join('')}</div>`;
    state.ui.isGm = state.isGm;
    h += renderUnit(state.units[state.selected], state.mine[state.selected], state.ui);
  } else h += renderUnit(null);
  if (state.toast) h += `<div class="err">${esc(state.toast)}</div>`;
  if (state.isGm) h += gmPanel();
  app.innerHTML = h;
  bind();
}

function val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }

/* ---------- แก้ไขของในแผง (เก็บที่ตัวพาข้อมูลในฉาก ไม่แตะชีต/เว็บหลัก) ---------- */
async function saveMine(unitId, mutate) {
  const cid = state.carriers[unitId];
  if (!cid) return;
  const next = JSON.parse(JSON.stringify(state.mine[unitId] || emptyMine()));
  mutate(next); next._t = Date.now(); // เวลาแก้ล่าสุด ใช้ซิงก์ข้ามซีน
  state.mine[unitId] = next; state.toast = '';
  draw();
  try {
    await OBR.scene.items.updateItems([cid], (items) => { items[0].metadata[NS_MINE] = next; });
  } catch (e) { state.toast = 'บันทึกการแก้ไขในฉากไม่สำเร็จ: ' + (e.message || e); draw(); }
}

function onAct(ev) {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, id = b.dataset.id, uid = state.selected, ui = state.ui;
  if (act === 'pin') return saveMine(uid, (m) => { if (m.pins[id]) delete m.pins[id]; else m.pins[id] = 1; });
  if (act === 'cast' || act === 'uncast' || act === 'rest') {
    const slot = ((state.units[uid] || {}).spellSlots || []).find((x) => String(x.level) === String(id));
    return saveMine(uid, (m) => {
      m.used = m.used || {};
      if (act === 'rest') m.used = {};
      else if (act === 'cast') { if (slot && (m.used[id] || 0) < slot.count) m.used[id] = (m.used[id] || 0) + 1; }
      else if (m.used[id] > 0) m.used[id] -= 1;
    });
  }
  // ทอยใหม่จาก DM: ใช้ (เอาออก) ได้ทุกคน · ให้เพิ่มได้เฉพาะ DM (ไม่ผ่านการตรวจนี้ = ไม่ทำอะไร)
  if (act === 'rr-use') return saveMine(uid, (m) => { m.rr = Math.max(0, (parseInt(m.rr, 10) || 0) - 1); });
  if (act === 'rr-add') { if (!state.isGm) return; return saveMine(uid, (m) => { m.rr = Math.min(3, (parseInt(m.rr, 10) || 0) + 1); }); }
  if (act === 'who') { state.selected = id; ui.editing = ''; ui.confirmDel = ''; return draw(); }
  if (act === 'cat') { ui.itemCat = id || ''; return draw(); }
  if (act === 'equip') {
    const u = state.units[uid], items = effectiveItems(u, state.mine[uid]), it = items.find((x) => x._id === id);
    if (!it) return;
    return saveMine(uid, (m) => {
      m.equipped = m.equipped || {};
      if (m.equipped[id]) { delete m.equipped[id]; return; }
      // เกราะ/โล่ใส่ได้ทีละชิ้น: ใส่ใหม่ = ถอดของเดิมชนิดเดียวกัน
      if (it.category === 'armor' || it.category === 'shield') items.forEach((x) => { if (x.category === it.category) delete m.equipped[x._id]; });
      m.equipped[id] = 1;
    });
  }
  if (act === 'edit') { ui.editing = id; ui.confirmDel = ''; return draw(); }
  if (act === 'add') { ui.editing = 'new'; return draw(); }
  if (act === 'cancel') { ui.editing = ''; return draw(); }
  if (act === 'del') { ui.confirmDel = id; return draw(); }
  if (act === 'del-no') { ui.confirmDel = ''; return draw(); }
  if (act === 'del-yes') {
    ui.confirmDel = '';
    return saveMine(uid, (m) => {
      const x = m.extras.findIndex((e) => e.id === id);
      if (x >= 0) m.extras.splice(x, 1); else m.removed[id] = 1;
      delete m.pins[id]; delete m.edits[id];
    });
  }
  if (act === 'save') {
    const card = b.closest('.card');
    const name = card.querySelector('.f-name').value.trim();
    if (!name) { state.toast = 'ใส่ชื่อของก่อน'; return draw(); }
    const qty = Math.max(1, Math.min(999, parseInt(card.querySelector('.f-qty').value, 10) || 1));
    const description = card.querySelector('.f-desc').value.trim();
    ui.editing = '';
    return saveMine(uid, (m) => {
      if (id === 'new') m.extras.push({ id: 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, qty, description });
      else {
        const x = m.extras.find((e) => e.id === id);
        if (x) Object.assign(x, { name, qty, description }); else m.edits[id] = { name, qty, description };
      }
    });
  }
}

function bind() {
  const party = document.getElementById('party');
  if (party) party.onchange = async () => {
    state.active = party.value; draw();
    try { await OBR.scene.setMetadata({ [NS_ACTIVE]: party.value }); } catch (e) { /* แสดงเฉพาะเครื่องนี้ */ }
  };
  const gm = document.getElementById('gm');
  if (gm) gm.ontoggle = () => { state.gm.open = gm.open; };
  const g = state.gm, on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  const urlEl = document.getElementById('gUrl');
  if (urlEl) urlEl.onchange = () => { store.set(LS.url, urlEl.value.trim()); pushRoomMeta(); };
  const roomEl = document.getElementById('gRoom');
  if (roomEl) roomEl.onchange = () => { store.set(LS.room, roomEl.value); pushRoomMeta(); draw(); };
  on('gLogin', async () => {
    g.err = ''; g.msg = ''; g.open = true; store.set(LS.url, val('gUrl'));
    try {
      const nm = val('gName'), pw = document.getElementById('gPw').value; // อ่านค่าก่อน draw() เพราะ draw() สร้างฟอร์มใหม่
      if (!nm) throw new Error('ยังไม่ได้ใส่ชื่อ DM');
      g.busy = true; draw();
      const d = await call('login', { displayName: nm, password: pw });
      store.set(LS.token, d.sessionToken);
      await loadRooms(); pushRoomMeta();
    } catch (e) { g.err = e.message; }
    g.busy = false; draw();
  });
  on('gOut', () => { store.del(LS.token); g.msg = ''; g.err = ''; draw(); });
  on('gSend', () => send());
}

async function loadRooms() {
  const d = await call('dmListRooms', { token: store.get(LS.token) });
  state.gm.rooms = (d.rooms || []).map((r) => ({ id: r.id || r.room_id, name: r.name }));
  if (!store.get(LS.room) || !state.gm.rooms.some((r) => r.id === store.get(LS.room))) store.set(LS.room, (state.gm.rooms[0] || {}).id || '');
}

// ย่อรูปที่อัปโหลด (data:) ให้เล็กพอเก็บในฉาก; ลิงก์ https เก็บเป็นลิงก์ตามเดิม
function smallPortrait(src) {
  if (!src || !/^data:image\//i.test(src)) return Promise.resolve(src || '');
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => {
      try {
        const S = 128, c = document.createElement('canvas'); c.width = S; c.height = S;
        const k = Math.max(S / im.width, S / im.height), w = im.width * k, h = im.height * k;
        c.getContext('2d').drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
        resolve(c.toDataURL('image/jpeg', 0.7));
      } catch (e) { resolve(''); }
    };
    im.onerror = () => resolve('');
    im.src = src;
  });
}

async function send(auto) {
  const g = state.gm; g.err = ''; g.msg = ''; if (auto !== true) g.open = true; // ส่งอัตโนมัติ: ไม่เด้งแผงเครื่องมือขึ้น (เว้นแต่มีข้อผิดพลาด)
  const rid = val('gRoom') || store.get(LS.room);
  if (!rid) { g.err = 'ยังไม่มีปาร์ตี้ให้ส่ง'; draw(); return; }
  const roomName = (g.rooms.find((r) => r.id === rid) || {}).name || '';
  const first = !Object.values(state.units).some((u) => u._room === rid);
  const picked = Array.from(document.querySelectorAll('.gSec')).filter((c) => c.checked).map((c) => c.value);
  const sections = first ? SECTIONS.map((s) => s[0]) : picked;
  if (!sections.length) { g.err = 'เลือกอย่างน้อย 1 ส่วนที่จะส่ง'; draw(); return; }
  try {
    g.busy = true; draw();
    const d = await call('dmOwlbearParty', { token: store.get(LS.token), roomId: rid, sections });
    const adds = [], updates = [];
    for (const u of d.units) {
      u.portrait = await smallPortrait(u.portrait);
      const old = state.units[u.id];
      const merged = mergeUnit(old ? stripInternal(old) : null, u); merged._t = Date.now();
      const cid = state.carriers[u.id];
      if (cid) updates.push([cid, merged]);
      else adds.push(buildCarrier(merged, rid, roomName));
    }
    if (adds.length) await OBR.scene.items.addItems(adds);
    const upIds = updates.map((x) => x[0]);
    if (upIds.length) await OBR.scene.items.updateItems(upIds, (items) => {
      items.forEach((it) => { const hit = updates.find((x) => x[0] === it.id); it.metadata[NS] = { roomId: rid, roomName, unit: hit[1] }; });
    });
    if (first) { // ส่งครั้งแรกทั้งหมด: ลบตัวละครของห้องนี้ที่ไม่อยู่ในปาร์ตี้แล้ว
      const keep = new Set(d.units.map((u) => u.id));
      const gone = Object.values(state.units).filter((u) => u._room === rid && !keep.has(u.id)).map((u) => state.carriers[u.id]);
      if (gone.length) await OBR.scene.items.deleteItems(gone);
      const cache = loadCache(); Object.keys(cache).forEach((id) => { if (cache[id].room === rid && !keep.has(id)) delete cache[id]; }); store.set(LS.cache, JSON.stringify(cache));
    }
    state.active = rid;
    try { await OBR.scene.setMetadata({ [NS_ACTIVE]: rid }); } catch (e) { /* */ }
    g.msg = `ส่งแล้ว ${d.units.length} ตัวละคร (${sections.length === SECTIONS.length ? 'ทุกส่วน' : sections.join(', ')})`;
    pushRoomMeta();
  } catch (e) { g.err = e.message; g.open = true; }
  g.busy = false; draw();
}

function stripInternal(u) { const o = Object.assign({}, u); delete o._room; delete o._roomName; return o; }

// ตัวพาข้อมูล: รูปทรงเล็กจิ๋วโปร่งใส ล็อก/ไม่ถูกคลิก — ผู้เล่นทุกคนอ่านข้อมูลจาก metadata ได้
function buildCarrier(unit, roomId, roomName, mine) {
  return buildShape().width(1).height(1).shapeType('RECTANGLE').fillOpacity(0).strokeOpacity(0).strokeWidth(0)
    .name('ข้อมูล: ' + unit.name).locked(true).disableHit(true).position({ x: 0, y: 0 })
    .metadata({ [NS]: { roomId, roomName, unit }, [NS_MINE]: mine || emptyMine() }).build();
}

/* ---------- ข้อมูลตามข้ามซีน ----------
   ตัวพาข้อมูลอยู่ในแต่ละฉาก (ซีน) แยกกัน → เครื่อง DM จำสำเนาไว้ (ล่าสุดชนะ) แล้วสร้าง/อัปเดตตัวพาในฉากใหม่ให้เอง
   ต้องมี DM เปิดแผงนี้ค้างไว้ในฉากนั้น (ผู้เล่นสร้างตัวพาเองไม่ได้) */
function loadCache() { try { return JSON.parse(store.get(LS.cache) || '{}') || {}; } catch (e) { return {}; } }
let syncing = false;
async function syncCache() {
  if (!state.isGm || syncing) return;
  syncing = true;
  try {
    if (!(await OBR.scene.isReady())) return;
    const cache = loadCache(), ups = [], adds = []; let dirty = false;
    Object.keys(state.units).forEach((id) => {
      const u = stripInternal(state.units[id]), m = state.mine[id] || emptyMine(), c = cache[id], ut = u._t || 0, mt = m._t || 0;
      if (!c || ut > c.ut || mt > c.mt) {
        cache[id] = { unit: !c || ut >= c.ut ? u : c.unit, ut: Math.max(ut, c ? c.ut : 0), mine: !c || mt >= c.mt ? m : c.mine, mt: Math.max(mt, c ? c.mt : 0), room: state.units[id]._room, roomName: state.units[id]._roomName };
        dirty = true;
      }
      const c2 = cache[id];
      if (c2.ut > ut || c2.mt > mt) ups.push({ cid: state.carriers[id], unit: c2.ut > ut ? c2.unit : u, mine: c2.mt > mt ? c2.mine : m, room: state.units[id]._room, roomName: state.units[id]._roomName });
    });
    Object.keys(cache).forEach((id) => { if (!state.units[id] && cache[id].unit) adds.push(buildCarrier(cache[id].unit, cache[id].room, cache[id].roomName, cache[id].mine)); });
    if (ups.length) await OBR.scene.items.updateItems(ups.map((x) => x.cid), (items) => items.forEach((it) => { const x = ups.find((y) => y.cid === it.id); it.metadata[NS] = { roomId: x.room, roomName: x.roomName, unit: x.unit }; it.metadata[NS_MINE] = x.mine; }));
    if (adds.length) await OBR.scene.items.addItems(adds);
    if (dirty) { store.set(LS.cache, JSON.stringify(cache)); pushRoomMine(cache); }
  } catch (e) { /* ซิงก์ไม่สำเร็จ ลองใหม่เมื่อข้อมูลเปลี่ยนครั้งถัดไป */ } finally { syncing = false; }
}

// ซีนใหม่ที่ยังไม่มีข้อมูล: DM ที่เคยล็อกอินแล้ว (มีลิงก์+ปาร์ตี้) ให้ดึงจากเว็บมาใส่เอง ไม่ต้องกดอะไร — ทำครั้งเดียวต่อซีนที่เปิด
let autoDone = false;
async function maybeAutoSend() {
  if (autoDone || !state.isGm || state.gm.busy || !store.get(LS.token) || !store.get(LS.url) || !store.get(LS.room)) return;
  try {
    if (!(await OBR.scene.isReady())) return;
    if ((await OBR.scene.items.getItems()).some((it) => it.metadata && it.metadata[NS])) { autoDone = true; return; }
    autoDone = true;
    await send(true);
  } catch (e) { /* ลองใหม่เมื่อเปิดแผงครั้งหน้า */ }
}

OBR.onReady(async () => {
  app.addEventListener('click', onAct);
  // ถุงเงิน: พิมพ์เลขแล้วออกจากช่อง/กด Enter = บันทึก (0–999999)
  app.addEventListener('change', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-coin]');
    if (!el) return;
    const n = Math.max(0, Math.min(999999, parseInt(el.value, 10) || 0)), k = el.dataset.coin;
    saveMine(state.selected, (m) => { m.coins = m.coins || {}; m.coins[k] = n; });
  });
  app.addEventListener('focusout', () => setTimeout(() => { if (pendingDraw && !typing()) draw(); }, 300));
  app.addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.box) state.ui.open[d.dataset.box] = d.open; }, true);
  try { state.isGm = (await OBR.player.getRole()) === 'GM'; } catch (e) { state.isGm = false; }
  if (state.isGm) await pullRoomMine();
  // วาดใหม่เฉพาะเมื่อข้อมูลตัวละครเปลี่ยนจริง (ขยับตัวหมากในฉากก็ยิง onChange ทุกครั้ง)
  let lastSig = '';
  const refresh = (items) => {
    const sig = JSON.stringify(items.filter((it) => it.metadata && it.metadata[NS]).map((it) => [it.id, it.metadata[NS], it.metadata[NS_MINE] || null]));
    if (sig === lastSig) return;
    lastSig = sig; readCarriers(items); redraw(); syncCache().then(() => setTimeout(maybeAutoSend, 1200));
  };
  try {
    await pullActive();
    OBR.scene.onMetadataChange((m) => { state.active = (m && m[NS_ACTIVE]) || ''; redraw(); });
  } catch (e) { /* ไม่มีฉาก */ }
  try {
    if (await OBR.scene.isReady()) refresh(await OBR.scene.items.getItems());
    else draw();
    OBR.scene.onReadyChange(async (ready) => { lastSig = ''; autoDone = false; if (ready) { await pullActive(); refresh(await OBR.scene.items.getItems()); } });
    OBR.scene.items.onChange(refresh);
  } catch (e) { draw(); }
  if (state.isGm) { await pullRoomMeta(); pushRoomMeta(); }
  if (state.isGm && store.get(LS.token)) { try { await loadRooms(); draw(); maybeAutoSend(); } catch (e) { state.gm.err = e.message; draw(); } }
});
