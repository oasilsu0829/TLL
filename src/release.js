// 판 라벨: 그 앨범의 실제 바이닐 발매판(MusicBrainz, 무료·키 없음)
// GET /api/music/release?a=아티스트&al=앨범&y=연도&n=곡 수&s=1(7인치 싱글)
//   → { ok: 1, rid, cat, lab, ctry, date, bc, fmt, media, st, pos: ['A1', ...], tt: [곡 이름], len: [ms], wr: [['작곡가', ...]], pub: [['퍼블리셔']] }
//   → { none: 1 }  (MusicBrainz가 이 앨범을 모름 = 화면이 T/L/L Records 하우스 라벨로)
//   바이닐판이 없으면 CD·디지털 발매판으로 채우고 nv: 1(라벨 정보만 쓴다)
//   → 503 { retry: 1 } (MusicBrainz가 바쁨, 화면이 잠깐 쉬었다 다시)
// MusicBrainz는 초당 1번 정도만 받는다: 찾기 1번 + 크레딧 1번(1.1초 쉬고). Workers 캐시 30일(없음 7일)
import { json } from './util.js';

const UA = 'TLL-turntable/1.0 (personal music app)';
const VER = 'v2';
const MB = 'https://musicbrainz.org/ws/2/';
export const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// Spotify 앨범 이름의 꼬리표(Remastered 2009, Deluxe Edition, - 2015 Remaster)를 뗀다
export const bare = (s) => String(s || '')
  .replace(/\s*[([][^)\]]*(remaster|deluxe|edition|version|anniversary|expanded|mono|stereo|bonus|reissue|live|feat)[^)\]]*[)\]]/gi, '')
  .replace(/\s+-\s+.*(remaster|deluxe|edition|version|anniversary|expanded|mono|stereo|bonus|reissue).*$/i, '')
  .trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isVinyl = (m) => /vinyl/i.test((m && m.format) || '');

// 제목 비교: 꼬리표·따옴표·기호를 뗀 뒤 같거나, 한쪽이 다른 쪽을 품음(4자 이상) — "NewJeans 2nd EP 'Get Up'" ↔ "Get Up"
export function titleFit(x, al) {
  const t = norm(bare(x)), A = norm(bare(al)), A0 = norm(al), t0 = norm(x);
  if (!t || !A) return 0;
  if (t === A || t === A0 || t0 === A0) return 2;
  const [s1, l1] = t.length < A.length ? [t, A] : [A, t];
  return s1.length >= 4 && l1.includes(s1) ? 1 : 0;
}
// 찾기 결과에서 고르기: 제목·아티스트가 맞는 판 중 바이닐 · 공식 발매 · 카탈로그 번호 있음 · 곡 수가 가까움 · 가장 이른 것(오리지널 프레스)
// arid가 있으면 아티스트는 id로 맞춤(한글 이름 '아이유' ↔ 판에 찍힌 'IU'). any = 바이닐이 아니어도 고름(바이닐이 있으면 늘 바이닐 먼저)
export function pickRelease(list, { a, al, n, single, arid, any }) {
  const A = norm(a);
  const vinyl = (r) => { const m = r.media || []; return m.length > 0 && m.every(isVinyl); };
  const cand = (list || []).filter((r) => {
    if (!r || (r.score || 0) < (arid ? 40 : 70)) return false;
    if (!any && !vinyl(r)) return false;
    if (!titleFit(r.title, al) && !titleFit((r['release-group'] || {}).title, al)) return false;
    const cr = r['artist-credit'] || [];
    if (arid) return cr.some((x) => x.artist && x.artist.id === arid);
    const ac = cr.map((x) => norm((x.artist && x.artist.name) || x.name)).join('');
    const an = norm(cr.map((x) => (x.name || '') + (x.joinphrase || '')).join(''));
    return !A || ac.includes(A) || an.includes(A) || (ac && A.includes(ac));
  });
  if (!cand.length) return null;
  const sc = (r) => {
    let s = vinyl(r) ? 200 : 0;
    s += (titleFit(r.title, al) === 2 ? 15 : 0);
    if ((r.status || '') === 'Official') s += 30;
    const li = (r['label-info'] || []).find((x) => x && x['catalog-number'] && !/none/i.test(x['catalog-number']));
    if (li) s += 20;
    const tc = r['track-count'] || 0;
    if (n) s -= Math.min(25, Math.abs(tc - n) * 6);
    const fmt = (r.media || []).map((m) => m.format).join();
    if (single ? /7"/.test(fmt) : /12"/.test(fmt)) s += 10;
    if (!vinyl(r) && /CD/.test(fmt)) s += 5; // 바이닐이 없으면 디지털보다 CD(카탈로그·크레딧이 더 잘 적혀 있음)
    const y = parseInt((r.date || '9999').slice(0, 4), 10) || 9999;
    s -= (y - 1900) * 0.08; // 이른 판을 조금 더
    return s;
  };
  return cand.sort((x, y) => sc(y) - sc(x))[0];
}

// 아티스트 id 찾기: 이름·다른 이름(alias)으로 찾는 artist 검색(판 검색의 artist 칸은 판에 찍힌 이름만 본다)
export function pickArtist(list, a) {
  const A = norm(a);
  const hit = (list || []).filter((x) => (x.score || 0) >= 90).find((x) => [x.name, x['sort-name'], ...(x.aliases || []).map((y) => y.name)].some((nm) => norm(nm) === A));
  return hit ? hit.id : null;
}

// 크레딧: 곡 → 녹음 → 작품(work) → 작곡·작사가
export function creditsOf(rel) {
  const out = { pos: [], tt: [], len: [], wr: [], pub: [] };
  let letters = 0;
  for (const m of rel.media || []) {
    for (const t of m.tracks || []) {
      const num = String(t.number || t.position || '').trim();
      if (/^[A-Z]/i.test(num)) letters++;
      out.pos.push(num.toUpperCase().slice(0, 4));
      out.tt.push(String(t.title || '').slice(0, 120));
      out.len.push(t.length || (t.recording && t.recording.length) || 0);
      const names = [], pubs = [];
      for (const r of (t.recording && t.recording.relations) || []) {
        if (r.type !== 'performance' || !r.work) continue;
        for (const w of r.work.relations || []) {
          if (w.type === 'publishing' && w.label) { const pn = String(w.label.name || '').slice(0, 40); if (pn && !pubs.includes(pn)) pubs.push(pn); continue; }
          if (!['composer', 'writer', 'lyricist'].includes(w.type) || !w.artist) continue;
          const nm = String(w.artist.name || '').slice(0, 40);
          if (nm && !names.includes(nm)) names.push(nm);
        }
      }
      out.wr.push(names.slice(0, 4)); out.pub.push(pubs.slice(0, 2));
    }
  }
  if (letters < out.pos.length) out.pos = null; // A1·B1처럼 면 글자가 없으면 면은 화면이 나눔
  return out;
}

async function mb(path, again = true) {
  const o = await mb1(path);
  if (o.err === 503 && again) { await sleep(1500); return mb1(path); } // 바쁘면 한 번 더
  return o;
}
async function mb1(path) {
  let r;
  try { r = await fetch(MB + path, { headers: { 'User-Agent': UA, Accept: 'application/json' } }); }
  catch (err) { return { err: 502 }; }
  if (r.status === 503 || r.status === 429) return { err: 503 };
  if (r.status === 404) return { j: null };
  if (!r.ok) return { err: 502 };
  return { j: await r.json().catch(() => null) };
}

export async function releaseApi(req) {
  const u = new URL(req.url).searchParams;
  const a = (u.get('a') || '').trim().slice(0, 120), al = (u.get('al') || '').trim().slice(0, 200);
  const n = Math.max(0, Math.min(500, parseInt(u.get('n') || '0', 10) || 0)), single = u.get('s') === '1';
  if (!al) return json({ error: 'Album name required' }, 400);
  const cache = typeof caches !== 'undefined' && caches.default;
  const key = new Request(`https://release.cache/${VER}?a=${encodeURIComponent(norm(a))}&al=${encodeURIComponent(norm(al))}&n=${n}&s=${single ? 1 : 0}`);
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  const esc = (s) => s.replace(/["\\]/g, ' ');
  const title = bare(al) || al, a0 = a.split(',')[0].trim();
  const VIN = ' AND (format:"12\\" Vinyl" OR format:"Vinyl" OR format:"10\\" Vinyl" OR format:"7\\" Vinyl")'; // 형식 칸은 통째로 맞춰야 해서 넷 다
  const who = a0 ? ` AND (artist:"${esc(a0)}" OR artistname:"${esc(a0)}")` : '';
  const opt = { a: a0, al, n, single };
  // 1) 이름 그대로 바이닐판
  const s1 = await mb('release?fmt=json&limit=50&query=' + encodeURIComponent(`release:"${esc(title)}"` + who + VIN));
  if (s1.err) return json({ error: 'MusicBrainz', retry: s1.err === 503 ? 1 : 0 }, s1.err);
  let pick = pickRelease(s1.j && s1.j.releases, opt);
  // 2) 못 찾으면 아티스트 id로(한글 이름·다른 표기) 그 아티스트의 판 전부에서 제목을 느슨하게 맞춤. 바이닐이 없으면 CD·디지털
  if (!pick && a0) {
    await sleep(1100);
    const s2 = await mb('artist?fmt=json&limit=5&query=' + encodeURIComponent(`artist:"${esc(a0)}" OR alias:"${esc(a0)}"`));
    if (s2.err) return json({ error: 'MusicBrainz', retry: s2.err === 503 ? 1 : 0 }, s2.err);
    const arid = pickArtist(s2.j && s2.j.artists, a0);
    const words = norm(title).length >= 4 ? ` AND (release:"${esc(title)}" OR release:(${esc(title).toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\b(and|or|not|to)\b/g, ' ').trim() || '""'}))` : ` AND release:"${esc(title)}"`;
    await sleep(1100);
    const s3 = await mb('release?fmt=json&limit=100&query=' + encodeURIComponent((arid ? `arid:${arid}` : `(artist:"${esc(a0)}" OR artistname:"${esc(a0)}")`) + words));
    if (s3.err) return json({ error: 'MusicBrainz', retry: s3.err === 503 ? 1 : 0 }, s3.err);
    pick = pickRelease(s3.j && s3.j.releases, { ...opt, arid, any: true });
  }
  let body;
  if (!pick) body = { none: 1 };
  else {
    const li = (pick['label-info'] || []).find((x) => x && x['catalog-number'] && !/none/i.test(x['catalog-number'])) || (pick['label-info'] || [])[0] || {};
    body = {
      ok: 1, rid: pick.id,
      cat: String(li['catalog-number'] || '').slice(0, 30),
      lab: String((li.label && li.label.name) || '').replace(/^\[no label\]$/i, '').slice(0, 60),
      ctry: String(pick.country || '').slice(0, 4), date: String(pick.date || '').slice(0, 10), bc: String(pick.barcode || '').slice(0, 20),
      fmt: (pick.media || []).map((m) => m.format).join(' + ').slice(0, 60), media: (pick.media || []).length,
      nv: (pick.media || []).every(isVinyl) && (pick.media || []).length ? 0 : 1,
      st: String((pick['release-group'] && (pick['release-group']['secondary-types'] || []).join(',')) || '').slice(0, 60),
      pos: null, tt: [], len: [], wr: [], pub: [],
    };
    await sleep(1000);
    const path = 'release/' + pick.id + '?fmt=json&inc=recordings+labels+work-rels+recording-level-rels+work-level-rels+artist-rels+label-rels';
    const s4 = await mb(path);
    if (s4.j) Object.assign(body, creditsOf(s4.j));
    else body.partial = 1; // 크레딧을 못 받음(바쁨): 한 시간만 두고 다시
  }
  const res = json(body);
  res.headers.set('Cache-Control', 'public, max-age=' + (body.partial ? 3600 : body.ok ? 2592000 : 604800));
  if (cache) await cache.put(key, res.clone());
  return res;
}
