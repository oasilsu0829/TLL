// 판 면 나누기 · 바이닐 발매판 고르기 검증: node test/sides.mjs
import assert from 'node:assert/strict';
import '../public/sides.js';
import { pickRelease, creditsOf, bare, titleFit, pickArtist } from '../src/release.js';
const { plan, sideOf, fill, starts, progress, discOf, nextMusic } = globalThis.TLLSides;
const min = 60000;

// 40분 앨범 10곡(4분씩) → 2면 5곡씩
let p = plan(new Array(10).fill(4 * min));
assert.equal(p.sides.length, 2);
assert.deepEqual(p.sides.map((s) => [s.n, s.i0, s.i1]), [['A', 0, 5], ['B', 5, 10]]);
// 순서는 그대로, 가장 긴 면이 가장 짧게
p = plan([10 * min, 2 * min, 2 * min, 2 * min, 10 * min]);
assert.deepEqual(p.sides.map((s) => [s.i0, s.i1]), [[0, 3], [3, 5]]); // 둘 다 14분이면 A면을 길게
assert.equal(Math.max(...p.sides.map((s) => s.ms)), 14 * min);
// 70분 → 음악 3면(24분 기준) + D면 에칭(펭귄)
p = plan(new Array(14).fill(5 * min));
assert.deepEqual(p.sides.map((s) => s.n), ['A', 'B', 'C', 'D']);
assert.equal(p.sides[3].etched, true); assert.equal(p.sides[3].ms, 0);
assert.deepEqual(p.sides.slice(0, 3).map((s) => s.i1 - s.i0), [5, 5, 4]); // 25 · 25 · 20분
assert.equal(nextMusic(p, 1), 2); assert.equal(nextMusic(p, 2), -1);
assert.deepEqual([0, 1, 2, 3].map(discOf), [0, 0, 1, 1]);
// 90분 → 4면, 어느 면도 치우치지 않게(가장 긴 면 − 가장 짧은 면 ≤ 한 곡)
p = plan([3, 9, 4, 4, 8, 3, 7, 5, 6, 4, 9, 3, 6, 5, 7, 7].map((x) => x * min));
assert.equal(p.sides.length, 4); assert.ok(!p.sides.some((s) => s.etched));
{ const ms = p.sides.map((s) => s.ms / min); assert.ok(Math.max(...ms) - Math.min(...ms) <= 9, String(ms)); }
// 끝 곡이 아주 짧아도 마지막 면만 쪼그라들지 않음(가장 긴 면만 줄이던 예전 기준은 [20,20,20,5] 같은 꼴이 나왔음)
p = plan([10, 10, 10, 10, 10, 10, 2, 3].map((x) => x * min));
{ const mu = p.sides.filter((s) => !s.etched); assert.equal(mu.length, 3); const ms = mu.map((s) => s.ms / min); assert.ok(Math.min(...ms) >= 15, String(ms)); }
// 3시간 플레이리스트 → 나누지 않음
p = plan(new Array(60).fill(3 * min));
assert.equal(p.one, true); assert.equal(p.sides.length, 1);
// 한 곡짜리 → 한 면
assert.equal(plan([5 * min]).one, true);
// 7인치 싱글 두 곡 → A면 B면
p = plan([3 * min, 3.5 * min], { single: true });
assert.deepEqual(p.sides.map((s) => [s.n, s.i0, s.i1]), [['A', 0, 1], ['B', 1, 2]]);
// 실제 발매판의 A1·B1을 그대로(곡 수가 같을 때만)
p = plan([9 * min, 9.5 * min, 5.5 * min, 11.5 * min, 9.4 * min], { pos: ['A1', 'A2', 'A3', 'B1', 'B2'] });
assert.equal(p.real, true);
assert.deepEqual(p.sides.map((s) => [s.i0, s.i1]), [[0, 3], [3, 5]]);
assert.equal(plan([1, 2, 3], { pos: ['A1', 'B1'] }).real, undefined); // 곡 수가 다르면 길이로
assert.equal(plan([min, min, min], { pos: ['B1', 'A1', 'A2'] }).real, undefined); // 뒤섞인 면은 안 믿음
// 실제 발매판이 3면이면 D면 에칭을 붙임
p = plan([min, min, min], { pos: ['A1', 'B1', 'C1'] });
assert.deepEqual(p.sides.map((s) => s.n + (s.etched ? '*' : '')), ['A', 'B', 'C', 'D*']);
// C·D면만 있는 판도 A부터
p = plan([min, min, min, min], { pos: ['C1', 'C2', 'D1', 'D2'] });
assert.deepEqual(p.sides.map((s) => s.n), ['A', 'B']);
// 곡 → 면, 면 안 진행, 시작 위치
p = plan(new Array(6).fill(4 * min));
assert.equal(sideOf(p, 2), 0); assert.equal(sideOf(p, 3), 1); assert.equal(sideOf(p, -1), 0);
assert.equal(progress(p, 4, 2 * min, new Array(6).fill(4 * min)), 0.5);
assert.deepEqual(starts(p, 1, new Array(6).fill(4 * min)).map((x) => +x.toFixed(3)), [0, 0.333, 0.667]);
// 홈 폭: 짧은 면은 좁게(최소 28%), 24분이면 꽉
assert.equal(fill(24 * min), 1); assert.equal(fill(2 * min), 0.28); assert.ok(fill(12 * min) > 0.45 && fill(12 * min) < 0.55);

// 바이닐 발매판 고르기
assert.equal(bare('Kind of Blue (Legacy Edition)'), 'Kind of Blue');
assert.equal(bare('Abbey Road (Remastered 2009)'), 'Abbey Road');
assert.equal(bare('Rumours - 2004 Remaster'), 'Rumours');
const R = (o) => ({ score: 100, title: 'Kind of Blue', status: 'Official', 'artist-credit': [{ name: 'Miles Davis', artist: { name: 'Miles Davis' } }], media: [{ format: '12" Vinyl' }], 'track-count': 5, 'label-info': [{ 'catalog-number': 'X 1' }], ...o });
const list = [R({ id: 'cd', media: [{ format: 'CD' }] }), R({ id: 'new', date: '2015' }), R({ id: 'orig', date: '1959-08-17' }), R({ id: 'promo', status: 'Promotion', date: '1950' }), R({ id: 'other', title: 'Sketches of Spain' })];
assert.equal(pickRelease(list, { a: 'Miles Davis', al: 'Kind of Blue (Legacy Edition)', n: 5 }).id, 'orig');
assert.equal(pickRelease(list, { a: 'Someone Else', al: 'Kind of Blue', n: 5 }), null);
assert.equal(pickRelease([R({ id: 'cd', media: [{ format: 'CD' }] })], { a: 'Miles Davis', al: 'Kind of Blue', n: 5 }), null);
// 바이닐이 없으면 any로 CD를 고름, 바이닐이 있으면 늘 바이닐 먼저
assert.equal(pickRelease([R({ id: 'cd', media: [{ format: 'CD' }] })], { a: 'Miles Davis', al: 'Kind of Blue', n: 5, any: true }).id, 'cd');
assert.equal(pickRelease([R({ id: 'cd', media: [{ format: 'CD' }], date: '1950' }), R({ id: 'lp', date: '2015' })], { a: 'Miles Davis', al: 'Kind of Blue', n: 5, any: true }).id, 'lp');
// 제목 느슨하게: 꼬리표·따옴표, 한쪽이 품음(4자 이상), 짧은 제목은 같아야
assert.equal(titleFit('Get Up', "NewJeans 2nd EP 'Get Up'"), 1);
assert.equal(titleFit('Kind of Blue', 'Kind of Blue (Legacy Edition)'), 2);
assert.equal(titleFit('23', '23'), 2);
assert.equal(titleFit('123', '23'), 0);
assert.equal(titleFit('Sketches of Spain', 'Kind of Blue'), 0);
// 아티스트 id: 한글 이름이 다른 이름(alias)에 있으면 그 id, 판 credit의 표기('IU')와 달라도 arid로 맞춤
const ART = [{ id: 'iu', score: 100, name: 'IU', 'sort-name': 'IU', aliases: [{ name: '아이유' }] }, { id: 'x', score: 95, name: 'Iuu' }];
assert.equal(pickArtist(ART, '아이유'), 'iu');
assert.equal(pickArtist(ART, '혁오'), null);
const IU = (o) => ({ score: 60, title: 'Palette', status: 'Official', 'artist-credit': [{ name: 'IU', artist: { id: 'iu', name: 'IU' } }], media: [{ format: 'CD' }], 'track-count': 10, ...o });
assert.equal(pickRelease([IU({ id: 'p' }), IU({ id: 'q', 'artist-credit': [{ name: 'Other', artist: { id: 'o', name: 'Other' } }] })], { a: '아이유', al: 'Palette', n: 10, arid: 'iu', any: true }).id, 'p');
// 크레딧: 곡 → 녹음 → 작품 → 작곡가, 면 글자가 없으면 pos null
const rel = { media: [{ tracks: [
  { number: 'A1', title: 'So What', length: 545000, recording: { relations: [{ type: 'performance', work: { relations: [{ type: 'composer', artist: { name: 'Miles Davis' } }] } }] } },
  { number: 'B1', title: 'All Blues', length: 693000, recording: { relations: [{ type: 'performance', work: { relations: [{ type: 'composer', artist: { name: 'Miles Davis' } }, { type: 'lyricist', artist: { name: 'Oscar Brown Jr.' } }, { type: 'arranger', artist: { name: 'X' } }, { type: 'publishing', label: { name: 'Jazz Horn Music' } }] } }] } },
] }] };
let c = creditsOf(rel);
assert.deepEqual(c.pos, ['A1', 'B1']); assert.deepEqual(c.wr, [['Miles Davis'], ['Miles Davis', 'Oscar Brown Jr.']]);
assert.deepEqual(c.pub, [[], ['Jazz Horn Music']]);
c = creditsOf({ media: [{ tracks: [{ number: '1', title: 'a' }, { number: '2', title: 'b' }] }] });
assert.equal(c.pos, null);
console.log('sides ok');
