/* KoiPond — T/L/L 사이드바 연못(가로 화면에서 사이드바가 열린 동안 오른쪽 칸을 덮음). 의존성 없음.
   v1.36: 주변 연기 유리에 맞춘 차분한 연못. 물빛은 앨범 색(setTint)과 계절을 섞은 낮은 채도, 바닥·나무 그늘은 저해상도로 그려 키운 흐림,
   물고기는 빛남 없이 매트하게 + 물 한 겹(veil)으로 가라앉힘. 계절은 물 위 몇 개만(봄 꽃잎 · 여름 연잎 · 가을 잎 · 겨울 살얼음·눈).
   랙: 매 프레임 shadowBlur·그라데이션 생성 없음(그림자 = 1/4 그림판을 키움, 무늬·꽃잎·잎·연잎 = 미리 그린 그림), 커스틱은 1/6 해상도로 두 프레임에 한 번,
   낟알·비네팅은 배경에 구움, 30fps 상한, 그리기가 느리면 해상도를 1배로 낮춤.
   v1.36: 잉어 대신 펭귄(황제펭귄 둘 + 젠투펭귄 하나)이 헤엄침. 예전 잉어는 animal:'koi'(localStorage tll.pondAnimal = 'koi').
   KoiPond.mount(canvas, {season, playing, active, animal:'peng'|'koi', tint:{colors:[hex,hex,hex], light}}) -> {setPlaying, setActive, setSeason, setTint, destroy}
   KoiPond.seasonOf(date) : 3-5 봄, 6-8 여름, 9-11 가을, 12-2 겨울 */
(function () {
  'use strict';
  var TAU = Math.PI * 2, PI = Math.PI;
  function R(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function adiff(a, b) { var d = b - a; while (d > PI) d -= TAU; while (d < -PI) d += TAU; return d; }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function seeded(seed) { var s = seed >>> 0 || 7; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
  function seasonOf(d) {
    var m = (d || new Date()).getMonth() + 1;
    return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
  }
  function now() { return window.performance ? performance.now() : Date.now(); }

  /* ---------- 색 ---------- */
  function hexRgb(h) { h = (h || '').replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; var n = parseInt(h, 16); return isNaN(n) || h.length !== 6 ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgbHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
    if (mx !== mn) { var d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, s, l];
  }
  function hslRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
    if (!s) return [l * 255, l * 255, l * 255];
    var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  function css(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a === undefined ? 1 : a) + ')'; }
  function hsla(h, s, l, a) { return css(hslRgb(h, clamp(s, 0, 1), clamp(l, 0, 1)), a); }
  function hueMix(a, b, t) { return a + adiff(a, b) * t; }

  /* ---------- 물고기 ---------- */
  function Fish(o) {
    this.len = o.len; this.N = 16; this.seg = o.len / (this.N - 1); this.wMax = o.len * 0.12;
    this.h = o.h; this.wander = o.h; this.phase = R(0, TAU); this.speed = o.len * 0.18;
    this.look = o.look; this.boost = 0; this.target = null; this.wakeT = R(0, .5); this.orbit = o.orbit || 1; this.top = o.top || 0;
    /* 펭귄: 실제 비율(부리 밑~꼬리 = len, 몸 폭 .34 len, 머리 폭은 몸의 절반, 날개 .29 len, 부리 .07~.1 len).
       몸은 굽지 않는 어뢰, 날개로 몇 번 저은 뒤 미끄러짐(burst ↔ glide), 돌 땐 몸을 기울여 바깥쪽 흰 배가 보임(roll) */
    this.peng = !!o.look.peng;
    if (this.peng) { this.wMax = o.len * (o.look.wk || .18); this.stroke = R(0, TAU); this.flapK = 0; this.burst = false; this.bt = R(.5, 2); this.bubT = 0; this.roll = 0; }
    this.pts = [];
    for (var i = 0; i < this.N; i++) this.pts.push({ x: o.x - Math.cos(o.h) * this.seg * i, y: o.y - Math.sin(o.h) * this.seg * i });
    this.blobs = [];
    var rnd = seeded(o.seed || 3), ps = o.look.patches || [];
    for (var p = 0; p < ps.length; p++) {
      var P = ps[p], n = P.n || 3;
      for (var k = 0; k < n; k++) this.blobs.push({ t: P.t + (rnd() - .5) * P.r * .1, s: P.s, b: (rnd() - .5) * P.r * .9, r: P.r * (.55 + rnd() * .35), c: P.c || 0 });
    }
  }
  function lerpT(T, t) {
    for (var k = 1; k < T.length; k++) if (t <= T[k][0]) { var A = T[k - 1], B = T[k], u = (t - A[0]) / (B[0] - A[0]); u = u * u * (3 - 2 * u); return A[1] + (B[1] - A[1]) * u; }
    return T[T.length - 1][1];
  }
  Fish.prototype.width = function (t) {
    if (this.peng) return this.wMax * lerpT(this.look.pw, t);
    var p = t < 0.27 ? 0.6 + 0.4 * Math.sin(t / 0.27 * PI / 2) : 1 - Math.pow((t - 0.27) / 0.73, 1.2) * 0.9;
    return this.wMax * p;
  };
  Fish.prototype.update = function (dt, W, H, other, act) {
    var p = this.pts[0], hx = Math.cos(this.h), hy = Math.sin(this.h);
    this.wander += R(-1, 1) * dt * 1.5;
    var vx = hx + Math.cos(this.wander) * 0.5, vy = hy + Math.sin(this.wander) * 0.5;
    var m = Math.min(W, H) * 0.24, la = this.len * 0.55, ax = p.x + hx * la, ay = p.y + hy * la, top = this.top * H;
    if (ax < m) vx += (m - ax) / m * 2.4; if (ax > W - m) vx -= (ax - (W - m)) / m * 2.4;
    if (ay < top + m) vy += (top + m - ay) / m * 2.4; if (ay > H - m) vy -= (ay - (H - m)) / m * 2.4;
    if (other) {
      var q = other.pts[0], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d > this.len * 1.9) { vx += dx / d * 0.4; vy += dy / d * 0.4; }
      else if (d < this.len * 0.5) { vx -= dx / d; vy -= dy / d; }
      else { vx += -dy / d * 0.3 * this.orbit; vy += dx / d * 0.3 * this.orbit; }
    }
    if (this.target) {
      var tx = this.target.x - p.x, ty = this.target.y - p.y, td = Math.hypot(tx, ty) || 1;
      this.target.life -= dt;
      if (td < this.wMax * 1.5 || this.target.life <= 0) this.target = null;
      else { vx += tx / td * 2.8; vy += ty / td * 2.8; }
    }
    var want = Math.atan2(vy, vx), turn = (1.1 + this.boost * 1.8) * dt, h0 = this.h;
    this.h += clamp(adiff(this.h, want), -turn, turn);
    if (this.peng && dt > 0) this.roll += (clamp(adiff(h0, this.h) / dt * .9, -1, 1) - this.roll) * Math.min(1, dt * 3);
    this.wander += adiff(this.wander, this.h) * dt * 0.35;
    var pk = 1;
    if (this.peng) {
      this.bt -= dt * Math.max(.5, act);
      if (this.bt < 0) { this.burst = !this.burst; this.bt = this.burst ? R(.8, 1.6) : R(1.4, 3.4); }
      if (this.boost > .3) this.burst = true;
      this.flapK += ((this.burst ? 1 : 0) - this.flapK) * Math.min(1, dt * 5);
      this.stroke += dt * (5.5 + this.boost * 5) * (.25 + this.flapK * .75);
      pk = .6 + this.flapK * .8;
    }
    var tgt = this.len * 0.22 * act * (1 + this.boost * 1.6) * pk;
    this.speed += (tgt - this.speed) * Math.min(1, dt * 1.2);
    this.boost = Math.max(0, this.boost - dt * 0.4);
    this.phase += dt * (1.8 + this.speed / this.len * 8);
    var mh = this.h + Math.sin(this.phase) * (this.peng ? .008 : 0.1), lim = this.peng ? .07 : .3;
    p.x += Math.cos(mh) * this.speed * dt; p.y += Math.sin(mh) * this.speed * dt;
    var P = this.pts;
    for (var i = 1; i < this.N; i++) {
      var a = P[i - 1], b = P[i], ang = Math.atan2(b.y - a.y, b.x - a.x);
      var back = i > 1 ? Math.atan2(a.y - P[i - 2].y, a.x - P[i - 2].x) : mh + PI;
      var dd = adiff(back, ang);
      if (Math.abs(dd) > lim) ang = back + (dd > 0 ? lim : -lim);
      b.x = a.x + Math.cos(ang) * this.seg; b.y = a.y + Math.sin(ang) * this.seg;
    }
  };
  Fish.prototype.geom = function () {
    var N = this.N, P = this.pts, S = [], L = [], Rr = [];
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1), a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)];
      var dx = a.x - b.x, dy = a.y - b.y, l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      var nx = -dy, ny = dx, sw = Math.sin(this.phase - t * 4.2) * this.wMax * (this.peng ? .015 : .5) * t * t;
      var x = P[i].x + nx * sw, y = P[i].y + ny * sw, w = this.width(t);
      S.push({ x: x, y: y, dx: dx, dy: dy, nx: nx, ny: ny, w: w });
      L.push({ x: x + nx * w, y: y + ny * w }); Rr.push({ x: x - nx * w, y: y - ny * w });
    }
    this.g = { S: S, L: L, R: Rr };
  };
  Fish.prototype.at = function (t, s, b) {
    var S = this.g.S, f = clamp(t, 0, 1) * (this.N - 1), i = Math.min(this.N - 2, Math.floor(f)), u = f - i, A = S[i], B = S[i + 1];
    var x = A.x + (B.x - A.x) * u, y = A.y + (B.y - A.y) * u, nx = A.nx + (B.nx - A.nx) * u, ny = A.ny + (B.ny - A.ny) * u, w = A.w + (B.w - A.w) * u;
    var off = s * w + (b || 0) * this.wMax;
    return { x: x + nx * off, y: y + ny * off, w: w, nx: nx, ny: ny, dx: A.dx, dy: A.dy };
  };
  /* k = 폭 배율(숫자 또는 t → 배율), off = 옆으로 민 정도(폭 비율) */
  Fish.prototype.body = function (c, k, off) {
    var g = this.g, S = g.S, L = g.L, Rr = g.R, h = S[0], nl = h.w * (this.peng ? .95 : 1.2), N = this.N, i;
    if ((k && k !== 1) || off) {
      var kf = typeof k === 'function' ? k : function () { return k || 1; };
      L = []; Rr = [];
      for (i = 0; i < N; i++) { var q = S[i], w = q.w * kf(i / (N - 1)), o = (off || 0) * q.w; L.push({ x: q.x + q.nx * (o + w), y: q.y + q.ny * (o + w) }); Rr.push({ x: q.x + q.nx * (o - w), y: q.y + q.ny * (o - w) }); }
      var o0 = (off || 0) * S[0].w;
      h = { x: S[0].x + S[0].nx * o0, y: S[0].y + S[0].ny * o0, dx: S[0].dx, dy: S[0].dy, nx: S[0].nx, ny: S[0].ny, w: S[0].w * kf(0) }; nl = S[0].w * (this.peng ? .95 : 1.2);
    }
    var tx = h.x + h.dx * nl, ty = h.y + h.dy * nl;
    c.moveTo(Rr[0].x, Rr[0].y);
    c.bezierCurveTo(Rr[0].x + h.dx * nl * .8, Rr[0].y + h.dy * nl * .8, tx - h.nx * h.w * .62, ty - h.ny * h.w * .62, tx, ty);
    c.bezierCurveTo(tx + h.nx * h.w * .62, ty + h.ny * h.w * .62, L[0].x + h.dx * nl * .8, L[0].y + h.dy * nl * .8, L[0].x, L[0].y);
    for (i = 0; i < N - 1; i++) c.quadraticCurveTo(L[i].x, L[i].y, (L[i].x + L[i + 1].x) / 2, (L[i].y + L[i + 1].y) / 2);
    c.quadraticCurveTo(L[N - 1].x, L[N - 1].y, S[N - 1].x, S[N - 1].y);
    c.quadraticCurveTo(Rr[N - 1].x, Rr[N - 1].y, (Rr[N - 1].x + Rr[N - 2].x) / 2, (Rr[N - 1].y + Rr[N - 2].y) / 2);
    for (i = N - 2; i > 0; i--) c.quadraticCurveTo(Rr[i].x, Rr[i].y, (Rr[i].x + Rr[i - 1].x) / 2, (Rr[i].y + Rr[i - 1].y) / 2);
    c.quadraticCurveTo(Rr[0].x, Rr[0].y, Rr[0].x, Rr[0].y);
    c.closePath();
  };
  Fish.prototype.tail = function (c) {
    var S = this.g.S, T = S[this.N - 1], M = S[8], base = Math.atan2(-T.dy, -T.dx);
    var bend = adiff(Math.atan2(-M.dy, -M.dx), base), L = this.len * 0.26, sp = 0.48 + Math.sin(this.phase * 0.5) * 0.06;
    var a1 = base + sp + bend * 0.8, a2 = base - sp + bend * 0.8, am = base + bend * 1.1;
    var p1x = T.x + Math.cos(a1) * L, p1y = T.y + Math.sin(a1) * L, p2x = T.x + Math.cos(a2) * L, p2y = T.y + Math.sin(a2) * L;
    var nx = T.x + Math.cos(am) * L * .55, ny = T.y + Math.sin(am) * L * .55, ex = Math.cos(am) * L * .15, ey = Math.sin(am) * L * .15;
    c.moveTo(T.x, T.y);
    c.quadraticCurveTo(T.x + Math.cos(a1 - .2) * L * .7, T.y + Math.sin(a1 - .2) * L * .7, p1x, p1y);
    c.quadraticCurveTo(nx + ex, ny + ey, nx, ny);
    c.quadraticCurveTo(nx + ex, ny + ey, p2x, p2y);
    c.quadraticCurveTo(T.x + Math.cos(a2 + .2) * L * .7, T.y + Math.sin(a2 + .2) * L * .7, T.x, T.y);
    c.closePath();
  };
  Fish.prototype.fins = function (c) {
    var defs = [[0.2, 1, .12, .05], [0.56, .6, .065, .028]];
    for (var k = 0; k < defs.length; k++) {
      var D = defs[k];
      for (var side = -1; side <= 1; side += 2) {
        var q = this.at(D[0], side * .8), back = Math.atan2(-q.dy, -q.dx);
        var ang = back - side * (1.05 + Math.sin(this.phase * .7 + side) * .25) * D[1], rx = this.len * D[2], ry = this.len * D[3];
        var cx = q.x + Math.cos(ang) * rx * .85, cy = q.y + Math.sin(ang) * rx * .85;
        c.moveTo(cx + Math.cos(ang) * rx, cy + Math.sin(ang) * rx);
        c.ellipse(cx, cy, rx, ry, ang, 0, TAU);
      }
    }
  };
  Fish.prototype.silhouette = function (c) { c.beginPath(); this.body(c); if (this.peng) { this.flippers(c); this.feet(c); this.ptail(c); } else { this.tail(c); this.fins(c); } };
  /* 펭귄 날개: 어깨(t .25)에 붙은 납작한 노(길이 .29 len). 미끄러질 땐 뒤로 비스듬히 붙이고,
     저을 땐 옆으로 펴서 위아래로 치므로 위에서 보면 길이가 줄었다 늘었다 하며 조금 앞뒤로 쓸림 */
  Fish.prototype.flipTips = function () {
    var out = [], sw = Math.sin(this.stroke), cw = Math.cos(this.stroke), fl = this.look.fl || .29;
    for (var side = -1; side <= 1; side += 2) {
      var q = this.at(.25, side * .86), back = Math.atan2(-q.dy, -q.dx);
      var open = .58 + this.flapK * (.7 + sw * .28), ang = back - side * open;
      var L = this.len * fl * (1 - this.flapK * .3 * (.5 + .5 * cw));
      out.push({ bx: q.x, by: q.y, ang: ang, L: L, W: this.len * .05, side: side });
    }
    return out;
  };
  Fish.prototype.flippers = function (c) {
    var F = this.flipTips();
    for (var i = 0; i < F.length; i++) {
      var f = F[i], ca = Math.cos(f.ang), sa = Math.sin(f.ang), nx = -sa * f.side, ny = ca * f.side, L = f.L, W = f.W;
      /* nx,ny = 앞쪽 가장자리 방향. 앞 가장자리는 볼록, 뒤는 곧고, 끝은 둥글게 살짝 뒤로 */
      var tx = f.bx + ca * L - nx * W * .35, ty = f.by + sa * L - ny * W * .35;
      c.moveTo(f.bx + nx * W, f.by + ny * W);
      c.bezierCurveTo(f.bx + ca * L * .35 + nx * W * 1.35, f.by + sa * L * .35 + ny * W * 1.35, f.bx + ca * L * .85 + nx * W * .7, f.by + sa * L * .85 + ny * W * .7, tx, ty);
      c.quadraticCurveTo(f.bx + ca * L * .9 - nx * W * .9, f.by + sa * L * .9 - ny * W * .9, f.bx + ca * L * .6 - nx * W * .75, f.by + sa * L * .6 - ny * W * .75);
      c.lineTo(f.bx - nx * W, f.by - ny * W);
      c.closePath();
    }
  };
  /* 발: 꼬리 양옆으로 뒤로 뻗은 물갈퀴(세 발가락), 길이 .09 len */
  Fish.prototype.feet = function (c) {
    for (var side = -1; side <= 1; side += 2) {
      var q = this.at(.95, side * .5), back = Math.atan2(-q.dy, -q.dx), a = back + side * (.3 + Math.sin(this.stroke * .5 + side) * .05 * this.flapK);
      var L = this.len * .11, ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca, W = this.len * .032;
      var x = q.x, y = q.y;
      c.moveTo(x - nx * W * .35, y - ny * W * .35);
      c.lineTo(x + ca * L - nx * W, y + sa * L - ny * W);
      c.lineTo(x + ca * L * .86, y + sa * L * .86);
      c.lineTo(x + ca * L * 1.04, y + sa * L * 1.04);
      c.lineTo(x + ca * L * .86 + nx * W * .5, y + sa * L * .86 + ny * W * .5);
      c.lineTo(x + ca * L + nx * W, y + sa * L + ny * W);
      c.lineTo(x + nx * W * .35, y + ny * W * .35);
      c.closePath();
    }
  };
  /* 짧고 뻣뻣한 꼬리깃 */
  Fish.prototype.ptail = function (c) {
    var T = this.g.S[this.N - 1], bx = -T.dx, by = -T.dy, W = this.len * .03, L = this.len * .07, b = this.at(.93, 0);
    c.moveTo(b.x + T.nx * W, b.y + T.ny * W);
    c.quadraticCurveTo(T.x + bx * L * .5 + T.nx * W * .7, T.y + by * L * .5 + T.ny * W * .7, T.x + bx * L, T.y + by * L);
    c.quadraticCurveTo(T.x + bx * L * .5 - T.nx * W * .7, T.y + by * L * .5 - T.ny * W * .7, b.x - T.nx * W, b.y - T.ny * W);
    c.closePath();
  };

  /* 물고기 무늬: 낮은 채도의 실제 비단잉어 색 */
  var LOOK = {
    /* 위에서 본 모습: 검은 등, 옆으로 비치는 흰 배. 황제펭귄 = 머리 옆 노란 무늬, 젠투펭귄 = 정수리를 가로지르는 흰 띠 + 주황 부리 */
    /* pw = 몸 폭 곡선(t: 0 부리 밑 → 1 꼬리), kb = 검은 등이 덮는 폭(1 = 다 검음: 머리) */
    emperor: { peng: true, back: ['#0f1316', '#26303a', '#1b2229'], rim: '#dde1dd', ear: '#e9a23b', earP: '#efd98f', beak: '#d4845e', bill: .1, foot: '#1d1f21', fl: .29,
      pw: [[0, .36], [.04, .46], [.09, .5], [.15, .45], [.23, .66], [.33, .92], [.46, 1], [.62, .97], [.78, .82], [.9, .6], [.97, .38], [1, .22]],
      kb: [[0, 1], [.06, 1], [.12, .58], [.2, .66], [.3, .8], [.85, .8], [1, .95]] },
    gentoo: { peng: true, back: ['#14191d', '#2c343b', '#20272d'], rim: '#dfe2de', band: '#eef0ec', beak: '#e2643a', bill: .075, wk: .2, foot: '#d97a5e', fl: .3,
      pw: [[0, .42], [.04, .52], [.09, .56], [.15, .52], [.23, .72], [.33, .94], [.46, 1], [.62, .96], [.78, .8], [.9, .58], [.97, .36], [1, .2]],
      kb: [[0, 1], [.16, 1], [.24, .82], [.85, .8], [1, .95]] },
    kohaku: { base: ['#f2ece3', '#e3d9cb'], fin: 'rgba(238,230,220,.34)', spots: ['#c4472f'],
      patches: [{ t: .07, s: 0, r: .8 }, { t: .3, s: .3, r: .85 }, { t: .45, s: -.35, r: .7 }, { t: .63, s: .2, r: .55 }] },
    kohaku2: { base: ['#f0e9df', '#e0d5c6'], fin: 'rgba(236,228,218,.34)', spots: ['#bf4430'],
      patches: [{ t: .05, s: 0, r: .6 }, { t: .3, s: -.3, r: .9 }, { t: .46, s: .35, r: .7 }, { t: .62, s: -.15, r: .55 }, { t: .76, s: .1, r: .35 }] },
    yamabuki: { base: ['#ecd496', '#d3a654'], fin: 'rgba(232,204,140,.34)', spots: [], patches: [] },
    sanke: { base: ['#f1ebe2', '#e1d7c9'], fin: 'rgba(236,228,218,.34)', spots: ['#c24a33', '#26221f'],
      patches: [{ t: .1, s: .1, r: .7 }, { t: .34, s: -.25, r: .8 }, { t: .56, s: .3, r: .6 }, { t: .4, s: .6, r: .26, c: 1, n: 2 }, { t: .67, s: -.5, r: .2, c: 1, n: 2 }] },
    asagi: { base: ['#c9d2d8', '#8697a6'], fin: 'rgba(206,128,92,.4)', spots: ['#c8683f'], scales: true,
      patches: [{ t: .3, s: .95, r: .42 }, { t: .3, s: -.95, r: .42 }, { t: .5, s: .95, r: .38 }, { t: .5, s: -.95, r: .38 }] }
  };
  var SPOT = {};
  function spotSprite(col) {
    if (SPOT[col]) return SPOT[col];
    var cv = mk(64, 64), x = cv.getContext('2d'), c = hexRgb(col), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, css(c, 1)); g.addColorStop(.62, css(c, .96)); g.addColorStop(.86, css(c, .5)); g.addColorStop(1, css(c, 0));
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (SPOT[col] = cv);
  }
  function drawFish(c, f, veil) {
    var L = f.look, S = f.g.S, h = S[0], T = S[f.N - 1], i;
    /* 지느러미·꼬리: 얇은 막 */
    c.beginPath(); f.fins(c); f.tail(c); c.fillStyle = L.fin; c.fill();
    /* 몸 */
    c.save();
    c.beginPath(); f.body(c);
    var g = c.createLinearGradient(h.x, h.y, T.x, T.y); g.addColorStop(0, L.base[0]); g.addColorStop(1, L.base[1]);
    c.fillStyle = g; c.fill(); c.clip();
    for (i = 0; i < f.blobs.length; i++) {
      var b = f.blobs[i], col = L.spots[b.c]; if (!col) continue;
      var q = f.at(b.t, b.s, b.b), r = b.r * f.wMax * 1.3;
      c.drawImage(spotSprite(col), q.x - r, q.y - r, r * 2, r * 2);
    }
    if (L.scales) {
      c.strokeStyle = 'rgba(30,45,70,.22)'; c.lineWidth = .6; c.beginPath();
      for (var k = 3; k < 13; k += 1) for (var j = -2; j <= 2; j++) {
        var A = f.at(k / 15, j / 2.8), B = f.at(k / 15 + .035, j / 2.8 + .16), C = f.at(k / 15 + .035, j / 2.8 - .16);
        c.moveTo(B.x, B.y); c.quadraticCurveTo(A.x, A.y, C.x, C.y);
      }
      c.stroke();
    }
    /* 등줄 광택과 옆구리 그늘: 둥근 몸 */
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(S[1].x, S[1].y); for (i = 2; i < 11; i++) c.lineTo(S[i].x, S[i].y);
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = f.wMax * .55; c.stroke();
    c.beginPath(); f.body(c); c.strokeStyle = 'rgba(10,20,30,.22)'; c.lineWidth = f.wMax * .32; c.stroke();
    c.restore();
    var e1 = f.at(0.03, .62), e2 = f.at(0.03, -.62); c.fillStyle = 'rgba(30,28,26,.85)';
    c.beginPath(); c.arc(e1.x, e1.y, 1.3, 0, TAU); c.moveTo(e2.x + 1.3, e2.y); c.arc(e2.x, e2.y, 1.3, 0, TAU); c.fill();
  }

  function drawPeng(c, f) {
    var L = f.look, S = f.g.S, h = S[0], T = S[f.N - 1], i, ang = Math.atan2(S[2].dy, S[2].dx), sd, q;
    /* 발 · 꼬리 · 날개 (몸 밑) */
    c.beginPath(); f.feet(c); c.fillStyle = L.foot; c.globalAlpha = .9; c.fill(); c.globalAlpha = 1;
    c.beginPath(); f.ptail(c); c.fillStyle = L.back[2]; c.fill();
    c.beginPath(); f.flippers(c); c.fillStyle = L.back[1]; c.fill();
    c.strokeStyle = 'rgba(225,230,226,.35)'; c.lineWidth = .8; c.stroke();
    /* 흰 배가 옆으로 비치는 몸 */
    c.save();
    c.beginPath(); f.body(c); c.fillStyle = L.rim; c.fill(); c.clip();
    if (L.ear) {
      /* 황제: 머리 옆 진한 노랑 귀 무늬가 목 옆으로 흘러 가슴 쪽에서 옅어짐 */
      var sp = spotSprite(L.earP), se = spotSprite(L.ear);
      for (sd = -1; sd <= 1; sd += 2) {
        q = f.at(.2, sd * .78); c.save(); c.translate(q.x, q.y); c.rotate(ang); c.globalAlpha = .75;
        c.drawImage(sp, -f.len * .1, -f.len * .04, f.len * .2, f.len * .08); c.restore();
        q = f.at(.1, sd * .72); c.save(); c.translate(q.x, q.y); c.rotate(ang); c.globalAlpha = .95;
        c.drawImage(se, -f.len * .065, -f.len * .03, f.len * .13, f.len * .06); c.restore();
      }
    }
    /* 검은 등: 머리는 다 검고 목에서 좁아짐. 돌 때 안쪽으로 밀려 바깥 흰 배가 넓게 보임 */
    c.beginPath(); f.body(c, function (t) { return lerpT(L.kb, t); }, f.roll * .3);
    var g = c.createLinearGradient(h.x, h.y, T.x, T.y); g.addColorStop(0, L.back[0]); g.addColorStop(.45, L.back[1]); g.addColorStop(1, L.back[2]);
    c.fillStyle = g; c.fill();
    if (L.band) {
      /* 젠투: 한쪽 눈 위에서 정수리를 넘어 다른 눈으로 이어지는 흰 띠 */
      var a1 = f.at(.05, .78), a2 = f.at(.05, -.78), m = f.at(.08, 0);
      c.beginPath(); c.moveTo(a1.x, a1.y); c.quadraticCurveTo(m.x, m.y, a2.x, a2.y);
      c.strokeStyle = L.band; c.lineWidth = f.len * .022; c.lineCap = 'round'; c.stroke();
    }
    /* 젖은 등 광택 + 가장자리 그늘 */
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(S[4].x, S[4].y); for (i = 5; i < 10; i++) c.lineTo(S[i].x, S[i].y);
    c.strokeStyle = 'rgba(255,255,255,.04)'; c.lineWidth = f.wMax * .7; c.stroke();
    c.beginPath(); f.body(c); c.strokeStyle = 'rgba(10,20,30,.28)'; c.lineWidth = f.wMax * .12; c.stroke();
    c.restore();
    /* 부리: 머리 끝에서 가늘게. 황제 = 검은 부리 + 옆의 분홍 주황 아랫부리 줄, 젠투 = 짧고 주황, 등만 검음 */
    var nl = h.w * .95, bx = h.x + h.dx * nl * .8, by = h.y + h.dy * nl * .8, bl = f.len * L.bill, bw = f.len * .02;
    var tx = bx + h.dx * bl + h.nx * bl * .06, ty = by + h.dy * bl + h.ny * bl * .06;
    c.beginPath(); c.moveTo(bx + h.nx * bw, by + h.ny * bw); c.quadraticCurveTo(bx + h.dx * bl * .6 + h.nx * bw * .6, by + h.dy * bl * .6 + h.ny * bw * .6, tx, ty);
    c.quadraticCurveTo(bx + h.dx * bl * .6 - h.nx * bw * .6, by + h.dy * bl * .6 - h.ny * bw * .6, bx - h.nx * bw, by - h.ny * bw); c.closePath();
    c.fillStyle = L.band ? L.beak : '#17191b'; c.fill();
    c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + h.dx * bl * .7, by + h.dy * bl * .7);
    c.strokeStyle = L.band ? 'rgba(20,20,22,.8)' : L.beak; c.lineWidth = bw * (L.band ? .45 : .55); c.lineCap = 'round'; c.stroke();
  }

  /* ---------- 미리 그리는 것 ---------- */
  function soft(c, x, y, r, col, a) { var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, css(col, a)); g.addColorStop(1, css(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
  function petalPath(c, s) {
    c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-s * .62, -s * .28, -s * .58, -s * 1.0, -s * .16, -s * 1.05);
    c.lineTo(0, -s * .86); c.lineTo(s * .16, -s * 1.05); c.bezierCurveTo(s * .58, -s * 1.0, s * .62, -s * .28, 0, 0); c.closePath();
  }
  function maplePath(c, r) {
    /* 손바닥 모양 다섯 갈래(뾰족한 잎 끝) + 잎자루 */
    var lobes = [[-90, 1, .3], [-38, .86, .28], [-142, .86, .28], [18, .56, .26], [162, .56, .26]], rad = PI / 180;
    c.beginPath();
    for (var i = 0; i < lobes.length; i++) {
      var A = lobes[i], a = A[0] * rad, L = A[1] * r, w = A[2] * r, ca = Math.cos(a), sa = Math.sin(a), nx = -sa, ny = ca;
      c.moveTo(-nx * w * .5, -ny * w * .5);
      c.quadraticCurveTo(ca * L * .45 - nx * w * 1.25, sa * L * .45 - ny * w * 1.25, ca * L, sa * L);
      c.quadraticCurveTo(ca * L * .45 + nx * w * 1.25, sa * L * .45 + ny * w * 1.25, nx * w * .5, ny * w * .5);
      c.closePath();
    }
    c.moveTo(r * .12, 0); c.arc(0, 0, r * .12 + .01, 0, TAU);
    c.moveTo(-.6, 0); c.lineTo(.2, r * .55); c.lineTo(1, r * .55); c.lineTo(.6, 0); c.closePath();
  }
  /* 물 위에 뜬 것: 그림 + 살짝 떨어진 부드러운 그림자를 한 장에 (k = 그림판 배율) */
  function floatSprite(size, k, draw, shadowA) {
    var pad = size * .5, W = (size + pad * 2), cv = mk(W * k, W * k), x = cv.getContext('2d');
    x.scale(k, k); x.translate(W / 2, W / 2);
    if (shadowA) {
      /* 그림자는 한 번만 그리므로 shadowBlur를 써도 됨(그림은 멀리 밀어 두고 그림자만 제자리로) */
      x.save(); x.shadowColor = 'rgba(0,0,0,' + shadowA + ')'; x.shadowBlur = Math.max(1, size * .08) * k;
      x.shadowOffsetX = (10000 + size * .1) * k; x.shadowOffsetY = size * .16 * k; x.translate(-10000, 0);
      draw(x, true); x.fillStyle = '#000'; x.fill(); x.restore();
    }
    draw(x, false);
    return { cv: cv, w: W };
  }

  /* ---------- 계절 ---------- */
  /* hue = 물빛 기본 색상(앨범 색과 섞음), warm = 빛 색, caus = 커스틱 세기, act = 물고기 활발함 */
  var STY = {
    spring: { hue: 168, sat: .24, light: [255, 246, 226], caus: .1, act: 1, fish: ['kohaku', 'yamabuki'], canopy: 'bloom', parts: 9 },
    summer: { hue: 176, sat: .26, light: [236, 255, 236], caus: .13, act: 1.05, fish: ['sanke', 'kohaku2'], canopy: 'leaf', pads: true },
    autumn: { hue: 196, sat: .2, light: [255, 222, 180], caus: .09, act: .95, fish: ['kohaku', 'asagi'], canopy: 'leaf', parts: 7 },
    winter: { hue: 208, sat: .2, light: [220, 234, 255], caus: .05, act: .6, fish: ['kohaku2', 'asagi'], canopy: 'bare', ice: .13, parts: 14 }
  };

  function Pond(cv, opt) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.playing = opt.playing !== false;
    this.reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.rip = []; this.t = R(0, 100); this.visible = true; this.active = opt.active !== false; this.last = 0; this.acc = 0;
    this.q = 1.5; this.slow = 0; this.frames = 0; this.cf = 0;
    this.tint = opt.tint || null; this.animal = opt.animal === 'koi' ? 'koi' : 'peng'; this.bub = [];
    this.season = STY[opt.season] ? opt.season : seasonOf(); this.st = STY[this.season];
    var self = this;
    this.ro = new ResizeObserver(function () { self.resize(); }); this.ro.observe(cv);
    if (window.IntersectionObserver) { this.io = new IntersectionObserver(function (es) { self.visible = es[0].isIntersecting; }); this.io.observe(cv); }
    this.onDown = function (e) {
      if (!self.W) return;
      var b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * (self.W / b.width), y = (e.clientY - b.top) * (self.H / b.height);
      self.ring(x, y, 1, true);
      for (var i = 0; i < self.fish.length; i++) { self.fish[i].target = { x: x, y: y, life: 3.5 }; self.fish[i].boost = 1; }
      if (self.reduce) self.draw();
    };
    cv.addEventListener('pointerdown', this.onDown);
    this.loop = function (t) { self.raf = requestAnimationFrame(self.loop); self.tick(t); };
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }
  Pond.prototype.setSeason = function (s) { this.season = STY[s] ? s : seasonOf(); this.st = STY[this.season]; if (this.W) this.resize(true); };
  Pond.prototype.setTint = function (t) {
    var k = t ? (t.colors || []).join() + (t.light ? 'L' : 'D') : '';
    if (k === this.tintKey) return; this.tintKey = k; this.tint = t;
    if (this.W) { this.palette(); this.paintBg(); if (!this.active || this.reduce) this.draw(); }
  };
  /* 물빛: 앨범의 가장 진한 색 색상을 계절 색과 반씩, 채도는 낮게. 밝은 앨범이면 옅은 물 */
  Pond.prototype.palette = function () {
    var st = this.st, hue = st.hue, sat = st.sat, light = false, cols = (this.tint && this.tint.colors) || [];
    var best = null;
    for (var i = 0; i < cols.length; i++) { var c = hexRgb(cols[i]); if (!c) continue; var hs = rgbHsl(c); if (!best || hs[1] * (1 - Math.abs(hs[2] - .5)) > best[1] * (1 - Math.abs(best[2] - .5))) best = hs; }
    if (best && best[1] > .12) { hue = hueMix(st.hue, best[0], .45); sat = clamp(st.sat * .7 + best[1] * .12, .12, .3); }
    light = !!(this.tint && this.tint.light);
    this.pal = { hue: hue, sat: light ? sat * .55 : sat, light: light, L: light ? .5 : .2 };
  };
  Pond.prototype.resize = function (force) {
    var w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    var dpr = Math.min(this.q, window.devicePixelRatio || 1);
    if (!force && w === this.W && h === this.H && dpr === this.dpr) return;
    var first = !this.W || force || !this.fish;
    this.W = w; this.H = h; this.dpr = dpr; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.palette(); this.paintBg(); this.prepare();
    if (first || !this.fish) this.spawn(); else this.fish.forEach(function (f) { f.pts.forEach(function (p) { p.x = clamp(p.x, 0, w); p.y = clamp(p.y, 0, h); }); });
    this.draw();
  };
  Pond.prototype.spawn = function () {
    var w = this.W, h = this.H, st = this.st, top = st.ice ? st.ice + .05 : 0, i;
    this.fish = []; this.bub = [];
    if (this.animal === 'peng') {
      /* 황제펭귄 둘 + 조금 작은 젠투펭귄 하나 */
      var pl = clamp(Math.min(w, h) * .42, 74, 170), P = [['emperor', 1, .36, .45, 1.1], ['emperor', .94, .64, .7, -2.2], ['gentoo', .74, .5, .28, 2.6]];
      for (i = 0; i < P.length; i++) this.fish.push(new Fish({ len: pl * P[i][1], x: w * P[i][2], y: h * Math.max(top + .1, P[i][3]), h: P[i][4], look: LOOK[P[i][0]], seed: 3 + i * 8, top: top, orbit: i === 2 ? -1 : 1 }));
    } else {
      var len = clamp(Math.min(w, h) * .5, 84, 210);
      for (i = 0; i < st.fish.length; i++)
        this.fish.push(new Fish({ len: len * (i ? .88 : 1), x: w * (i ? .64 : .36), y: h * (i ? .72 : .5), h: i ? -2.2 : 1.1, look: LOOK[st.fish[i]], seed: 3 + i * 8, top: top }));
    }
    this.rip = [];
    for (i = 0; i < 40; i++) this.step(1 / 30);
  };

  /* 배경: 물 · 흐린 바닥 · 나무 그늘 · 빛 · 비네팅 · 낟알 (크기·색이 바뀔 때만) */
  Pond.prototype.paintBg = function () {
    var W = this.W, H = this.H, dpr = this.dpr, st = this.st, P = this.pal, r = seeded(42 + this.season.length), i;
    var bg = this.bg && this.bg.width === Math.round(W * dpr) && this.bg.height === Math.round(H * dpr) ? this.bg : (this.bg = mk(W * dpr, H * dpr));
    var c = bg.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    var hu = P.hue, sa = P.sat, L = P.L;
    var g = c.createLinearGradient(0, 0, W * .35, H);
    g.addColorStop(0, hsla(hu - 6, sa, L + .07)); g.addColorStop(.55, hsla(hu, sa, L)); g.addColorStop(1, hsla(hu + 8, sa * .9, L - .07));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    /* 깊이: 1/4 그림판에 그려 키우면 저절로 흐려짐 */
    var k = .25, lo = mk(W * k, H * k), x = lo.getContext('2d'); x.scale(k, k);
    var dark = hslRgb(hu + 10, sa * .8, Math.max(0, L - .14)), pale = hslRgb(hu - 10, sa * .7, L + .12);
    for (i = 0; i < 22; i++) soft(x, r() * W, r() * H, 40 + r() * 110, r() < .55 ? dark : pale, .22 + r() * .18);
    /* 가장자리 돌: 깊어서 형태만 */
    var stones = [[-.04, .4, .2], [1.04, .66, .22], [.1, 1.02, .26], [.92, 1.04, .18]];
    for (i = 0; i < stones.length; i++) {
      var s = stones[i], sx = s[0] * W, sy = s[1] * H, sr = s[2] * W;
      soft(x, sx + sr * .2, sy + sr * .25, sr * 1.25, hslRgb(hu + 12, sa * .6, Math.max(0, L - .16)), .55);
      x.beginPath(); x.ellipse(sx, sy, sr, sr * .82, r() * PI, 0, TAU);
      x.fillStyle = hsla(hu - 20, sa * .35, L + (P.light ? -.06 : .06), .55); x.fill();
    }
    c.imageSmoothingEnabled = true; c.drawImage(lo, 0, 0, W, H);
    /* 나무 그늘: 위에서 드리운 가지와 잎 그림자, 1/6로 그려 크게 흐림 */
    if (st.canopy) {
      var k2 = 1 / 6, cn = mk(W * k2, H * k2), y = cn.getContext('2d'); y.scale(k2, k2);
      var sh = 'rgba(0,0,0,1)'; y.fillStyle = sh; y.strokeStyle = sh; y.lineCap = 'round';
      var bx = W * 1.05, by = -H * .04, ang = 2.45, len = Math.max(W, H) * .95;
      y.lineWidth = 16; y.beginPath(); y.moveTo(bx, by);
      var ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len * .35;
      y.quadraticCurveTo((bx + ex) / 2, by + H * .2, ex, ey); y.stroke();
      if (st.canopy === 'bare') {
        y.lineWidth = 6;
        for (i = 0; i < 9; i++) { var u = .15 + r() * .8, px = bx + (ex - bx) * u, py = by + (ey - by) * u + H * .2 * Math.sin(u * PI) * .9, a = (r() < .5 ? -1 : 1) * (.6 + r() * .8) + PI / 2; y.beginPath(); y.moveTo(px, py); y.lineTo(px + Math.cos(a) * 70, py + Math.sin(a) * 70); y.stroke(); }
      } else {
        var n = st.canopy === 'bloom' ? 70 : 90;
        for (i = 0; i < n; i++) {
          var u2 = r(), cx = bx + (ex - bx) * u2 + (r() - .5) * 150, cy = by + (ey - by) * u2 + H * .2 * Math.sin(u2 * PI) * .9 + (r() - .2) * 110;
          y.globalAlpha = .4 + r() * .5; y.beginPath(); y.ellipse(cx, cy, 14 + r() * 18, 9 + r() * 12, r() * PI, 0, TAU); y.fill();
        }
        y.globalAlpha = 1;
      }
      c.save(); c.globalAlpha = P.light ? .1 : .2; c.drawImage(cn, 0, 0, W, H); c.restore();
    }
    /* 위 왼쪽에서 드는 빛 */
    var lg = c.createRadialGradient(W * .22, H * .1, 0, W * .22, H * .1, Math.max(W, H) * .95);
    lg.addColorStop(0, css(st.light, P.light ? .2 : .12)); lg.addColorStop(1, css(st.light, 0));
    c.fillStyle = lg; c.fillRect(0, 0, W, H);
    var vg = c.createRadialGradient(W * .5, H * .48, Math.min(W, H) * .3, W * .5, H * .5, Math.max(W, H) * .78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,' + (P.light ? .14 : .3) + ')');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    /* 낟알: 한 번만 구움 */
    var gn = mk(128, 128), gx = gn.getContext('2d'), id = gx.createImageData(128, 128), d = id.data, rr = seeded(99);
    for (i = 0; i < d.length; i += 4) { var v = rr() < .5 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = rr() * 16; }
    gx.putImageData(id, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = c.createPattern(gn, 'repeat'); c.fillRect(0, 0, bg.width, bg.height);
    /* 물 한 겹(물고기 위에 덮어 가라앉힘)과 물결 색 */
    this.veil = hsla(hu, sa, L + (P.light ? .06 : .02), P.light ? .16 : .13);
    this.ripC = P.light ? [255, 255, 255] : hslRgb(hu - 10, .2, .86);
  };

  /* 물 위 그림들(계절) — 크기가 바뀔 때 */
  Pond.prototype.prepare = function () {
    var st = this.st, W = this.W, H = this.H, k = this.dpr, i;
    this.parts = []; this.pads = null; this.ice = null;
    var u = Math.min(W, H);
    if (this.season === 'spring') {
      this.spr = [0, 1, 2].map(function (j) {
        var cols = [['#ead1d3', '#f6ecea'], ['#e6c3c8', '#f3e3e3'], ['#efdcdc', '#fbf4f2']][j];
        return floatSprite(16, k * 2, function (x, sh) {
          x.translate(0, 6); petalPath(x, 12); if (sh) return;
          var g = x.createLinearGradient(0, 0, 0, -12); g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1]); x.fillStyle = g; x.fill();
        }, .35);
      });
      for (i = 0; i < st.parts; i++) this.parts.push(this.newPart(true));
    } else if (this.season === 'autumn') {
      this.spr = ['#a65a3a', '#b9874a', '#8f4735', '#b06a3c'].map(function (col) {
        return floatSprite(30, k * 1.5, function (x, sh) {
          maplePath(x, 14); if (sh) return; x.fillStyle = col; x.fill();
          x.strokeStyle = 'rgba(60,25,15,.35)'; x.lineWidth = .6; x.beginPath();
          for (var a = -90; a <= 210; a += 60) { var t = a * PI / 180; x.moveTo(0, 0); x.lineTo(Math.cos(t) * 10.5, Math.sin(t) * 10.5); } x.stroke();
        }, .4);
      });
      for (i = 0; i < st.parts; i++) this.parts.push(this.newPart(true));
    } else if (this.season === 'summer') {
      var defs = [[.04, .1, .26, .6], [.33, .02, .14, 2.2], [1.0, .56, .24, 3.6, 1], [.8, .76, .12, 1.1], [.06, .92, .2, 5.1]];
      this.pads = defs.map(function (d, j) {
        var r = d[2] * u, rr = seeded(5 + j);
        var sp = floatSprite(r * 2, k, function (x, sh) {
          x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, r, .2, TAU - .2); x.closePath(); if (sh) return;
          var g = x.createRadialGradient(-r * .25, -r * .25, 2, 0, 0, r);
          g.addColorStop(0, '#5e7a5c'); g.addColorStop(.75, '#4a6650'); g.addColorStop(1, '#3b5443'); x.fillStyle = g; x.fill();
          x.strokeStyle = 'rgba(200,225,190,.13)'; x.lineWidth = .8; x.beginPath();
          for (var q = 1; q < 12; q++) { var a = .2 + q * (TAU - .4) / 12; x.moveTo(0, 0); x.lineTo(Math.cos(a) * r * .92, Math.sin(a) * r * .92); } x.stroke();
          x.strokeStyle = 'rgba(30,45,32,.3)'; x.lineWidth = 1.2; x.beginPath(); x.arc(0, 0, r - .6, .2, TAU - .2); x.stroke();
          if (d[4]) {
            x.save(); x.translate(-r * .35, -r * .05);
            for (var L = 0; L < 2; L++) for (var p = 0; p < 6; p++) {
              var aa = p / 6 * TAU + L * .5, rl = r * (.3 - L * .08);
              x.save(); x.rotate(aa); x.beginPath(); x.ellipse(rl * .55, 0, rl * .55, rl * .24, 0, 0, TAU);
              x.fillStyle = L ? '#f3e7e4' : '#e4c9c8'; x.fill(); x.restore();
            }
            x.fillStyle = '#d9c27a'; x.beginPath(); x.arc(0, 0, r * .05, 0, TAU); x.fill(); x.restore();
          }
        }, .4);
        return { x: d[0] * W, y: d[1] * H, rot: d[3], s: sp, ph: rr() * TAU };
      });
    } else if (this.season === 'winter') {
      /* 위쪽 살얼음: 띠만 따로 그림판(띠 높이만 매 프레임 그림) */
      var ih = Math.ceil(H * (st.ice + .06)), ic = mk(W * k, ih * k), x = ic.getContext('2d'), r = seeded(23), pts = [], n = 12;
      x.scale(k, k);
      for (i = 0; i <= n; i++) { var t = i / n; pts.push([t * W, H * (st.ice + Math.sin(t * 5.1) * .025 + (r() - .5) * .02)]); }
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, pts[0][1]);
      for (i = 0; i < n; i++) x.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      x.lineTo(W, pts[n][1]); x.lineTo(W, 0); x.closePath();
      var ig = x.createLinearGradient(0, 0, 0, H * st.ice); ig.addColorStop(0, 'rgba(232,240,248,.62)'); ig.addColorStop(1, 'rgba(200,220,238,.34)');
      x.fillStyle = ig; x.fill(); x.save(); x.clip();
      for (i = 0; i < 14; i++) soft(x, r() * W, r() * H * st.ice, 20 + r() * 40, [255, 255, 255], .1);
      x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = .7;
      for (i = 0; i < 10; i++) { var x0 = r() * W, y0 = r() * H * st.ice, a = r() * TAU; x.beginPath(); x.moveTo(x0, y0); for (var j = 0; j < 4; j++) { a += (r() - .5) * 1.2; x0 += Math.cos(a) * 14; y0 += Math.sin(a) * 14; x.lineTo(x0, y0); } x.stroke(); }
      x.restore();
      x.beginPath(); x.moveTo(0, pts[0][1]); for (i = 0; i < n; i++) x.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      x.lineTo(W, pts[n][1]); x.strokeStyle = 'rgba(240,248,255,.5)'; x.lineWidth = 1; x.stroke();
      this.ice = { cv: ic, h: ih };
      for (i = 0; i < st.parts; i++) this.parts.push(this.newPart(true));
    }
    /* 커스틱 그림판 1/6 */
    this.caus = mk(Math.ceil(W / 6), Math.ceil(H / 6)); this.causCtx = this.caus.getContext('2d'); this.causId = this.causCtx.createImageData(this.caus.width, this.caus.height);
    this.cf = 0;
    /* 물고기 그림자 1/4 */
    this.shd = mk(Math.ceil(W / 4), Math.ceil(H / 4)); this.shdCtx = this.shd.getContext('2d');
  };
  Pond.prototype.newPart = function (any) {
    var W = this.W, H = this.H, s = this.season;
    if (s === 'winter') return { x: R(0, W), y: R(0, H), z: any ? R(0, 1) : 1, s: R(.7, 1.5), sw: R(0, TAU) };
    return { x: any ? R(0, W) : R(-10, W * .6), y: any ? R(H * .05, H) : R(-10, H * .15), z: any ? 0 : 1, rot: R(0, TAU), vr: R(-.25, .25), vx: R(0, 4), vy: R(2, 6), i: (Math.random() * this.spr.length) | 0, sc: R(.8, 1.15) };
  };
  Pond.prototype.ring = function (x, y, a, big) { this.rip.push({ ring: true, x: x, y: y, r: big ? 4 : 2, life: a, sp: big ? 30 : 18 }); };
  Pond.prototype.step = function (dt) {
    var act = (this.playing ? 1 : .55) * this.st.act, i, k;
    for (i = 0; i < this.fish.length; i++) {
      var f = this.fish[i]; f.update(dt, this.W, this.H, this.fish[(i + 1) % this.fish.length], act); f.geom();
      f.wakeT -= dt;
      if (f.wakeT < 0) {
        f.wakeT = .5 / Math.max(.4, act);
        var S = f.g.S[2], ang = Math.atan2(S.ny, S.nx);
        this.rip.push({ x: S.x, y: S.y, r: f.wMax * 1.4, ang: ang, life: .6, sp: f.wMax * 1.4 });
        this.rip.push({ x: S.x, y: S.y, r: f.wMax * 1.4, ang: ang + PI, life: .6, sp: f.wMax * 1.4 });
      }
    }
    /* 펭귄이 저을 때 날개 끝·발에서 나오는 공기 방울 */
    for (i = 0; i < this.fish.length; i++) {
      var pf = this.fish[i]; if (!pf.peng || pf.flapK < .35) continue;
      pf.bubT -= dt;
      if (pf.bubT < 0 && this.bub.length < 48) {
        pf.bubT = R(.05, .12);
        var ft = pf.flipTips()[Math.random() < .5 ? 0 : 1], fx = ft.bx + Math.cos(ft.ang) * ft.L * .8, fy = ft.by + Math.sin(ft.ang) * ft.L * .8;
        if (Math.random() < .35) { var TT = pf.g.S[pf.N - 1]; fx = TT.x; fy = TT.y; }
        this.bub.push({ x: fx + R(-2, 2), y: fy + R(-2, 2), r: R(.8, 2.2) * pf.len / 140, life: 1, vx: R(-4, 4), vy: R(-4, 4) });
      }
    }
    for (i = this.bub.length - 1; i >= 0; i--) { var bb = this.bub[i]; bb.life -= dt * .7; bb.r += dt * .9; bb.x += bb.vx * dt; bb.y += bb.vy * dt; if (bb.life <= 0) this.bub.splice(i, 1); }
    for (i = this.rip.length - 1; i >= 0; i--) { var r = this.rip[i]; r.r += r.sp * dt; r.life -= dt * (r.ring ? .45 : .55); if (r.life <= 0) this.rip.splice(i, 1); }
    /* 떠 있는 것 */
    var W = this.W, H = this.H, t = this.t, edge = this.ice ? H * (this.st.ice + .02) : 0;
    for (i = 0; i < this.parts.length; i++) {
      var p = this.parts[i];
      if (this.season === 'winter') {
        p.z -= dt * .09 * p.s; p.sw += dt; p.x += Math.sin(p.sw) * 6 * dt; p.y += 5 * dt * p.s;
        if (p.z <= 0) { if (p.y > edge) this.ring(p.x, p.y, .22); this.parts[i] = this.newPart(false); }
        continue;
      }
      if (p.z > 0) { p.z -= dt * .35; p.y += 12 * dt; p.x += Math.sin(t + i) * 8 * dt; p.rot += dt * .8; if (p.z <= 0) { p.z = 0; this.ring(p.x, p.y, .35); } }
      else { p.x += (p.vx * .3 + Math.sin(t * .25 + i) * 1.4) * dt; p.y += p.vy * .3 * dt; p.rot += p.vr * dt; }
      if (p.x > W + 25 || p.x < -25 || p.y > H + 25) { this.parts[i] = this.newPart(false); continue; }
      if (p.z > 0) continue;
      for (k = 0; k < this.fish.length; k++) {
        var hd = this.fish[k].pts[0], dx = p.x - hd.x, dy = p.y - hd.y, d = Math.hypot(dx, dy), rr = this.fish[k].wMax * 2.2;
        if (d < rr && d > 0) { var push = (1 - d / rr) * 36 * dt; p.x += dx / d * push; p.y += dy / d * push; p.rot += push * .02; }
      }
    }
  };
  Pond.prototype.tick = function (t) {
    if (!this.active || !this.visible || document.hidden || !this.W) { this.last = t; return; }
    if (this.reduce) return;
    var dt = this.last ? (t - this.last) / 1000 : 0; this.last = t;
    this.acc += dt; if (this.acc < 1 / 31) return;
    dt = Math.min(.05, this.acc); this.acc = 0;
    this.t += dt; this.step(dt);
    var t0 = now(); this.draw(); var ms = now() - t0;
    /* 느린 기기: 18ms 넘는 그리기가 잦으면 1배 해상도로 */
    this.frames++; if (ms > 18) this.slow++;
    if (this.frames >= 45) { if (this.slow > 15 && this.q > 1) { this.q = 1; this.resize(true); } this.frames = 0; this.slow = 0; }
  };
  Pond.prototype.caustics = function (c) {
    var st = this.st; if (!st.caus) return;
    if ((this.cf++ & 1) === 0) {
      var cw = this.caus.width, ch = this.caus.height, d = this.causId.data, k = 0, tt = this.t * .5, col = st.light, sc = .2;
      for (var y = 0; y < ch; y++) {
        var v = y * sc;
        for (var x = 0; x < cw; x++) {
          var u = x * sc, f = Math.sin(u * 1.6 + tt + 1.7 * Math.sin(v * 1.2 - tt * .6)) + Math.sin(v * 1.7 - tt * .8 + 1.5 * Math.sin(u * 1.1 + tt * .5)) + Math.sin((u + v) * 1.1 + tt * .35);
          var cc = 1 - Math.abs(f) / 1.5; cc = cc < 0 ? 0 : cc * cc * cc;
          d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = cc * 255; k += 4;
        }
      }
      this.causCtx.putImageData(this.causId, 0, 0);
    }
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = st.caus * (this.pal.light ? .7 : 1); c.imageSmoothingEnabled = true;
    c.drawImage(this.caus, 0, 0, this.W, this.H); c.restore();
  };
  Pond.prototype.draw = function () {
    if (!this.W || !this.bg) return;
    var c = this.ctx, dpr = this.dpr, W = this.W, H = this.H, i, p;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.drawImage(this.bg, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.caustics(c);
    /* 물고기 그림자: 1/4 그림판 → 키우면 부드러움 */
    var s = this.shdCtx; s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, this.shd.width, this.shd.height); s.setTransform(.25, 0, 0, .25, 0, 0);
    s.fillStyle = '#000'; for (i = 0; i < this.fish.length; i++) { this.fish[i].silhouette(s); s.fill(); }
    c.save(); c.globalAlpha = this.pal.light ? .22 : .38; c.imageSmoothingEnabled = true;
    var off = Math.min(W, H) * .028; c.drawImage(this.shd, off * .7, off, W, H); c.restore();
    for (i = 0; i < this.fish.length; i++) (this.fish[i].peng ? drawPeng : drawFish)(c, this.fish[i]);
    c.fillStyle = this.veil; c.fillRect(0, 0, W, H);
    if (this.bub.length) {
      c.save(); c.lineWidth = .8; c.strokeStyle = 'rgba(225,240,250,.55)'; c.fillStyle = 'rgba(240,248,255,.7)';
      for (i = 0; i < this.bub.length; i++) {
        var B = this.bub[i]; c.globalAlpha = B.life;
        c.beginPath(); c.arc(B.x, B.y, B.r, 0, TAU); c.stroke();
        c.beginPath(); c.arc(B.x - B.r * .35, B.y - B.r * .35, B.r * .28, 0, TAU); c.fill();
      }
      c.restore();
    }
    /* 물결 */
    if (this.rip.length) {
      c.save(); c.lineCap = 'round'; c.lineWidth = 1;
      for (i = 0; i < this.rip.length; i++) {
        var r = this.rip[i];
        c.strokeStyle = css(this.ripC, r.life * (r.ring ? .34 : .2)); c.beginPath();
        if (r.ring) { c.ellipse(r.x, r.y, r.r, r.r * .92, 0, 0, TAU); if (r.r > 12) { c.moveTo(r.x + r.r - 9, r.y); c.ellipse(r.x, r.y, r.r - 9, (r.r - 9) * .92, 0, 0, TAU); } }
        else c.arc(r.x, r.y, r.r, r.ang - .5, r.ang + .5);
        c.stroke();
      }
      c.restore();
    }
    /* 계절: 물 위 */
    if (this.pads) for (i = 0; i < this.pads.length; i++) {
      p = this.pads[i]; var sp = p.s, rot = p.rot + Math.sin(this.t * .2 + p.ph) * .03;
      c.save(); c.translate(p.x + Math.sin(this.t * .25 + p.ph) * 1.2, p.y); c.rotate(rot); c.drawImage(sp.cv, -sp.w / 2, -sp.w / 2, sp.w, sp.w); c.restore();
    }
    if (this.season === 'spring' || this.season === 'autumn') {
      for (i = 0; i < this.parts.length; i++) {
        p = this.parts[i]; var sp2 = this.spr[p.i], sz = sp2.w * p.sc * (1 + p.z * 1.2);
        c.save(); c.globalAlpha = p.z > 0 ? .55 + (1 - p.z) * .45 : .92; c.translate(p.x, p.y); c.rotate(p.rot);
        c.drawImage(sp2.cv, -sz / 2, -sz / 2, sz, sz); c.restore();
      }
    }
    if (this.ice) { c.drawImage(this.ice.cv, 0, 0, W, this.ice.h); }
    if (this.season === 'winter') {
      c.fillStyle = 'rgba(245,249,255,.8)'; c.beginPath();
      for (i = 0; i < this.parts.length; i++) { p = this.parts[i]; var rad = p.s * (.8 + p.z * 2.2); c.moveTo(p.x + rad, p.y); c.arc(p.x, p.y, rad, 0, TAU); }
      c.fill();
    }
  };
  Pond.prototype.destroy = function () { cancelAnimationFrame(this.raf); this.ro.disconnect(); if (this.io) this.io.disconnect(); this.cv.removeEventListener('pointerdown', this.onDown); };

  window.KoiPond = {
    seasonOf: seasonOf,
    mount: function (cv, opt) {
      var p = new Pond(cv, opt || {});
      return {
        setPlaying: function (b) { p.playing = !!b; },
        setActive: function (b) { b = !!b; if (b && !p.active) p.last = 0; p.active = b; if (b) p.resize(); },
        setSeason: function (s) { p.setSeason(s); }, setTint: function (t) { p.setTint(t); },
        destroy: function () { p.destroy(); }, pond: p
      };
    }
  };
})();
