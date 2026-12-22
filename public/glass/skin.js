/* T/L/L Glass skin (v1.30): ties the glass engine and the new layout to the existing app without touching its logic.
   - background: the current cover, warped and blurred (Apple Music style), via the shared WebGL canvas #glbg
   - glass: right panel (satin), play bar (liquid)
   - play bar C: moves #playBtn, #botT/#botA, #tCur/#seek/#tDur, #prevBtn/#nextBtn into a new row (listeners stay on the nodes)
   - sidebar: double tap / drag from the left edge; its links click the app's own buttons
   - Now ↔ Crate: swipe the panel sideways; the panel turns on a vertical axis behind it */
(function () {
'use strict';
const $ = (id) => document.getElementById(id), root = document.documentElement, body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = () => matchMedia('(min-width: 900px) and (min-height: 600px) and (orientation: landscape)').matches;
if (!window.TLLGlass) return;
root.classList.add('gl'); root.dataset.tone = 'dark';

/* ---------- engine ---------- */
const cv = document.createElement('canvas'); cv.id = 'glbg'; cv.setAttribute('aria-hidden', 'true'); body.prepend(cv);
const E = TLLGlass.create(cv); window.TLLGlassE = E; E.setCalm(calm);
const cp = $('cpanel'), bot = document.querySelector('footer.bot');
cp.dataset.glass = 'satin'; bot.dataset.glass = 'liquid';
// the glass stays on the panel's resting place while its contents turn (a hidden twin with the same fixed box)
const slotEl = document.createElement('div'); slotEl.className = 'gslot'; slotEl.setAttribute('aria-hidden', 'true'); body.append(slotEl);
E.add(cp, { material: 'satin', rectOf: () => (wide() ? slotEl : cp) }); E.add(bot, { material: 'liquid' });
/* colour: smoked glass so white text reads on bright covers too (the room stays vivid, the panels darken) */
Object.assign(E.materials.satin, { transmission: .58, tintAmt: .34, scatter: .5 });
Object.assign(E.materials.liquid, { transmission: .7, tintAmt: .22 });
// v1.36: on the near-black room the album tint only lightly colours the glass, so secondary text keeps WCAG AA (4.5:1)
if (E.bg < 1) { Object.assign(E.materials.satin, { tintAmt: .12, scatter: .3 }); Object.assign(E.materials.liquid, { tintAmt: .1 }); }
addEventListener('scroll', () => E.invalidate(), { passive: true });

/* default room before any record: Bahama blue */
(async () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 64, 64); gr.addColorStop(0, '#0b3d5c'); gr.addColorStop(.55, '#026395'); gr.addColorStop(1, '#0a1a24');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.fillStyle = '#2f9fd8'; g.beginPath(); g.arc(44, 20, 14, 0, 7); g.fill();
  await E.putArtwork(0, c.toDataURL()); E.setArtwork(0, true); E.start(); })();

/* cover → artwork slot (3 slots round-robin; WebGL1 needs a power-of-two picture for mipmaps) */
let slot = 0, curImg = '', firstArt = true;
const urlOf = (el) => { const m = el && /url\(["']?(.*?)["']?\)/.exec(el.style.backgroundImage || ''); return m ? m[1] : ''; };
const toArt = (url) => new Promise((ok) => { const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').drawImage(im, 0, 0, 256, 256); ok(c.toDataURL('image/jpeg', .8)); } catch { ok(null); } };
  im.onerror = () => ok(null); im.src = url; });
async function setArt() {
  const url = urlOf($('npSleeve')) || urlOf($('nowImg'));
  if (!url || url === curImg) return; curImg = url;
  const d = await toArt(url); if (!d || url !== curImg) return;
  slot = slot % 3 + 1; await E.putArtwork(slot, d); if (url !== curImg) return;
  E.setArtwork(slot, firstArt); firstArt = false;
}
new MutationObserver(setArt).observe($('nowImg'), { attributes: true, attributeFilter: ['style'] });
if ($('npSleeve')) new MutationObserver(setArt).observe($('npSleeve'), { attributes: true, attributeFilter: ['style'] });

/* album colours (applyAmb writes --a1..--a3 and --main-glow on <html>) → glass tint, ink tone, sidebar plate */
const ctx = document.createElement('canvas').getContext('2d');
const hex = (c) => { ctx.fillStyle = '#000'; ctx.fillStyle = (c || '').trim() || '#000'; return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#808080'; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h) => { const [r, g, b] = rgb(h); return .2126 * r + .7152 * g + .0722 * b; };
const hsl = (h) => { const [r, g, b] = rgb(h), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let H = 0, S = 0;
  if (mx !== mn) { const d = mx - mn; S = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); H = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; H *= 60; } return [H, S, l]; };
const css = (h, s, l) => `hsl(${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%)`;
let lastTheme = '';
function theme() {
  const cs = getComputedStyle(root), a1 = hex(cs.getPropertyValue('--a1')), a2 = hex(cs.getPropertyValue('--a2')), a3 = hex(cs.getPropertyValue('--a3')), ac = hex(cs.getPropertyValue('--main-glow'));
  const key = a1 + a2 + a3 + ac; if (key === lastTheme) return; lastTheme = key;
  // v1.36: the room is near-black with only a faint album wash (E.bg < 1), so the ink is always light
  const light = E.bg >= 1 && (lum(a1) + lum(a2) + lum(a3)) / 3 > .64 && cs.getPropertyValue('--a1').trim() !== '';
  root.dataset.tone = light ? 'light' : 'dark';
  E.setTheme({ light, primary: a1, secondary: a2, accent: ac });
  const [h, s] = hsl(a1), [ha, sa, la] = hsl(ac), S = root.style;
  if (light) { S.setProperty('--sbBg', css(h, Math.min(.28, s * .45), .9)); S.setProperty('--sbBg2', css(h, Math.min(.26, s * .4), .86)); S.setProperty('--sbFg', css(h, .25, .13)); S.setProperty('--sbAcc', css(ha, Math.max(.45, sa), Math.min(.38, la))); }
  else { S.setProperty('--sbBg', css(h, Math.min(.32, s * .45), .17)); S.setProperty('--sbBg2', css(h, Math.min(.3, s * .42), .13)); S.setProperty('--sbFg', css(h, .14, .94)); S.setProperty('--sbAcc', css(ha, Math.max(.5, sa), Math.max(.62, la))); }
}
new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ['style'] }); theme();
new MutationObserver(() => E.setPlaying(body.classList.contains('playing'))).observe(body, { attributes: true, attributeFilter: ['class'] });
let lastT = $('botT').textContent; // render() rewrites the title on every poll; kick only when the song really changes
new MutationObserver(() => { const t = $('botT').textContent; if (t === lastT) return; lastT = t; E.kick(); }).observe($('botT'), { childList: true, characterData: true, subtree: true });

/* ---------- play bar C ---------- */
{
  const mk = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; return e; };
  const play = $('playBtn'); play.classList.add('gplay');
  const col = mk('gcol'), r1 = mk('grow1'), r2 = mk('grow2'), tms = mk('gtms', 'span'), grp = mk('ggrp');
  $('tCur').classList.add('gt'); $('tDur').classList.add('gt'); // P2-14: elapsed at the left end, total at the right end
  r1.append($('botT'), $('botA'), tms); r2.append($('tCur'), $('seek'), $('tDur')); col.append(r1, r2);
  grp.append($('prevBtn'), $('nextBtn'), $('shufBtn'), $('repBtn'));
  bot.prepend(play, col, grp);
}

/* ---------- v1.36 design pass ---------- */
/* P0-1: one progress bar. In the wide room the Now panel shows title · time · progress, so the play bar keeps only the controls
   (.gmin) and #seek moves into the panel; on the crate / playlist side (or portrait) the bar shows the title and the progress again. */
{
  const sk = $('seek'), npTxt = cp.querySelector('.np-txt'), r2 = bot.querySelector('.grow2'), bar = cp.querySelector('.np-bar');
  const placeSeek = () => {
    const inPanel = wide() && cp.dataset.tab === 'now' && getComputedStyle($('np')).display !== 'none';
    bot.classList.toggle('gmin', inPanel); npTxt.classList.toggle('gseek', inPanel);
    if (inPanel && sk.parentNode !== npTxt) npTxt.insertBefore(sk, bar);
    else if (!inPanel && sk.parentNode !== r2) r2.insertBefore(sk, $('tDur'));
  };
  placeSeek(); addEventListener('resize', placeSeek);
  new MutationObserver(placeSeek).observe(cp, { attributes: true, attributeFilter: ['data-tab', 'data-pl'] });
  // P2-13: show the thumb only while dragging
  const off = () => sk.classList.remove('drag');
  sk.addEventListener('pointerdown', () => sk.classList.add('drag')); addEventListener('pointerup', off); addEventListener('pointercancel', off);
  // P1-7: Korean titles use the Korean serif weight
  const npT = $('npT'), ko = () => npT.classList.toggle('ko', /[\u3131-\uD79D]/.test(npT.textContent)); ko();
  new MutationObserver(ko).observe(npT, { childList: true, characterData: true, subtree: true });
  // P2-15: PiP · fullscreen buttons fade in on pointer / tap over the stage and leave after 3 s
  const stg = document.querySelector('.deckp .stage'); let uiT = 0;
  const showUi = () => { stg.classList.add('gui'); clearTimeout(uiT); uiT = setTimeout(() => stg.classList.remove('gui'), 3000); };
  stg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showUi(); }); stg.addEventListener('pointerdown', showUi);
  stg.addEventListener('focusin', showUi);
}

/* ---------- sidebar ---------- */
const sb = document.createElement('aside'); sb.className = 'gsb'; sb.setAttribute('aria-label', 'Menu'); sb.inert = true;
sb.innerHTML = `<h2 class="mk" id="gMk">T/L/L</h2><div class="tag">Records &amp; Listening Room</div>
 <nav aria-label="Navigation">
  <button class="tile" data-go="now" aria-current="true"><span class="tl2">Now Playing</span></button>
  <button class="tile" data-go="crate" aria-current="false"><span class="tl2">Crate</span><span class="n" id="gCrN"></span></button>
  <button class="tile" data-go="pl" aria-current="false"><span class="tl2">Playlist</span><span class="n" id="gPlN"></span></button>
  <button class="tile" data-go="jam" aria-current="false"><span class="tl2">Jam</span><span class="dot" id="gJamDot" hidden></span></button>
  <button class="tile" data-go="wk" aria-current="false"><span class="tl2">Weekly</span><span class="dot" id="gWkDot" hidden></span></button>
  <button class="tile" data-go="dl" aria-current="false"><span class="tl2">Daylist</span><span class="dot" id="gDlDot" hidden></span></button>
 </nav>
 <div class="hr"></div><div class="sp"></div>
 <div class="cat"><span class="lbl">Now on the platter</span><h3 id="gCatT">-</h3><div class="by" id="gCatA"></div><div class="me" id="gCatM"></div></div>
 <div class="hr"></div>
 <div class="sys"><button class="lnk" data-go="dev">Device <span id="gDev"></span></button><button class="lnk" data-go="set">Settings</button></div>`;
const edge = document.createElement('div'); edge.className = 'gedge'; edge.setAttribute('aria-hidden', 'true');
const scrim = document.createElement('div'); scrim.className = 'gscrim'; scrim.setAttribute('aria-hidden', 'true');
body.append(scrim, edge, sb);
// 메뉴 단추(v1.34.0): 사이드바가 가장자리 두 번 누르기·끌기로만 열려 찾기 어려웠음(안드로이드는 가장자리 밀기가 뒤로 가기와 겹침)
const menuBtn = document.createElement('button'); menuBtn.type = 'button'; menuBtn.className = 'gmenu'; menuBtn.setAttribute('aria-label', 'Menu'); menuBtn.title = 'Menu';
menuBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><i class="d" hidden></i>';
const mDot = menuBtn.querySelector('.d');
(document.querySelector('.deckp .stage') || document.querySelector('.deckp')).append(menuBtn);
const tabBtn = (t) => cp.querySelector(`.strip.tabs .seg [data-tab="${t}"]`);
sb.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]'); if (!b) return; const g = b.dataset.go;
  if (g === 'now' || g === 'crate') { tabBtn(g) && tabBtn(g).click(); return; }
  setSB(false);
  setTimeout(() => { ({ pl: () => $('plsBtn').click(), jam: () => $('jamBtn').click(), dev: () => $('devBtn').click(), set: () => $('setBtn').click(), wk: () => $('spW').click(), dl: () => $('spD').click() })[g](); }, calm ? 0 : 220);
});
function syncSide() {
  const pl = cp.dataset.pl != null, t = pl && cp.dataset.tab === 'crate' ? 'pl' : cp.dataset.tab; // 재생목록 모드: 크레이트 자리 = 재생목록, Crate 타일은 숨김
  sb.querySelectorAll('.tile[data-go]').forEach((x) => x.setAttribute('aria-current', String(x.dataset.go === t)));
  sb.querySelector('.tile[data-go=crate]').hidden = pl;
  $('gCrN').textContent = ($('clN') && $('clN').textContent) || '';
  const pn = $('plTabN'); $('gPlN').textContent = pn && pn.textContent !== '0' ? pn.textContent : '';
  const jd = $('jamDot'); $('gJamDot').hidden = !jd || jd.hidden; // 점 요소는 늘 있어서 전엔 잼이 없어도 점이 켜져 있었음
  mDot.hidden = $('gJamDot').hidden && $('gWkDot').hidden && $('gDlDot').hidden;
  $('gWkDot').hidden = !$('spW').classList.contains('new'); $('gDlDot').hidden = !$('spD').classList.contains('new');
  $('gCatT').textContent = $('labT').textContent || '-'; $('gCatA').textContent = ($('labA') && $('labA').textContent) || '';
  $('gCatM').textContent = $('npM').textContent || ''; $('gDev').textContent = (($('devBtnTxt') && $('devBtnTxt').textContent) || '').replace(/^Devices$/, '');
}
syncSide(); setInterval(syncSide, 1500);
/* LP 전체화면(body.lpfull): 턴테이블이 화면을 덮는 동안 유리 배경은 안 보이니 그리지 않고, 열린 사이드바는 닫는다 */
new MutationObserver(() => { const f = body.classList.contains('lpfull'); if (f === !!E.paused) return; E.paused = f; if (f) { if (sbT) setSB(false); } else E.invalidate(); })
  .observe(body, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(syncSide).observe(cp, { attributes: true, attributeFilter: ['data-pl'] });

let sbp = 0, sbv = 0, sbT = 0, drag = null, lastTap = null;
// 두 번 눌러 열 때: 두 번째 탭의 click이 손가락 밑으로 미끄러져 들어온 사이드바 타일(주로 Weekly)에 떨어져 바로 이동하던 것 → 그 탭의 click·dblclick을 버림
function eatClick() {
  const kill = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
  addEventListener('click', kill, true); addEventListener('dblclick', kill, true);
  setTimeout(() => { removeEventListener('click', kill, true); removeEventListener('dblclick', kill, true); }, 600);
}
function setSB(open) { sbT = open ? 1 : 0; sb.inert = !open; sb.setAttribute('aria-hidden', String(!open)); body.classList.toggle('gsbo', open); if (open) syncSide(); }
document.addEventListener('pointerdown', (e) => {
  if (document.querySelector('dialog[open]') || body.classList.contains('jamming') || body.classList.contains('lpfull')) return;
  const w = sb.offsetWidth || 248, now = performance.now(), zone = e.clientX < 44 + sbp * w;
  if (sbT > .5 && !drag && !e.target.closest('.gsb') && !e.target.closest('.lab') && !e.target.closest('.gpond')) { setSB(false); lastTap = null; return; }
  if (zone && !e.target.closest('button, input, .crate, .deck3d')) {
    if (lastTap && now - lastTap.t < 450 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) { lastTap = null; setSB(sbT < .5); eatClick(); return; }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
  }
  if (e.target === edge || (e.target.closest('.gsb') && !e.target.closest('button'))) { drag = { x: e.clientX, p: sbp, t: now, lx: e.clientX, v: 0, w }; try { e.target.setPointerCapture(e.pointerId); } catch {} }
}, true);
addEventListener('pointermove', (e) => { if (!drag) return; const now = performance.now(), dt = Math.max(1, now - drag.t); drag.v = (e.clientX - drag.lx) / dt; drag.lx = e.clientX; drag.t = now;
  const p = drag.p + (e.clientX - drag.x) / drag.w; sbp = p > 1 ? 1 + (p - 1) * .2 : Math.max(0, p); sbv = 0; });
addEventListener('pointerup', () => { if (!drag) return; if (Math.abs(drag.lx - drag.x) > 6) setSB(drag.v > .35 ? true : drag.v < -.35 ? false : sbp > .45); drag = null; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && sbT) setSB(false); });
const items = [...sb.children].filter((x) => !x.classList.contains('sp') && !x.classList.contains('hr'));
const IS = items.map(() => ({ x: 0, v: 0, tg: 0, at: 0 }));
let sbClosedAt = 0;
const _set = setSB; setSB = function (open) { if (!open && sbT) sbClosedAt = performance.now(); _set(open); const now = performance.now(), n = IS.length; IS.forEach((it, i) => { it.tg = open ? 1 : 0; it.at = now + (calm ? 0 : open ? 60 + i * 35 : (n - 1 - i) * 15); }); };
// 열려 있을 때 메뉴 단추를 누르면 바깥 누르기(pointerdown)가 먼저 닫으니, 그 click으로 도로 열지 않게
menuBtn.addEventListener('click', () => { if (performance.now() - sbClosedAt < 400) return; setSB(true); });

/* ---------- koi pond (v1.34): in the wide room an open sidebar narrows the right panel until its rows break,
   so while the sidebar is open the panel is covered by a pond of two koi. Season by date (3-5 / 6-8 / 9-11 / 12-2),
   preview with localStorage tll.pond = spring|summer|autumn|winter. Tap the water: ripple, the fish come. '목록 열기' closes the sidebar. ---------- */
const pond = document.createElement('div'); pond.className = 'gpond'; pond.inert = true; pond.setAttribute('aria-hidden', 'true');
pond.innerHTML = '<canvas role="img" aria-label="Koi pond. Tap to make ripples and the fish swim over"></canvas><i class="gsheen"></i>'
  + '<button class="gpo" type="button"><span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>Open list</span><b id="gPoN"></b></button>';
body.append(pond);
let koi = null, koiLoad = false;
const pondSeason = () => { try { return localStorage.getItem('tll.pond') || undefined; } catch { return undefined; } };
function pondSync() {
  const bc = body.classList, on = sbT > .5 && wide() && !bc.contains('lpfull') && !bc.contains('jamming');
  pond.classList.toggle('on', on); pond.inert = !on; pond.setAttribute('aria-hidden', String(!on));
  if (on) { const pn = $('plTabN'), cn = $('clN'); $('gPoN').textContent = cp.dataset.pl != null ? (pn && pn.textContent !== '0' ? pn.textContent + ' tracks' : '') : ((cn && cn.textContent) || ''); }
  if (on && !koi && !koiLoad) {
    koiLoad = true; const sc = document.createElement('script'); sc.src = '/glass/koi.js';
    sc.onload = () => { if (window.KoiPond) koi = KoiPond.mount(pond.querySelector('canvas'), { season: pondSeason(), playing: bc.contains('playing'), active: false }); pondSync(); };
    sc.onerror = () => { koiLoad = false; }; document.head.append(sc);
  }
  if (koi) { koi.setActive(on); koi.setPlaying(bc.contains('playing')); }
}
pond.querySelector('.gpo').addEventListener('click', () => setSB(false));
const _set2 = setSB; setSB = function (open) { _set2(open); pondSync(); };
new MutationObserver(pondSync).observe(body, { attributes: true, attributeFilter: ['class'] });
addEventListener('resize', pondSync);

/* ---------- Now ↔ Crate: the panel turns on a vertical axis behind it ---------- */
let turnDir = 1, lastTab = cp.dataset.tab, sw = null;
let fromA = null; // drag angle the turn continues from (no jump)
const origin = () => { cp.style.transformOrigin = '50% 50% -' + Math.round(cp.offsetWidth * .5) + 'px'; };
new MutationObserver(() => {
  const t = cp.dataset.tab; if (t === lastTab) return; turnDir = t === 'crate' ? 1 : -1; lastTab = t; syncSide();
  const a0 = fromA; fromA = null; if (calm) return; origin();
  const rest = a0 == null ? turnDir * 24 : (a0 > 0 ? -1 : 1) * Math.max(14, TH - Math.abs(a0));
  cp.animate([{ transform: `perspective(1800px) rotateY(${rest.toFixed(2)}deg)`, opacity: opOf(rest) }, { transform: 'none', opacity: 1 }], { duration: 440, easing: 'cubic-bezier(.2,.9,.25,1)' });
}).observe(cp, { attributes: true, attributeFilter: ['data-tab'] });
const TH = 55; // like the mockup: the face turns up to 55deg with the finger and fades out past half way
const angOf = (dx) => Math.max(-1, Math.min(1, dx / cp.offsetWidth)) * TH;
const opOf = (a) => 1 - Math.max(0, Math.min(1, (Math.abs(a) / TH - .35) / .65));
cp.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || e.target.closest('.crate, .seal, .tracks input, input, select, .cl-grid .tools, .spx, .pls .hd')) return;
  sw = { x: e.clientX, y: e.clientY, lx: e.clientX, on: false, id: e.pointerId };
});
cp.addEventListener('pointermove', (e) => { if (!sw || e.pointerId !== sw.id) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.on) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) { sw.on = true; try { cp.setPointerCapture(sw.id); } catch {} } else if (Math.abs(dy) > 12) { sw = null; return; } else return; }
  sw.lx = e.clientX; origin(); const a = angOf(dx); cp.style.transform = `perspective(1800px) rotateY(${a.toFixed(2)}deg)`; cp.style.opacity = opOf(a).toFixed(3); E.invalidate(); });
const swEnd = (e) => { const s = sw; sw = null; if (!s || !s.on) return;
  const dx = s.lx - s.x, t = cp.dataset.tab, a = angOf(dx); // pointercancel carries no useful x: use the last move
  cp.style.transform = ''; cp.style.opacity = '';
  const go = dx < -50 && t === 'now' ? 'crate' : dx > 50 && t === 'crate' ? 'now' : '';
  if (go) { fromA = a; tabBtn(go) && tabBtn(go).click(); }
  else if (!calm) cp.animate([{ transform: `perspective(1800px) rotateY(${a.toFixed(2)}deg)`, opacity: opOf(a) }, { transform: 'none', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(.2,.9,.25,1.1)' });
  if (e.type === 'pointerup') { const kill = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; cp.addEventListener('click', kill, { capture: true, once: true }); setTimeout(() => cp.removeEventListener('click', kill, { capture: true }), 60); } };
cp.addEventListener('pointerup', swEnd); cp.addEventListener('pointercancel', swEnd);

/* ---------- frame: sidebar spring + staggered contents ---------- */
let last = performance.now();
function tick(now) {
  const raw = Math.min(.5, (now - last) / 1000); last = now;
  if (!drag) for (let r = raw; r > 1e-4; r -= .016) { const dt = Math.min(.016, r), k = calm ? 900 : 230, c = calm ? 60 : 22; sbv += ((sbT - sbp) * k - sbv * c) * dt; sbp += sbv * dt; }
  if (!drag && Math.abs(sbT - sbp) < .0005 && Math.abs(sbv) < .001) { sbp = sbT; sbv = 0; }
  root.style.setProperty('--sbp', sbp.toFixed(4));
  IS.forEach((it, i) => { const el = items[i];
    if (drag) { it.x = Math.max(0, Math.min(1, sbp * 1.2 - i * .04)); it.v = 0; }
    else for (let r = raw; r > 1e-4; r -= .016) { const dt = Math.min(.016, r), t = now >= it.at ? it.tg : 1 - it.tg, k = calm ? 900 : 300, c = calm ? 60 : 34; it.v += ((t - it.x) * k - it.v * c) * dt; it.x += it.v * dt; }
    const x = Math.max(0, Math.min(1, it.x)); el.style.transform = x > .999 ? '' : `translateX(${((x - 1) * 12).toFixed(2)}px)`; el.style.opacity = x > .999 ? '' : x.toFixed(3); });
  if (sbp > .001 || sbv) { E.invalidate(); if (window.Deck3D && Deck3D.ok && Deck3D.poke) Deck3D.poke(); }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
if (window.TLLGlassLab) TLLGlassLab(E, { longPress: $('gMk') });
})();
