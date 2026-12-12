import OBR, { buildShape } from 'https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm';
import { NS, SECTIONS, esc, mergeUnit, renderUnit } from './logic.js';

const app = document.getElementById('app');
const LS = { url: 'ttrpg.gasUrl', token: 'ttrpg.token', room: 'ttrpg.room' };
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ใช้ต่อได้โดยไม่จำ */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } }
};
const state = { isGm: false, units: {}, carriers: {}, selected: '', gm: { rooms: [], msg: '', err: '', busy: false, open: false } };

async function call(action, payload) {
  const url = store.get(LS.url);
  if (!url) throw new Error('ยังไม่ได้ใส่ลิงก์เว็บแอป (Apps Script)');
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload }) });
  const j = await r.json();
  if (!j.ok) throw new Error((j.error && j.error.message) || 'เกิดข้อผิดพลาด');
  return j.data;
}

function readCarriers(items) {
  state.units = {}; state.carriers = {};
  items.forEach((it) => {
    const m = it.metadata && it.metadata[NS];
    if (m && m.unit) { state.units[m.unit.id] = Object.assign({}, m.unit, { _room: m.roomId }); state.carriers[m.unit.id] = it.id; }
  });
  if (!state.units[state.selected]) state.selected = Object.keys(state.units)[0] || '';
}

function unitOptions() {
  return Object.values(state.units).map((u) => `<option value="${esc(u.id)}"${u.id === state.selected ? ' selected' : ''}>${esc(u.name)} — ${esc(u.class)} ${esc(u.level)}</option>`).join('');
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
    h += `<div class="field"><span>ปาร์ตี้ (ห้อง)</span><select id="gRoom">${g.rooms.map((r) => `<option value="${esc(r.id)}"${r.id === store.get(LS.room) ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>`;
    const rid = store.get(LS.room) || (g.rooms[0] && g.rooms[0].id) || '';
    const first = !Object.values(state.units).some((u) => u._room === rid);
    h += `<div class="field"><span>${first ? 'ส่งครั้งแรก: ส่งทุกส่วน' : 'ส่งเฉพาะส่วนที่เลือก'}</span>` + SECTIONS.map(([k, t]) => `<label class="row"><input type="checkbox" class="gSec" value="${k}" ${first || k === 'items' ? 'checked' : ''} ${first ? 'disabled' : ''}> ${t}</label>`).join('') + '</div>';
    h += `<button class="go" id="gSend"${g.busy ? ' disabled' : ''}>${g.busy ? 'กำลังส่ง…' : 'ส่งเข้าฉาก'}</button> <button id="gOut">ออกจากระบบ</button>`;
  }
  return h + '</details>';
}

function draw() {
  const ids = Object.keys(state.units);
  let h = '';
  if (ids.length) h += `<div class="pick"><label for="sel">เลือกตัวละคร</label><select id="sel">${unitOptions()}</select></div>` + renderUnit(state.units[state.selected]);
  else h += renderUnit(null);
  if (state.isGm) h += gmPanel();
  app.innerHTML = h;
  bind();
}

function val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }

function bind() {
  const sel = document.getElementById('sel');
  if (sel) sel.onchange = () => { state.selected = sel.value; draw(); };
  const gm = document.getElementById('gm');
  if (gm) gm.ontoggle = () => { state.gm.open = gm.open; };
  const g = state.gm, on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  const urlEl = document.getElementById('gUrl');
  if (urlEl) urlEl.onchange = () => store.set(LS.url, urlEl.value.trim());
  const roomEl = document.getElementById('gRoom');
  if (roomEl) roomEl.onchange = () => { store.set(LS.room, roomEl.value); draw(); };
  on('gLogin', async () => {
    g.err = ''; g.msg = ''; g.open = true; store.set(LS.url, val('gUrl'));
    try {
      const nm = val('gName'), pw = document.getElementById('gPw').value; // อ่านค่าก่อน draw() เพราะ draw() สร้างฟอร์มใหม่
      if (!nm) throw new Error('ยังไม่ได้ใส่ชื่อ DM');
      g.busy = true; draw();
      const d = await call('login', { displayName: nm, password: pw });
      store.set(LS.token, d.sessionToken);
      await loadRooms();
    } catch (e) { g.err = e.message; }
    g.busy = false; draw();
  });
  on('gOut', () => { store.del(LS.token); g.msg = ''; g.err = ''; draw(); });
  on('gSend', send);
}

async function loadRooms() {
  const d = await call('dmListRooms', { token: store.get(LS.token) });
  state.gm.rooms = (d.rooms || []).map((r) => ({ id: r.id || r.room_id, name: r.name }));
  if (!store.get(LS.room) || !state.gm.rooms.some((r) => r.id === store.get(LS.room))) store.set(LS.room, (state.gm.rooms[0] || {}).id || '');
}

async function send() {
  const g = state.gm; g.err = ''; g.msg = ''; g.open = true;
  const rid = val('gRoom') || store.get(LS.room);
  if (!rid) { g.err = 'ยังไม่มีปาร์ตี้ให้ส่ง'; draw(); return; }
  const first = !Object.values(state.units).some((u) => u._room === rid);
  const picked = Array.from(document.querySelectorAll('.gSec')).filter((c) => c.checked).map((c) => c.value);
  const sections = first ? SECTIONS.map((s) => s[0]) : picked;
  if (!sections.length) { g.err = 'เลือกอย่างน้อย 1 ส่วนที่จะส่ง'; draw(); return; }
  try {
    g.busy = true; draw();
    const d = await call('dmOwlbearParty', { token: store.get(LS.token), roomId: rid, sections });
    const adds = [], updates = [];
    d.units.forEach((u) => {
      const old = state.units[u.id];
      const merged = mergeUnit(old ? stripInternal(old) : null, u);
      const cid = state.carriers[u.id];
      if (cid) updates.push([cid, merged]);
      else adds.push(buildCarrier(merged, rid));
    });
    if (adds.length) await OBR.scene.items.addItems(adds);
    const upIds = updates.map((x) => x[0]);
    if (upIds.length) await OBR.scene.items.updateItems(upIds, (items) => {
      items.forEach((it) => { const hit = updates.find((x) => x[0] === it.id); it.metadata[NS] = { roomId: rid, unit: hit[1] }; });
    });
    if (first) { // ส่งครั้งแรกทั้งหมด: ลบตัวละครของห้องนี้ที่ไม่อยู่ในปาร์ตี้แล้ว
      const keep = new Set(d.units.map((u) => u.id));
      const gone = Object.values(state.units).filter((u) => u._room === rid && !keep.has(u.id)).map((u) => state.carriers[u.id]);
      if (gone.length) await OBR.scene.items.deleteItems(gone);
    }
    g.msg = `ส่งแล้ว ${d.units.length} ตัวละคร (${sections.length === SECTIONS.length ? 'ทุกส่วน' : sections.join(', ')})`;
  } catch (e) { g.err = e.message; }
  g.busy = false; draw();
}

function stripInternal(u) { const o = Object.assign({}, u); delete o._room; return o; }

// ตัวพาข้อมูล: รูปทรงเล็กจิ๋วโปร่งใส ล็อก/ไม่ถูกคลิก — ผู้เล่นทุกคนอ่านข้อมูลจาก metadata ได้
function buildCarrier(unit, roomId) {
  return buildShape().width(1).height(1).shapeType('RECTANGLE').fillOpacity(0).strokeOpacity(0).strokeWidth(0)
    .name('ข้อมูล: ' + unit.name).locked(true).disableHit(true).position({ x: 0, y: 0 })
    .metadata({ [NS]: { roomId, unit } }).build();
}

OBR.onReady(async () => {
  try { state.isGm = (await OBR.player.getRole()) === 'GM'; } catch (e) { state.isGm = false; }
  const refresh = (items) => { readCarriers(items); draw(); };
  try {
    if (await OBR.scene.isReady()) refresh(await OBR.scene.items.getItems());
    else draw();
    OBR.scene.onReadyChange(async (ready) => { if (ready) refresh(await OBR.scene.items.getItems()); });
    OBR.scene.items.onChange(refresh);
  } catch (e) { draw(); }
  if (state.isGm && store.get(LS.token)) { try { await loadRooms(); draw(); } catch (e) { state.gm.err = e.message; draw(); } }
});
