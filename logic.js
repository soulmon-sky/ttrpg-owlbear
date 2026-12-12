// ส่วนที่ไม่แตะ DOM/OBR — ทดสอบด้วย node ได้
export const NS = 'th.ttrpg.sheet/unit';
export const SECTIONS = [
  ['stats', 'ค่าสถานะ'], ['items', 'ไอเทม'], ['spells', 'เวทมนตร์'],
  ['skills', 'ทักษะ'], ['skins', 'สกิล'], ['features', 'คลาส']
];
export const HEAD_KEYS = ['id', 'name', 'race', 'class', 'level', 'hp', 'ac', 'acText', 'speed', 'speedNote', 'revision'];

export function esc(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// รวมข้อมูลใหม่เข้ากับของเดิม: ส่วนหัวอัปเดตเสมอ ส่วนที่ไม่ได้ส่งมาคงของเดิมไว้
export function mergeUnit(old, fresh) {
  const out = Object.assign({}, old || {}, fresh || {});
  return out;
}

export function diceOf(text) {
  const m = String(text || '').match(/\b\d*d\d+(?:\s?[+-]\s?\d+)?/gi) || [];
  const seen = [];
  m.forEach((x) => { x = x.replace(/\s+/g, ''); if (seen.indexOf(x) < 0) seen.push(x); });
  return seen;
}

function chips(list, cls) {
  return list.length ? '<div class="chips">' + list.map((c) => `<span class="chip ${cls || ''}">${esc(c)}</span>`).join('') + '</div>' : '';
}

function rangeText(it) {
  const p = [];
  if (it.rangeNormal) p.push('ระยะ ' + it.rangeNormal + (it.rangeLong ? '/' + it.rangeLong : '') + ' ช่อง');
  if (it.reach) p.push('เอื้อม ' + it.reach + ' ช่อง');
  return p;
}

export function renderUnit(u) {
  if (!u) return '<p class="empty">ยังไม่มีข้อมูลตัวละคร<br>ให้ DM กดส่งข้อมูลจากแผงนี้</p>';
  let h = `<section class="head"><h1>${esc(u.name)}</h1><div class="sub">${esc(u.race)} · ${esc(u.class)} · เลเวล ${esc(u.level)}</div>
  <div class="vitals"><div class="vital"><b>${u.hp === null || u.hp === undefined ? '–' : esc(u.hp)}</b><span>HP</span></div>
  <div class="vital"><b>${u.ac === null || u.ac === undefined ? '–' : esc(u.ac)}</b><span>AC</span></div>
  <div class="vital"><b>${esc(u.speed || '–')}</b><span>ความเร็ว</span></div></div>`;
  if (u.speedNote) h += `<div class="small muted">${esc(u.speedNote)}</div>`;
  if (u.stats) h += '<div class="stats">' + u.stats.map((s) => `<div class="stat"><b>${esc(s.abbr)}</b><span>${esc(s.value)}</span><em>${esc(s.mod)}</em></div>`).join('') + '</div>';
  h += '</section>';
  if (u.items) {
    h += '<section class="sec"><h2>ไอเทม</h2><div class="body">' + (u.items.length ? u.items.map((it) => {
      const dice = diceOf((it.damage || '') + ' ' + (it.description || ''));
      const tags = rangeText(it).concat(it.properties ? [String(it.properties)] : []);
      return `<div class="entry"><div class="t">${esc(it.name)}${it.qty > 1 ? `<span class="q">×${esc(it.qty)}</span>` : ''}</div>
      ${it.description ? `<div class="d">${esc(it.description)}</div>` : ''}${chips(dice, 'dice')}${chips(tags)}</div>`;
    }).join('') : '<p class="empty">ไม่มีไอเทม</p>') + '</div></section>';
  }
  if (u.spells) {
    h += '<section class="sec green"><h2>เวทมนตร์</h2><div class="body">';
    if (u.spellSlots && u.spellSlots.length) h += '<div class="slots">' + u.spellSlots.map((s) => `<span class="chip">เลเวล ${esc(s.level)} × ${esc(s.count)}</span>`).join('') + '</div>';
    h += u.spells.length ? u.spells.map((s) => `<div class="entry"><div class="t">${esc(s.name)} <span class="muted small">${s.level ? 'เลเวล ' + esc(s.level) : 'Cantrip'}</span></div><div class="d">${esc(s.description)}</div>${chips(diceOf(s.description), 'dice')}</div>`).join('') : '<p class="empty">ไม่มีเวท</p>';
    h += '</div></section>';
  }
  const simple = (key, title, cls) => (u[key] ? `<section class="sec ${cls || ''}"><h2>${title}</h2><div class="body">` + (u[key].length ? u[key].map((s) => `<div class="entry"><div class="t">${esc(s.name)}${s.uses ? ` <span class="muted small">(${esc(s.uses)})</span>` : ''}</div><div class="d">${esc(s.description)}</div>${chips(diceOf(s.description), 'dice')}</div>`).join('') : '<p class="empty">ไม่มี</p>') + '</div></section>' : '');
  return h + simple('features', 'ความสามารถคลาส') + simple('skills', 'ทักษะ', 'green') + simple('skins', 'สกิล');
}
