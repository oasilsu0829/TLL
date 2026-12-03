// 음악 크레이트 합치기 검증: node test/music.mjs
import assert from 'node:assert/strict';
import '../public/merge.js';
const { clean, merge } = globalThis.MusicMerge;

const A1 = { id: '4aawyAB9vmqN3uQ7FjRGTy', name: 'Global Warming', artist: 'Pitbull', img: 'https://i.scdn.co/image/x', year: '2012', n: 18 };
const A2 = { id: '1A2GTWGtFfWp7KSQTwWOyo', name: 'Vulnicura', artist: 'Björk', img: 'javascript:alert(1)', n: 9 };
const seed = () => clean({ crates: { 'c-main': { id: 'c-main', name: '내 크레이트', u: 0, albums: [] } } });

// 앨범 정리: 이상한 id·주소는 빠지고 uri는 id로 만든다
let d = clean({ crates: { 'c-main': { name: 'x', u: 1, albums: [A1, A2, A1, { id: '../evil' }] } } });
assert.equal(d.crates['c-main'].albums.length, 2);
assert.equal(d.crates['c-main'].albums[0].uri, 'spotify:album:' + A1.id);
assert.equal(d.crates['c-main'].albums[1].img, '');

// 두 기기에서 다른 크레이트를 고치면 둘 다 남는다
let p = seed(), q = seed();
p.crates['c-main'] = { ...p.crates['c-main'], albums: [A1], u: 100 };
q.crates['c-jazz'] = { id: 'c-jazz', name: '재즈', o: 1, u: 200, albums: [A2] };
let m = merge(clean(p), clean(q));
assert.equal(m.crates['c-main'].albums.length, 1);
assert.equal(m.crates['c-jazz'].name, '재즈');
assert.deepEqual(merge(clean(q), clean(p)), m, '순서를 바꿔도 같다');

// 같은 크레이트는 늦게 고친 쪽, 지운 것은 기본 크레이트(u: 0)를 이긴다
p = seed(); q = seed();
p.crates['c-main'] = { id: 'c-main', del: 1, u: 500 };
assert.equal(merge(q, clean(p)).crates['c-main'].del, 1);

// 시계가 앞선 기기는 now + 5분으로 눌린다. 오래된 지운 표시는 치운다
const now = 1e12;
d = clean({ crates: { a: { name: 'a', u: now + 9e9, albums: [] }, b: { del: 1, u: now - 200 * 864e5 } } }, now);
assert.equal(d.crates.a.u, now + 300000);
assert.ok(!('b' in d.crates));
// 플레이리스트도 꽂을 수 있다
d = clean({ crates: { a: { name: 'a', u: 1, albums: [{ k: 'pl', id: '37i9dQZF1DXcBWIGoYBM5M', name: 'Today', artist: 'Spotify', n: 50 }, A1] } } });
assert.equal(d.crates.a.albums[0].k, 'pl');
assert.equal(d.crates.a.albums[0].uri, 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M');
assert.ok(!('k' in d.crates.a.albums[1]));
// 들은 횟수 p는 남고, 0이면 빠진다
d = clean({ crates: { a: { name: 'a', u: 1, albums: [{ ...A1, p: 7 }, { ...A2, p: 0 }] } } });
assert.equal(d.crates.a.albums[0].p, 7);
assert.ok(!('p' in d.crates.a.albums[1]));

// 잡지: 뜯은 호는 합집합(이른 시각), 부록 플레이리스트는 먼저 있던 쪽(a)이 이긴다. 비어 있으면 mag 키가 없다
assert.ok(!('mag' in clean({})));
const P1 = { id: '37i9dQZF1DXcBWIGoYBM5M', name: 'Drop Vol.01 부록', n: 5 }, P2 = { id: '1A2GTWGtFfWp7KSQTwWOyo', name: 'Drop Vol.01 부록', n: 5 };
const ma = clean({ crates: {}, mag: { opened: { 'drop-01': 300, 'fb-01': 100 }, pl: { 'drop-01': P1 } } });
const mb = clean({ crates: {}, mag: { opened: { 'drop-01': 200, 'cy-01': 50, '../x': 1 }, pl: { 'drop-01': P2, 'fb-01': { id: 'bad' } } } });
m = merge(ma, mb);
assert.deepEqual(m.mag.opened, { 'drop-01': 200, 'fb-01': 100, 'cy-01': 50 });
assert.equal(m.mag.pl['drop-01'].id, P1.id);
assert.ok(!('fb-01' in m.mag.pl));
// 같은 잡지 부록 LP가 id만 다르게 여러 장 꽂혀 있으면 앞 것 하나만 남는다(다른 잡지·다른 호는 그대로)
d = clean({ crates: { 'c-pub-drop': { name: 'x', u: 1, albums: [{ k: 'pl', m: 'drop', ...P1 }, { k: 'pl', m: 'drop', ...P2 }, { k: 'pl', m: 'drop', id: '5bbwyAB9vmqN3uQ7FjRGTz', name: 'Drop Vol.02 부록' }, A1] } } });
assert.deepEqual(d.crates['c-pub-drop'].albums.map((x) => x.id), [P1.id, '5bbwyAB9vmqN3uQ7FjRGTz', A1.id]);
// 폴더: 크레이트처럼 늦게 고친 쪽, 크레이트의 f는 폴더 id·'' 만 남는다
d = clean({ folders: { 'f-tll': { name: 'T/L/L', u: 0 }, 'f-x': { name: '여름', o: 2, u: 10 }, '../bad': { name: 'x' } }, crates: { a: { name: 'a', u: 1, f: 'f-x', albums: [] }, b: { name: 'b', u: 1, f: '', albums: [] }, c: { name: 'c', u: 1, f: '<x>', albums: [] }, e: { name: 'e', u: 1, albums: [] } } });
assert.deepEqual(Object.keys(d.folders).sort(), ['f-tll', 'f-x']);
assert.equal(d.crates.a.f, 'f-x'); assert.equal(d.crates.b.f, ''); assert.ok(!('f' in d.crates.c)); assert.ok(!('f' in d.crates.e));
p = clean({ folders: { 'f-x': { name: '여름', u: 10 } } }); q = clean({ folders: { 'f-x': { name: '겨울', u: 20 }, 'f-tll': { del: 1, u: 30 } } });
m = merge(p, q);
assert.equal(m.folders['f-x'].name, '겨울'); assert.equal(m.folders['f-tll'].del, 1);
assert.deepEqual(merge(q, p), m, '폴더도 순서를 바꿔도 같다');
assert.ok(!('folders' in clean({ crates: {} })));
console.log('music merge ok');

// 좋아요(2026-11-30): 항목마다 u 늦은 쪽, 지움(v 0)도 이긴다, 이상한 색·id는 거름
{
  const T1 = '11dFghVXANMlKmJXsNCbNl', T2 = '7ouMYWpwJ422jRcDASZB7P';
  const p1 = clean({ crates: {}, likes: { t: { [T1]: { v: 1, u: 100, a: 7, c: 'red', n: '곡', ar: '가수' }, '../x': { v: 1, u: 1 } }, a: { [A1.id]: { v: 1, u: 50, a: 1, c: '#AABBCC' } } } });
  assert.equal(p1.likes.t[T1].c, '#2f9fd8');
  assert.ok(p1.likes.t[T1].a < 6.2832);
  assert.ok(!('../x' in p1.likes.t));
  assert.equal(p1.likes.a[A1.id].c, '#aabbcc');
  const q1 = clean({ crates: {}, likes: { t: { [T1]: { v: 0, u: 200 }, [T2]: { v: 1, u: 10, a: 0, c: '#000000' } } } });
  const m1 = merge(p1, q1);
  assert.equal(m1.likes.t[T1].v, 0);
  assert.equal(m1.likes.t[T2].v, 1);
  assert.equal(m1.likes.a[A1.id].v, 1);
  assert.deepEqual(merge(q1, p1).likes, m1.likes);
  // 오래된 지움 표시는 now가 있으면 치운다
  const nw = 1e12, o = clean({ crates: {}, likes: { t: { [T1]: { v: 0, u: nw - 100 * 864e5 } } } }, nw);
  assert.ok(!o.likes);
}

// 곡 재생목록(2026-12-03): 목록마다 u 늦은 쪽, 지움도 이김, 겹친 곡·이상한 id는 거름
{
  const T1 = '11dFghVXANMlKmJXsNCbNl', T2 = '7ouMYWpwJ422jRcDASZB7P';
  const p2 = clean({ crates: {}, lists: { 'l-a': { name: '운동', u: 10, items: [{ id: T1, n: '곡', ar: '가수', img: 'javascript:x', ms: 200000 }, { id: T1 }, { id: '../x' }] }, '../bad': { name: 'x', u: 1 } } });
  assert.deepEqual(Object.keys(p2.lists), ['l-a']);
  assert.equal(p2.lists['l-a'].items.length, 1);
  assert.equal(p2.lists['l-a'].items[0].img, '');
  const q2 = clean({ crates: {}, lists: { 'l-a': { name: '운동2', u: 20, items: [{ id: T2 }] }, 'l-b': { del: 1, u: 5 } } });
  const m2 = merge(p2, q2);
  assert.equal(m2.lists['l-a'].name, '운동2');
  assert.deepEqual(m2.lists['l-a'].items.map((x) => x.id), [T2]);
  assert.equal(m2.lists['l-b'].del, 1);
  assert.deepEqual(merge(q2, p2).lists, m2.lists);
  assert.ok(!('lists' in clean({ crates: {} })));
  console.log('song lists ok');
}
