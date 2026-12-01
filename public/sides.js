/* 판 면 나누기(A면/B면…) — 화면(index.html)·3D(deck3d.js)·테스트(test/sides.mjs)가 같이 쓴다
   - 실제 바이닐 발매판(MusicBrainz)의 곡 번호가 A1·A2·B1…이고 곡 수가 같으면 그 면 그대로
   - 아니면 곡 길이로 나눈다: 한 면 22분(7인치 7분 30초) 안팎, 면 수는 짝수(2면 = LP 한 장, 4면 = 2LP …), 곡 순서 그대로 이어 붙여 가장 긴 면이 가장 짧게
   - 한 곡짜리 · 면이 6개(3LP)를 넘는 긴 플레이리스트는 나누지 않는다(한 면으로 이어 듣기)
   plan = { sides: [{ n: 'A', i0, i1, ms }], one } — i0 ≤ 곡 번호 < i1 */
(function (root) {
  const LETTERS = 'ABCDEF';
  const CAP_LP = 22 * 60000, CAP_7 = 7.5 * 60000, MAX_SIDES = 6;

  function fromPos(durs, pos) {
    if (!pos || pos.length !== durs.length) return null;
    const sides = [];
    for (let i = 0; i < pos.length; i++) {
      const m = /^([A-Z])/.exec(String(pos[i] || '').toUpperCase()); if (!m) return null;
      const L = m[1], last = sides[sides.length - 1];
      if (!last || last.n !== L) {
        if (last && L <= last.n) return null; // 면 글자가 뒤섞여 있으면 믿지 않는다
        sides.push({ n: L, i0: i, i1: i + 1, ms: 0 });
      } else last.i1 = i + 1;
      sides[sides.length - 1].ms += durs[i] || 0;
    }
    if (sides.length > MAX_SIDES) return null;
    // 글자는 A부터 차례로(MusicBrainz가 C·D면만 있는 판도 있음)
    sides.forEach((s, k) => { s.n = LETTERS[k]; });
    return sides;
  }

  // 순서를 지키며 k묶음으로: 가장 긴 묶음이 가장 짧게(동적 계획법)
  function partition(durs, k) {
    const n = durs.length, pre = [0];
    for (const d of durs) pre.push(pre[pre.length - 1] + (d || 0));
    const sum = (a, b) => pre[b] - pre[a];
    const INF = 1e18, best = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(INF)), cut = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
    best[0][0] = 0;
    for (let j = 1; j <= k; j++) {
      for (let i = j; i <= n; i++) {
        for (let p = j - 1; p < i; p++) {
          const v = Math.max(best[j - 1][p], sum(p, i));
          // 같으면 앞면을 조금 더 길게(실제 판도 A면이 대개 길다)
          if (v < best[j][i] || (v === best[j][i] && p > cut[j][i])) { best[j][i] = v; cut[j][i] = p; }
        }
      }
    }
    const out = []; let i = n;
    for (let j = k; j >= 1; j--) { const p = cut[j][i]; out.unshift([p, i]); i = p; }
    return out;
  }

  function plan(durs, opt) {
    const o = opt || {};
    const d = (durs || []).map((x) => Math.max(0, +x || 0));
    const n = d.length, total = d.reduce((x, y) => x + y, 0);
    const one = () => ({ sides: [{ n: 'A', i0: 0, i1: n, ms: total }], one: true });
    if (n <= 1) return one();
    const real = fromPos(d, o.pos);
    if (real && real.length > 1) return { sides: real, one: false, real: true };
    const cap = o.single ? CAP_7 : CAP_LP;
    let k = Math.max(2, 2 * Math.ceil(total / (2 * cap)));
    if (k > MAX_SIDES) return one();
    k = Math.min(k, n);
    const sides = partition(d, k).map(([i0, i1], j) => ({ n: LETTERS[j], i0, i1, ms: d.slice(i0, i1).reduce((x, y) => x + y, 0) }));
    return { sides, one: false };
  }

  const sideOf = (p, i) => {
    if (!p || i < 0) return 0;
    const k = p.sides.findIndex((s) => i >= s.i0 && i < s.i1);
    return k < 0 ? 0 : k;
  };
  // 면의 소리 홈이 차지하는 폭(바깥 홈 ~ 가장 안쪽 홈 중 몇 할): 면이 짧으면 홈이 바깥에만 있고 안쪽이 넓게 빈다(실제 판처럼)
  const fill = (ms, single) => Math.max(0.28, Math.min(1, ms / (single ? CAP_7 * 1.05 : 24 * 60000)));
  // 그 면 안에서 곡마다 시작 위치(0~1)
  function starts(p, side, durs) {
    const s = p && p.sides[side]; if (!s || !s.ms) return [];
    const out = []; let acc = 0;
    for (let i = s.i0; i < s.i1; i++) { out.push(acc / s.ms); acc += durs[i] || 0; }
    return out;
  }
  // 면 안 진행(0~1): 곡 번호 i, 그 곡에서 pos ms
  function progress(p, i, pos, durs) {
    const s = p && p.sides[sideOf(p, i)]; if (!s || !s.ms) return 0;
    let acc = 0; for (let k = s.i0; k < i; k++) acc += durs[k] || 0;
    return Math.max(0, Math.min(1, (acc + (pos || 0)) / s.ms));
  }

  root.TLLSides = { plan, sideOf, fill, starts, progress, CAP_LP, CAP_7 };
})(typeof globalThis !== 'undefined' ? globalThis : this);
