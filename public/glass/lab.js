/* Glass Material Lab: developer panel. Hidden from users; opens with #lab, Shift+L, or a long press (1.2 s) on the T/L/L logo. */
(function () {
'use strict';
const KEY = 'tll.glass.lab', PKEY = 'tll.glass.presets';
const QN = { auto: '자동', ultra: '최고', high: '높음', balanced: '균형', fallback: '대체 (CSS 흐림)' };
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const CSS = `
.lab{position:fixed;z-index:50;top:0;right:0;bottom:0;width:min(360px,100vw);background:#111216;color:#e9e9ee;font:13px/1.35 -apple-system,BlinkMacSystemFont,Inter,"Noto Sans KR",sans-serif;
 box-shadow:-20px 0 60px rgba(0,0,0,.45);display:flex;flex-direction:column;transform:translateX(105%);transition:transform .35s cubic-bezier(.2,.8,.2,1);-webkit-user-select:none;user-select:none}
.lab.on{transform:none}
.lab header{display:flex;align-items:center;gap:10px;padding:14px 16px 10px;border-bottom:1px solid #26272e}
.lab header b{font-size:15px;flex:1}
.lab .st{font:12px "JetBrains Mono",ui-monospace,monospace;color:#9ea0ab;padding:8px 16px;border-bottom:1px solid #26272e;display:flex;gap:12px;flex-wrap:wrap}
.lab .st span b{color:#fff;font-weight:500}
.lab .bd{overflow:auto;flex:1;padding:6px 16px 30px}
.lab h4{margin:16px 0 8px;font-size:12px;font-weight:700;color:#9ea0ab}
.lab .row{display:grid;grid-template-columns:1fr 64px;gap:4px 10px;align-items:center;margin:7px 0}
.lab .row label{font-size:12.5px;color:#cfd0d8}
.lab .row output{font:12px "JetBrains Mono",ui-monospace,monospace;color:#fff;text-align:right}
.lab .row input[type=range]{grid-column:1/3;width:100%;accent-color:#8fb6ff;height:18px}
.lab select,.lab input[type=text],.lab textarea{width:100%;background:#1b1c22;color:#fff;border:1px solid #30313a;border-radius:7px;font:inherit;padding:7px 8px}
.lab textarea{height:110px;font:11px "JetBrains Mono",ui-monospace,monospace;resize:vertical}
.lab .bt{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.lab button{font:inherit;font-size:12.5px;color:#fff;background:#23242c;border:1px solid #32333d;border-radius:7px;padding:7px 10px;cursor:pointer;min-height:34px}
.lab button:hover{background:#2c2d37}.lab button[aria-pressed=true]{background:#2f4a7a;border-color:#4b6fb0}
.lab .chk{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}
.lab .chk label{display:flex;gap:7px;align-items:center;font-size:12.5px;color:#cfd0d8;min-height:28px}
.lab .tabs{display:flex;gap:4px;margin:6px 0}.lab .tabs button{flex:1}
.lab .col{display:flex;gap:8px;align-items:center;margin:8px 0}
.lab .col input[type=color]{width:44px;height:30px;border:0;background:none;padding:0}
.lab .note{color:#8a8c96;font-size:11.5px;margin:4px 0 0}`;
window.TLLGlassLab = function (E, opts = {}) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('aside'); el.className = 'lab'; el.setAttribute('aria-label', '유리 재질 랩'); document.body.appendChild(el);
  const P = TLLGlass.PARAMS, Gp = TLLGlass.GLOBALS;
  let cur = 'crystal';
  const saved = ls.get(KEY); if (saved) apply(saved, true);
  function state() { return { materials: E.materials, globals: E.globals, layers: E.layers }; }
  function apply(s, quiet) {
    if (s.materials) for (const k in s.materials) E.materials[k] = { ...(E.materials[k] || {}), ...s.materials[k] };
    if (s.globals) Object.assign(E.globals, s.globals);
    if (s.layers) Object.assign(E.layers, s.layers);
    E.invalidate(); if (!quiet) { persist(); render(); }
  }
  const persist = () => ls.set(KEY, state());
  const fmt = (v, step) => (step >= 1 ? String(Math.round(v)) : (+v).toFixed(step < .1 ? 2 : 1));
  function slider(obj, [k, label, min, max, step], path) {
    return `<div class="row"><label for="lb-${path}-${k}">${label}</label><output id="lo-${path}-${k}">${fmt(obj[k], step)}</output>
      <input type="range" id="lb-${path}-${k}" data-p="${path}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${obj[k]}"></div>`;
  }
  function render() {
    const m = E.materials[cur], presets = ls.get(PKEY) || {};
    el.innerHTML = `<header><b>유리 재질 랩</b><button data-a="close" aria-label="닫기">닫기</button></header>
     <div class="st" id="labSt"></div>
     <div class="bd">
      <h4>품질</h4><select id="labQ">${['auto', 'ultra', 'high', 'balanced', 'fallback'].map((q) => `<option value="${q}" ${E.quality === q ? 'selected' : ''}>${QN[q]}</option>`).join('')}</select>
      <p class="note">자동: 느린 프레임(상위 10%)이 21ms를 넘으면 한 단계 내리고, 12초 뒤 13ms 아래면 다시 올려 봅니다.</p>
      <h4>이전과 비교</h4><div class="bt"><button data-ab="A" aria-pressed="${E.variant === 'A'}">A 이전 유리(v3)</button><button data-ab="B" aria-pressed="${E.variant === 'B'}">B 새 엔진</button><button data-a="hold">누르는 동안 A</button></div>
      <h4>디버그 보기</h4><select id="labDbg">${TLLGlass.DEBUG.map((d) => `<option ${E.debug === d ? 'selected' : ''} value="${d}">${{ none: '없음', sdf: '거리장 (SDF)', normal: '표면 법선', refraction: '굴절 방향', fresnel: '프레넬 반사율', thickness: '두께 (높이)' }[d]}</option>`).join('')}</select>
      <h4>광학 레이어</h4><div class="chk">${TLLGlass.LAYERS.map((k) => `<label><input type="checkbox" data-ly="${k}" ${E.layers[k] ? 'checked' : ''}>${{ refraction: '굴절', dispersion: '색수차', fresnel: '프레넬 반사', specular: '반사광', scattering: '산란', tint: '틴트·투과', thickness: '광학적 두께', shadow: '그림자' }[k]}</label>`).join('')}</div>
      <h4>재질</h4><div class="tabs">${Object.keys(E.materials).map((k) => `<button data-m="${k}" aria-pressed="${k === cur}">${{ crystal: '크리스털', liquid: '리퀴드', satin: '새틴' }[k] || k}</button>`).join('')}</div>
      ${P.map((p) => slider(m, p, cur)).join('')}
      <div class="col"><input type="color" id="labTint" value="${m.tint}" aria-label="틴트 색"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="labTE" ${m.tintEnv ? 'checked' : ''}>틴트를 앨범 색에서</label></div>
      <h4>빛 · 인터랙션</h4>${Gp.map((p) => slider(E.globals, p, 'g')).join('')}
      <h4>프리셋</h4>
      <div class="bt"><input type="text" id="labName" placeholder="프리셋 이름" style="flex:1"><button data-a="save">저장</button></div>
      <div class="bt"><select id="labPre" style="flex:1">${Object.keys(presets).map((k) => `<option>${k.replace(/</g, '&lt;')}</option>`).join('') || '<option value="">저장된 프리셋 없음</option>'}</select><button data-a="load">불러오기</button><button data-a="del">삭제</button></div>
      <div class="bt"><button data-a="reset">기본값</button><button data-a="export">JSON으로 보기</button><button data-a="copy">복사</button><button data-a="import">JSON 적용</button></div>
      <textarea id="labJson" spellcheck="false" placeholder="JSON"></textarea>
      <p class="note" id="labMsg"></p>
     </div>`;
  }
  render();
  const msg = (t) => { const m = el.querySelector('#labMsg'); if (m) m.textContent = t; };
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.type === 'range') { const o = t.dataset.p === 'g' ? E.globals : E.materials[t.dataset.p]; o[t.dataset.k] = +t.value; el.querySelector(`#lo-${t.dataset.p}-${t.dataset.k}`).textContent = fmt(+t.value, +t.step); E.invalidate(); persist(); }
    if (t.id === 'labTint') { E.materials[cur].tint = t.value; E.invalidate(); persist(); }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'labQ') E.setQuality(t.value);
    if (t.id === 'labDbg') { E.debug = t.value; E.invalidate(); }
    if (t.dataset.ly) { E.layers[t.dataset.ly] = t.checked; E.invalidate(); persist(); }
    if (t.id === 'labTE') { E.materials[cur].tintEnv = t.checked ? 1 : 0; E.invalidate(); persist(); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { cur = b.dataset.m; render(); return; }
    if (b.dataset.ab) { E.variant = b.dataset.ab; E.invalidate(); render(); return; }
    const a = b.dataset.a, presets = ls.get(PKEY) || {}, ta = el.querySelector('#labJson');
    if (a === 'close') close();
    if (a === 'save') { const n = el.querySelector('#labName').value.trim() || ('프리셋 ' + (Object.keys(presets).length + 1)); presets[n] = JSON.parse(JSON.stringify(state())); ls.set(PKEY, presets); render(); msg(`'${n}' 저장함`); }
    if (a === 'load') { const n = el.querySelector('#labPre').value; if (presets[n]) { apply(JSON.parse(JSON.stringify(presets[n]))); msg(`'${n}' 불러옴`); } }
    if (a === 'del') { const n = el.querySelector('#labPre').value; if (presets[n]) { delete presets[n]; ls.set(PKEY, presets); render(); msg(`'${n}' 지움`); } }
    if (a === 'reset') { apply({ materials: JSON.parse(JSON.stringify(TLLGlass.PRESETS)), globals: { ...TLLGlass.GLOBAL_DEF }, layers: Object.fromEntries(TLLGlass.LAYERS.map((k) => [k, true])) }); msg('기본값으로 되돌림'); }
    if (a === 'export') { ta.value = JSON.stringify(state(), null, 1); msg('현재 파라미터를 아래에 넣었습니다'); }
    if (a === 'copy') { if (!ta.value) ta.value = JSON.stringify(state(), null, 1); navigator.clipboard?.writeText(ta.value).then(() => msg('복사함'), () => { ta.select(); msg('복사가 막혀 있어 글자를 선택해 두었습니다'); }); }
    if (a === 'import') { try { apply(JSON.parse(ta.value)); msg('적용함'); } catch { msg('JSON을 읽지 못했습니다'); } }
  });
  const hold = (on) => { E.variant = on ? 'A' : (holdPrev || 'B'); E.invalidate(); };
  let holdPrev = null;
  el.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-a=hold]'); if (b) { holdPrev = E.variant; hold(true); } });
  addEventListener('pointerup', () => { if (holdPrev !== null) { hold(false); holdPrev = null; render(); } });
  setInterval(() => { const s = el.querySelector('#labSt'); if (!s || !el.classList.contains('on')) return; const x = E.stats;
    s.innerHTML = `<span>초당 <b>${x.fps}</b>프레임</span><span>프레임 <b>${x.ms.toFixed(1)}ms</b></span><span>CPU <b>${x.cpu.toFixed(2)}ms</b></span><span>품질 <b>${QN[E.tier]}</b></span><span>${E.variant === 'A' ? 'A 이전 유리' : 'B 새 엔진'}</span>`; }, 250);
  function open() { el.classList.add('on'); render(); }
  function close() { el.classList.remove('on'); if (location.hash === '#lab') history.replaceState(null, '', location.pathname + location.search); }
  addEventListener('keydown', (e) => { if (e.key === 'L' && e.shiftKey) el.classList.contains('on') ? close() : open(); if (e.key === 'Escape') close(); });
  const chk = () => { if (location.hash === '#lab') open(); }; addEventListener('hashchange', chk); chk();
  if (opts.longPress) { let tm; opts.longPress.addEventListener('pointerdown', () => { tm = setTimeout(open, 1200); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) opts.longPress.addEventListener(ev, () => clearTimeout(tm)); }
  return { open, close };
};
})();
