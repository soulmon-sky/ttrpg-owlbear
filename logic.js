// ส่วนที่ไม่แตะ OBR — ทดสอบด้วย node ได้
export const NS = 'th.ttrpg.sheet/unit';       // ข้อมูลที่ DM ส่งมาจากเว็บ
export const NS_MINE = 'th.ttrpg.sheet/mine';  // สิ่งที่แก้/ติดดาว/เพิ่มเองใน Owlbear (ไม่ถูกทับเมื่อ DM ส่งใหม่)
export const NS_ROOM = 'th.ttrpg.sheet/link'; // ลิงก์เว็บแอป+ปาร์ตี้ที่ใช้อยู่ (เก็บที่ห้อง Owlbear)
export const NS_ROOM_MINE = 'th.ttrpg.sheet/mine-all'; // สำเนาของที่ผู้เล่นแก้ในแผง (เก็บที่ห้อง Owlbear ตามข้ามเครื่อง ขนาดจำกัด)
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
// อาวุธ: ใช้ damage_ability ของชีต (STR / DEX / STR_OR_DEX = ค่าที่สูงกว่า); ถ้าชีตไม่ระบุ → มีระยะยิงและไม่มี reach = DEX, Finesse = ค่าที่สูงกว่า, นอกนั้น STR
export function weaponMod(it, mods) {
  const m = mods || {};
  const str = m.STR || 0, dex = m.DEX || 0;
  const a = String(it.damageAbility || '').toUpperCase();
  if (a === 'STR') return str;
  if (a === 'DEX') return dex;
  if (a === 'STR_OR_DEX') return Math.max(str, dex);
  if (it.rangeNormal && !it.reach) return dex;
  if (/finesse/i.test(String(it.properties || ''))) return Math.max(str, dex);
  return str;
}
// ชีตเวท/สกิลไม่มีช่องบอกชนิด → อ่านจากข้อความ: โจมตีเวท = ทอย d20 โจมตี · ให้เป้าหมายเซฟ = มีคำว่า Save/ทอยป้องกัน ร่วมกับ "ไม่ผ่าน" หรือ "ต้อง ... Save"
export function castKind(desc) {
  const t = String(desc || '');
  const saveWord = /Saving Throw|Save\b|ทอยป้องกัน/i.test(t);
  return {
    atk: /โจมตีเวท|(?<!ร่าย)เวทโจมตี|Spell Attack/i.test(t), // (?<!ร่าย) กัน "ร่ายเวทโจมตี" ที่แปลว่าใช้ค่าร่ายเวทตีด้วยอาวุธ
    save: saveWord && (/ไม่ผ่าน/.test(t) || /ต้อง\s*(?:Saving Throw|Save\b|ทอยป้องกัน)/i.test(t))
  };
}
// ลูกเต๋าของเวท: บวกตัวปรับค่าร่ายเวทเฉพาะตัวที่ข้อความเขียนว่า "+ ค่าร่ายเวท" (เวทโจมตีทั่วไปแสดงลูกเต๋าเปล่าตามกฎ)
export function spellDice(desc, bonus) {
  const out = [], re = /\b(\d*d\d+(?:\s?[+-]\s?\d+)?)(\s*\+\s*ค่าร่ายเวท)?/gi;
  let m;
  while ((m = re.exec(String(desc || '')))) {
    let d = m[1].replace(/\s+/g, '');
    if (m[2]) d = withMod(d, bonus);
    if (out.indexOf(d) < 0) out.push(d);
  }
  return out;
}
const castChips = (desc, bonus, cx) => {
  const k = castKind(desc), list = [];
  if (cx && cx.ab) { if (k.atk) list.push('โจมตีเวท ' + sg(bonus + cx.pb)); if (k.save) list.push('DC ' + (8 + bonus + cx.pb)); }
  return list.concat(spellDice(desc, bonus));
};
const baseOf = (d) => String(d).replace(/[+-]\d+$/, '');
const chips = (list, cls) => (list.length ? '<div class="chips">' + list.map((c) => `<span class="chip ${cls || ''}">${esc(c)}</span>`).join('') + '</div>' : '');

function rangeText(it) {
  const p = [];
  if (it.rangeNormal) p.push('ระยะ ' + it.rangeNormal + (it.rangeLong ? '/' + it.rangeLong : '') + ' ช่อง');
  if (it.reach) p.push('เอื้อม ' + it.reach + ' ช่อง');
  return p;
}

export function emptyMine() { return { pins: {}, edits: {}, removed: {}, extras: [], equipped: {}, used: {}, coins: {}, rr: 0 }; } // used = ช่องเวทที่ใช้ไปแล้วแยกตามระดับ

// ไอเทมที่แสดงจริง = ของจากเว็บ (ซ่อนที่ลบ, ทับด้วยที่แก้) + ของที่เพิ่มเอง; ที่ติดดาวขึ้นก่อน
export function effectiveItems(u, mine) {
  const m = Object.assign(emptyMine(), mine || {});
  m.equipped = m.equipped || {};
  const base = (u.items || []).filter((it) => !m.removed[it.id]).map((it) => {
    const e = m.edits[it.id] || {};
    return Object.assign({}, it, e, { _id: it.id, _own: false, _pinned: !!m.pins[it.id], _eq: !!m.equipped[it.id] });
  });
  const extra = (m.extras || []).map((x) => Object.assign({}, x, { _id: x.id, _own: true, _pinned: !!m.pins[x.id], _eq: !!m.equipped[x.id] }));
  const all = base.concat(extra);
  return all.filter((x) => x._eq).concat(all.filter((x) => !x._eq && x._pinned), all.filter((x) => !x._eq && !x._pinned));
}

export const CATS = { weapon: 'อาวุธ', armor: 'เกราะ', shield: 'โล่', consumable: 'ของใช้สิ้นเปลือง', accessory: 'เครื่องประดับ', gear: 'อุปกรณ์', focus: 'ของร่ายเวท', tool: 'เครื่องมือ', instrument: 'เครื่องดนตรี', ammo: 'กระสุน', pack: 'ชุดผจญภัย', treasure: 'ของมีค่า', mount: 'สัตว์พาหนะ', vehicle: 'ยานพาหนะ' };
export const WEARABLE = { weapon: 1, armor: 1, shield: 1 };
export const profBonus = (level) => 2 + Math.floor((Math.max(1, Number(level) || 1) - 1) / 4);
const sg = (n) => (n >= 0 ? '+' : '−') + Math.abs(n);
// AC จากเกราะ: เบา = ฐาน+DEX, กลาง = ฐาน+DEX(สูงสุด dexCap หรือ 2), หนัก = ฐาน ; โล่ = +ฐาน
export function armorAc(it, mods) {
  const dex = (mods && mods.DEX) || 0;
  if (it.category === 'shield') return it.baseAc || 0;
  if (it.armorType === 'light') return (it.baseAc || 0) + dex;
  if (it.armorType === 'medium') return (it.baseAc || 0) + Math.min(dex, it.dexCap === undefined ? 2 : it.dexCap);
  return it.baseAc || 0;
}
// AC สุดท้ายในแผง: u.ac = AC ตอนไม่สวมเกราะ (เว็บไม่บวกเกราะ/โล่แล้ว)
// สวมเกราะ = AC เกราะ(+DEX ตามประเภท) + โบนัสคลาส ; สวมโล่ = +โล่ ; ของที่ไม่มีค่า AC (เพิ่มเอง) ไม่นับ
export function acInfo(u, worn) {
  const a = worn.find((i) => i.category === 'armor' && i.baseAc), s = worn.find((i) => i.category === 'shield' && i.baseAc);
  const base = u.ac === null || u.ac === undefined || u.ac === '' ? null : Number(u.ac);
  if (!a && !s) return { total: base, text: '' };
  const parts = [];
  let total = base;
  if (a) { total = armorAc(a, u.mods) + (u.acBonus || 0); parts.push(a.name + ' ' + armorAc(a, u.mods)); }
  else if (base === null) return { total: base, text: '' };
  if (s) { total += armorAc(s, u.mods); parts.push(s.name + ' ' + sg(armorAc(s, u.mods))); }
  return { total, text: 'AC = ' + (a ? '' : 'ไม่สวมเกราะ ' + base + ' + ').concat(parts.join(' + ')) + ' = ' + total };
}
// ตัวเลขเดินจากข้อความ เช่น "6 ช่อง" / "30 ฟุต" / "9 เมตร" → ลดตามเกราะหนักที่ STR ไม่ถึง (ช่อง -2, ฟุต -10, เมตร -3)
export function speedInfo(u, eq) {
  const txt = String(u.speed || '');
  const heavy = eq.filter((i) => i.category === 'armor' && i.armorType === 'heavy');
  const stealth = eq.filter((i) => i.stealth).map((i) => i.name);
  const sn = stealth.length ? 'ซ่อนตัวเสียเปรียบ (' + stealth.join(', ') + ')' : '';
  if (!heavy.length) return { text: txt, note: sn };
  const strV = ((u.stats || []).find((s) => s.abbr === 'STR') || {}).value, h = heavy[0];
  const weak = h.minStr && strV < h.minStr, times = weak ? 2 : 1; // เกราะหนักช้าลงเสมอ 1 ขั้น, STR ไม่ถึงช้าลงอีก 1 ขั้น
  const note = 'สวม' + h.name + ' เดินช้าลง' + (weak ? ' 2 ขั้น (STR ไม่ถึง ' + h.minStr + ')' : '') + (sn ? ' · ' + sn : '');
  const m = txt.match(/(\d+(?:\.\d+)?)\s*(ช่อง|ฟุต|ft|feet|เมตร|m)(?![A-Za-z])/i);
  if (!m) return { text: txt, note };
  const cut = (/ช่อง/.test(m[2]) ? 2 : /ฟุต|ft|feet/i.test(m[2]) ? 10 : 3) * times;
  return { text: Math.max(0, Number(m[1]) - cut) + ' ' + m[2] + ' (เดิม ' + m[1] + ')', note };
}

function itemCard(it, ui) {
  const id = esc(it._id);
  if (ui.editing === it._id) return editForm(it, id);
  const wm = it.damage ? weaponMod(it, ui.mods) : 0;
  const pb = profBonus(ui.level);
  const atk = it.damage ? [it.proficient === false ? `โจมตี ${sg(wm)} (ไม่ชำนาญ)` : `โจมตี ${sg(wm + pb)}`] : [];
  const dmg = diceOf(it.damage || '').map((d) => withMod(d, wm));
  const dmgBase = diceOf(it.damage || '').map(baseOf);
  const dice = dmg.concat(diceOf(it.description || '').filter((d) => dmgBase.indexOf(baseOf(d)) < 0));
  const acChip = it.category === 'armor' ? [`AC ${armorAc(it, ui.mods)}`] : it.category === 'shield' ? [`AC ${sg(it.baseAc || 0)}`] : [];
  const tags = acChip.concat(rangeText(it), it.properties ? [String(it.properties)] : [], it.mastery ? ['Mastery: ' + it.mastery] : [], it.hands ? [it.hands + ' มือ'] : [], it.minStr ? ['STR ' + it.minStr + '+'] : []);
  const wear = WEARABLE[it.category] ? `<button class="wear${it._eq ? ' on' : ''}" data-act="equip" data-id="${id}">${it._eq ? '✓ สวมใส่อยู่ (กดถอด)' : 'สวมใส่'}</button>` : '';
  const confirm = ui.confirmDel === it._id;
  return `<div class="card${it._pinned ? ' pinned' : ''}${it._eq ? ' worn' : ''}" data-item="${id}">
    <div class="card-top"><button class="star${it._pinned ? ' on' : ''}" data-act="pin" data-id="${id}" title="ติดดาว = ของที่ใช้ประจำ" aria-label="ติดดาว">${it._pinned ? '★' : '☆'}</button>
    <div class="t">${esc(it.name)}${it.qty > 1 ? `<span class="q">×${esc(it.qty)}</span>` : ''}${it._own ? ' <span class="tag">เพิ่มเอง</span>' : ''}</div>
    <div class="acts"><button class="ic" data-act="edit" data-id="${id}" aria-label="แก้ไข">✎</button>${confirm ? `<button class="ic bad" data-act="del-yes" data-id="${id}">ลบ?</button><button class="ic" data-act="del-no">✕</button>` : `<button class="ic" data-act="del" data-id="${id}" aria-label="ลบ">🗑</button>`}</div></div>
    ${it.description ? `<div class="d">${esc(it.description)}</div>` : ''}${chips(atk.concat(dice), 'dice')}${chips(tags)}${wear}</div>`;
}

export const RR_MAX = 3;
// รางวัลจาก DM = สิทธิ์ทอยใหม่ 3 ช่อง (ช่องสี่เหลี่ยมมนสีเหลือง) · DM กดช่องว่างเพื่อให้ ได้ทั้งเพิ่ม/เอาออก · ผู้เล่นกดช่องเหลืองเพื่อ "ใช้ = เอาออก" ได้อย่างเดียว เพิ่มเองไม่ได้
function rerollBox(mine, ui) {
  const n = Math.max(0, Math.min(RR_MAX, parseInt(mine && mine.rr, 10) || 0));
  const slots = Array.from({ length: RR_MAX }, (_, i) => (i < n
    ? '<button type="button" class="rr on" data-act="rr-use" aria-label="ใช้ทอยใหม่ (เอาออก 1 ช่อง)">↻</button>'
    : ui.isGm ? '<button type="button" class="rr" data-act="rr-add" aria-label="ให้ทอยใหม่ 1 ช่อง"></button>' : '<span class="rr" aria-hidden="true"></span>')).join('');
  const hint = ui.isGm ? 'DM: กดช่องว่างเพื่อให้ 1 ช่อง · กดช่องสีเหลืองเพื่อเอาออก' : (n ? 'กดช่องสีเหลืองเพื่อใช้ทอยใหม่ (ใช้แล้วช่องจะหายไป)' : 'ยังไม่มีรางวัลทอยใหม่จาก DM');
  return box('reroll', 'รางวัลจาก DM · ทอยใหม่', n + '/' + RR_MAX, `<div class="rrs">${slots}</div><div class="small muted">${hint}</div>`, ui, 'reroll');
}

export const COINS = [['cp', 'เหรียญทองแดง'], ['sp', 'เหรียญเงิน'], ['gp', 'เหรียญทอง']];
// ถุงเงิน: ชื่อเหรียญอยู่บน ช่องใส่เลขอยู่ล่าง (เก็บกับของที่ผู้เล่นแก้ ตามข้ามฉาก/เครื่อง)
function coinBox(mine, ui) {
  const c = (mine && mine.coins) || {};
  const body = '<div class="coin-row">' + COINS.map(([k, t]) => `<label class="coin"><span>${t}</span><input type="number" inputmode="numeric" min="0" max="999999" step="1" class="coin-in" data-coin="${k}" value="${esc(Math.max(0, parseInt(c[k], 10) || 0))}" aria-label="${t}"></label>`).join('') + '</div>';
  return box('coins', 'ถุงเงิน', null, body, ui, 'coins');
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

// "ต้อง: พูด (V) + ทำท่า (S) + ของ (M)" ท้ายคำอธิบายเวท → ป้ายกำกับ (ไม่มี = ไม่แสดง)
const compOf = (d) => { const m = /ต้อง:\s*(.*)$/.exec(String(d || '')); const t = m ? m[1] : ''; return [['(V)', '🗣 ต้องพูด'], ['(S)', '✋ ต้องใช้มือทำท่า'], ['(M)', '🎒 ต้องมีของ']].filter((x) => t.indexOf(x[0]) >= 0).map((x) => x[1]); };
const plain = (list, empty, bonus, cx) => (list.length ? list.map((s) => `<div class="card"><div class="t">${esc(s.name)}${s.uses ? ` <span class="muted small">(${esc(s.uses)})</span>` : ''}${s.level !== undefined && s.type !== undefined ? ` <span class="muted small">${s.level ? 'เลเวล ' + esc(s.level) : 'Cantrip'}</span>` : ''}</div>${s.description ? `<div class="d">${esc(s.description)}</div>` : ''}${chips(castChips(s.description, bonus, cx), 'dice')}${chips(compOf(s.description), 'comp')}</div>`).join('') : `<p class="empty">${empty}</p>`);

const grp = (title, n) => `<h3 class="grp">${esc(title)}${n === undefined ? '' : ' <em>' + n + '</em>'}</h3>`;
const KIND_CLS = { good: 'k-good', bad: 'k-bad' };
const USE_TH = { action: 'Action', bonus_action: 'Bonus Action', reaction: 'Reaction', movement: 'Movement', interaction: 'Interaction', passive: 'Passive' };
function featRow(f, bonus) {
  return `<div class="card ${KIND_CLS[f.kind] || ''}"><div class="t">${esc(f.name)}${f.useType && USE_TH[f.useType] ? ` <span class="chip use">${USE_TH[f.useType]}</span>` : ''}${f.uses ? ` <span class="muted small">(${esc(f.uses)})</span>` : ''}</div>${f.description ? `<div class="d">${esc(f.description)}</div>` : ''}${chips(diceOf(f.description).map((d) => withMod(d, bonus)), 'dice')}</div>`;
}
// ทักษะ: โบนัส = ตัวปรับค่าสถานะที่ใช้ + โบนัสความชำนาญ (ทักษะที่เลือกไว้ = ชำนาญ)
function skillRow(k, u) {
  const mod = k.ability && u.mods ? (u.mods[k.ability] || 0) : null;
  const chip = mod === null ? '' : `<span class="chip dice">${sg(mod + profBonus(u.level))}</span>`;
  return `<div class="card"><div class="t">${esc(k.name)}${k.ability ? ` <span class="muted small">${esc(k.ability)}</span>` : ''}</div>${k.description ? `<div class="d">${esc(k.description)}</div>` : ''}${chip ? `<div class="chips">${chip}</div>` : ''}</div>`;
}

export function renderUnit(u, mine, ui) {
  ui = Object.assign({ open: {}, editing: '', confirmDel: '', itemCat: '' }, ui || {});
  if (!u) return '<p class="empty">ยังไม่มีข้อมูลตัวละคร<br>ให้ DM เปิดแผงนี้ในฉากนี้ ถ้าเคยล็อกอินไว้แล้วข้อมูลจะตามมาเอง<br>ถ้ายังไม่เคย ให้ DM ล็อกอินและกดส่งข้อมูลจากแผงนี้ (ครั้งเดียว ลิงก์กับปาร์ตี้จะจำไว้ให้ทั้งแคมเปญ)</p>';
  ui.mods = u.mods || null; ui.level = u.level; // itemCard ใช้บวกลูกเต๋า/โจมตี
  const list = u.items ? effectiveItems(u, mine) : [];
  const worn = list.filter((i) => i._eq);
  const v = (x) => (x === null || x === undefined || x === '' ? '–' : esc(x));
  const ac = acInfo(u, worn), acLine = ac.text;
  const spd = speedInfo(u, worn);
  const pic = u.portrait ? `<img class="portrait" src="${esc(u.portrait)}" alt="" referrerpolicy="no-referrer">` : `<div class="portrait ph">${esc((u.name || '?').slice(0, 1))}</div>`;
  let h = `<section class="head"><div class="head-row">${pic}<div class="head-main"><h1>${esc(u.name)}</h1><div class="sub">${esc(u.race)} · ${esc(u.class)} · เลเวล ${esc(u.level)} · โบนัสความชำนาญ ${sg(profBonus(u.level))}</div>
  <div class="vitals"><div class="vital"><b>${v(u.hp)}</b><span>HP</span></div><div class="vital"><b>${v(ac.total)}</b><span>AC</span></div><div class="vital"><b>${v(spd.text)}</b><span>ความเร็ว</span></div></div></div></div>`;
  if (acLine) h += `<div class="small muted">${esc(acLine)}</div>`;
  if (spd.note) h += `<div class="small warn">${esc(spd.note)}</div>`;
  else if (u.speedNote) h += `<div class="small muted">${esc(u.speedNote)}</div>`;
  if (u.stats) h += '<div class="stats">' + u.stats.map((s) => `<div class="stat"><b>${esc(s.abbr)}</b><span>${esc(s.value)}</span><em>${esc(s.mod)}</em></div>`).join('') + '</div>';
  h += '</section>';
  h += rerollBox(mine, ui);

  // 1) ความสามารถติดตัว: คลาส / ข้อดีเผ่า / ข้อเสียเผ่า / ทักษะ (หัวข้อย่อย)
  if (u.features || u.skills || u.actions) {
    const cls = (u.features || []), good = (u.traits || []).filter((t) => t.kind === 'good'), bad = (u.traits || []).filter((t) => t.kind === 'bad'), sk = u.skills || [];
    let body = '';
    const act = u.actions || [];
    if (cls.length) body += grp('ความสามารถคลาส', cls.length) + cls.map((f) => featRow(f)).join('');
    if (act.length) body += grp('Action พิเศษ', act.length) + act.map((f) => featRow(f)).join('');
    if (good.length) body += grp('ข้อดีของเผ่า', good.length) + good.map((f) => featRow(f)).join('');
    if (bad.length) body += grp('ข้อเสียของเผ่า', bad.length) + bad.map((f) => featRow(f)).join('');
    if (sk.length) body += grp('ทักษะ', sk.length) + sk.map((k) => skillRow(k, u)).join('');
    if (!body) body = '<p class="empty">ยังไม่มี</p>';
    h += box('features', 'ความสามารถติดตัว', cls.length + act.length + good.length + bad.length + sk.length, body, ui, 'features');
  }

  // 2) สกิล/เวท รวมกล่องเดียว แบ่งหัวข้อย่อย
  if (u.spells || u.skins) {
    const sBonus = u.spellAbility && u.mods ? (u.mods[u.spellAbility] || 0) : 0;
    const cx = { ab: !!(u.spellAbility && u.mods), pb: profBonus(u.level) };
    const slotOf = {};
    (u.spellSlots || []).forEach((x) => { slotOf[x.level] = x.count; });
    const groups = {};
    (u.spells || []).forEach((sp) => { const k = Number(sp.level) || 0; (groups[k] = groups[k] || []).push(sp); });
    const keys = Object.keys(groups).map(Number).sort((a, b) => a - b);
    let body = '';
    if (u.spells && u.spellAbility && u.mods) body += `<div class="small muted">ค่าร่ายเวท ${esc(u.spellAbility)}: โจมตีเวท ${sg(sBonus + profBonus(u.level))} · DC ${8 + sBonus + profBonus(u.level)}</div>`;
    else if ((u.spells || []).length && !u.spellAbility) body += '<div class="small muted">ยังไม่ได้ตั้งค่าร่ายเวทของคลาสนี้ (คอลัมน์ spell_ability ในชีต Classes) จึงยังไม่โชว์โบนัสโจมตีเวท/DC</div>';
    if ((u.skins || []).length) body += grp('สกิล', u.skins.length) + plain(u.skins, '', sBonus, cx);
    const used = (mine && mine.used) || {};
    let anyUsed = false;
    keys.forEach((k) => {
      if (k === 0) { body += grp('Cantrip · ไม่ใช้ช่องเวท', groups[k].length) + plain(groups[k], '', sBonus, cx); return; }
      const total = slotOf[k], u0 = Math.min(used[k] || 0, total || 0), left = total === undefined ? null : Math.max(0, total - u0);
      if (u0) anyUsed = true;
      const title = `Spell ระดับ ${k} · ช่องเวทเหลือ ${left === null ? '–' : left + '/' + total}`;
      const cast = (html) => html.replace(/<\/div>$/, `<button class="wear cast" data-act="cast" data-id="${k}"${left ? '' : ' disabled'}>${left === null ? 'ไม่มีช่องเวทระดับนี้' : left ? '✦ ใช้เวท (ตัดช่อง 1)' : 'ช่องเวทหมดแล้ว'}</button></div>`);
      body += grp(title, groups[k].length) + groups[k].map((sp) => cast(plain([sp], '', sBonus, cx))).join('') + (u0 ? `<button class="wear" data-act="uncast" data-id="${k}">↩ คืนช่องระดับ ${k} 1 ช่อง</button>` : '');
    });
    if (anyUsed) body += '<button class="wear" data-act="rest">☾ พักยาว (คืนช่องเวททั้งหมด)</button>';
    if (!body) body = '<p class="empty">ยังไม่มี</p>';
    h += box('spells', 'สกิล/เวท', (u.skins || []).length + (u.spells || []).length, body, ui, 'spells');
  }

  // 3) ไอเทม: ปุ่มแบ่งหมวด + ปุ่มสวมใส่
  if (u.items) {
    const cats = Array.from(new Set(list.map((i) => i.category || 'gear')));
    const cur = cats.indexOf(ui.itemCat) >= 0 ? ui.itemCat : '';
    const tabs = cats.length > 1 ? '<div class="cats">' + [['', 'ทั้งหมด']].concat(cats.map((c) => [c, CATS[c] || c])).map(([k, t]) => `<button class="cat${k === cur ? ' on' : ''}" data-act="cat" data-id="${esc(k)}">${esc(t)}</button>`).join('') + '</div>' : '';
    const shown = cur ? list.filter((i) => (i.category || 'gear') === cur) : list;
    const body = tabs + (shown.length ? shown.map((it) => itemCard(it, ui)).join('') : '<p class="empty">ไม่มีไอเทม</p>')
      + (ui.editing === 'new' ? editForm({ qty: 1 }, 'new') : '<button class="add" data-act="add">＋ เพิ่มของ</button>');
    h += box('items', 'ไอเทม', list.length, body, ui, 'items');
  }
  h += coinBox(mine, ui);
  return h;
}
