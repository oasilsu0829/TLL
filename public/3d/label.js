/* 판 라벨(2026-12-01, 사용자 요청 '앨범 표지를 판 가운데 박는 게 짜치다 → 진짜 판 라벨처럼, 현실성을 끝까지'): 표지 그림은 넣지 않고 표지 색으로 종이 라벨을 인쇄한다
   - 양식 15개: 연대(50·60s split·stereo, 70s stripe·sun, 80s grad, 90s compact, 2000s~ indie) + 장르(classic·white·dub·ost·world·kold·ambient) + 바이닐판이 없는 앨범(test, TEST PRESSING) + 잡지 부록(mag, 잡지사 라벨 그림)
     같은 칸 안에서는 앨범 id로 고정(같은 앨범은 늘 같은 라벨)
   - 인쇄: 1970 전 활판(글자가 눌려 들어가고 잉크가 안 묻은 빈 점) · 2000 전 오프셋(색판 어긋남, 옅은 색·그라데이션은 망점) · 그 뒤 디지털(고르지 않은 진하기) · 덥은 실크스크린(크게 어긋나고 번짐)
   - 종이: 미색 + 섬유 결(범프), 은·금 잉크는 금속 맵, 열압착 기포·가장자리 들뜸, 라벨은 무광(판과 재질을 나눔)
   - 조판: 시대 글꼴, 둘레를 따라 휘는 글자, 넘치면 가로로 눌러 넣기(최소 55%), 구멍 둘레는 비움
   그리는 곳: maps = { c: 색(1024), m: 거칠기 G · 금속 B, b: 범프 } (m·b는 작아도 됨). 반지름 100 단위(= 실제 50mm)로 배치한다 */

export const S = 1024;
const C = S / 2, R = S / 2 - 1, U = R / 100;

// ---------- 글꼴(처음 그릴 때 한 번 불러옴) ----------
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;700&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Righteous&family=Michroma&family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500&family=Permanent+Marker&family=Black+Han+Sans&family=Bebas+Neue&family=Gaegu:wght@400;700&display=swap';
const F = {
  cond: '"Oswald", "Noto Sans KR", sans-serif',
  serif: '"Libre Caslon Text", "Noto Sans KR", serif',
  round: '"Righteous", "Noto Sans KR", sans-serif',
  wide: '"Michroma", "Noto Sans KR", sans-serif',
  mono: '"JetBrains Mono", "Noto Sans KR", monospace',
  grot: '"Space Grotesk", "Noto Sans KR", sans-serif',
  gara: '"Cormorant Garamond", "Noto Sans KR", serif',
  hand: '"Permanent Marker", "Gaegu", cursive',
  pen: '"Gaegu", "Permanent Marker", cursive',
  han: '"Black Han Sans", "Noto Sans KR", sans-serif',
  bebas: '"Bebas Neue", "Oswald", "Noto Sans KR", sans-serif',
  kr: '"Noto Sans KR", sans-serif',
};
let fontLink = null;
function linkFonts() {
  if (fontLink || typeof document === 'undefined') return fontLink;
  fontLink = document.querySelector('link[data-tll-label]');
  if (!fontLink) { fontLink = document.createElement('link'); fontLink.rel = 'stylesheet'; fontLink.href = FONT_CSS; fontLink.dataset.tllLabel = '1'; document.head.appendChild(fontLink); }
  return fontLink;
}
// 그린 글자 중 아직 글꼴이 안 온 것이 있으면 그 글꼴을 불러오는 약속(다 오면 다시 그리면 된다)
function pendingFonts(used) {
  if (typeof document === 'undefined' || !document.fonts) return null;
  const miss = used.filter(([f, t]) => { try { return !document.fonts.check(f, t); } catch { return false; } });
  if (!miss.length) return null;
  const link = linkFonts();
  const sheet = link && link.sheet ? Promise.resolve() : new Promise((r) => { link.addEventListener('load', r, { once: true }); link.addEventListener('error', r, { once: true }); setTimeout(r, 5000); });
  return sheet.then(() => Promise.all(miss.map(([f, t]) => document.fonts.load(f, t).catch(() => null)))).then(() => true);
}

// ---------- 작은 도구 ----------
export function hash(s) { let h = 2166136261; for (const ch of String(s || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let a = hash(seed) || 1; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mmss = (ms) => { const s = Math.round((ms || 0) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const hasKo = (s) => /[\u3131-\u318e\uac00-\ud7a3]/.test(s || ''); // 한글만(한자·가나는 아님)
const up = (s) => String(s || '').toUpperCase();
function rgbOf(hex) { const n = parseInt(String(hex || '#888888').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const hexOf = (r, g, b) => '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgbOf(a), y = rgbOf(b); return hexOf(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); };
export const lum = (h) => { const [r, g, b] = rgbOf(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sat = (h) => { const [r, g, b] = rgbOf(h); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
const toLum = (h, target) => { let c = h; for (let i = 0; i < 12; i++) { const L = lum(c); if (Math.abs(L - target) < 0.02) break; c = L > target ? mix(c, '#000000', 0.18) : mix(c, '#ffffff', 0.18); } return c; };
const ink = (bg) => (lum(bg) > 0.36 ? '#17140f' : '#f6f0e2');
const COUNTRY = { US: 'U.S.A.', GB: 'ENGLAND', UK: 'ENGLAND', JP: 'JAPAN', KR: 'KOREA', DE: 'GERMANY', FR: 'FRANCE', NL: 'HOLLAND', CA: 'CANADA', IT: 'ITALY', AU: 'AUSTRALIA', SE: 'SWEDEN', ES: 'SPAIN', BR: 'BRAZIL', JM: 'JAMAICA', XE: 'E.U.', XW: 'E.U.', BE: 'BELGIUM', NO: 'NORWAY', DK: 'DENMARK', MX: 'MEXICO', AR: 'ARGENTINA' };
export const catNo = (id) => 'TLL-' + String(1000 + (hash(id) % 9000));
const LEGAL_EN = 'ALL RIGHTS OF THE PRODUCER AND OF THE OWNER OF THE RECORDED WORK RESERVED · UNAUTHORISED COPYING, HIRING, PUBLIC PERFORMANCE AND BROADCASTING OF THIS RECORD PROHIBITED';
const LEGAL_KO = '이 음반의 무단 복제·대여·방송·공연을 금합니다 · 제작자와 저작권자의 모든 권리 보유';
// 작곡가 표기: 'Miles Davis' → 'M. Davis', 한글 이름은 그대로, 셋 넘으면 줄임
function wr(list) {
  if (!list || !list.length) return '';
  const short = (n) => (hasKo(n) || !/\s/.test(n) ? n : n.replace(/^(\S)\S*\s+/, '$1. '));
  const s = list.slice(0, 2).map(short).join(' – ');
  return list.length > 2 ? s + ' et al.' : s;
}

// 표지에서 대표색 셋(채도 가중, 서로 떨어진 색)
export function paletteOf(img) {
  try {
    const c = mk(32), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data, bins = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), s = mx ? (mx - mn) / mx : 0;
      const k = `${r >> 5},${gg >> 5},${b >> 5}`, e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0, s: 0 };
      e.n++; e.r += r; e.g += gg; e.b += b; e.s += s; bins.set(k, e);
    }
    const cols = [...bins.values()].map((e) => ({ r: e.r / e.n, g: e.g / e.n, b: e.b / e.n, n: e.n, s: e.s / e.n })).sort((a, b) => b.n * (0.35 + b.s) - a.n * (0.35 + a.s));
    const far = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 90;
    const pick = []; for (const x of cols) { if (pick.every((p) => far(p, x))) pick.push(x); if (pick.length === 3) break; }
    while (pick.length < 3) pick.push(pick[0] || { r: 200, g: 200, b: 200 });
    return pick.map((x) => hexOf(x.r, x.g, x.b));
  } catch { return null; } // 표지 서버가 CORS를 막으면 색을 못 뽑는다
}
// 표지 색을 못 뽑으면: 옛 레코드사 라벨에 흔한 색 중 하나(앨범 id로 고정)
const FALLBACK = [['#1f3a6d', '#c9a03a', '#efe6cf'], ['#8f1d1d', '#e9c46a', '#f3ead6'], ['#14532d', '#d9d4c4', '#f0ebe0'], ['#3b2f6b', '#e2725b', '#efe8dc'], ['#0e4d64', '#f2b134', '#eee7d8'], ['#222222', '#c8c8c8', '#ece6da']];

// 라벨 색: A = 진한 주색(바탕·잉크), B = 보조, Cp = 옅은 색(종이 물들임)
function themeOf(pal, id) {
  const p = pal && pal.length === 3 ? pal : FALLBACK[hash(id) % FALLBACK.length];
  const sc = (c) => (sat(c) + 0.08) * (1 - Math.min(0.9, Math.abs(lum(c) - 0.1) * 1.6)); // 진하고 채도 높은 색이 주색
  const bySat = [...p].sort((a, b) => sc(b) - sc(a));
  let A = bySat[0], B = bySat[1] === A ? p[1] : bySat[1];
  if (sat(A) < 0.15) A = toLum(A, 0.06); // 흑백 표지면 거의 검정
  const Cp = mix([...p].sort((a, b) => lum(b) - lum(a))[0], '#f1e9d6', 0.6);
  return { A, B, Cp, Ad: toLum(A, 0.05), Am: toLum(A, 0.16), Bl: toLum(B, 0.45) };
}

// ---------- 양식 고르기(규칙: 장르가 맞으면 장르, 아니면 발매 연도. 같은 칸은 앨범 id로) ----------
export function styleFor(I) {
  if (I.force && STYLES[I.force]) return I.force; // 화면 확인용(localStorage tll.lbl)
  if (I.m) return 'mag';
  if (I.test) return 'tll'; // 바이닐판이 없는 앨범 = T/L/L Records 하우스 라벨(얼음 + 바하마 블루 청사진). 프리셋 패턴·TEST PRESSING은 force로만
  const g = ' ' + [...(I.gen || []), I.st || '', I.name || ''].join(' ').toLowerCase() + ' ';
  const y = +I.year || 0, h = hash(I.id || I.name);
  const kr = hasKo((I.artist || '') + (I.name || '')) || /k-pop|korean|trot|가요|kayo/.test(g);
  if (/classical|baroque|opera|orchestra|symphon|concerto|chamber music|string quartet|romantic era/.test(g)) return 'classic';
  if (/soundtrack|film score|\bscore\b|original motion|\bost\b|o\.s\.t/.test(g)) return 'ost';
  if (/reggae|\bdub\b|dancehall|\bska\b|rocksteady|lovers rock/.test(g)) return 'dub';
  if (/ambient|drone|new age|minimalism|field recording|modern classical|space music/.test(g)) return 'ambient';
  if (/house|techno|electro\b|electronica|\bedm\b|trance|drum and bass|jungle|dubstep|uk garage|\bclub\b|\bidm\b|breakbeat|acid/.test(g)) return 'white';
  if (kr && y && y < 1995) return 'kold';
  if (/gugak|korean traditional|pansori|\bworld\b|afrobeat|afro-|latin|bossa|samba|flamenco|fado|celtic|qawwali|gamelan|highlife|tango/.test(g)) return 'world';
  if (!y) return 'indie';
  if (y < 1970) return /jazz|bop|blues/.test(g) ? 'split' : (h % 2 ? 'stereo' : 'split');
  if (y < 1980) return /disco|funk|boogie/.test(g) ? 'sun' : /soul|rock/.test(g) ? 'stripe' : (h % 2 ? 'sun' : 'stripe');
  if (y < 1990) return 'grad';
  if (y < 2000) return 'compact';
  return 'indie';
}
const eraFor = (st, y) => (st === 'dub' ? 'silk' : st === 'white' || st === 'test' ? 'digital' : !y ? 'digital' : y < 1970 ? 'letterpress' : y < 2000 ? 'offset' : 'digital');
// 종이 색: 오래된 판일수록 누렇게
const paperFor = (y) => (!y ? '#f3f0e8' : y < 1970 ? '#ece2c8' : y < 1990 ? '#efe7d4' : '#f2efe7');

// ---------- 공용 캔버스 ----------
function mk(w, h = w) { if (typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const LAY = [];
const lay = (i) => LAY[i] || (LAY[i] = mk(S));
let FIB = null;
// 섬유 결: 미세 얼룩 + 짧은 섬유 줄(곱하기로 얹는다)
function fiber() {
  if (FIB) return FIB;
  const c = mk(512), g = c.getContext('2d'), r = rng('fiber');
  const id = g.createImageData(512, 512);
  for (let i = 0; i < id.data.length; i += 4) { const v = 236 + r() * 19; id.data[i] = v; id.data[i + 1] = v - 1; id.data[i + 2] = v - 4; id.data[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  for (let i = 0; i < 1400; i++) {
    const x = r() * 512, y = r() * 512, a = r() * Math.PI, l = 4 + r() * 22;
    g.strokeStyle = `rgba(${110 + r() * 40},${95 + r() * 30},${70 + r() * 20},${0.05 + r() * 0.12})`; g.lineWidth = 0.5 + r() * 0.9;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 4, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 4, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return (FIB = c);
}

let BLOT = null;
// 낮은 주파수 얼룩(회색 주변, 디지털 인쇄의 고르지 않은 진하기)
function blotch() {
  if (BLOT) return BLOT;
  const c = mk(256), g = c.getContext('2d'), r = rng('blot');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) { const x = r() * 256, y = r() * 256, s = 10 + r() * 40, v = r() < 0.5 ? 0 : 255; const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, `rgba(${v},${v},${v},${0.08 + r() * 0.12})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2); }
  return (BLOT = c);
}

// ---------- 인쇄기 ----------
// 작은 그림판(거칠기·범프 맵 크기)에서 마스크에 색 입히기: 1024 전체 합성보다 4~16배 가볍다
const SC = {};
function smallStamp(src, n, style) {
  const c = SC[n] || (SC[n] = mk(n)), x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'copy'; x.drawImage(src, 0, 0, n, n);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = style; x.fillRect(0, 0, n, n); x.globalCompositeOperation = 'source-over';
  return c;
}
// defer = true면 색판·종이·압착을 바로 찍지 않고 차례(q)에 쌓는다 → 부르는 쪽이 한 프레임에 하나씩 찍음(아이패드에서 한 번에 1초 가까이 멈춰 효과음이 늦던 것)
function painter(maps, era, rnd, defer) {
  const q = [];
  const g = maps.c.getContext('2d'), gm = maps.m.getContext('2d'), gb = maps.b.getContext('2d');
  const km = maps.m.width / S, kb = maps.b.width / S;
  const L = lay(0), gl = L.getContext('2d'), L2 = lay(1), g2 = L2.getContext('2d');
  const used = [];
  const regs = {};
  const OFF = { letterpress: 0.9, offset: 1.4, digital: 0, silk: 3.2 };
  const regOf = (k) => { const d = OFF[era] || 0; if (!d) return [0, 0]; if (!regs[k]) { const a = rnd() * Math.PI * 2, m = d * (0.4 + rnd() * 0.9); regs[k] = [Math.cos(a) * m, Math.sin(a) * m]; } return regs[k]; };
  function colorize(style, alpha = 1) {
    g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalAlpha = 1; g2.globalCompositeOperation = 'copy'; g2.drawImage(L, 0, 0);
    g2.globalCompositeOperation = 'source-in'; g2.globalAlpha = alpha; g2.fillStyle = style; g2.fillRect(0, 0, S, S);
    g2.globalCompositeOperation = 'source-over'; g2.globalAlpha = 1; return L2;
  }
  // 망점: cov(x, y) 0~1(단위 좌표) → 점 크기. 각도·간격은 색판마다
  function dots(cov, cell, ang) {
    gl.save(); gl.setTransform(1, 0, 0, 1, 0, 0); gl.globalCompositeOperation = 'destination-in';
    const h = lay(2), hg = h.getContext('2d'); hg.setTransform(1, 0, 0, 1, 0, 0); hg.clearRect(0, 0, S, S); hg.fillStyle = '#000';
    const ca = Math.cos(ang * Math.PI / 180), sa = Math.sin(ang * Math.PI / 180), n = Math.ceil(S * 0.75 / cell);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = C + (i * ca - j * sa) * cell, y = C + (i * sa + j * ca) * cell;
      if ((x - C) ** 2 + (y - C) ** 2 > (R + cell) ** 2) continue;
      const v = clamp(cov((x - C) / U, (y - C) / U), 0, 1); if (v < 0.02) continue;
      hg.beginPath(); hg.arc(x, y, cell * 0.62 * Math.sqrt(v), 0, 7); hg.fill();
    }
    gl.drawImage(h, 0, 0); gl.restore();
  }
  // 잉크가 안 묻은 빈 점(활판·실크·고무 도장)
  function voids(k) {
    gl.save(); gl.setTransform(1, 0, 0, 1, 0, 0); gl.globalCompositeOperation = 'destination-out';
    const n = Math.round(9000 * k);
    for (let i = 0; i < n; i++) { const x = rnd() * S, y = rnd() * S; gl.globalAlpha = (k > 0.3 ? 0.4 : 0.15) + rnd() * (k > 0.3 ? 0.6 : 0.45); gl.beginPath(); gl.arc(x, y, 0.3 + rnd() * (k > 0.3 ? 2.2 : 0.8), 0, 7); gl.fill(); }
    gl.restore();
  }
  // 한 색판 찍기: fn(gl)이 단위 좌표로 모양을 그리면(색은 신경 쓰지 않음) 그 모양에 잉크를 입힌다
  function inkOn(fn, o = {}) {
    gl.setTransform(1, 0, 0, 1, 0, 0); gl.globalCompositeOperation = 'source-over'; gl.globalAlpha = 1; gl.filter = 'none'; gl.clearRect(0, 0, S, S);
    gl.setTransform(U, 0, 0, U, C, C); gl.fillStyle = gl.strokeStyle = '#000'; gl.lineJoin = 'round'; gl.lineCap = 'round';
    fn(gl);
    gl.setTransform(1, 0, 0, 1, 0, 0);
    const ef = o.era || era;
    if (o.ht) dots(o.ht, o.cell || 6.5, o.ang == null ? 45 : o.ang);
    if (ef === 'letterpress') voids(0.035);
    if (ef === 'silk') voids(0.09);
    if (o.stamp) voids(0.6);
    if (ef === 'silk' || o.bleed) { g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalCompositeOperation = 'copy'; g2.filter = 'blur(0.7px)'; g2.drawImage(L, 0, 0); g2.filter = 'none'; gl.globalCompositeOperation = 'copy'; gl.drawImage(L2, 0, 0); gl.globalCompositeOperation = 'source-over'; }
    const [dx, dy] = o.noReg ? [0, 0] : regOf(o.reg || (typeof o.c === 'string' ? o.c : 'g'));
    const style = typeof o.c === 'function' ? o.c(g2) : o.c;
    // 색: 디지털은 진하기가 살짝 고르지 않고, 활판은 잉크가 가장자리에 몰림(테두리를 한 번 더 진하게)
    g.save(); g.globalAlpha = o.a == null ? 1 : o.a; if (o.mult) g.globalCompositeOperation = 'multiply';
    g.drawImage(colorize(style), dx, dy);
    if (ef === 'letterpress' && !o.ht) { g.globalAlpha = 0.35 * (o.a == null ? 1 : o.a); g.drawImage(colorize(typeof style === 'string' ? mix(style, '#000000', 0.35) : style), dx + 0.5, dy + 0.5); }
    g.restore();
    if (ef === 'digital' && !o.ht && !o.hand) { // 넓은 단색에 옅은 얼룩(토너가 고르지 않게)
      g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalCompositeOperation = 'copy'; g2.drawImage(L, 0, 0); g2.globalCompositeOperation = 'source-in'; g2.drawImage(blotch(), 0, 0, S, S); g2.globalCompositeOperation = 'source-over';
      g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.5; g.drawImage(L2, dx, dy); g.restore();
    }
    // 거칠기(G)·금속(B): 보통 잉크는 종이보다 조금 매끈, 은·금 잉크는 매끈한 금속, 니스는 반짝
    const G = o.metal ? 70 : o.gloss ? 140 : o.hand ? 215 : 200, B = o.metal ? 255 : 0;
    gm.save(); gm.setTransform(1, 0, 0, 1, 0, 0); gm.drawImage(smallStamp(L, maps.m.width, `rgb(${G},${G},${B})`), dx * km, dy * km); gm.restore();
    // 범프: 활판·금박은 눌려 들어가고(어둡게), 오프셋·디지털은 잉크 두께만큼 아주 살짝
    const deb = o.metal || ef === 'letterpress' || o.stamp;
    gb.save(); gb.setTransform(1, 0, 0, 1, 0, 0); gb.globalAlpha = deb ? 0.55 : 0.1; gb.drawImage(smallStamp(L, maps.b.width, deb ? '#000' : '#fff'), dx * kb, dy * kb); gb.restore();
  }
  function paperBase(col) {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.beginPath(); g.arc(C, C, R, 0, 7); g.clip();
    g.fillStyle = col; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55; g.translate(C, C); g.rotate(rnd() * 6.28); g.drawImage(fiber(), -S * 0.75, -S * 0.75, S * 1.5, S * 1.5);
    g.restore();
    gm.save(); gm.setTransform(1, 0, 0, 1, 0, 0); gm.fillStyle = 'rgb(225,225,0)'; gm.fillRect(0, 0, maps.m.width, maps.m.height); gm.restore();
    gb.save(); gb.setTransform(1, 0, 0, 1, 0, 0); gb.fillStyle = '#808080'; gb.fillRect(0, 0, maps.b.width, maps.b.height);
    gb.globalAlpha = 0.5; gb.translate(maps.b.width / 2, maps.b.height / 2); gb.rotate(rnd() * 6.28); gb.drawImage(fiber(), -maps.b.width * 0.75, -maps.b.width * 0.75, maps.b.width * 1.5, maps.b.width * 1.5); gb.restore();
  }
  // 글자 ------------------------------------------------------------
  const fnt = (size, fam, wt = 700, it = false) => `${it ? 'italic ' : ''}${wt} ${size}px ${fam}`;
  function measure(x, s, tr) { if (!tr) return x.measureText(s).width; let w = 0; for (const ch of s) w += x.measureText(ch).width; return w + tr * Math.max(0, [...s].length - 1); }
  function drawRun(x, s, cx, cy, tr, stroke) {
    if (!tr) { if (stroke) x.strokeText(s, cx, cy); x.fillText(s, cx, cy); return; }
    const w = measure(x, s, tr); let px = cx - w / 2; const al = x.textAlign; x.textAlign = 'left';
    for (const ch of s) { if (stroke) x.strokeText(ch, px, cy); x.fillText(ch, px, cy); px += x.measureText(ch).width + tr; }
    x.textAlign = al;
  }
  // 한 줄: 넘치면 가로로 눌러 넣고(최소 min), 그래도 넘치면 글자를 줄인다
  function text(x, s, cx, cy, maxW, size, fam, o = {}) {
    s = String(s || ''); if (!s) return 0;
    const wt = o.wt == null ? 700 : o.wt, tr = o.tr || 0, min = o.min || 0.55;
    let sz = size; x.font = fnt(sz, fam, wt, o.it); let w = measure(x, s, tr * sz);
    if (w * min > maxW) { sz = Math.max(size * 0.45, sz * maxW / (w * min)); x.font = fnt(sz, fam, wt, o.it); w = measure(x, s, tr * sz); }
    const sc = w > maxW ? maxW / w : 1;
    used.push([fnt(20, fam.split(',')[0], wt, o.it), s]);
    x.save(); x.translate(cx, cy); if (o.rot) x.rotate(o.rot); x.scale(sc, 1); x.textAlign = o.align || 'center'; x.textBaseline = 'middle';
    if (o.stroke) { x.lineWidth = o.stroke; }
    drawRun(x, s, 0, 0, tr * sz, !!o.stroke); x.restore();
    return sz;
  }
  // 두 줄까지: 가운데에 가까운 띄어쓰기에서 나눔
  function text2(x, s, cx, cy, maxW, size, fam, o = {}) {
    s = String(s || ''); x.font = fnt(size, fam, o.wt == null ? 700 : o.wt, o.it);
    if (measure(x, s, (o.tr || 0) * size) <= maxW * 1.05 || !/\s/.test(s)) { text(x, s, cx, cy, maxW, size, fam, o); return 1; }
    const sp = [...s.matchAll(/\s/g)].map((m) => m.index); const mid = s.length / 2;
    const at = sp.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
    const lh = size * (o.lh || 1.08);
    text(x, s.slice(0, at), cx, cy - lh / 2, maxW, size, fam, o); text(x, s.slice(at + 1), cx, cy + lh / 2, maxW, size, fam, o);
    return 2;
  }
  // 둘레를 따라 휘는 글자. bottom = 아래쪽(읽는 방향 그대로 바로 선 글자)
  function arc(x, s, r, mid, size, fam, o = {}) {
    s = String(s || ''); if (!s) return;
    x.font = fnt(size, fam, o.wt == null ? 700 : o.wt, o.it); x.textAlign = 'center'; x.textBaseline = 'middle';
    used.push([fnt(20, fam.split(',')[0], o.wt == null ? 700 : o.wt, o.it), s]);
    const ch = [...s], ws = ch.map((c) => x.measureText(c).width), tr = (o.tr || 0) * size;
    let total = ws.reduce((a, b) => a + b, 0) + tr * (ch.length - 1);
    const maxA = o.span || Math.PI * 0.95; let k = 1;
    if (total / r > maxA) k = maxA * r / total; // 너무 길면 자간·글자 폭을 눌러 맞춤
    let acc = 0;
    for (let i = 0; i < ch.length; i++) {
      const w = ws[i] * k, a = o.bottom ? mid + (total * k) / (2 * r) - (acc + w / 2) / r : mid - (total * k) / (2 * r) + (acc + w / 2) / r;
      x.save(); x.rotate(o.bottom ? a - Math.PI / 2 : a + Math.PI / 2); x.scale(k, 1);
      x.fillText(ch[i], 0, o.bottom ? r : -r); x.restore();
      acc += w + tr * k;
    }
  }
  // 세로쓰기(한글·한자는 글자를 세우고, 라틴은 눕혀서)
  function vert(x, s, cx, y0, y1, size, fam, o = {}) {
    s = String(s || ''); if (!s) return;
    used.push([fnt(20, fam.split(',')[0], o.wt == null ? 700 : o.wt), s]);
    if (/[ㄱ-힣一-鿿぀-ヿ]/.test(s)) {
      const ch = [...s.replace(/\s+/g, '')]; const step = Math.min(size * 1.08, (y1 - y0) / ch.length); const sz = step / 1.08;
      x.font = fnt(sz, fam, o.wt == null ? 700 : o.wt); x.textAlign = 'center'; x.textBaseline = 'middle';
      ch.forEach((c, i) => x.fillText(c, cx, y0 + step * (i + 0.5)));
    } else { x.save(); x.translate(cx, (y0 + y1) / 2); x.rotate(Math.PI / 2); text(x, s, 0, 0, y1 - y0, size, fam, o); x.restore(); }
  }
  const chord = (y, pad = 7, h = 4) => 2 * Math.sqrt(Math.max(0, (100 - pad) ** 2 - (Math.abs(y) + h / 2) ** 2));
  const circ = (x, r, cx = 0, cy = 0) => { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); };
  const ring = (x, r0, r1) => { x.beginPath(); x.arc(0, 0, r1, 0, Math.PI * 2); x.arc(0, 0, r0, 0, Math.PI * 2, true); x.fill(); };
  const lin = (x0, y0, x1, y1, stops) => (gg) => { const gr = gg.createLinearGradient(C + x0 * U, C + y0 * U, C + x1 * U, C + y1 * U); stops.forEach(([t, c]) => gr.addColorStop(t, c)); return gr; };
  const later = (f) => (...a) => (defer ? q.push(() => f(...a)) : f(...a));
  return { g, gm, gb, ink: later(inkOn), paperBase: later(paperBase), later, q, text, text2, arc, vert, chord, circ, ring, lin, used, rnd, km, kb };
}

// ---------- 공통 글 ----------
function common(I) {
  const ko = hasKo(I.name) || hasKo(I.artist);
  const lab = I.lab ? up(I.lab) : 'T/L/L RECORDS';
  const y = I.year || '';
  return {
    ko, lab,
    cat: I.cat || catNo(I.id || I.name),
    side: 'SIDE ' + (I.sideName || 'A'),
    rpm: I.big ? '45 RPM' : '33⅓ RPM',
    pl: ['℗', y, lab].filter(Boolean).join(' '),
    made: I.ctry && COUNTRY[I.ctry] ? 'MADE IN ' + COUNTRY[I.ctry] : '',
    legal: ko ? LEGAL_KO : LEGAL_EN,
    rim: ['T/L/L RECORDS', y ? '℗ ' + y : ''].filter(Boolean).join(' · '),
  };
}
// 곡 목록 줄(최대 n곡, 넘치면 '…외 n곡'): '1. 제목 (작곡가) 3:24'
function trackLines(P, x, I, y0, step, size, fam, o = {}) {
  const T = I.tracks || [], max = o.max || 6;
  const show = T.length > max ? T.slice(0, max - 1) : T;
  show.forEach((t, k) => {
    const y = y0 + k * step, w = P.chord(y, 9, size);
    const s = `${o.roman ? ROMAN[k] || k + 1 : k + 1}. ${t.t}` + (t.wr && t.wr.length ? `  (${wr(t.wr)})` : '') + (t.pub && t.pub.length ? `  [${t.pub.join(' – ')}]` : '') + (t.ms ? `  ${mmss(t.ms)}` : '');
    P.text(x, s, o.x || 0, y, Math.min(w, o.maxW || 999), size, fam, { wt: o.wt == null ? 400 : o.wt, it: o.it, min: 0.5, align: o.align });
  });
  if (T.length > max) P.text(x, `…외 ${T.length - show.length}곡`, o.x || 0, y0 + show.length * step, P.chord(y0 + show.length * step, 9, size), size * 0.95, F.kr, { wt: 500 });
  return y0 + Math.min(T.length, max) * step;
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

// ---------- 양식들 (단위: 반지름 100, 위가 -y) ----------
// Z: 구멍 둘레 비움(h) · 위·아래 띠 · 곡 줄 수 · 글자 배율(7인치 싱글은 가운데 큰 구멍이라 띠가 좁다)
function zone(I) {
  const h = I.big ? 50 : 17;
  return { h, big: !!I.big, top: (f) => -95 + f * (95 - h), bot: (f) => h + f * (95 - h), k: I.big ? 0.62 : 1, lines: I.big ? 2 : 6, sx: I.big ? 75 : 38 };
}

const STYLES = {
  // 1. 반반(50–60s 재즈): 위 진한 색 · 아래 종이, 위에 레이블명(콘덴스 고딕), 아래 제목·곡 목록(세리프)
  split(P, I, T, Q, Z) {
    const top = T.Ad, txt = '#f3ead6', dark = mix(T.Ad, '#000', 0.4);
    P.ink((x) => { x.beginPath(); x.rect(-100, -100, 200, 100); x.fill(); }, { c: top });
    P.ink((x) => x.fillRect(-100, -0.6, 200, 1.2), { c: dark, reg: 'k' });
    P.ink((x) => {
      P.text(x, Q.lab, 0, Z.top(0.22), P.chord(Z.top(0.22), 12, 14) * 0.92, 15 * Z.k, F.cond, { wt: 700, tr: 0.04 });
      P.text(x, I.year && +I.year < 1958 ? 'LONG PLAYING · MICROGROOVE' : 'HIGH FIDELITY · STEREO', 0, Z.top(0.52), P.chord(Z.top(0.52)) * 0.7, 3.6 * Z.k, F.cond, { wt: 500, tr: 0.22 });
      P.text(x, 'SIDE ' + ((I.side || 0) + 1), -Z.sx, -7, 24, 4.6 * Z.k, F.cond, { wt: 500, tr: 0.1 });
      P.text(x, Q.cat, Z.sx, -7, 26, 4.6 * Z.k, F.cond, { wt: 500, tr: 0.05 });
    }, { c: txt });
    P.ink((x) => {
      let y = Z.bot(0.1);
      y += 4 * Z.k * (P.text2(x, up(I.name), 0, y + 3, P.chord(y + 3, 12, 8) * 0.9, 7.2 * Z.k, F.serif, { wt: 700 }) - 1);
      P.text(x, I.artist, 0, y + 10 * Z.k, P.chord(y + 10, 12) * 0.85, 5 * Z.k, F.serif, { wt: 400, it: true });
      const yy = trackLines(P, x, I, y + 17 * Z.k, 5.6 * Z.k, 3.3 * Z.k, F.serif, { max: Z.lines });
      P.text(x, [Q.rpm, Q.pl].join(' · '), 0, Math.min(86, yy + 4), P.chord(86) * 0.8, 2.7 * Z.k, F.cond, { wt: 400, tr: 0.08 });
      P.arc(x, Q.legal, 94.5, Math.PI / 2, 2.05, F.cond, { wt: 400, bottom: true, span: Math.PI * 0.62 });
      if (Q.made) P.arc(x, Q.made, 94.5, -Math.PI / 2, 2.3, F.cond, { wt: 500, tr: 0.2, span: Math.PI * 0.3 });
    }, { c: dark });
    if (Q.made) P.ink((x) => P.arc(x, Q.made, 94.5, -Math.PI / 2, 2.3, F.cond, { wt: 500, tr: 0.2, span: Math.PI * 0.3 }), { c: txt });
  },
  // 2. 스테레오 띠(60s 팝): 단색 바탕 + 위쪽 은색 띠에 STEREO
  stereo(P, I, T, Q, Z) {
    const bg = T.Am, fg = ink(bg) === '#17140f' ? '#1a1712' : '#f4efe4';
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg });
    const y0 = Z.big ? -76 : -60, y1 = Z.big ? -60 : -42;
    P.ink((x) => x.fillRect(-100, y0, 200, y1 - y0), { c: P.lin(-80, y0, 80, y1, [[0, '#d9dbe0'], [0.45, '#8f939b'], [0.55, '#f1f2f4'], [1, '#9a9ea6']]), metal: true, reg: 'silver' });
    P.ink((x) => P.text(x, 'S T E R E O', 0, (y0 + y1) / 2, P.chord((y0 + y1) / 2) * 0.62, (y1 - y0) * 0.62, F.cond, { wt: 700 }), { c: bg, reg: 'bg2' });
    P.ink((x) => {
      P.text(x, Q.lab, 0, Z.big ? -86 : -76, P.chord(-76, 14) * 0.9, 6.2 * Z.k, F.cond, { wt: 700, tr: 0.12 });
      P.text(x, Q.cat, -Z.sx, 0, 26, 4 * Z.k, F.mono, { wt: 700 });
      P.text(x, Q.side, Z.sx, 0, 26, 4 * Z.k, F.mono, { wt: 700 });
      const y = Z.bot(0.16);
      P.text2(x, I.name, 0, y, P.chord(y, 12, 8) * 0.9, 7 * Z.k, F.grot, { wt: 700 });
      P.text(x, up(I.artist), 0, y + 11 * Z.k, P.chord(y + 11) * 0.8, 4.4 * Z.k, F.grot, { wt: 500, tr: 0.12 });
      P.text(x, Q.rpm, 0, Z.bot(0.62), 40, 3 * Z.k, F.mono, { wt: 700 });
      P.text(x, Q.pl, 0, Z.bot(0.75), P.chord(Z.bot(0.75)) * 0.8, 2.7 * Z.k, F.grot, { wt: 500 });
    }, { c: fg });
    P.ink((x) => P.arc(x, Q.legal, 95, Math.PI / 2, 2, F.cond, { wt: 400, bottom: true, span: Math.PI * 0.66 }), { c: '#c9ccd2', metal: true, reg: 'silver' });
  },
  // 3. 바깥 테 줄무늬(70s 록·소울): 옅은 바탕 + 테에 두세 겹 줄, 둥근 레트로 글꼴
  stripe(P, I, T, Q, Z) {
    const bg = T.Cp, A = T.Am, B = T.Bl;
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg, reg: 'bg' });
    P.ink((x) => { P.ring(x, 95.5, 100); P.ring(x, 87.6, 88.8); }, { c: A });
    P.ink((x) => P.ring(x, 90.2, 94.2), { c: B });
    P.ink((x) => {
      P.text2(x, Q.lab.replace(/ RECORDS$/, ''), 0, Z.top(0.32), P.chord(Z.top(0.32), 16, 14) * 0.9, 12 * Z.k, F.round, { wt: 400 });
      P.text(x, I.title2 || up(I.name), 0, Z.bot(0.08), P.chord(Z.bot(0.08), 16, 8) * 0.92, 6.4 * Z.k, F.round, { wt: 400 });
    }, { c: A });
    P.ink((x) => {
      P.text(x, ['STEREO', Q.rpm].join('  ·  '), 0, Z.top(0.7), 60, 3.2 * Z.k, F.grot, { wt: 700, tr: 0.12 });
      P.text(x, Q.cat, -Z.sx, 0, 26, 3.8 * Z.k, F.grot, { wt: 700 });
      P.text(x, Q.side, Z.sx, 0, 26, 3.8 * Z.k, F.grot, { wt: 700 });
      P.text(x, I.artist, 0, Z.bot(0.08) + 8 * Z.k, P.chord(Z.bot(0.1) + 8) * 0.85, 4.6 * Z.k, F.grot, { wt: 700 });
      const yy = trackLines(P, x, I, Z.bot(0.08) + 15 * Z.k, 5 * Z.k, 3.1 * Z.k, F.grot, { max: Z.lines, wt: 500 });
      P.text(x, Q.pl + (Q.made ? ' · ' + Q.made : ''), 0, Math.min(84, yy + 3), P.chord(84, 12) * 0.86, 2.5 * Z.k, F.grot, { wt: 500 });
    }, { c: mix(A, '#000', 0.55), reg: 'k' });
  },
  // 4. 햇살 방사(70s 디스코·펑크): 구멍에서 퍼지는 부채꼴, 흰 글자 + 검은 외곽선, 제목은 아래 호
  sun(P, I, T, Q, Z) {
    const A = T.Am, B = T.Bl;
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: A });
    P.ink((x) => { for (let i = 0; i < 24; i += 2) { const a0 = (i / 24) * Math.PI * 2 - Math.PI / 2, a1 = a0 + Math.PI * 2 / 24; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 100, a0, a1); x.closePath(); x.fill(); } }, { c: B });
    const outline = (fn) => { P.ink((x) => { x.lineWidth = 1.1; fn(x, true); }, { c: '#111111', reg: 'k' }); P.ink((x) => fn(x, false), { c: '#fbf7ee', reg: 'w' }); };
    outline((x, st) => {
      const o = (extra) => ({ wt: 700, ...extra, stroke: st ? 1.1 : 0 });
      P.arc(x, up(I.artist), Z.big ? 72 : 74, -Math.PI / 2, 9.5 * Z.k, F.cond, o({ tr: 0.06, span: Math.PI * 0.85 }));
      P.arc(x, up(I.name), Z.big ? 72 : 70, Math.PI / 2, 7.6 * Z.k, F.cond, o({ bottom: true, span: Math.PI * 0.8 }));
      P.text(x, Q.side, -Z.sx, 0, 24, 4.4 * Z.k, F.cond, o({ tr: 0.08 }));
      P.text(x, Q.cat, Z.sx, 0, 24, 4.4 * Z.k, F.cond, o());
      if (!Z.big) { P.text(x, Q.rpm, 0, -28, 40, 3.6, F.cond, o({ tr: 0.12 })); P.text(x, Q.pl, 0, 30, 70, 2.8, F.cond, o({ wt: 500 })); }
    });
    P.ink((x) => P.arc(x, Q.legal, 96, Math.PI / 2, 1.7, F.cond, { wt: 500, bottom: true, span: Math.PI * 0.6 }), { c: '#fbf7ee', reg: 'w' });
  },
  // 5. 그라데이션(80s 신스팝·시티팝): A → B 망점 그라데이션 + 지평선 격자, 가는 고딕 넓은 자간
  grad(P, I, T, Q, Z) {
    const A = T.Am, B = toLum(T.B, 0.2), fg = '#f6f2ea';
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: A });
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: B, ht: (u, v) => 0.85 * clamp((u + v + 120) / 240, 0, 1) ** 1.3, cell: 6, ang: 75 });
    P.ink((x) => {
      x.lineWidth = 0.35;
      for (let k = 0; k < 9; k++) { const y = 22 + k * k * 1.05; x.beginPath(); x.moveTo(-100, y); x.lineTo(100, y); x.stroke(); }
      for (let k = -8; k <= 8; k++) { x.beginPath(); x.moveTo(k * 3, 22); x.lineTo(k * 26, 100); x.stroke(); }
      x.lineWidth = 0.5; P.circ(x, 30, 0, 22); x.stroke();
    }, { c: mix(fg, B, 0.3), reg: 'w', a: 0.55 });
    P.ink((x) => {
      P.text(x, up(I.name), 0, Z.top(0.42), P.chord(Z.top(0.42), 14) * 0.86, 5.6 * Z.k, F.wide, { wt: 400, tr: 0.16 });
      P.text(x, up(I.artist), 0, Z.top(0.42) + 9 * Z.k, P.chord(Z.top(0.42) + 9) * 0.8, 3.4 * Z.k, F.wide, { wt: 400, tr: 0.3 });
      P.text(x, Q.side, -Z.sx, 0, 24, 3.1 * Z.k, F.wide, { wt: 400, tr: 0.1 });
      P.text(x, Q.cat, Z.sx, 0, 24, 3.1 * Z.k, F.wide, { wt: 400 });
      P.text(x, ['STEREO', Q.rpm].join('   '), 0, Z.bot(0.55), 60, 2.6 * Z.k, F.wide, { wt: 400, tr: 0.2 });
      P.text(x, Q.pl, 0, Z.bot(0.7), P.chord(Z.bot(0.7)) * 0.8, 2.3 * Z.k, F.wide, { wt: 400 });
      P.arc(x, Q.legal, 95.5, Math.PI / 2, 1.6, F.grot, { wt: 500, bottom: true, span: Math.PI * 0.62 });
      if (Q.made) P.arc(x, Q.made, 95.5, -Math.PI / 2, 2, F.wide, { wt: 400, tr: 0.2, span: Math.PI * 0.3 });
    }, { c: fg, reg: 'w' });
  },
  // 6. 컴팩트 미니멀(90s): 검정 또는 흰 바탕, 한쪽으로 치우친 큰 숫자, 나머지는 작은 모노 글자를 한 귀퉁이에
  compact(P, I, T, Q, Z, rnd) {
    const dark = hash(I.id) % 2 === 0, bg = dark ? '#121213' : '#f1f0ec', fg = dark ? '#ecebe6' : '#151515';
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg, reg: 'bg' });
    const num = (Q.cat.match(/\d+/g) || ['0']).join('').slice(-2);
    P.ink((x) => P.text(x, num, Z.big ? -64 : -50, Z.big ? -30 : 2, 70, (Z.big ? 30 : 62), F.grot, { wt: 700, min: 0.7 }), { c: dark ? T.Bl : T.Am, reg: 'num' });
    P.ink((x) => {
      const lines = [up(I.artist), up(I.name), `${Q.side} · ${Q.rpm}`, Q.cat, Q.pl, Q.made].filter(Boolean);
      const x0 = Z.big ? 8 : 22, y0 = Z.big ? 58 : 30;
      lines.forEach((s, k) => { const y = y0 + k * 4.4 * Z.k; P.text(x, s, x0, y, Math.max(10, Math.sqrt(Math.max(0, 88 * 88 - y * y)) - x0), 2.9 * Z.k, F.mono, { wt: k < 2 ? 700 : 500, align: 'left', min: 0.5 }); });
      P.arc(x, Q.legal, 96, -Math.PI / 2 + 0.2, 1.5, F.mono, { wt: 500, span: Math.PI * 0.5 });
    }, { c: fg, reg: 'fg' });
  },
  // 7. 요즘 인디: 단색(또는 크라프트지) 바탕, 아티스트 이름만 크게, 둘레에 카탈로그 번호
  indie(P, I, T, Q, Z) {
    const kraft = hash(I.id) % 3 === 0, bg = kraft ? '#c9a77a' : T.Cp, fg = kraft ? '#2a2018' : ink(bg) === '#17140f' ? mix(T.Ad, '#000', 0.2) : '#f4f0e6';
    if (!kraft) P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg, reg: 'bg' }); else P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg, reg: 'bg', mult: true });
    P.ink((x) => {
      P.text2(x, I.artist, 0, Z.top(0.42), P.chord(Z.top(0.42), 10, 16) * 0.95, 15 * Z.k, F.grot, { wt: 700, lh: 1.0 });
      P.text(x, I.sideName || 'A', 0, Z.bot(0.4), 20, 7 * Z.k, F.grot, { wt: 700 });
      P.text(x, Q.rpm, 0, Z.bot(0.58), 40, 2.4 * Z.k, F.mono, { wt: 500 });
      P.arc(x, `${Q.cat}  ·  ${Q.rim}`, 94.5, -Math.PI / 2, 2.3, F.mono, { wt: 500, tr: 0.15, span: Math.PI * 0.5 });
      P.arc(x, Q.legal, 95, Math.PI / 2, 1.5, F.mono, { wt: 500, bottom: true, span: Math.PI * 0.55 });
    }, { c: fg });
  },
  // 8. 클래식: 크림색 + 금색 이중 테 + 문장, 작곡가 크게 · 연주자 작게 · 악장은 로마 숫자
  classic(P, I, T, Q, Z) {
    const fg = mix(T.Ad, '#2a1d0c', 0.5), gold = (gg) => P.lin(-90, -90, 90, 90, [[0, '#e6c873'], [0.4, '#a77d2b'], [0.6, '#f3dd93'], [1, '#9c7428']])(gg);
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: '#efe5cb', reg: 'bg', mult: true });
    P.ink((x) => { P.ring(x, 93, 95.6); P.ring(x, 89.6, 90.4); }, { c: gold, metal: true, reg: 'gold' });
    // 문장: 월계수 두 가지 + 가운데 리라(현 세 줄)
    P.ink((x) => {
      const cy = Z.top(0.2), s = Z.k;
      x.save(); x.translate(0, cy); x.scale(s, s);
      for (const sd of [-1, 1]) for (let k = 0; k < 7; k++) { const a = Math.PI / 2 + sd * (0.35 + k * 0.26), rx = Math.cos(a) * 11, ry = Math.sin(a) * 11 - 2; x.save(); x.translate(rx, ry); x.rotate(a + sd * 0.9); x.beginPath(); x.ellipse(0, 0, 2.2, 0.9, 0, 0, 7); x.fill(); x.restore(); }
      x.lineWidth = 0.9; x.beginPath(); x.moveTo(-4, 5); x.quadraticCurveTo(-7, -4, -3, -7); x.moveTo(4, 5); x.quadraticCurveTo(7, -4, 3, -7); x.moveTo(-4.5, 5); x.lineTo(4.5, 5); x.stroke();
      x.lineWidth = 0.35; for (const dx of [-1.6, 0, 1.6]) { x.beginPath(); x.moveTo(dx, 4.6); x.lineTo(dx * 0.8, -5); x.stroke(); }
      x.restore();
    }, { c: gold, metal: true, reg: 'gold' });
    const names = String(I.artist || '').split(/,\s*/);
    P.ink((x) => {
      P.text(x, Q.lab, 0, Z.top(0.52), P.chord(Z.top(0.52)) * 0.7, 3.6 * Z.k, F.gara, { wt: 700, tr: 0.3 });
      P.text(x, I.name, 0, Z.top(0.8), P.chord(Z.top(0.8), 12) * 0.9, 5.6 * Z.k, F.gara, { wt: 500, it: true });
      P.text(x, Q.side, -Z.sx, 0, 26, 3.6 * Z.k, F.gara, { wt: 700, tr: 0.15 });
      P.text(x, Q.cat, Z.sx, 0, 26, 3.6 * Z.k, F.gara, { wt: 700 });
      const y = Z.bot(0.08);
      P.text(x, up(names[0]), 0, y, P.chord(y, 12) * 0.9, 7.4 * Z.k, F.gara, { wt: 700, tr: 0.1 });
      P.text(x, names.slice(1).join(' · '), 0, y + 8 * Z.k, P.chord(y + 8) * 0.82, 4 * Z.k, F.gara, { wt: 500, it: true });
      const yy = trackLines(P, x, I, y + 15 * Z.k, 5 * Z.k, 3.4 * Z.k, F.gara, { max: Z.lines, roman: true, wt: 500 });
      P.text(x, [Q.pl, Q.made].filter(Boolean).join(' · '), 0, Math.min(85, yy + 3), P.chord(85, 12) * 0.8, 2.5 * Z.k, F.gara, { wt: 500 });
    }, { c: fg, reg: 'k' });
    P.ink((x) => P.arc(x, Q.legal, 97.3, Math.PI / 2, 1.4, F.gara, { wt: 700, bottom: true, span: Math.PI * 0.6 }), { c: gold, metal: true, reg: 'gold' });
  },
  // 9. 화이트 라벨(클럽·일렉트로닉): 인쇄 없는 흰 종이에 마커 손글씨 + 비스듬한 고무 도장
  white(P, I, T, Q, Z, rnd) {
    const pen = toLum(T.A, 0.06);
    P.ink((x) => {
      P.text2(x, I.name, 0, Z.top(0.35), P.chord(Z.top(0.35), 14, 16) * 0.9, 9 * Z.k, F.hand, { wt: 400, rot: -0.06 });
      P.text(x, `${I.sideName || 'A'}  —  ${I.sideMs ? mmss(I.sideMs) : ''}`, 0, Z.bot(0.18), 70, 6 * Z.k, F.hand, { wt: 400, rot: 0.04 });
      P.text(x, I.big ? '45' : '33', -Z.sx, -4, 20, 6 * Z.k, F.hand, { wt: 400, rot: -0.1 });
      P.text(x, Q.cat, Z.sx - 4, 6, 30, 3.6 * Z.k, F.hand, { wt: 400, rot: 0.08 });
    }, { c: pen, hand: true, bleed: true, reg: 'pen' });
    const red = hash(I.id) % 2 ? '#b5262b' : '#24408e';
    P.ink((x) => {
      x.save(); x.translate(Z.big ? 40 : 30, Z.bot(0.55)); x.rotate(-0.22 + rnd() * 0.1);
      x.lineWidth = 1.3; x.strokeRect(-20, -6, 40, 12); x.lineWidth = 0.5; x.strokeRect(-18.4, -4.4, 36.8, 8.8);
      P.text(x, hash(I.id) % 3 ? 'PROMO' : 'TEST PRESS', 0, 0.3, 32, 6, F.cond, { wt: 700, tr: 0.18 });
      x.restore();
    }, { c: red, stamp: true, a: 0.85, reg: 'stamp' });
  },
  // 10. 레게·덥 자체 제작: 단색 종이에 잉크 한 색 실크스크린(크게 어긋나고 번짐, 글자가 조금 비뚤)
  dub(P, I, T, Q, Z, rnd) {
    const paper = mix(T.Bl, '#e9dfc6', 0.45), inkc = toLum(T.A, 0.05);
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: paper, reg: 'bg', era: 'digital', mult: true });
    const j = () => (rnd() - 0.5) * 0.06;
    P.ink((x) => {
      P.text(x, Q.lab.replace(/ RECORDS$/, '') + ' SOUND', 0, Z.top(0.3), P.chord(Z.top(0.3), 14) * 0.9, 9.5 * Z.k, F.cond, { wt: 700, rot: j() });
      P.text(x, 'PRODUCED & ARRANGED', 0, Z.top(0.62), 70, 2.8 * Z.k, F.cond, { wt: 500, tr: 0.2, rot: j() });
      P.text(x, Q.side, -Z.sx, 0, 24, 4 * Z.k, F.cond, { wt: 700, rot: j() });
      P.text(x, Q.cat, Z.sx, 0, 26, 4 * Z.k, F.cond, { wt: 700, rot: j() });
      P.text2(x, up(I.name), 0, Z.bot(0.16), P.chord(Z.bot(0.16), 14, 8) * 0.9, 7.6 * Z.k, F.cond, { wt: 700, rot: j() });
      P.text(x, I.artist, 0, Z.bot(0.16) + 11 * Z.k, P.chord(Z.bot(0.16) + 11) * 0.8, 4.6 * Z.k, F.cond, { wt: 500, rot: j() });
      P.text(x, [Q.rpm, Q.pl].join(' · '), 0, Z.bot(0.62), P.chord(Z.bot(0.62)) * 0.8, 2.6 * Z.k, F.cond, { wt: 500 });
      P.ring(x, 97.2, 98.6);
    }, { c: inkc, reg: 'ink' });
  },
  // 11. 사운드트랙: 영화 포스터 크레딧 블록처럼 좁고 긴 글자를 빽빽하게
  ost(P, I, T, Q, Z) {
    const bg = T.Ad, fg = '#efe9dc';
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg });
    P.ink((x) => {
      P.text(x, 'ORIGINAL MOTION PICTURE SOUNDTRACK', 0, Z.top(0.12), P.chord(Z.top(0.12), 14) * 0.85, 3.4 * Z.k, F.cond, { wt: 500, tr: 0.18 });
      P.text2(x, up(I.name.replace(/\s*[([]?(original (motion picture )?soundtrack|o\.?s\.?t\.?)[)\]]?/i, '')), 0, Z.top(0.45), P.chord(Z.top(0.45), 12, 14) * 0.92, 13 * Z.k, F.bebas, { wt: 400, lh: 0.95 });
      P.text(x, Q.side, -Z.sx, 0, 24, 4 * Z.k, F.bebas, { wt: 400, tr: 0.1 });
      P.text(x, Q.cat, Z.sx, 0, 24, 4 * Z.k, F.bebas, { wt: 400 });
      // 크레딧 블록: MUSIC BY ... + 곡 이름을 이어 붙여 줄마다 폭에 꽉 차게(가로로 눌러)
      const words = ['MUSIC BY', up(I.artist), '·', ...(I.tracks || []).map((t) => up(t.t)), '·', Q.pl].join('  ');
      const y0 = Z.bot(0.12), n = Z.big ? 2 : 6;
      const toks = words.split(/\s+/), per = Math.ceil(words.length / n), rows = [''];
      for (const t of toks) { if (rows[rows.length - 1].length + t.length > per && rows.length < n) rows.push(''); rows[rows.length - 1] += (rows[rows.length - 1] ? ' ' : '') + t; }
      rows.forEach((s, k) => { const y = y0 + k * 4.3 * Z.k; P.text(x, s, 0, y, P.chord(y, 13, 4), 4.2 * Z.k, F.bebas, { wt: 400, min: 0.3 }); });
      P.arc(x, Q.legal, 95.5, Math.PI / 2, 1.6, F.cond, { wt: 400, bottom: true, span: Math.PI * 0.6 });
    }, { c: fg });
  },
  // 12. 국악·월드: 바깥 테를 전통 문양 띠(번개무늬 반복), 세로쓰기 섞기
  world(P, I, T, Q, Z, rnd) {
    const bg = T.Cp, A = T.Am, fg = mix(A, '#000', 0.5);
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg, reg: 'bg' });
    P.ink((x) => P.ring(x, 84, 97.5), { c: A });
    const kind = hash(I.id) % 2;
    P.ink((x) => {
      const n = 36;
      x.lineWidth = 1.1;
      for (let i = 0; i < n; i++) {
        x.save(); x.rotate((i / n) * Math.PI * 2);
        if (kind) { // 번개무늬(메안더)
          x.beginPath(); x.moveTo(-6, -86.5); x.lineTo(-6, -95); x.lineTo(3.5, -95); x.lineTo(3.5, -89); x.lineTo(-2.2, -89); x.lineTo(-2.2, -91.6); x.stroke();
        } else { // 구름무늬
          x.beginPath(); x.arc(-2, -90.5, 3.3, Math.PI, 0); x.arc(2.2, -90.5, 2.1, Math.PI, Math.PI * 1.9); x.stroke();
        }
        x.restore();
      }
    }, { c: bg, reg: 'bg2' });
    P.ink((x) => {
      if (!Z.big) {
        P.vert(x, I.name, 24, -80, -20, 7.4, F.han, { wt: 400 });
        P.vert(x, I.artist, -24, -76, -24, 5, F.kr, { wt: 700 });
      } else P.text(x, I.name, 0, -70, 80, 5, F.han, { wt: 400 });
      P.text(x, Q.side, -Z.sx, 2, 24, 3.6 * Z.k, F.kr, { wt: 700 });
      P.text(x, Q.cat, Z.sx, 2, 24, 3.6 * Z.k, F.mono, { wt: 700 });
      P.text(x, Q.lab, 0, Z.bot(0.2), P.chord(Z.bot(0.2), 18) * 0.8, 3.6 * Z.k, F.kr, { wt: 700, tr: 0.1 });
      P.text(x, Q.rpm + (Q.made ? ' · ' + Q.made : ''), 0, Z.bot(0.34), P.chord(Z.bot(0.34), 18) * 0.8, 2.6 * Z.k, F.kr, { wt: 500 });
      P.text(x, Q.pl, 0, Z.bot(0.46), P.chord(Z.bot(0.46), 18) * 0.8, 2.4 * Z.k, F.kr, { wt: 500 });
      P.arc(x, Q.legal, 79.5, Math.PI / 2, 1.6, F.kr, { wt: 500, bottom: true, span: Math.PI * 0.55 });
    }, { c: fg, reg: 'k' });
  },
  // 13. 한국 70–80s 가요반: 노랑(또는 빨강) 바탕, 투박한 굵은 한글 고딕, A면, 세로 곡 목록, 아래 띠 심의필
  kold(P, I, T, Q, Z) {
    const red = (() => { const [r, g, b] = rgbOf(T.A); return r > g * 1.3 && r > b * 1.3; })() || hash(I.id) % 3 === 0;
    const bg = red ? '#c4322b' : '#efc12a', fg = red ? '#fbf3e4' : '#1b1712';
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg });
    const labK = I.lab ? I.lab.replace(/ ?records?$/i, '') + ' 레코드' : 'T/L/L 레코드';
    P.ink((x) => {
      P.text(x, labK, 0, Z.top(0.24), P.chord(Z.top(0.24), 14, 12) * 0.9, 9.5 * Z.k, F.han, { wt: 400 });
      P.text(x, 'STEREO', 0, Z.top(0.5), 40, 3.4 * Z.k, F.kr, { wt: 700, tr: 0.3 });
      P.text(x, (I.sideName || 'A') + '면', -Z.sx - 2, 0, 26, 9 * Z.k, F.han, { wt: 400 });
      P.text(x, Q.cat, Z.sx, -3, 26, 3.4 * Z.k, F.mono, { wt: 700 });
      P.text(x, Q.rpm, Z.sx, 3, 26, 2.8 * Z.k, F.kr, { wt: 700 });
      const y = Z.bot(0.05);
      P.text(x, I.name, 0, y, P.chord(y, 14) * 0.9, 6.4 * Z.k, F.han, { wt: 400 });
      P.text(x, I.artist, 0, y + 7.4 * Z.k, P.chord(y + 7) * 0.8, 4.2 * Z.k, F.kr, { wt: 700 });
      trackLines(P, x, I, y + 14 * Z.k, 4.7 * Z.k, 3.3 * Z.k, F.kr, { max: Math.min(Z.lines, 5), wt: 700 });
    }, { c: fg, reg: 'k' });
    const band = Z.big ? [82, 91] : [80.5, 90];
    P.ink((x) => { x.save(); P.circ(x, 99); x.clip(); x.fillRect(-100, band[0], 200, band[1] - band[0]); x.restore(); }, { c: fg, reg: 'k' });
    P.ink((x) => {
      P.text(x, `심의필 제 ${10000 + (hash(I.id) % 89999)}호 · ${LEGAL_KO.split(' · ')[0]}`, 0, (band[0] + band[1]) / 2, P.chord((band[0] + band[1]) / 2, 10, 6) * 0.9, 2.7, F.kr, { wt: 700 });
    }, { c: bg, reg: 'bg2' });
  },
  // 14. 실험·앰비언트: 한 색만, 글자 없이 가는 동심원 하나(또는 점). 정보는 판 런아웃에 손으로 긁은 글씨로(drawLabel이 돌려줌)
  ambient(P, I, T, Q, Z) {
    const bg = toLum(T.B, 0.12 + (hash(I.id) % 5) * 0.08), fg = mix(bg, ink(bg) === '#17140f' ? '#000' : '#fff', 0.45);
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg });
    P.ink((x) => { if (hash(I.id) % 2) { x.lineWidth = 0.35; P.circ(x, Z.big ? 72 : 62); x.stroke(); } else { P.circ(x, 1.6, 0, Z.big ? -70 : -55); x.fill(); } }, { c: fg });
  },
  // T/L/L Records 하우스 라벨(2026-12-01 사용자 '얼음 라벨 + 바하마 블루 청사진'): 바하마 블루 설계도 종이에 흰 선으로 이 면의 판 도면
  // (곡 경계 반지름 = 실제 무음 홈 비율, 치수선 · 표제란) + 그 위를 덮은 반투명 얼음층(성에 · 금 · 기포 · 매끈한 광택)
  tll(P, I, T, Q, Z, rnd) {
    const W = '#eaf6ff', BL = '#026395';
    // 종이: 가운데 짙고 바깥 밝은 바하마 블루
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: (g) => { const gr = g.createRadialGradient(512, 512, 40, 512, 512, 520); gr.addColorStop(0, '#033f63'); gr.addColorStop(1, '#0a76ad'); return gr; }, reg: 'bg', era: 'digital' });
    // 모눈(5단위 가는 선, 25단위 굵은 선)
    P.ink((x) => { for (let v = -100; v <= 100; v += 5) { x.lineWidth = v % 25 ? 0.12 : 0.3; x.beginPath(); x.moveTo(v, -100); x.lineTo(v, 100); x.moveTo(-100, v); x.lineTo(100, v); x.stroke(); } }, { c: W, a: 0.16, reg: 'grid', era: 'digital' });
    // 도면: 이 면의 곡 경계(무음 홈 비율) 고리 + 번호, 바깥 지름 치수선
    const T2 = I.tracks || [], tot = T2.reduce((a, t) => a + (t.ms || 0), 0) || 1, r0 = Z.big ? 54 : 34, r1 = 88;
    P.ink((x) => {
      x.lineWidth = 0.45; P.circ(x, r1); x.stroke(); P.circ(x, r0); x.stroke();
      let acc = 0;
      x.setLineDash([1.6, 1.2]);
      T2.forEach((t, k) => { if (k) { const r = r1 - (acc / tot) * (r1 - r0); x.lineWidth = 0.3; P.circ(x, r); x.stroke(); } acc += t.ms || 0; });
      x.setLineDash([]);
      acc = 0;
      T2.slice(0, 9).forEach((t, k) => { const r = r1 - ((acc + (t.ms || 0) / 2) / tot) * (r1 - r0); acc += t.ms || 0; const a = -Math.PI * 0.18; P.text(x, String(k + 1), Math.cos(a) * r, Math.sin(a) * r, 6, 2.6, F.mono, { wt: 700 }); });
      // 지름 치수선
      x.lineWidth = 0.3; const yy = Z.big ? 62 : 46; x.beginPath(); x.moveTo(-r1, yy); x.lineTo(r1, yy); x.moveTo(-r1, yy - 2); x.lineTo(-r1, yy + 2); x.moveTo(r1, yy - 2); x.lineTo(r1, yy + 2); x.stroke();
      P.text(x, (Z.big ? 'Ø 86' : 'Ø 100') + ' · ' + (I.sideMs ? Math.round(I.sideMs / 60000) + ' MIN' : Q.rpm), 0, yy - 2.6, 40, 2.4, F.mono, { wt: 700 });
      // 중심 십자선
      x.lineWidth = 0.25; x.beginPath(); x.moveTo(-r0 + 4, 0); x.lineTo(r0 - 4, 0); x.moveTo(0, -r0 + 4); x.lineTo(0, r0 - 4); x.stroke();
    }, { c: W, a: 0.55, reg: 'dwg', era: 'digital' });
    // 글자: 위 로고, 가운데 위 제목, 아래 표제란
    P.ink((x) => {
      P.text(x, 'T / L / L   R E C O R D S', 0, Z.top(0.18), 90, 3.6 * Z.k, F.wide, { wt: 400 });
      P.text2(x, I.name, 0, Z.top(0.52), Z.big ? 80 : 110, 9 * Z.k, F.grot, { wt: 700, lh: 1.02 });
      const by = Z.big ? 70 : 58, bw = Z.big ? 54 : 74, bh = Z.big ? 14 : 22;
      x.lineWidth = 0.5; x.strokeRect(-bw / 2, by, bw, bh);
      x.lineWidth = 0.3; x.beginPath(); x.moveTo(-bw / 2, by + bh * 0.5); x.lineTo(bw / 2, by + bh * 0.5); x.moveTo(bw * 0.12, by); x.lineTo(bw * 0.12, by + bh); x.stroke();
      P.text(x, up(I.artist), -bw / 2 + bw * 0.31, by + bh * 0.25, bw * 0.58, 3 * Z.k, F.grot, { wt: 700 });
      P.text(x, `${Q.side} · ${Q.rpm}`, -bw / 2 + bw * 0.31, by + bh * 0.75, bw * 0.58, 2.4 * Z.k, F.mono, { wt: 700 });
      P.text(x, 'DWG', bw * 0.31, by + bh * 0.22, bw * 0.34, 1.8 * Z.k, F.mono, { wt: 500 });
      P.text(x, Q.cat, bw * 0.31, by + bh * 0.72, bw * 0.36, 2.6 * Z.k, F.mono, { wt: 700 });
      P.arc(x, `MANUFACTURED BY T/L/L RECORDS · SEOUL  ·  ${Q.rim}`, 96, Math.PI / 2, 1.8, F.mono, { wt: 500, bottom: true, tr: 0.1, span: Math.PI * 0.6 });
    }, { c: W, reg: 'txt', era: 'digital', hand: true });
    // 얼음층: 고르지 않은 성에 + 가장자리 녹은 빛 + 금 + 기포
    P.ink((x) => { for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, r = rnd() * 92, s = 10 + rnd() * 26; x.globalAlpha = 0.05 + rnd() * 0.1; P.circ(x, s, Math.cos(a) * r, Math.sin(a) * r); x.fill(); } x.globalAlpha = 1; }, { c: '#ffffff', a: 0.55, reg: 'frost', era: 'digital', hand: true, bleed: true });
    P.ink((x) => { x.lineWidth = 3; P.circ(x, 98.5); x.stroke(); }, { c: '#cfefff', a: 0.35, reg: 'rim', era: 'digital', hand: true, bleed: true });
    P.ink((x) => {
      for (let c = 0; c < 4; c++) { let a = rnd() * 6.28, r = 20 + rnd() * 70, px = Math.cos(a) * r, py = Math.sin(a) * r; x.lineWidth = 0.25 + rnd() * 0.3; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 7; k++) { a += (rnd() - 0.5) * 1.1; px += Math.cos(a) * (3 + rnd() * 5); py += Math.sin(a) * (3 + rnd() * 5); x.lineTo(px, py); } x.stroke(); }
      for (let b = 0; b < 22; b++) { const a = rnd() * 6.28, r = 22 + rnd() * 74, s = 0.4 + rnd() * 1.6; x.lineWidth = 0.18; P.circ(x, s, Math.cos(a) * r, Math.sin(a) * r); x.stroke(); P.circ(x, s * 0.3, Math.cos(a) * r - s * 0.35, Math.sin(a) * r - s * 0.35); x.fill(); }
    }, { c: '#ffffff', a: 0.7, reg: 'ice', era: 'digital', hand: true });
    // 얼음 굴절: 밑의 도면을 물결 띠로 비틀어 다시 그림(두꺼운 얼음 너머로 보는 것처럼 선이 휘어 보임)
    P.later(() => {
      const c = P.g.canvas, tmp = document.createElement('canvas'); tmp.width = tmp.height = S; const t = tmp.getContext('2d'); t.drawImage(c, 0, 0);
      const g = P.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.arc(C, C, R, 0, 7); g.clip();
      const ph = rnd() * 6.28;
      for (let y = 0; y < S; y += 3) { const dx = Math.sin(y / 41 + ph) * 3.2 + Math.sin(y / 13 + ph * 2) * 1.2; g.drawImage(tmp, 0, y, S, 3, dx, y, S, 3); }
      for (let x = 0; x < S; x += 3) { const dy = Math.sin(x / 53 + ph) * 2.4; g.globalAlpha = 0.5; g.drawImage(c, x, 0, 3, S, x, dy, 3, S); }
      g.globalAlpha = 1;
      // 얼음 속 빛: 깎인 면에 맺힌 밝은 줄 몇 개(굴절 광택)
      g.globalCompositeOperation = 'screen';
      for (let i = 0; i < 5; i++) { const a = rnd() * 6.28, r = 30 + rnd() * 60, x0 = C + Math.cos(a) * r * U, y0 = C + Math.sin(a) * r * U, len = (14 + rnd() * 30) * U, an = a + Math.PI / 2 + (rnd() - 0.5);
        const gr = g.createLinearGradient(x0, y0, x0 + Math.cos(an) * len, y0 + Math.sin(an) * len); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(220,245,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.strokeStyle = gr; g.lineWidth = (1.5 + rnd() * 3) * U; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(an) * len, y0 + Math.sin(an) * len); g.stroke(); }
      g.restore();
    })();
    // 얼음 표면 굴곡(범프): 녹아 울퉁불퉁한 큰 덩어리 + 금은 파이고 기포는 솟음 → 3D에서 빛이 표면을 따라 휘어 번쩍임
    P.later(() => {
      const b = P.gb, k = P.kb, n = S * k; b.save(); b.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 60; i++) { const x = rnd() * n, y = rnd() * n, r = (8 + rnd() * 30) * U * k, v = rnd() < 0.5 ? 255 : 0; const gr = b.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${v},${v},${v},${0.12 + rnd() * 0.18})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); b.fillStyle = gr; b.fillRect(x - r, y - r, r * 2, r * 2); }
      b.restore();
    })();
    // 얼음은 매끈하게: 거칠기 맵을 통째로 낮춤(빛을 받으면 라벨 전체가 유리처럼 번쩍)
    P.later(() => { const g = P.gm, k = P.km; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(38,38,0,0.85)'; g.beginPath(); g.arc(C * k, C * k, R * k, 0, 7); g.fill(); g.restore(); })();
  },
  // 바이닐판이 없는 앨범: 프리셋 패턴 6종 × 표지 색 조합 3종(앨범 id로 고정, I.pv·I.pc로 강제 = 시안용)
  //   패턴: rings 동심원 · rays 햇살 · check 네 칸 · waves 물결 · dots 물방울 · stripes 사선
  //   색조합: 0 주색 바탕 + 밝은 잉크 · 1 밝은 종이 + 주색 잉크 · 2 주색 바탕 + 보조색 무늬
  preset(P, I, T, Q, Z, rnd) {
    const h = hash(I.id || I.name), pv = I.pv != null ? I.pv : h % 6, pc = I.pc != null ? I.pc : Math.floor(h / 6) % 3;
    const A = T.Am, B = toLum(T.B, 0.5), L = T.Cp;
    const [bg, pat, fg] = pc === 0 ? [A, mix(A, L, 0.28), L] : pc === 1 ? [L, mix(L, A, 0.22), toLum(A, 0.1)] : [A, B, L];
    P.ink((x) => x.fillRect(-100, -100, 200, 200), { c: bg, reg: 'bg' });
    P.ink((x) => {
      if (pv === 0) for (let r = 96; r > Z.h + 4; r -= 7) P.ring(x, r - 3.2, r);
      else if (pv === 1) for (let i = 0; i < 36; i += 2) { const a0 = i / 36 * Math.PI * 2, a1 = a0 + Math.PI * 2 / 36; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 100, a0, a1); x.closePath(); x.fill(); }
      else if (pv === 2) { x.fillRect(-100, -100, 100, 100); x.fillRect(0, 0, 100, 100); }
      else if (pv === 3) { x.lineWidth = 3.4; for (let y = -96; y < 100; y += 9) { x.beginPath(); for (let px = -100; px <= 100; px += 4) { const yy = y + Math.sin(px / 9 + y) * 2.6; px === -100 ? x.moveTo(px, yy) : x.lineTo(px, yy); } x.stroke(); } }
      else if (pv === 4) for (let y = -98; y < 100; y += 11) for (let px = -98 + ((y / 11) & 1) * 5.5; px < 100; px += 11) { P.circ(x, 2.8, px, y); x.fill(); }
      else { x.lineWidth = 4.5; for (let k = -200; k < 200; k += 12) { x.beginPath(); x.moveTo(k, -100); x.lineTo(k + 200, 100); x.stroke(); } }
    }, { c: pat, reg: 'pat' });
    // 글자 띠: 위·아래에 바탕색 원판을 깔아 무늬 위에서도 읽히게
    P.ink((x) => { x.beginPath(); x.ellipse(0, Z.top(0.42), Z.big ? 52 : 66, Z.big ? 13 : 24, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(0, Z.bot(0.36), Z.big ? 48 : 60, Z.big ? 11 : 20, 0, 0, 7); x.fill(); }, { c: bg, reg: 'bg2' });
    P.ink((x) => {
      P.text2(x, I.name, 0, Z.top(0.42), Z.big ? 90 : 112, 12 * Z.k, F.grot, { wt: 700, lh: 1.0 });
      P.text(x, up(I.artist), 0, Z.bot(0.3), Z.big ? 84 : 104, 6 * Z.k, F.grot, { wt: 700, tr: 0.12 });
      P.text(x, `${Q.side} · ${Q.rpm}`, 0, Z.bot(0.3) + 8.5 * Z.k, 80, 3.6 * Z.k, F.mono, { wt: 700 });
      P.arc(x, `${Q.cat}  ·  ${Q.rim}  ·  PROMOTIONAL PRESSING`, 95.5, -Math.PI / 2, 2.2, F.mono, { wt: 500, tr: 0.12, span: Math.PI * 0.6 });
    }, { c: fg, reg: 'fg' });
  },
  // 예전 TEST PRESSING 흰 라벨(강제할 때만)(인쇄된 빈칸 양식 + 볼펜 손글씨)
  test(P, I, T, Q, Z, rnd) {
    const k = '#1c1c1c', pen = hash(I.id) % 2 ? '#1d3c92' : '#1b1b1b';
    const rows = Z.big ? [['ARTIST', -84], ['TITLE', -74], ['SIDE', 62], ['DATE', 72]] : [['ARTIST', -50], ['TITLE', -40], ['SIDE', 26], ['RPM', 26], ['DATE', 38], ['CAT. NO.', 50]];
    P.ink((x) => {
      const ty = Z.big ? -64 : -66;
      if (!Z.big) { x.lineWidth = 0.6; x.strokeRect(-34, ty - 6.5, 68, 13); }
      P.text(x, 'TEST PRESSING', 0, Z.big ? -94 + 6 : ty, 64, Z.big ? 4.4 : 7, F.cond, { wt: 700, tr: 0.12 });
      x.lineWidth = 0.35;
      for (const [lbl, y] of rows) {
        const half = lbl === 'SIDE' && !Z.big ? [-60, -6] : lbl === 'RPM' ? [8, 60] : null;
        const w = P.chord(y, 12) / 2, x0 = half ? half[0] : -w, x1 = half ? half[1] : w;
        P.text(x, lbl, x0, y - 1.2, 30, 2.6, F.cond, { wt: 500, align: 'left' });
        x.beginPath(); x.moveTo(x0 + (lbl.length > 4 ? 14 : 10), y + 1.2); x.lineTo(x1, y + 1.2); x.stroke();
      }
      if (!Z.big) { P.text(x, 'APPROVED', -30, 64, 30, 2.8, F.cond, { wt: 700, align: 'left' }); x.strokeRect(-2, 62, 3.4, 3.4); P.text(x, 'YES', 3, 63.8, 12, 2.6, F.cond, { wt: 500, align: 'left' }); x.strokeRect(14, 62, 3.4, 3.4); P.text(x, 'NO', 19, 63.8, 12, 2.6, F.cond, { wt: 500, align: 'left' }); }
      P.arc(x, `T/L/L PRESSING PLANT · NOT FOR SALE · ${Q.rpm}`, 95, Math.PI / 2, 2, F.cond, { wt: 500, bottom: true, tr: 0.12, span: Math.PI * 0.55 });
    }, { c: k, reg: 'k' });
    const r = () => (rnd() - 0.5) * 0.08;
    P.ink((x) => {
      const v = { ARTIST: I.artist, TITLE: I.name, SIDE: I.sideName || 'A', RPM: I.big ? '45' : '33⅓', DATE: new Date().getFullYear() + '. ' + (1 + (hash(I.id) % 12)) + '.', 'CAT. NO.': Q.cat };
      for (const [lbl, y] of rows) {
        const half = lbl === 'SIDE' && !Z.big ? [-48, -6] : lbl === 'RPM' ? [16, 60] : null;
        const w = P.chord(y, 12) / 2, x0 = half ? half[0] : -w + (lbl.length > 4 ? 15 : 11), x1 = half ? half[1] : w;
        P.text(x, v[lbl], (x0 + x1) / 2, y - 1.6, x1 - x0, (Z.big ? 4.4 : 5.6), F.pen, { wt: 700, rot: r() });
      }
      if (!Z.big) { x.lineWidth = 0.7; x.beginPath(); x.moveTo(-1.6, 63.6); x.lineTo(-0.2, 65.6); x.lineTo(3.4, 60.6); x.stroke(); }
    }, { c: pen, hand: true, reg: 'pen', a: 0.92 });
  },
};

// 열압착: 작은 기포 · 가장자리 들뜸 · 종이 가장자리
function pressFx(P, rnd, maps) {
  const { g, gb, kb } = P;
  const nb = rnd() < 0.45 ? 1 : rnd() < 0.75 ? 2 : 0;
  for (let i = 0; i < nb; i++) {
    const a = rnd() * 6.28, r = 30 + rnd() * 58, x = C + Math.cos(a) * r * U, y = C + Math.sin(a) * r * U, s = (1.6 + rnd() * 2.6) * U;
    const gr = g.createRadialGradient(x - s * 0.3, y - s * 0.3, 0, x, y, s); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(0.7, 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(0,0,0,.12)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, s, s * 0.75, a, 0, 7); g.fill();
    const bg = gb.createRadialGradient(x * kb, y * kb, 0, x * kb, y * kb, s * kb); bg.addColorStop(0, 'rgba(255,255,255,.9)'); bg.addColorStop(1, 'rgba(255,255,255,0)');
    gb.fillStyle = bg; gb.beginPath(); gb.ellipse(x * kb, y * kb, s * kb, s * 0.75 * kb, a, 0, 7); gb.fill();
  }
  // 가장자리 들뜸(한 군데, 판에 덜 붙은 부분)
  const a0 = rnd() * 6.28, span = 0.5 + rnd() * 0.9;
  gb.save(); gb.lineWidth = 3.5 * U * kb; gb.strokeStyle = 'rgba(255,255,255,.55)'; gb.beginPath(); gb.arc(C * kb, C * kb, (R - 2 * U) * kb, a0, a0 + span); gb.stroke(); gb.restore();
  g.save(); g.lineWidth = 0.7 * U; g.strokeStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.arc(C, C, R - 3.6 * U, a0, a0 + span); g.stroke(); g.restore();
  // 종이 가장자리: 칼로 자른 단면이 살짝 어둡게
  g.save(); g.lineWidth = 0.9 * U; g.strokeStyle = 'rgba(40,30,20,.32)'; g.beginPath(); g.arc(C, C, R - 0.45 * U, 0, 7); g.stroke(); g.restore();
}
// 가운데 구멍(LP 7.24mm) · 7인치 큰 구멍(38.2mm) + 45 어댑터
function hole(P, I) {
  const { g, gm, gb, km, kb } = P;
  if (!I.big) {
    const r = 7.24 * U;
    g.save(); g.fillStyle = 'rgba(40,30,20,.35)'; g.beginPath(); g.arc(C, C, r + 1.4 * U, 0, 7); g.fill(); g.fillStyle = '#121214'; g.beginPath(); g.arc(C, C, r, 0, 7); g.fill(); g.restore();
    gb.save(); gb.fillStyle = 'rgba(0,0,0,.45)'; gb.beginPath(); gb.arc(C * kb, C * kb, (r + 1.6 * U) * kb, 0, 7); gb.fill(); gb.restore();
    return;
  }
  const r = 44.4 * U;
  g.save(); g.fillStyle = '#16171b'; g.beginPath(); g.arc(C, C, r, 0, 7); g.fill();
  const ins = g.createLinearGradient(C - r, C - r, C + r, C + r); ins.addColorStop(0, '#e9c46a'); ins.addColorStop(1, '#b8892f');
  g.strokeStyle = ins; g.fillStyle = ins; g.lineWidth = 7 * U; g.beginPath(); g.arc(C, C, r - 4.5 * U, 0, 7); g.stroke();
  g.lineWidth = 11 * U; g.lineCap = 'round';
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 3; g.beginPath(); g.moveTo(C, C); g.lineTo(C + Math.cos(a) * (r - 6 * U), C + Math.sin(a) * (r - 6 * U)); g.stroke(); }
  g.beginPath(); g.arc(C, C, 13 * U, 0, 7); g.fill(); g.fillStyle = '#27272a'; g.beginPath(); g.arc(C, C, 3.6 * U, 0, 7); g.fill(); g.restore();
  gm.save(); gm.fillStyle = 'rgb(95,95,0)'; gm.beginPath(); gm.arc(C * km, C * km, r * km, 0, 7); gm.fill(); gm.restore();
  gb.save(); gb.fillStyle = '#9a9a9a'; gb.beginPath(); gb.arc(C * kb, C * kb, r * kb, 0, 7); gb.fill(); gb.restore();
}

// 판 런아웃에 새길 글(매트릭스 번호 · 작업자 이니셜 · 짧은 낙서 · 앰비언트 양식의 곡 정보)
export function runoutOf(I, st) {
  const r = rng((I.id || I.name || '') + 'mx'), cat = (I.cat || catNo(I.id || I.name)).replace(/\s+/g, '');
  const ini = String.fromCharCode(65 + Math.floor(r() * 26)) + String.fromCharCode(65 + Math.floor(r() * 26));
  const doodles = ['♡', '☆', 'hi mom', 'too loud?', 'cut at T/L/L', `side ${(I.sideName || 'a').toLowerCase()} ok`, 'thank you', '— · —'];
  const out = { stamp: `${cat}-${I.sideName || 'A'}${1 + Math.floor(r() * 3)}`, hand: `${ini}  ${doodles[Math.floor(r() * doodles.length)]}` };
  if (st === 'ambient') out.extra = [I.name, I.artist, 'SIDE ' + (I.sideName || 'A'), cat].filter(Boolean).join('  ·  ');
  return out;
}

/* 라벨 그리기. I = { id, name, artist, year, gen[], st, lab, cat, ctry, side, sideName, sideMs, big, tracks: [{ t, ms, wr, pub }], test, m, img(잡지 라벨 그림), pal }
   돌려줌: { style, era, runout, fonts: Promise|null(글꼴이 늦게 오면 다시 그릴 것) } */
// defer: true면 { steps: [함수], finish() } — 한 단계씩 불러 찍고, 다 찍은 뒤 finish()가 글꼴 약속(fonts)을 돌려준다
export function drawLabel(I, maps, opt = {}) {
  linkFonts();
  const st = styleFor(I), y = +I.year || 0, rnd = rng((I.id || I.name || 'x') + '|' + (I.side || 0));
  const P = painter(maps, eraFor(st, y), rnd, !!opt.defer);
  P.paperBase(st === 'white' || st === 'test' ? '#f6f4ee' : paperFor(y));
  if (st === 'mag' && I.img) {
    P.later(() => { const g = maps.c.getContext('2d'); g.save(); g.beginPath(); g.arc(C, C, R, 0, 7); g.clip(); g.globalCompositeOperation = 'multiply'; g.drawImage(I.img, C - R, C - R, R * 2, R * 2); g.restore(); })();
  } else if (STYLES[st]) {
    const T = themeOf(I.pal, I.id || I.name);
    STYLES[st](P, I, T, common(I), zone(I), rnd);
  }
  P.later(() => { pressFx(P, rnd, maps); hole(P, I); })();
  const out = { style: st, era: eraFor(st, y), runout: runoutOf(I, st) };
  if (opt.defer) return { ...out, steps: P.q, finish: () => pendingFonts(P.used) };
  return { ...out, fonts: pendingFonts(P.used) };
}

// 돌 때 보이는 흐린 라벨: 판이 1/30초에 도는 만큼(33⅓ rpm ≈ 7°) 회전 흐림
export function blurLabel(src, dst, deg = 8) {
  const g = dst.getContext('2d'), n = 14, w = dst.width;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, w);
  for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) - 0.5) * deg * Math.PI / 180;
    g.save(); g.globalAlpha = 1 / (i + 1); g.translate(w / 2, w / 2); g.rotate(a); g.drawImage(src, -w / 2, -w / 2, w, w); g.restore();
  }
}
