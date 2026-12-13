// ส่วนที่ไม่แตะ OBR — ทดสอบด้วย node ได้
export const NS = 'th.ttrpg.sheet/unit';       // ข้อมูลที่ DM ส่งมาจากเว็บ
export const NS_MINE = 'th.ttrpg.sheet/mine';  // สิ่งที่แก้/ติดดาว/เพิ่มเองใน Owlbear (ไม่ถูกทับเมื่อ DM ส่งใหม่)
export const NS_ACTIVE = 'th.ttrpg.sheet/active'; // ปาร์ตี้ที่กำลังแสดง (เก็บในฉาก)
export const SECTIONS = [
  ['stats', 'ค่าสถานะ'], ['items', 'ไอเทม'], ['spells', 'เวทมนตร์'],
  ['skills', 'ทักษะ'], ['skins', 'สกิล'], ['features', 'ความสามารถติดตัว']
];

export function esc(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function mergeUnit(old, fresh) { return Object.assign({}, old || {}, fresh || {}); }

export function diceOf(text) {
  const m = String(text || '').match(/\b\d*d\d+(?:\s?[+-]\s?\d+)?/gi) || [];
  const seen = [];
  m.forEach((x) => { x = x.replace(/\s+/g, ''); if (seen.indexOf(x) < 0) seen.push(x); });
  return seen;
}

// บวกตัวปรับเข้าลูกเต๋า: 1d8 + 1 → "1d8+1" (ถ้ามี +ตัวเลขอยู่แล้วไม่แตะ)
export function withMod(dice, mod) {
  if (!mod || /[+-]\d/.test(dice)) return dice;
  return dice + (mod > 0 ? '+' : '-') + Math.abs(mod);
}
// อาวุธ: มีระยะยิง → DEX, มีคุณสมบัติ Finesse → ค่าที่สูงกว่าระหว่าง STR/DEX, นอกนั้น STR
export function weaponMod(it, mods) {
  const m = mods || {};
  const str = m.STR || 0, dex = m.DEX || 0;
  if (it.rangeNormal) return dex;
  if (/finesse/i.test(String(it.properties || ''))) return Math.max(str, dex);
  return str;
}
const baseOf = (d) => String(d).replace(/[+-]\d+$/, '');
const chips = (list, cls) => (list.length ? '<div class="chips">' + list.map((c) => `<span class="chip ${cls || ''}">${esc(c)}</span>`).join('') + '</div>' : '');

function rangeText(it) {
  const p = [];
  if (it.rangeNormal) p.push('ระยะ ' + it.rangeNormal + (it.rangeLong ? '/' + it.rangeLong : '') + ' ช่อง');
  if (it.reach) p.push('เอื้อม ' + it.reach + ' ช่อง');
  return p;
}

export function emptyMine() { return { pins: {}, edits: {}, removed: {}, extras: [] }; }

// ไอเทมที่แสดงจริง = ของจากเว็บ (ซ่อนที่ลบ, ทับด้วยที่แก้) + ของที่เพิ่มเอง; ที่ติดดาวขึ้นก่อน
export function effectiveItems(u, mine) {
  const m = Object.assign(emptyMine(), mine || {});
  const base = (u.items || []).filter((it) => !m.removed[it.id]).map((it) => {
    const e = m.edits[it.id] || {};
    return Object.assign({}, it, e, { _id: it.id, _own: false, _pinned: !!m.pins[it.id] });
  });
  const extra = (m.extras || []).map((x) => Object.assign({}, x, { _id: x.id, _own: true, _pinned: !!m.pins[x.id] }));
  const all = base.concat(extra);
  return all.filter((x) => x._pinned).concat(all.filter((x) => !x._pinned));
}

function itemCard(it, ui) {
  const id = esc(it._id);
  if (ui.editing === it._id) return editForm(it, id);
  const wm = it.damage ? weaponMod(it, ui.mods) : 0;
  const dmg = diceOf(it.damage || '').map((d) => withMod(d, wm));
  const dmgBase = diceOf(it.damage || '').map(baseOf);
  const dice = dmg.concat(diceOf(it.description || '').filter((d) => dmgBase.indexOf(baseOf(d)) < 0));
  const tags = rangeText(it).concat(it.properties ? [String(it.properties)] : []);
  const confirm = ui.confirmDel === it._id;
  return `<div class="card${it._pinned ? ' pinned' : ''}" data-item="${id}">
    <div class="card-top"><button class="star${it._pinned ? ' on' : ''}" data-act="pin" data-id="${id}" title="ติดดาว = ของที่ใช้ประจำ" aria-label="ติดดาว">${it._pinned ? '★' : '☆'}</button>
    <div class="t">${esc(it.name)}${it.qty > 1 ? `<span class="q">×${esc(it.qty)}</span>` : ''}${it._own ? ' <span class="tag">เพิ่มเอง</span>' : ''}</div>
    <div class="acts"><button class="ic" data-act="edit" data-id="${id}" aria-label="แก้ไข">✎</button>${confirm ? `<button class="ic bad" data-act="del-yes" data-id="${id}">ลบ?</button><button class="ic" data-act="del-no">✕</button>` : `<button class="ic" data-act="del" data-id="${id}" aria-label="ลบ">🗑</button>`}</div></div>
    ${it.description ? `<div class="d">${esc(it.description)}</div>` : ''}${chips(dice, 'dice')}${chips(tags)}</div>`;
}

function editForm(it, id) {
  const isNew = id === 'new';
  return `<div class="card editing" data-item="${id}">
    <label class="fl">ชื่อ<input type="text" class="f-name" value="${esc(it.name || '')}" maxlength="60"></label>
    <label class="fl">จำนวน<input type="number" class="f-qty" min="1" max="999" value="${esc(it.qty || 1)}"></label>
    <label class="fl">รายละเอียด<textarea class="f-desc" rows="3" maxlength="400">${esc(it.description || '')}</textarea></label>
    <div class="row"><button class="go" data-act="save" data-id="${id}">บันทึก</button><button data-act="cancel">ยกเลิก</button></div></div>`;
}

function box(key, title, count, body, ui, cls) {
  const open = ui.open[key] !== false;
  return `<details class="box ${cls || ''}" data-box="${key}"${open ? ' open' : ''}><summary><span>${esc(title)}</span><em>${count === null ? '' : esc(count)}</em></summary><div class="box-body">${body}</div></details>`;
}

const plain = (list, empty, bonus) => (list.length ? list.map((s) => `<div class="card"><div class="t">${esc(s.name)}${s.uses ? ` <span class="muted small">(${esc(s.uses)})</span>` : ''}${s.level !== undefined && s.type !== undefined ? ` <span class="muted small">${s.level ? 'เลเวล ' + esc(s.level) : 'Cantrip'}</span>` : ''}</div>${s.description ? `<div class="d">${esc(s.description)}</div>` : ''}${chips(diceOf(s.description).map((d) => withMod(d, bonus)), 'dice')}</div>`).join('') : `<p class="empty">${empty}</p>`);

export function renderUnit(u, mine, ui) {
  ui = Object.assign({ open: {}, editing: '', confirmDel: '' }, ui || {});
  ui.mods = u ? u.mods : null; // itemCard ใช้บวกลูกเต๋าอาวุธ
  if (!u) return '<p class="empty">ยังไม่มีข้อมูลตัวละคร<br>ให้ DM กดส่งข้อมูลจากแผงนี้</p>';
  const v = (x) => (x === null || x === undefined || x === '' ? '–' : esc(x));
  const pic = u.portrait ? `<img class="portrait" src="${esc(u.portrait)}" alt="" referrerpolicy="no-referrer">` : `<div class="portrait ph">${esc((u.name || '?').slice(0, 1))}</div>`;
  let h = `<section class="head"><div class="head-row">${pic}<div class="head-main"><h1>${esc(u.name)}</h1><div class="sub">${esc(u.race)} · ${esc(u.class)} · เลเวล ${esc(u.level)}</div>
  <div class="vitals"><div class="vital"><b>${v(u.hp)}</b><span>HP</span></div><div class="vital"><b>${v(u.ac)}</b><span>AC</span></div><div class="vital"><b>${v(u.speed)}</b><span>ความเร็ว</span></div></div></div></div>`;
  if (u.speedNote) h += `<div class="small muted">${esc(u.speedNote)}</div>`;
  if (u.stats) h += '<div class="stats">' + u.stats.map((s) => `<div class="stat"><b>${esc(s.abbr)}</b><span>${esc(s.value)}</span><em>${esc(s.mod)}</em></div>`).join('') + '</div>';
  h += '</section>';
  if (u.features) h += box('features', 'ความสามารถติดตัว', u.features.length, plain(u.features, 'ยังไม่มี'), ui, 'features');
  if (u.spells) {
    const sBonus = u.spellAbility && u.mods ? (u.mods[u.spellAbility] || 0) : 0;
    const slotOf = {};
    (u.spellSlots || []).forEach((x) => { slotOf[x.level] = x.count; });
    const groups = {};
    u.spells.forEach((sp) => { const k = Number(sp.level) || 0; (groups[k] = groups[k] || []).push(sp); });
    const keys = Object.keys(groups).map(Number).sort((a, b) => a - b);
    let body = '';
    keys.forEach((k) => {
      const title = k === 0 ? 'Cantrip · ไม่ใช้ช่องเวท' : `Spell ระดับ ${k} · มีช่องเวท ${slotOf[k] === undefined ? '–' : slotOf[k]} ช่อง`;
      body += `<h3 class="grp">${esc(title)} <em>${groups[k].length}</em></h3>` + plain(groups[k], '', sBonus);
    });
    if (!keys.length) body = '<p class="empty">ไม่มีเวท</p>';
    h += box('spells', 'สกิลเวทของต่างๆ', u.spells.length, body, ui, 'spells');
  }
  if (u.items) {
    const list = effectiveItems(u, mine);
    const body = (list.length ? list.map((it) => itemCard(it, ui)).join('') : '<p class="empty">ไม่มีไอเทม</p>')
      + (ui.editing === 'new' ? editForm({ qty: 1 }, 'new') : '<button class="add" data-act="add">＋ เพิ่มของ</button>');
    h += box('items', 'ไอเทม', list.length, body, ui, 'items');
  }
  if (u.skills) h += box('skills', 'ทักษะ', u.skills.length, plain(u.skills, 'ไม่มี'), ui, 'skills');
  if (u.skins) h += box('skins', 'สกิล', u.skins.length, plain(u.skins, 'ไม่มี'), ui, 'skins');
  return h;
}
