/* KoiPond — T/L/L 사이드바 연못(가로 화면에서 사이드바가 열린 동안 오른쪽 칸을 덮음). 의존성 없음.
   시안: https://claude.ai/artifact/DpnfRHxMR8tKCM9iLnXDjv
   KoiPond.mount(canvas, {season:'spring'|'summer'|'autumn'|'winter', playing:true, active:true}) -> {setPlaying, setActive, setSeason, destroy}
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
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  /* ---------- 물고기 ---------- */
  function Fish(o) {
    this.len = o.len; this.N = 16; this.seg = o.len / (this.N - 1); this.wMax = o.len * 0.125;
    this.h = o.h; this.wander = o.h; this.phase = R(0, TAU); this.speed = o.len * 0.2;
    this.kind = o.kind; this.boost = 0; this.target = null; this.wakeT = 0; this.orbit = o.orbit || 1;
    this.pts = [];
    for (var i = 0; i < this.N; i++) this.pts.push({ x: o.x - Math.cos(o.h) * this.seg * i, y: o.y - Math.sin(o.h) * this.seg * i });
    this.blobs = [];
    var rnd = seeded(o.seed || 3);
    var ps = o.patches || [];
    for (var p = 0; p < ps.length; p++) {
      var P = ps[p], n = P.n || 4;
      for (var k = 0; k < n; k++) {
        this.blobs.push({ t: P.t + (rnd() - .5) * P.r * this.wMax / this.len * 1.1, s: P.s, b: (rnd() - .5) * P.r * 1.0,
          r: P.r * (0.5 + rnd() * 0.4), c: P.c || 'r' });
      }
    }
  }
  Fish.prototype.width = function (t) {
    var p = t < 0.27 ? 0.6 + 0.4 * Math.sin(t / 0.27 * PI / 2) : 1 - Math.pow((t - 0.27) / 0.73, 1.2) * 0.9;
    return this.wMax * p;
  };
  Fish.prototype.update = function (dt, W, H, other, act) {
    var p = this.pts[0], hx = Math.cos(this.h), hy = Math.sin(this.h);
    this.wander += R(-1, 1) * dt * 1.8;
    var vx = hx + Math.cos(this.wander) * 0.55, vy = hy + Math.sin(this.wander) * 0.55;
    var m = Math.min(W, H) * 0.24, la = this.len * 0.55;
    var ax = p.x + hx * la, ay = p.y + hy * la;
    if (ax < m) vx += (m - ax) / m * 2.4; if (ax > W - m) vx -= (ax - (W - m)) / m * 2.4;
    var top = (this.top || 0) * H; if (ay < top + m) vy += (top + m - ay) / m * 2.4; if (ay > H - m) vy -= (ay - (H - m)) / m * 2.4;
    if (other) {
      var q = other.pts[0], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d > this.len * 1.9) { vx += dx / d * 0.4; vy += dy / d * 0.4; }
      else if (d < this.len * 0.5) { vx -= dx / d * 1.0; vy -= dy / d * 1.0; }
      else { vx += -dy / d * 0.3 * this.orbit; vy += dx / d * 0.3 * this.orbit; }
    }
    if (this.target) {
      var tx = this.target.x - p.x, ty = this.target.y - p.y, td = Math.hypot(tx, ty) || 1;
      this.target.life -= dt;
      if (td < this.wMax * 1.5 || this.target.life <= 0) this.target = null;
      else { vx += tx / td * 2.8; vy += ty / td * 2.8; }
    }
    var want = Math.atan2(vy, vx), turn = (1.25 + this.boost * 1.8) * dt;
    this.h += clamp(adiff(this.h, want), -turn, turn);
    this.wander += adiff(this.wander, this.h) * dt * 0.35;
    var tgt = this.len * 0.26 * act * (1 + this.boost * 1.7);
    this.speed += (tgt - this.speed) * Math.min(1, dt * 1.4);
    this.boost = Math.max(0, this.boost - dt * 0.4);
    this.phase += dt * (2 + this.speed / this.len * 8);
    var mh = this.h + Math.sin(this.phase) * 0.12;
    p.x += Math.cos(mh) * this.speed * dt; p.y += Math.sin(mh) * this.speed * dt;
    var P = this.pts;
    for (var i = 1; i < this.N; i++) {
      var a = P[i - 1], b = P[i], ang = Math.atan2(b.y - a.y, b.x - a.x);
      var back = i > 1 ? Math.atan2(a.y - P[i - 2].y, a.x - P[i - 2].x) : mh + PI;
      var dd = adiff(back, ang), lim = 0.3;
      if (Math.abs(dd) > lim) ang = back + (dd > 0 ? lim : -lim);
      b.x = a.x + Math.cos(ang) * this.seg; b.y = a.y + Math.sin(ang) * this.seg;
    }
  };
  Fish.prototype.geom = function () {
    var N = this.N, P = this.pts, S = [], L = [], Rr = [];
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1), a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)];
      var dx = a.x - b.x, dy = a.y - b.y, l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      var nx = -dy, ny = dx, sw = Math.sin(this.phase - t * 4.2) * this.wMax * 0.5 * t * t;
      var x = P[i].x + nx * sw, y = P[i].y + ny * sw, w = this.width(t);
      S.push({ x: x, y: y, dx: dx, dy: dy, nx: nx, ny: ny, w: w, t: t });
      L.push({ x: x + nx * w, y: y + ny * w }); Rr.push({ x: x - nx * w, y: y - ny * w });
    }
    this.g = { S: S, L: L, R: Rr };
    return this.g;
  };
  Fish.prototype.at = function (t, s, b) {
    var S = this.g.S, f = clamp(t, 0, 1) * (this.N - 1), i = Math.min(this.N - 2, Math.floor(f)), u = f - i, A = S[i], B = S[i + 1];
    var x = A.x + (B.x - A.x) * u, y = A.y + (B.y - A.y) * u, nx = A.nx + (B.nx - A.nx) * u, ny = A.ny + (B.ny - A.ny) * u, w = A.w + (B.w - A.w) * u;
    var off = s * w + (b || 0) * this.wMax;
    return { x: x + nx * off, y: y + ny * off, w: w, nx: nx, ny: ny, dx: A.dx, dy: A.dy };
  };
  Fish.prototype.body = function (c) {
    var g = this.g, S = g.S, L = g.L, Rr = g.R, h = S[0], nl = h.w * 1.2, N = this.N, i;
    var tx = h.x + h.dx * nl, ty = h.y + h.dy * nl;
    c.beginPath();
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
    var S = this.g.S, T = S[this.N - 1], M = S[8], bx = -T.dx, by = -T.dy, base = Math.atan2(by, bx);
    var bend = adiff(Math.atan2(-M.dy, -M.dx), base), L = this.len * 0.27, sp = 0.5 + Math.sin(this.phase * 0.5) * 0.06;
    var a1 = base + sp + bend * 0.8, a2 = base - sp + bend * 0.8, am = base + bend * 1.1;
    var p1 = { x: T.x + Math.cos(a1) * L, y: T.y + Math.sin(a1) * L }, p2 = { x: T.x + Math.cos(a2) * L, y: T.y + Math.sin(a2) * L };
    var nm = { x: T.x + Math.cos(am) * L * .55, y: T.y + Math.sin(am) * L * .55 };
    c.beginPath(); c.moveTo(T.x, T.y);
    c.quadraticCurveTo(T.x + Math.cos(a1 - .2) * L * .7, T.y + Math.sin(a1 - .2) * L * .7, p1.x, p1.y);
    c.quadraticCurveTo(nm.x + Math.cos(am) * L * .15, nm.y + Math.sin(am) * L * .15, nm.x, nm.y);
    c.quadraticCurveTo(nm.x + Math.cos(am) * L * .15, nm.y + Math.sin(am) * L * .15, p2.x, p2.y);
    c.quadraticCurveTo(T.x + Math.cos(a2 + .2) * L * .7, T.y + Math.sin(a2 + .2) * L * .7, T.x, T.y);
    c.closePath();
    return { T: T, p1: p1, p2: p2, nm: nm };
  };
  Fish.prototype.fins = function () {
    var out = [], defs = [[0.2, 1, .12, .055], [0.55, .6, .07, .03]];
    for (var k = 0; k < defs.length; k++) {
      var D = defs[k];
      for (var side = -1; side <= 1; side += 2) {
        var q = this.at(D[0], side * .8), back = Math.atan2(-q.dy, -q.dx);
        var ang = back - side * (1.05 + Math.sin(this.phase * .7 + side) * .25) * D[1];
        var rx = this.len * D[2], ry = this.len * D[3];
        out.push({ x: q.x + Math.cos(ang) * rx * .85, y: q.y + Math.sin(ang) * rx * .85, rx: rx, ry: ry, rot: ang, bx: q.x, by: q.y });
      }
    }
    return out;
  };
  Fish.prototype.eyes = function () { var a = this.at(0.03, .62), b = this.at(0.03, -.62); return [a, b]; };

  /* ---------- 공통 그리기 ---------- */
  function shadowOf(c, f, dpr, off, blur, col) {
    c.save(); c.translate(-4000, 0);
    c.shadowColor = col; c.shadowBlur = blur * dpr; c.shadowOffsetX = 4000 * dpr + off * dpr; c.shadowOffsetY = off * 1.3 * dpr;
    f.body(c); c.fillStyle = '#000'; c.fill(); f.tail(c); c.fill();
    c.restore();
  }
  function blobs(c, f, map) {
    for (var i = 0; i < f.blobs.length; i++) { var b = f.blobs[i], q = f.at(b.t, b.s, b.b); map(b, q.x, q.y, b.r * f.wMax); }
  }
  function grainCanvas(w, h, amt, seed) {
    var cv = mk(w, h), x = cv.getContext('2d'), id = x.createImageData(cv.width, cv.height), d = id.data, r = seeded(seed);
    for (var i = 0; i < d.length; i += 4) { var v = r() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = r() < amt ? 255 * r() : 0; }
    x.putImageData(id, 0, 0); return cv;
  }
  function maple(c, x, y, r, rot) {
    c.save(); c.translate(x, y); c.rotate(rot); c.beginPath();
    var tips = [[-90, 1], [-28, .9], [32, .62], [148, .62], [208, .9]], i, A, B, rad = PI / 180;
    for (i = 0; i < tips.length; i++) {
      A = tips[i]; B = tips[(i + 1) % tips.length];
      var a0 = A[0] * rad, r0 = A[1] * r;
      if (i === 0) c.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
      var b0 = (B[0] < A[0] ? B[0] + 360 : B[0]) * rad, mid = (a0 + b0) / 2, vr = (i === 2 ? .22 : .36) * r;
      c.lineTo(Math.cos(a0 + .16) * r0 * .78, Math.sin(a0 + .16) * r0 * .78);
      c.lineTo(Math.cos(a0 + .22) * r0 * .82 + Math.cos(a0 + .9) * r * .03, Math.sin(a0 + .22) * r0 * .82);
      c.lineTo(Math.cos(mid) * vr, Math.sin(mid) * vr);
      c.lineTo(Math.cos(b0 - .22) * B[1] * r * .82, Math.sin(b0 - .22) * B[1] * r * .82);
      c.lineTo(Math.cos(b0 - .16) * B[1] * r * .78, Math.sin(b0 - .16) * B[1] * r * .78);
      c.lineTo(Math.cos(b0) * B[1] * r, Math.sin(b0) * B[1] * r);
    }
    c.closePath(); c.restore();
  }
  function petal(c, x, y, s, rot) {
    c.save(); c.translate(x, y); c.rotate(rot); c.beginPath();
    c.moveTo(0, 0); c.bezierCurveTo(-s * .62, -s * .28, -s * .58, -s * 1.0, -s * .16, -s * 1.05);
    c.lineTo(0, -s * .86); c.lineTo(s * .16, -s * 1.05);
    c.bezierCurveTo(s * .58, -s * 1.0, s * .62, -s * .28, 0, 0); c.closePath(); c.restore();
  }
  function wakeArcs(c, rip, col, glow, dpr) {
    c.save(); c.lineCap = 'round';
    if (glow) { c.shadowColor = glow; c.shadowBlur = 8 * dpr; }
    for (var i = 0; i < rip.length; i++) {
      var r = rip[i], a = r.life;
      if (r.ring) {
        for (var k = 0; k < 3; k++) {
          var rr = r.r - k * 9; if (rr <= 0) continue;
          c.strokeStyle = rgba(col, a * (1 - k * .28) * .9); c.lineWidth = 1.4 - k * .3;
          c.beginPath(); c.ellipse(r.x, r.y, rr, rr * .92, 0, 0, TAU); c.stroke();
        }
      } else {
        c.strokeStyle = rgba(col, a * .75); c.lineWidth = 1.2;
        c.beginPath(); c.arc(r.x, r.y, r.r, r.ang - .55, r.ang + .55); c.stroke();
      }
    }
    c.restore();
  }

  /* ---------- 계절 ---------- */
  var STY = {};

  /* 봄: 맑은 연못 — 자갈 바닥, 이끼 돌, 벚나무 가지, 떠 있는 꽃잎 */
  function caustic(P, c, t, col, alpha, sc) {
    if (!P.caus) { P.caus = mk(Math.ceil(P.W / 3), Math.ceil(P.H / 3)); P.causCtx = P.caus.getContext('2d'); P.causId = P.causCtx.createImageData(P.caus.width, P.caus.height); }
    var cw = P.caus.width, ch = P.caus.height, d = P.causId.data, k = 0, tt = t * .6;
    for (var y = 0; y < ch; y++) {
      var v = y * sc;
      for (var x = 0; x < cw; x++) {
        var u = x * sc;
        var f = Math.sin(u * 1.6 + tt + 1.7 * Math.sin(v * 1.2 - tt * .6)) + Math.sin(v * 1.7 - tt * .8 + 1.5 * Math.sin(u * 1.1 + tt * .5)) + Math.sin((u + v) * 1.1 + tt * .35);
        var cc = 1 - Math.abs(f) / 1.1; cc = cc < 0 ? 0 : cc * cc * cc * cc;
        d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = cc * 220; k += 4;
      }
    }
    P.causCtx.putImageData(P.causId, 0, 0);
    c.save(); c.globalCompositeOperation = 'lighter'; c.imageSmoothingEnabled = true; c.globalAlpha = alpha;
    c.drawImage(P.caus, 0, 0, P.W, P.H); c.restore();
  }
  function stone(c, cx, cy, rr, seed, base, moss, snow) {
    var r = seeded(seed), pts = [], n = 16, j;
    for (j = 0; j < n; j++) { var a = j / n * TAU; pts.push([cx + Math.cos(a) * rr * (.84 + r() * .22), cy + Math.sin(a) * rr * (.8 + r() * .22)]); }
    function path() { c.beginPath(); c.moveTo((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2); for (j = 1; j <= n; j++) { var A = pts[j % n], B = pts[(j + 1) % n]; c.quadraticCurveTo(A[0], A[1], (A[0] + B[0]) / 2, (A[1] + B[1]) / 2); } c.closePath(); }
    c.save(); path(); c.shadowColor = 'rgba(5,15,15,.55)'; c.shadowBlur = 20; c.shadowOffsetX = 6; c.shadowOffsetY = 10;
    var g = c.createRadialGradient(cx - rr * .35, cy - rr * .4, rr * .1, cx, cy, rr * 1.1);
    g.addColorStop(0, base[0]); g.addColorStop(.6, base[1]); g.addColorStop(1, base[2]);
    c.fillStyle = g; c.fill(); c.shadowColor = 'transparent'; c.clip();
    for (j = 0; j < rr * rr * .5; j++) { var px = cx + (r() - .5) * rr * 2.2, py = cy + (r() - .5) * rr * 2.2; c.fillStyle = r() < .5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.1)'; c.fillRect(px, py, 1.3, 1.3); }
    if (moss) for (j = 0; j < 14; j++) {
      var mx = cx + (r() - .6) * rr * 1.4, my = cy - rr * (.2 + r() * .6), mr = rr * (.15 + r() * .25), mg = c.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, 'rgba(110,150,60,.75)'); mg.addColorStop(1, 'rgba(110,150,60,0)'); c.fillStyle = mg; c.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }
    if (snow) {
      c.save(); c.shadowColor = 'rgba(40,60,80,.35)'; c.shadowBlur = 6; c.shadowOffsetY = 3;
      c.beginPath(); c.ellipse(cx - rr * .12, cy - rr * .3, rr * .85, rr * .55, -.15, 0, TAU);
      var sg = c.createLinearGradient(cx, cy - rr, cx, cy); sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, '#dfe7ee'); c.fillStyle = sg; c.fill(); c.restore();
    }
    c.restore();
  }
  function blossom(c, x, y, s, rot, a) {
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = a;
    for (var k = 0; k < 5; k++) { c.rotate(TAU / 5); petal(c, 0, 0, s, 0); var g = c.createLinearGradient(0, 0, 0, -s); g.addColorStop(0, '#f7a8c0'); g.addColorStop(1, '#fff2f6'); c.fillStyle = g; c.fill(); }
    c.fillStyle = '#e0607e'; c.beginPath(); c.arc(0, 0, s * .22, 0, TAU); c.fill();
    c.fillStyle = '#ffe08a'; for (k = 0; k < 6; k++) { var a2 = k / 6 * TAU; c.beginPath(); c.arc(Math.cos(a2) * s * .35, Math.sin(a2) * s * .35, s * .06, 0, TAU); c.fill(); }
    c.restore();
  }
  var BRANCH = [[1.08, -.02], [.86, .05], [.66, .08], [.5, .13], [.38, .14]];
  STY.spring = {
    act: 1, ripple: [235, 250, 245], glow: 'rgba(255,200,215,.85)',
    fish: [
      { kind: 'kohaku', seed: 11, patches: [{ t: .07, s: 0, r: .8 }, { t: .3, s: .3, r: .85 }, { t: .44, s: -.35, r: .7 }, { t: .62, s: .2, r: .6 }] },
      { kind: 'yamabuki', seed: 5, patches: [] }
    ],
    bg: function (P, c, W, H) {
      var g = c.createLinearGradient(0, 0, W * .5, H);
      g.addColorStop(0, '#86ab9c'); g.addColorStop(.5, '#5d8b80'); g.addColorStop(1, '#3d6862');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      var r = seeded(42), i, cols = ['#c9b99a', '#a7a08e', '#8b8577', '#d8ccb0', '#9a8a72', '#b7b1a3'];
      for (i = 0; i < 900; i++) {
        var x = r() * W, y = r() * H, rx = 2.5 + r() * 6, ry = rx * (.6 + r() * .35);
        c.save(); c.translate(x, y); c.rotate(r() * PI);
        var pg = c.createRadialGradient(-rx * .3, -ry * .3, 0, 0, 0, rx);
        pg.addColorStop(0, cols[(r() * cols.length) | 0]); pg.addColorStop(1, '#7f8b80');
        c.globalAlpha = .3 + r() * .2; c.fillStyle = pg; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fill(); c.restore();
      }
      c.fillStyle = 'rgba(50,100,92,.42)'; c.fillRect(0, 0, W, H);
      var dg = c.createRadialGradient(W * .5, H * .5, H * .1, W * .5, H * .5, H * .7);
      dg.addColorStop(0, 'rgba(20,50,50,0)'); dg.addColorStop(1, 'rgba(20,50,50,.35)'); c.fillStyle = dg; c.fillRect(0, 0, W, H);
      c.save(); c.globalAlpha = .12; c.shadowColor = '#0e2523'; c.shadowBlur = 40; c.strokeStyle = '#0e2523'; c.lineCap = 'round';
      c.lineWidth = 12; c.beginPath(); c.moveTo(BRANCH[0][0] * W + 40, BRANCH[0][1] * H + 60);
      for (i = 1; i < BRANCH.length; i++) c.lineTo(BRANCH[i][0] * W + 30, BRANCH[i][1] * H + 60 + i * 6); c.stroke();
      c.fillStyle = '#0e2523'; for (i = 0; i < 18; i++) { c.beginPath(); c.arc(W * (.4 + r() * .6) + 30, H * (.04 + r() * .14) + 64, 8 + r() * 10, 0, TAU); c.fill(); }
      c.restore();
      stone(c, -W * .04, H * .42, W * .17, 3, ['#9a9a8c', '#6f716a', '#4b4f4b'], true);
      stone(c, W * 1.03, H * .68, W * .2, 5, ['#a4a093', '#77756c', '#4f504b'], true);
      stone(c, W * .08, H * .97, W * .24, 9, ['#a09d90', '#747269', '#4c4d48'], true);
      stone(c, W * .9, H * 1.02, W * .16, 12, ['#9d9a8c', '#6d6c64', '#494a45'], false);
      var sky = c.createLinearGradient(0, 0, W, H * .6); sky.addColorStop(0, 'rgba(255,255,255,.2)'); sky.addColorStop(.4, 'rgba(255,255,255,0)');
      c.fillStyle = sky; c.fillRect(0, 0, W, H);
    },
    fg: function (P, c, W, H) {
      var r = seeded(64), i;
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      c.shadowColor = 'rgba(10,25,20,.5)'; c.shadowBlur = 8; c.shadowOffsetY = 3;
      c.strokeStyle = '#4a3428'; c.lineWidth = 9; c.beginPath(); c.moveTo(BRANCH[0][0] * W, BRANCH[0][1] * H);
      for (i = 1; i < BRANCH.length; i++) { c.lineWidth = 9 - i * 1.6; c.lineTo(BRANCH[i][0] * W, BRANCH[i][1] * H); } c.stroke();
      c.lineWidth = 3; c.beginPath(); c.moveTo(.7 * W, .07 * H); c.quadraticCurveTo(.62 * W, .02 * H, .52 * W, .0 * H); c.stroke();
      c.beginPath(); c.moveTo(.55 * W, .12 * H); c.quadraticCurveTo(.52 * W, .18 * H, .46 * W, .21 * H); c.stroke();
      c.restore();
      c.save(); c.shadowColor = 'rgba(255,190,210,.9)'; c.shadowBlur = 14;
      for (i = 0; i < 46; i++) {
        var u = r(), bi = Math.min(BRANCH.length - 2, Math.floor(u * (BRANCH.length - 1))), f = u * (BRANCH.length - 1) - bi;
        var bx = (BRANCH[bi][0] + (BRANCH[bi + 1][0] - BRANCH[bi][0]) * f) * W + (r() - .5) * 40, by = (BRANCH[bi][1] + (BRANCH[bi + 1][1] - BRANCH[bi][1]) * f) * H + (r() - .5) * 34;
        if (r() < .3) { c.save(); c.shadowBlur = 0; c.fillStyle = '#7da34a'; c.beginPath(); c.ellipse(bx + 6, by + 4, 6, 2.6, r() * PI, 0, TAU); c.fill(); c.restore(); }
        blossom(c, bx, by, 6 + r() * 4, r() * TAU, .92);
      }
      c.restore();
    },
    grain: .3, grainA: .25, grainMode: 'soft-light',
    init: function (P) { P.parts = []; for (var i = 0; i < 24; i++) P.parts.push(this.petal(P, true)); },
    petal: function (P, any) {
      var u = Math.random(), bi = Math.min(BRANCH.length - 2, Math.floor(u * (BRANCH.length - 1)));
      return { x: any ? R(0, P.W) : BRANCH[bi][0] * P.W + R(-30, 30), y: any ? R(P.H * .15, P.H) : BRANCH[bi][1] * P.H + R(0, 30), z: any ? 0 : 1, rot: R(0, TAU), vr: R(-.3, .3), s: R(6, 9), vx: R(-2, 4), vy: R(3, 8), hue: Math.random() };
    },
    under: function (P, c, t) { caustic(P, c, t, [255, 250, 220], .13, .11); },
    drawFish: function (P, c, f, dpr) {
      shadowOf(c, f, dpr, 14, 12, 'rgba(10,35,30,.45)');
      var gold = f.kind === 'yamabuki', S = f.g.S, h = S[0], T = S[f.N - 1], fins = f.fins(), i;
      c.save();
      for (i = 0; i < fins.length; i++) {
        var F = fins[i]; c.beginPath(); c.ellipse(F.x, F.y, F.rx, F.ry, F.rot, 0, TAU);
        c.fillStyle = gold ? 'rgba(255,226,150,.5)' : 'rgba(255,255,255,.5)'; c.fill();
      }
      f.tail(c); c.fillStyle = gold ? 'rgba(255,220,140,.55)' : 'rgba(255,250,250,.55)'; c.fill();
      c.shadowColor = gold ? 'rgba(255,210,110,.8)' : this.glow; c.shadowBlur = 16 * dpr;
      f.body(c);
      var g = c.createLinearGradient(h.x, h.y, T.x, T.y);
      if (gold) { g.addColorStop(0, '#ffeeb0'); g.addColorStop(.5, '#f9cd5e'); g.addColorStop(1, '#eaa63a'); }
      else { g.addColorStop(0, '#fffcf7'); g.addColorStop(1, '#f2e6dc'); }
      c.fillStyle = g; c.fill(); c.shadowBlur = 0; c.clip();
      blobs(c, f, function (b, x, y, r) {
        var rg = c.createRadialGradient(x, y, 0, x, y, r * 1.35);
        rg.addColorStop(0, '#f0482c'); rg.addColorStop(.7, 'rgba(238,70,44,.92)'); rg.addColorStop(1, 'rgba(238,70,44,0)');
        c.fillStyle = rg; c.beginPath(); c.arc(x, y, r * 1.35, 0, TAU); c.fill();
      });
      var q = f.at(.35, -.6), sg = c.createLinearGradient(q.x - q.nx * 6, q.y - q.ny * 6, q.x + q.nx * f.wMax, q.y + q.ny * f.wMax);
      sg.addColorStop(0, 'rgba(255,255,255,.6)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = sg; c.fillRect(q.x - 200, q.y - 200, 400, 400);
      var sd = f.at(.4, 1.1), dg = c.createLinearGradient(sd.x, sd.y, S[6].x, S[6].y);
      dg.addColorStop(0, 'rgba(30,50,45,.3)'); dg.addColorStop(1, 'rgba(30,50,45,0)'); c.fillStyle = dg; c.fillRect(sd.x - 300, sd.y - 300, 600, 600);
      c.restore();
      var e = f.eyes(); c.fillStyle = '#2a2420';
      for (i = 0; i < 2; i++) { c.beginPath(); c.arc(e[i].x, e[i].y, 1.5, 0, TAU); c.fill(); }
    },
    over: function (P, c, t, dt, dpr) {
      var i, p;
      for (i = 0; i < P.parts.length; i++) {
        p = P.parts[i];
        if (p.z > 0) { p.z -= dt * .4; p.y += 16 * dt; p.x += Math.sin(t + i) * 10 * dt; if (p.z <= 0) { p.z = 0; P.ring(p.x, p.y, .45); } }
        else { p.x += (p.vx * .3 + Math.sin(t * .3 + i) * 1.5) * dt; p.y += p.vy * .3 * dt; }
        p.rot += p.vr * dt * (p.z > 0 ? 4 : 1);
        if (p.x > P.W + 20 || p.x < -20 || p.y > P.H + 20) P.parts[i] = this.petal(P, false);
      }
      for (i = 0; i < P.parts.length; i++) {
        p = P.parts[i]; if (p.z > 0) continue;
        c.save(); c.globalAlpha = .22; c.fillStyle = '#0d2622'; petal(c, p.x + 7, p.y + 10, p.s, p.rot); c.fill(); c.restore();
      }
      c.save(); c.shadowColor = 'rgba(255,170,195,.8)'; c.shadowBlur = 7 * dpr;
      for (i = 0; i < P.parts.length; i++) {
        p = P.parts[i]; var s = p.s * (1 + p.z * 1.5);
        c.globalAlpha = p.z > 0 ? .7 + (1 - p.z) * .3 : .96;
        petal(c, p.x, p.y, s, p.rot);
        var g = c.createLinearGradient(p.x, p.y, p.x, p.y - s); g.addColorStop(0, '#f6a3bb'); g.addColorStop(1, p.hue > .5 ? '#fff6f8' : '#ffdce6');
        c.fillStyle = g; c.fill();
      }
      c.restore();
    }
  };

  /* 여름: 한여름 밤 — 물빛 그물(커스틱) + 반딧불 + 연잎 */
  STY.summer = {
    act: 1.05, ripple: [150, 255, 230], glow: 'rgba(110,255,235,.9)',
    fish: [
      { kind: 'sanke', seed: 9, patches: [{ t: .1, s: .1, r: .7 }, { t: .34, s: -.25, r: .8 }, { t: .55, s: .3, r: .6 }, { t: .4, s: .6, r: .28, c: 'k', n: 2 }, { t: .66, s: -.5, r: .22, c: 'k', n: 2 }] },
      { kind: 'kohaku', seed: 21, patches: [{ t: .06, s: 0, r: .7 }, { t: .3, s: .1, r: 1.0 }, { t: .52, s: -.2, r: .8 }, { t: .7, s: .2, r: .5 }] }
    ],
    bg: function (P, c, W, H) {
      var g = c.createRadialGradient(W * .45, H * .45, 10, W * .5, H * .5, H * .75);
      g.addColorStop(0, '#0d5b5e'); g.addColorStop(.6, '#073a45'); g.addColorStop(1, '#021821');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      var r = seeded(8);
      for (var i = 0; i < 18; i++) {
        var x = r() * W, y = r() * H, rad = 40 + r() * 90, rg = c.createRadialGradient(x, y, 0, x, y, rad);
        rg.addColorStop(0, 'rgba(10,30,35,.35)'); rg.addColorStop(1, 'rgba(10,30,35,0)'); c.fillStyle = rg; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    },
    grain: .35, grainA: .3, grainMode: 'overlay',
    init: function (P) {
      var W = P.W, H = P.H;
      P.pads = [
        { x: W * .02, y: H * .12, r: W * .3, rot: .6, s: 1 }, { x: W * .3, y: H * .03, r: W * .17, rot: 2.2 },
        { x: W * 1.0, y: H * .55, r: W * .28, rot: 3.6, flower: true }, { x: W * .78, y: H * .72, r: W * .14, rot: 1.1 },
        { x: W * .05, y: H * .9, r: W * .25, rot: 5.1 }, { x: W * .38, y: H * .98, r: W * .13, rot: 4.0 }
      ];
      P.parts = [];
      for (var i = 0; i < 16; i++) P.parts.push({ x: R(0, W), y: R(0, H), ph: R(0, TAU), sp: R(.5, 1.2), r: R(1.4, 2.6) });
      P.caus = mk(Math.ceil(W / 3), Math.ceil(H / 3)); P.causCtx = P.caus.getContext('2d'); P.causId = P.causCtx.createImageData(P.caus.width, P.caus.height);
      P.drop = 0;
    },
    under: function (P, c, t) {
      var cw = P.caus.width, ch = P.caus.height, d = P.causId.data, k = 0, tt = t * .6;
      for (var y = 0; y < ch; y++) {
        var v = y * .2;
        for (var x = 0; x < cw; x++) {
          var u = x * .2;
          var f = Math.sin(u * 1.6 + tt + 1.7 * Math.sin(v * 1.2 - tt * .6)) + Math.sin(v * 1.7 - tt * .8 + 1.5 * Math.sin(u * 1.1 + tt * .5)) + Math.sin((u + v) * 1.1 + tt * .35);
          var cc = 1 - Math.abs(f) / 1.1; cc = cc < 0 ? 0 : cc * cc * cc * cc;
          d[k] = 120; d[k + 1] = 255; d[k + 2] = 225; d[k + 3] = cc * 200; k += 4;
        }
      }
      P.causCtx.putImageData(P.causId, 0, 0);
      c.save(); c.globalCompositeOperation = 'lighter'; c.imageSmoothingEnabled = true; c.globalAlpha = .55;
      c.drawImage(P.caus, 0, 0, P.W, P.H); c.restore();
    },
    drawFish: function (P, c, f, dpr) {
      shadowOf(c, f, dpr, 12, 14, 'rgba(0,10,12,.55)');
      var fins = f.fins(), i;
      c.save(); c.shadowColor = this.glow; c.shadowBlur = 10 * dpr;
      for (i = 0; i < fins.length; i++) {
        var F = fins[i]; c.beginPath(); c.ellipse(F.x, F.y, F.rx, F.ry, F.rot, 0, TAU);
        c.fillStyle = 'rgba(200,255,250,.16)'; c.fill(); c.strokeStyle = 'rgba(170,255,245,.75)'; c.lineWidth = 1; c.stroke();
      }
      f.tail(c); c.fillStyle = 'rgba(200,255,250,.14)'; c.fill(); c.strokeStyle = 'rgba(170,255,245,.75)'; c.stroke();
      c.restore();
      c.save(); f.body(c);
      c.fillStyle = 'rgba(236,250,252,.96)'; c.fill(); c.clip();
      blobs(c, f, function (b, x, y, r) {
        c.fillStyle = b.c === 'k' ? '#0b1418' : '#ff3d55';
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      });
      var S = f.g.S, side = f.at(.4, 1.1), g = c.createLinearGradient(side.x, side.y, S[6].x, S[6].y);
      g.addColorStop(0, 'rgba(0,40,50,.45)'); g.addColorStop(1, 'rgba(0,40,50,0)'); c.fillStyle = g; c.fillRect(side.x - 300, side.y - 300, 600, 600);
      c.restore();
      c.save(); c.globalCompositeOperation = 'lighter'; c.shadowColor = this.glow; c.shadowBlur = 16 * dpr;
      f.body(c); c.strokeStyle = 'rgba(150,255,240,.85)'; c.lineWidth = 1.3; c.stroke();
      blobs(c, f, function (b, x, y, r) { if (b.c !== 'k' && b.r > .4) { c.shadowColor = 'rgba(255,60,90,.9)'; } });
      c.restore();
      var e = f.eyes(); c.fillStyle = '#071014';
      for (i = 0; i < 2; i++) { c.beginPath(); c.arc(e[i].x, e[i].y, 1.6, 0, TAU); c.fill(); }
    },
    over: function (P, c, t, dt, dpr) {
      var i, p;
      for (i = 0; i < P.pads.length; i++) {
        p = P.pads[i]; var rot = p.rot + Math.sin(t * .25 + i) * .04, bx = Math.sin(t * .3 + i * 2) * 1.5;
        c.save(); c.translate(p.x + bx, p.y);
        c.shadowColor = 'rgba(0,8,10,.6)'; c.shadowBlur = 14 * dpr; c.shadowOffsetY = 8 * dpr; c.shadowOffsetX = 5 * dpr;
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, p.r, rot + .2, rot + TAU - .2); c.closePath();
        var g = c.createRadialGradient(-p.r * .2, -p.r * .2, 2, 0, 0, p.r);
        g.addColorStop(0, '#2f7d4c'); g.addColorStop(.7, '#1c5a37'); g.addColorStop(1, '#123f28');
        c.fillStyle = g; c.fill();
        c.shadowColor = 'rgba(160,255,170,.7)'; c.shadowBlur = 8 * dpr; c.shadowOffsetX = c.shadowOffsetY = 0;
        c.strokeStyle = 'rgba(170,255,180,.55)'; c.lineWidth = 1.2; c.stroke();
        c.shadowBlur = 0; c.strokeStyle = 'rgba(150,230,160,.22)'; c.lineWidth = .8;
        for (var k = 1; k < 12; k++) { var a = rot + .2 + k * (TAU - .4) / 12; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * p.r * .92, Math.sin(a) * p.r * .92); c.stroke(); }
        if (p.flower) {
          c.translate(-p.r * .4, -p.r * .05);
          c.shadowColor = 'rgba(255,120,200,.95)'; c.shadowBlur = 22 * dpr;
          for (var L = 0; L < 3; L++) {
            var n = 8 - L * 2, rr = p.r * (.42 - L * .1);
            for (k = 0; k < n; k++) {
              var aa = k / n * TAU + L * .4 + t * .02;
              c.save(); c.rotate(aa); c.beginPath(); c.ellipse(rr * .55, 0, rr * .55, rr * .22, 0, 0, TAU);
              var pg = c.createLinearGradient(0, 0, rr, 0); pg.addColorStop(0, '#fff3fa'); pg.addColorStop(1, L === 0 ? '#ff7fc0' : '#ffb3dc');
              c.fillStyle = pg; c.fill(); c.restore();
            }
          }
          c.shadowColor = 'rgba(255,230,120,1)'; c.fillStyle = '#ffe680'; c.beginPath(); c.arc(0, 0, p.r * .07, 0, TAU); c.fill();
        }
        c.restore();
      }
      P.drop -= dt;
      if (P.drop < 0) { P.drop = R(1.2, 3); P.ring(R(20, P.W - 20), R(20, P.H - 20), .55); }
      c.save(); c.globalCompositeOperation = 'lighter';
      for (i = 0; i < P.parts.length; i++) {
        p = P.parts[i]; p.ph += dt * p.sp;
        p.x += Math.cos(p.ph * .9 + i) * 9 * dt; p.y += Math.sin(p.ph * .7 + i * 2) * 9 * dt;
        if (p.x < -10) p.x = P.W + 10; if (p.x > P.W + 10) p.x = -10; if (p.y < -10) p.y = P.H + 10; if (p.y > P.H + 10) p.y = -10;
        var fl = .35 + .65 * Math.pow(Math.max(0, Math.sin(p.ph * 2.3 + i)), 2), rad = p.r * 7;
        var gg = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
        gg.addColorStop(0, 'rgba(240,255,170,' + fl + ')'); gg.addColorStop(.18, 'rgba(200,255,120,' + fl * .6 + ')'); gg.addColorStop(1, 'rgba(160,255,90,0)');
        c.fillStyle = gg; c.beginPath(); c.arc(p.x, p.y, rad, 0, TAU); c.fill();
      }
      c.restore();
    }
  };

  /* 가을: 리소 판화 + 따뜻한 빛 */
  STY.autumn = {
    act: .95, ripple: [240, 230, 205], glow: 'rgba(255,190,130,.75)',
    fish: [
      { kind: 'kohaku', seed: 4, patches: [{ t: .1, s: 0, r: .7 }, { t: .28, s: .35, r: .75 }, { t: .36, s: -.3, r: .6 }, { t: .5, s: .2, r: .75 }, { t: .66, s: -.2, r: .5 }] },
      { kind: 'kohaku', seed: 17, patches: [{ t: .05, s: 0, r: .6 }, { t: .3, s: -.3, r: .9 }, { t: .45, s: .35, r: .7 }, { t: .6, s: -.15, r: .55 }, { t: .75, s: .1, r: .35 }] }
    ],
    bg: function (P, c, W, H) {
      c.fillStyle = '#1f45a9'; c.fillRect(0, 0, W, H);
      var r = seeded(77), i, k;
      for (i = 0; i < 26; i++) {
        var x = r() * W, y = r() * H, rad = 30 + r() * 90, rg = c.createRadialGradient(x, y, 0, x, y, rad);
        var dark = r() < .5; rg.addColorStop(0, dark ? 'rgba(14,34,110,.35)' : 'rgba(60,100,210,.25)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = rg; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      c.strokeStyle = 'rgba(150,175,240,.42)'; c.lineWidth = 1.1;
      var step = W / 4.3;
      for (k = step * .6; k < W; k += step) { c.beginPath(); for (i = 0; i <= H; i += 12) c.lineTo(k + Math.sin(i * .05 + k) * .9, i); c.stroke(); }
      for (k = step * .4; k < H; k += step) { c.beginPath(); for (i = 0; i <= W; i += 12) c.lineTo(i, k + Math.sin(i * .07 + k) * .9); c.stroke(); }
      function rock(cx, cy, rr, seed) {
        var rr2 = seeded(seed), pts = [], n = 14;
        for (var j = 0; j < n; j++) { var a = j / n * TAU; pts.push([cx + Math.cos(a) * rr * (.82 + rr2() * .25), cy + Math.sin(a) * rr * (.78 + rr2() * .25)]); }
        c.save(); c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
        for (j = 1; j <= n; j++) { var A = pts[j % n], B = pts[(j + 1) % n]; c.quadraticCurveTo(A[0], A[1], (A[0] + B[0]) / 2, (A[1] + B[1]) / 2); }
        c.closePath(); c.shadowColor = 'rgba(8,20,70,.6)'; c.shadowBlur = 18; c.shadowOffsetX = 6; c.shadowOffsetY = 10;
        c.fillStyle = '#e2d6bb'; c.fill(); c.shadowColor = 'transparent'; c.clip();
        for (j = 0; j < rr * rr * 2.4; j++) {
          var px = cx + (rr2() - .5) * rr * 2.2, py = cy + (rr2() - .5) * rr * 2.2, sh = ((px - cx) + (py - cy)) / (rr * 2) + .5;
          if (rr2() < sh * .9) { c.fillStyle = rr2() < .5 ? 'rgba(40,58,120,.75)' : 'rgba(90,100,140,.55)'; c.fillRect(px, py, 1.4, 1.4); }
        }
        c.restore();
      }
      rock(-W * .02, H * .05, W * .2, 3); rock(W * 1.02, H * .2, W * .19, 5); rock(W * .02, H * .9, W * .26, 9); rock(W * .98, H * .96, W * .23, 12);
      var sun = c.createRadialGradient(W, 0, 0, W, 0, W * 1.3);
      sun.addColorStop(0, 'rgba(255,170,90,.35)'); sun.addColorStop(1, 'rgba(255,170,90,0)');
      c.save(); c.globalCompositeOperation = 'screen'; c.fillStyle = sun; c.fillRect(0, 0, W, H); c.restore();
      function branch(x0, y0, x1, y1, n, seed) {
        var rb = seeded(seed);
        c.save(); c.strokeStyle = '#6d2a1c'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, y0 + (y1 - y0) * .2, x1, y1); c.stroke(); c.restore();
        for (var j = 0; j < n; j++) {
          var u = .15 + rb() * .85, lx = x0 + (x1 - x0) * u + (rb() - .5) * 46, ly = y0 + (y1 - y0) * u + (rb() - .5) * 46, lr = 11 + rb() * 9, rot = rb() * TAU;
          c.save(); c.shadowColor = 'rgba(255,140,70,.8)'; c.shadowBlur = 14;
          c.fillStyle = 'rgba(255,170,120,.55)'; maple(c, lx + 1.6, ly - 1.2, lr, rot); c.fill();
          c.fillStyle = rb() < .3 ? '#f2482a' : '#f2632e'; maple(c, lx, ly, lr, rot); c.fill(); c.restore();
          c.save(); maple(c, lx, ly, lr, rot); c.clip(); c.fillStyle = 'rgba(160,40,20,.55)';
          for (var q = 0; q < 40; q++) c.fillRect(lx + (rb() - .5) * lr * 2, ly + (rb() - .5) * lr * 2, 1, 1);
          c.restore();
        }
      }
      branch(W * 1.05, -H * .01, W * .45, H * .08, 16, 31); branch(-W * .05, H * .74, W * .45, H * .86, 12, 32);
    },
    grain: .55, grainA: .45, grainMode: 'multiply',
    init: function (P) {
      P.parts = [];
      for (var i = 0; i < 9; i++) P.parts.push(this.leaf(P, true));
      var t = mk(5, 5), x = t.getContext('2d'); x.fillStyle = 'rgba(25,40,110,1)'; x.beginPath(); x.arc(2.5, 2.5, 1.05, 0, TAU); x.fill();
      P.dots = P.ctx.createPattern(t, 'repeat');
    },
    leaf: function (P, any) { return { x: R(0, P.W), y: any ? R(0, P.H) : R(0, P.H * .3), z: any ? 0 : 1, rot: R(0, TAU), vr: R(-.25, .25), r: R(9, 15), vx: R(-3, 3), vy: R(2, 6) }; },
    under: function (P, c, t) {
      c.save(); c.globalCompositeOperation = 'screen';
      for (var i = 0; i < 6; i++) {
        var x = P.W * (.6 + .4 * Math.sin(t * .11 + i * 1.3)), y = P.H * (.35 + .35 * Math.cos(t * .08 + i * 2.1)), r = 26 + 14 * Math.sin(t * .5 + i);
        var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,200,140,.18)'); g.addColorStop(1, 'rgba(255,200,140,0)');
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      c.restore();
    },
    drawFish: function (P, c, f, dpr) {
      shadowOf(c, f, dpr, 11, 10, 'rgba(6,16,60,.55)');
      var fins = f.fins(), i, k;
      c.save(); c.fillStyle = 'rgba(243,232,208,.86)'; c.strokeStyle = 'rgba(30,40,100,.45)'; c.lineWidth = .7;
      for (i = 0; i < fins.length; i++) {
        var F = fins[i]; c.beginPath(); c.ellipse(F.x, F.y, F.rx, F.ry, F.rot, 0, TAU); c.fill();
        for (k = -2; k <= 2; k++) { var a = F.rot + k * .16; c.beginPath(); c.moveTo(F.bx, F.by); c.lineTo(F.bx + Math.cos(a) * F.rx * 1.75, F.by + Math.sin(a) * F.rx * 1.75); c.stroke(); }
      }
      var tl = f.tail(c); c.fill();
      for (k = 0; k <= 8; k++) { var u = k / 8, ex = tl.p1.x + (tl.p2.x - tl.p1.x) * u, ey = tl.p1.y + (tl.p2.y - tl.p1.y) * u; c.beginPath(); c.moveTo(tl.T.x, tl.T.y); c.lineTo(tl.T.x + (ex - tl.T.x) * .92, tl.T.y + (ey - tl.T.y) * .92); c.stroke(); }
      c.restore();
      c.save(); c.shadowColor = this.glow; c.shadowBlur = 16 * dpr; f.body(c); c.fillStyle = '#f4e8cf'; c.fill(); c.restore();
      c.save(); f.body(c); c.clip();
      blobs(c, f, function (b, x, y, r) { c.fillStyle = 'rgba(255,150,110,.7)'; c.beginPath(); c.arc(x + 1.4, y - 1.1, r, 0, TAU); c.fill(); });
      blobs(c, f, function (b, x, y, r) { c.fillStyle = '#f0512b'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); });
      c.globalAlpha = .28; c.fillStyle = P.dots; c.fillRect(-10, -10, P.W + 20, P.H + 20); c.globalAlpha = 1;
      c.strokeStyle = 'rgba(30,40,100,.18)'; c.lineWidth = .6;
      for (k = 2; k < 13; k++) { var A = f.at(k / 15, -1), B = f.at(k / 15 + .03, 0), C = f.at(k / 15, 1); c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.lineTo(C.x, C.y); c.stroke(); }
      c.restore();
      c.strokeStyle = 'rgba(20,30,90,.55)'; c.lineWidth = .9; f.body(c); c.stroke();
      var e = f.eyes(); c.fillStyle = '#1b2350';
      for (i = 0; i < 2; i++) { c.beginPath(); c.arc(e[i].x, e[i].y, 1.5, 0, TAU); c.fill(); }
    },
    over: function (P, c, t, dt, dpr) {
      var i, p;
      for (i = 0; i < P.parts.length; i++) {
        p = P.parts[i];
        if (p.z > 0) { p.z -= dt * .35; p.y += 14 * dt; p.rot += dt * 1.2; if (p.z <= 0) { p.z = 0; P.ring(p.x, p.y, .6); } }
        else { p.x += (p.vx * .4 + Math.sin(t * .2 + i) * 2) * dt; p.y += p.vy * .35 * dt; p.rot += p.vr * dt; }
        if (p.y > P.H + 25 || p.x < -25 || p.x > P.W + 25) P.parts[i] = this.leaf(P, false);
        var s = p.r * (1 + p.z * 1.4);
        c.save(); c.globalAlpha = p.z > 0 ? .5 + (1 - p.z) * .5 : 1;
        c.translate(4 * dpr / dpr, 6); c.fillStyle = 'rgba(8,20,70,.35)'; maple(c, p.x, p.y + p.z * 30, s, p.rot); c.fill();
        c.restore();
        c.save(); c.globalAlpha = p.z > 0 ? .5 + (1 - p.z) * .5 : 1;
        c.shadowColor = 'rgba(255,140,60,.9)'; c.shadowBlur = 12 * dpr;
        c.fillStyle = 'rgba(255,175,120,.6)'; maple(c, p.x + 1.3, p.y - 1, s, p.rot); c.fill();
        c.fillStyle = '#f35a2b'; maple(c, p.x, p.y, s, p.rot); c.fill();
        c.restore();
      }
    }
  };

  /* 겨울: 반쯤 언 연못 — 눈 덮인 얼음, 갇힌 낙엽, 깊은 물의 느린 잉어 */
  var ICE = .34;
  function iceEdge(W, H) {
    var pts = [], n = 14, r = seeded(23);
    for (var k = 0; k <= n; k++) { var u = k / n; pts.push([u * W, H * (ICE + Math.sin(u * 5.1) * .035 + (r() - .5) * .03 + (u > .7 ? .05 : 0))]); }
    return pts;
  }
  STY.winter = {
    act: .55, top: ICE + .04, ripple: [190, 220, 255], glow: 'rgba(90,170,255,.85)',
    fish: [
      { kind: 'kohaku', seed: 2, patches: [{ t: .07, s: 0, r: .75 }, { t: .3, s: .3, r: .85 }, { t: .45, s: -.3, r: .75 }, { t: .62, s: .15, r: .6 }] },
      { kind: 'asagi', seed: 6, patches: [{ t: .03, s: .7, r: .35, n: 2 }, { t: .03, s: -.7, r: .35, n: 2 }, { t: .3, s: .95, r: .45 }, { t: .3, s: -.95, r: .45 }, { t: .5, s: .95, r: .4 }, { t: .5, s: -.95, r: .4 }] }
    ],
    bg: function (P, c, W, H) {
      var g = c.createLinearGradient(0, 0, W * .3, H); g.addColorStop(0, '#2a6fb3'); g.addColorStop(.5, '#164f8f'); g.addColorStop(1, '#0a2552');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      var r = seeded(19), i;
      for (i = 0; i < 300; i++) { c.globalAlpha = .12 + r() * .12; c.fillStyle = r() < .5 ? '#4f7fb5' : '#123a6b'; c.beginPath(); c.ellipse(r() * W, r() * H, 3 + r() * 8, 2 + r() * 5, r() * PI, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
      for (i = 0; i < 9; i++) { c.save(); c.globalAlpha = .3; c.fillStyle = r() < .5 ? '#6a4a3a' : '#4a3a40'; maple(c, r() * W, H * (.4 + r() * .6), 8 + r() * 6, r() * TAU); c.fill(); c.restore(); }
      var sky = c.createLinearGradient(0, H * .3, W, H); sky.addColorStop(0, 'rgba(200,215,225,.14)'); sky.addColorStop(.5, 'rgba(200,215,225,0)');
      c.fillStyle = sky; c.fillRect(0, 0, W, H);
    },
    fg: function (P, c, W, H) {
      var r = seeded(31), pts = iceEdge(W, H), i, j;
      stone(c, -W * .02, H * .94, W * .24, 9, ['#8f9cb0', '#5f6d84', '#36425a'], false, true);
      stone(c, W * 1.02, H * .78, W * .17, 12, ['#909db2', '#5e6c85', '#35415b'], false, true);
      stone(c, W * .7, H * 1.04, W * .15, 7, ['#8b98ad', '#5b6982', '#333f58'], false, true);
      function icePath(off) {
        c.beginPath(); c.moveTo(-5, -5); c.lineTo(-5, pts[0][1] - off);
        for (j = 0; j < pts.length - 1; j++) c.quadraticCurveTo(pts[j][0], pts[j][1] - off, (pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2 - off);
        c.lineTo(W + 5, pts[pts.length - 1][1] - off); c.lineTo(W + 5, -5); c.closePath();
      }
      c.save(); icePath(0); c.fillStyle = 'rgba(140,195,245,.5)'; c.fill(); c.clip();
      for (i = 0; i < 160; i++) { var bx = r() * W, by = r() * H * (ICE + .08), br = .8 + r() * 2.4; c.strokeStyle = 'rgba(235,245,255,.55)'; c.lineWidth = .7; c.beginPath(); c.arc(bx, by, br, 0, TAU); c.stroke(); }
      c.strokeStyle = 'rgba(230,240,250,.35)'; c.lineWidth = .8;
      for (i = 0; i < 14; i++) { var x0 = r() * W, y0 = r() * H * ICE, a = r() * TAU; c.beginPath(); c.moveTo(x0, y0); for (j = 0; j < 4; j++) { a += (r() - .5) * 1.2; x0 += Math.cos(a) * 14; y0 += Math.sin(a) * 14; c.lineTo(x0, y0); } c.stroke(); }
      c.restore();
      c.save(); icePath(22); c.clip();
      var sg = c.createLinearGradient(0, 0, 0, H * ICE); sg.addColorStop(0, '#f2f7ff'); sg.addColorStop(1, '#cfe0f6');
      c.fillStyle = sg; c.fillRect(0, 0, W, H);
      for (i = 0; i < 26; i++) { var dx = r() * W, dy = r() * H * ICE, dr = 14 + r() * 34, dg = c.createRadialGradient(dx - dr * .3, dy - dr * .3, 0, dx, dy, dr); dg.addColorStop(0, 'rgba(255,255,255,.9)'); dg.addColorStop(1, 'rgba(190,205,220,0)'); c.fillStyle = dg; c.fillRect(dx - dr, dy - dr, dr * 2, dr * 2); }
      for (i = 0; i < 26; i++) { var sx = r() * W, sy = r() * H * ICE, sr = 10 + r() * 30, shg = c.createRadialGradient(sx + sr * .3, sy + sr * .3, 0, sx, sy, sr); shg.addColorStop(0, 'rgba(90,140,215,.3)'); shg.addColorStop(1, 'rgba(90,140,215,0)'); c.fillStyle = shg; c.fillRect(sx - sr, sy - sr, sr * 2, sr * 2); }
      for (i = 0; i < 700; i++) { c.fillStyle = 'rgba(255,255,255,' + r() * .8 + ')'; c.fillRect(r() * W, r() * H * ICE, 1, 1); }
      for (i = 0; i < 5; i++) { c.save(); c.globalAlpha = .55; c.fillStyle = r() < .5 ? '#8a5a33' : '#6d4a2c'; maple(c, r() * W, H * (.03 + r() * (ICE - .1)), 7 + r() * 5, r() * TAU); c.fill(); c.restore(); }
      c.restore();
      c.save(); c.shadowColor = 'rgba(150,210,255,.9)'; c.shadowBlur = 12; c.strokeStyle = 'rgba(215,238,255,.85)'; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(-5, pts[0][1]); for (j = 0; j < pts.length - 1; j++) c.quadraticCurveTo(pts[j][0], pts[j][1], (pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2); c.lineTo(W + 5, pts[pts.length - 1][1]); c.stroke();
      c.shadowBlur = 6; c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-5, pts[0][1] - 22); for (j = 0; j < pts.length - 1; j++) c.quadraticCurveTo(pts[j][0], pts[j][1] - 22, (pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2 - 22); c.lineTo(W + 5, pts[pts.length - 1][1] - 22); c.stroke();
      c.restore();
    },
    grain: .2, grainA: .2, grainMode: 'overlay',
    init: function (P) { P.parts = []; for (var i = 0; i < 40; i++) P.parts.push(this.flake(P, true)); },
    flake: function (P, any) { return { x: R(0, P.W), y: R(0, P.H), z: any ? R(0, 1) : 1, s: R(.8, 1.8), sw: R(0, TAU) }; },
    under: function (P, c, t) {
      c.save(); c.globalCompositeOperation = 'lighter';
      var x = P.W * (.5 + .3 * Math.sin(t * .05)), y = P.H * (.65 + .15 * Math.cos(t * .04)), r = P.W * .7;
      var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(90,170,255,.16)'); g.addColorStop(1, 'rgba(90,170,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, P.W, P.H); c.restore();
    },
    drawFish: function (P, c, f, dpr) {
      shadowOf(c, f, dpr, 10, 14, 'rgba(2,12,40,.55)');
      var as = f.kind === 'asagi', S = f.g.S, h = S[0], T = S[f.N - 1], fins = f.fins(), i, k;
      c.save();
      for (i = 0; i < fins.length; i++) {
        var F = fins[i]; c.beginPath(); c.ellipse(F.x, F.y, F.rx, F.ry, F.rot, 0, TAU);
        c.fillStyle = as ? 'rgba(255,150,90,.8)' : 'rgba(250,248,244,.82)'; c.fill();
      }
      f.tail(c); c.fillStyle = as ? 'rgba(150,185,225,.85)' : 'rgba(250,246,242,.85)'; c.fill();
      c.shadowColor = this.glow; c.shadowBlur = 16 * dpr; f.body(c);
      var g = c.createLinearGradient(h.x, h.y, T.x, T.y);
      if (as) { g.addColorStop(0, '#d9e6f2'); g.addColorStop(.2, '#7ea6d6'); g.addColorStop(1, '#3f6fae'); }
      else { g.addColorStop(0, '#fffdf9'); g.addColorStop(1, '#f1ebe2'); }
      c.fillStyle = g; c.fill(); c.shadowBlur = 0; c.clip();
      blobs(c, f, function (b, x, y, r) {
        var rg = c.createRadialGradient(x, y, 0, x, y, r * 1.3);
        if (as) { rg.addColorStop(0, '#ff6a2e'); rg.addColorStop(.7, 'rgba(250,95,45,.9)'); rg.addColorStop(1, 'rgba(250,95,45,0)'); }
        else { rg.addColorStop(0, '#f2262f'); rg.addColorStop(.75, 'rgba(235,35,45,.95)'); rg.addColorStop(1, 'rgba(235,35,45,0)'); }
        c.fillStyle = rg; c.beginPath(); c.arc(x, y, r * 1.3, 0, TAU); c.fill();
      });
      if (as) {
        c.strokeStyle = 'rgba(20,45,95,.32)'; c.lineWidth = .6;
        for (k = 3; k < 14; k++) for (var j = -3; j <= 3; j++) {
          var A = f.at(k / 15, j / 3.6), B = f.at(k / 15 + .035, j / 3.6 + .14), C = f.at(k / 15 + .035, j / 3.6 - .14);
          c.beginPath(); c.moveTo(B.x, B.y); c.quadraticCurveTo(A.x, A.y, C.x, C.y); c.stroke();
        }
      }
      var q = f.at(.32, -.55), sg = c.createLinearGradient(q.x - q.nx * 4, q.y - q.ny * 4, q.x + q.nx * f.wMax, q.y + q.ny * f.wMax);
      sg.addColorStop(0, 'rgba(255,255,255,.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = sg; c.fillRect(q.x - 200, q.y - 200, 400, 400);
      var sd = f.at(.4, 1.1), dg = c.createLinearGradient(sd.x, sd.y, S[6].x, S[6].y);
      dg.addColorStop(0, 'rgba(10,40,90,.35)'); dg.addColorStop(1, 'rgba(10,40,90,0)'); c.fillStyle = dg; c.fillRect(sd.x - 300, sd.y - 300, 600, 600);
      c.restore();
      c.save(); c.strokeStyle = 'rgba(160,210,255,.7)'; c.lineWidth = .9; c.shadowColor = this.glow; c.shadowBlur = 8 * dpr; f.body(c); c.stroke(); c.restore();
      var e = f.eyes(); c.fillStyle = '#2b2b2b';
      for (i = 0; i < 2; i++) { c.beginPath(); c.arc(e[i].x, e[i].y, 1.4, 0, TAU); c.fill(); }
    },
    over: function (P, c, t, dt, dpr) {
      var edge = P.H * (ICE + .02);
      c.save(); c.shadowColor = 'rgba(200,225,255,.9)'; c.shadowBlur = 6 * dpr;
      for (var i = 0; i < P.parts.length; i++) {
        var p = P.parts[i];
        p.z -= dt * .1 * p.s; p.sw += dt; p.x += Math.sin(p.sw) * 7 * dt; p.y += 6 * dt * p.s;
        if (p.z <= 0) { if (p.y > edge) P.ring(p.x, p.y, .3); P.parts[i] = this.flake(P, false); continue; }
        var rad = p.s * (1.2 + p.z * 3.2), a = .55 + (1 - p.z) * .4;
        c.globalAlpha = a; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(p.x, p.y, rad, 0, TAU); c.fill();
      }
      c.restore();
    }
  };

  /* ---------- 연못 ---------- */
  function Pond(cv, opt) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.playing = opt.playing !== false;
    this.reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.rip = []; this.t = R(0, 100); this.visible = true; this.active = opt.active !== false; this.last = 0; this.acc = 0;
    this.setSeason(opt.season || seasonOf());
    var self = this;
    this.ro = new ResizeObserver(function () { self.resize(); }); this.ro.observe(cv);
    if (window.IntersectionObserver) { this.io = new IntersectionObserver(function (es) { self.visible = es[0].isIntersecting; }); this.io.observe(cv); }
    this.onDown = function (e) {
      var b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * (self.W / b.width), y = (e.clientY - b.top) * (self.H / b.height);
      self.ring(x, y, 1, true);
      for (var i = 0; i < self.fish.length; i++) { self.fish[i].target = { x: x, y: y, life: 3.5 }; self.fish[i].boost = 1; }
      if (self.reduce) self.draw(0);
    };
    cv.addEventListener('pointerdown', this.onDown);
    this.loop = function (now) { self.raf = requestAnimationFrame(self.loop); self.tick(now); };
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }
  Pond.prototype.setSeason = function (s) { this.season = STY[s] ? s : seasonOf(); this.st = STY[this.season]; this.fish = []; if (this.W) this.resize(true); };
  Pond.prototype.resize = function (force) {
    var w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!force && w === this.W && h === this.H && dpr === this.dpr) return;
    this.W = w; this.H = h; this.dpr = dpr; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.bg = mk(w * dpr, h * dpr); var b = this.bg.getContext('2d'); b.scale(dpr, dpr); this.st.bg(this, b, w, h);
    this.grain = grainCanvas(w * dpr, h * dpr, this.st.grain, 99);
    this.fgc = null; if (this.st.fg) { this.fgc = mk(w * dpr, h * dpr); var fx = this.fgc.getContext('2d'); fx.scale(dpr, dpr); this.st.fg(this, fx, w, h); }
    this.st.init(this);
    var len = clamp(Math.min(w, h) * .56, 90, 230), defs = this.st.fish;
    this.fish = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var nf = (new Fish({ len: len * (i ? .9 : 1), x: w * (i ? .62 : .38), y: h * (i ? .72 : .5), h: i ? -2.2 : 1.1, kind: d.kind, patches: d.patches, seed: d.seed, orbit: 1 })); nf.top = this.st.top || 0; this.fish.push(nf);
    }
    for (i = 0; i < 40; i++) this.step(1 / 30);
    this.draw(0);
  };
  Pond.prototype.ring = function (x, y, a, big) { this.rip.push({ ring: true, x: x, y: y, r: big ? 4 : 2, life: a, max: a, sp: big ? 34 : 22 }); };
  Pond.prototype.step = function (dt) {
    var act = (this.playing ? 1 : .5) * this.st.act, i;
    for (i = 0; i < this.fish.length; i++) {
      var f = this.fish[i]; f.update(dt, this.W, this.H, this.fish[1 - i] || this.fish[(i + 1) % this.fish.length], act); f.geom();
      f.wakeT -= dt;
      if (f.wakeT < 0) {
        f.wakeT = .42 / Math.max(.4, act);
        var S = f.g.S[2], ang = Math.atan2(S.ny, S.nx);
        this.rip.push({ x: S.x, y: S.y, r: f.wMax * 1.5, ang: ang, life: .7, sp: f.wMax * 1.6 });
        this.rip.push({ x: S.x, y: S.y, r: f.wMax * 1.5, ang: ang + PI, life: .7, sp: f.wMax * 1.6 });
      }
    }
    for (i = this.rip.length - 1; i >= 0; i--) { var r = this.rip[i]; r.r += r.sp * dt; r.life -= dt * (r.ring ? .45 : .55); if (r.life <= 0) this.rip.splice(i, 1); }
    if (this.parts) for (i = 0; i < this.parts.length; i++) {
      var p = this.parts[i]; if (p.z > 0) continue;
      for (var k = 0; k < this.fish.length; k++) {
        var h = this.fish[k].pts[0], dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy);
        if (d < this.fish[k].wMax * 2.2 && d > 0) { var push = (1 - d / (this.fish[k].wMax * 2.2)) * 40 * dt; p.x += dx / d * push; p.y += dy / d * push; if (p.rot !== undefined) p.rot += push * .02; }
      }
    }
  };
  Pond.prototype.tick = function (now) {
    if (!this.active || !this.visible || document.hidden || !this.W) { this.last = now; return; }
    if (this.reduce) return;
    var dt = this.last ? (now - this.last) / 1000 : 0; this.last = now;
    this.acc += dt; if (this.acc < 1 / 31) return;
    dt = Math.min(.05, this.acc); this.acc = 0;
    this.t += dt; this.step(dt); this.draw(dt);
  };
  Pond.prototype.draw = function (dt) {
    var c = this.ctx, dpr = this.dpr, st = this.st, i;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.drawImage(this.bg, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    st.under(this, c, this.t);
    wakeArcs(c, this.rip, st.ripple, st === STY.summer ? rgba(st.ripple, .8) : null, dpr);
    for (i = 0; i < this.fish.length; i++) { c.save(); st.drawFish(this, c, this.fish[i], dpr, st.fish[i]); c.restore(); }
    if (this.fgc) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.fgc, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0); }
    c.save(); st.over(this, c, this.t, dt, dpr); c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.save(); c.globalCompositeOperation = st.grainMode; c.globalAlpha = st.grainA; c.drawImage(this.grain, 0, 0); c.restore();
  };
  Pond.prototype.destroy = function () { cancelAnimationFrame(this.raf); this.ro.disconnect(); if (this.io) this.io.disconnect(); this.cv.removeEventListener('pointerdown', this.onDown); };

  window.KoiPond = {
    seasonOf: seasonOf,
    mount: function (cv, opt) {
      var p = new Pond(cv, opt || {});
      return { setPlaying: function (b) { p.playing = !!b; }, setActive: function (b) { p.active = !!b; if (b) p.resize(); }, setSeason: function (s) { p.setSeason(s); }, destroy: function () { p.destroy(); }, pond: p };
    }
  };
})();
