/* 음악 앱 3D 턴테이블 (MUS-09). 전부 코드로 만든다(예전 AI 모델 deck.glb는 표면이 거칠어 버림, scripts/deck-model.mjs는 기록용)
   본체(헤어라인 알루미늄) · 플래터(옆면 스트로브 점 4줄) · 매트 · 판 · S자 톤암 · 조작부(START/STOP, 33/45, 볼륨 슬라이더, 큐 레버, 안티스케이팅 다이얼)
   · 스트로브 등 · 바늘 조명 · 45 어댑터 · 톤암 클립 · 고무 발 · RCA 케이블 · 먼지 덮개
   연출: 무지개 반사광, 조명 속 먼지, 판 휨, 스트로브 착시(속도가 맞으면 점이 멈춰 보임), 카메라 숨쉬기, 곡이 바뀔 때 무음 홈이 빛남
   좌표: +Y 위, +Z 화면 앞. 본체 1.77 × 1.44
   턴테이블 ↔ 황동 실린더 전축(2026-11-24, phono.js): 시가를 꾹 누르면 잔에 담가 끄고 토치로 다시 붙임 → 연기 속에서 바뀜(시가 ↔ 시가렛). localStorage tll.deck = 'tt' | 'phono'
   바깥(index.html)에서 쓰는 것: window.Deck3D = { ok, setPlaying(on, 진행), setLabel, drop(a, slam), shake, setNight, setTint, setVolume, flashGap,
     onScratch, onButton(kind: start·cue), onVolume(0~100), onSound(kind) }
   WebGL이 안 되면 ok = false 로 두고 예전 CSS 턴테이블을 그대로 쓴다 */
import * as THREE from '/3d/three.module.min.js';
import { RoundedBoxGeometry } from './geometries/RoundedBoxGeometry.js';
import { buildPhono } from './phono.js';
import { createDigTable } from '/dig/table.js';
import { drawLabel, blurLabel, runoutOf, styleFor, paletteOf, hash as lhash } from './label.js';
import '/sides.js';

const host = document.getElementById('deck3d');
const D = (window.Deck3D = { ok: false });
const PLATTER = new THREE.Vector3(-0.18, 0, -0.035);   // 플래터 중심(세계 좌표)
const PLATE = 0.024;                                   // 본체 윗면 높이
const PL_R = 0.645, PL_TOP = 0.066;                    // 플래터 반지름·윗면
const MAT_R = 0.62, MAT_TOP = PL_TOP + 0.004;          // 고무 매트
const REC_R = 0.6, REC_Y = MAT_TOP + 0.004;            // 판(12인치) 반지름·가운데 높이
const LIFT_ON = 0, LIFT_UP = 0.05;                     // 톤암 들림(라디안): 판 위(바늘이 판에 닿음) · 옮길 때
const ARM_H = 0.15;                                   // 톤암 관 높이(축 기준 세계 높이)
const HEAD = new THREE.Vector3(-0.165, 0, 0.92);        // 축에서 바늘까지(톤암 관절 좌표)
let RPS = 33.333 / 60;                                 // 33⅓ rpm (45 버튼을 누르면 45/60)
const PIV = new THREE.Vector3(0.645, 0, -0.4);         // 톤암 축
const GO_PX = 491, GI_PX = 222;                        // 판 그림(1024px)에서 소리 홈 바깥·안쪽 반지름
// 판 종류: LP(12인치)와 싱글(7인치). 싱글은 판을 7/12로 줄이고(두께 그대로, 그룹 scale) 라벨을 크게,
// 가운데 큰 구멍(지름 1.5인치)에 45 어댑터를 끼운다. 홈·라벨 px은 1024 그림 기준(512 = 판 반지름)
// 라벨은 실제 크기(2026-12-01): LP 라벨 지름 100mm(판 302mm), 7인치 싱글 라벨 86mm(판 175mm). 구멍은 라벨 그림(label.js)이 그린다
const LP = { r: REC_R, go: GO_PX, gi: GI_PX, lr: 170, s: 1 };
const SINGLE = { r: REC_R * 7 / 12, go: 493, gi: 292, lr: 252, hole: 112, s: 7 / 12, big: true };
const MM = REC_R / 151; // 1mm(12인치 판 반지름 151mm = REC_R)
// 폰은 거칠기·라벨 범프 그림을 작게(메모리)
const HQ = !matchMedia('(pointer: coarse)').matches; // 터치 기기(폰·아이패드)는 거칠기·범프·흐림 그림판을 작게(사파리 캔버스 메모리 한도)
const kindOf = (L) => (L && L.single ? SINGLE : LP); // Spotify 'single' 앨범

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
} catch { renderer = null; }

if (renderer && host) start();

function start() {
  // 해상도: 레티나(2배)를 다 쓰면 픽셀이 4배라 패드·폰에서 버벅인다. 1.5배까지만(2026-11-13)
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // 실제 그림자(판·톤암·본체가 책상에 떨어뜨리는 그림자)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // 그림자는 움직일 때만 다시 그린다(loop)
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // 반사 환경: 어두운 스튜디오에 길쭉한 소프트박스 3개(금속에 줄무늬 반사가 생겨 은색이 살아난다)
  {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ color: 0x2a2c31, side: THREE.BackSide })); env.add(room);
    const box = (w, h, x, y, z, ry, rx, col, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
    box(9, 1.6, -1.5, 6, 1.5, 0.3, Math.PI / 2, 0xffffff, 6);     // 위 왼쪽 긴 소프트박스
    box(1.2, 6, 6.5, 2.5, -1, -Math.PI / 2, 0, 0xdfe8ff, 3.5);     // 오른쪽 세로 스트립(차가운 빛)
    box(5, 1, 0, 3, -7, 0, 0, 0xffe2c0, 2.5);                       // 뒤쪽 따뜻한 띠
    box(14, 3, 0, -3, 6, 0, -0.4, 0x8a8f99, 1);                     // 앞쪽 바닥 반사
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.02).texture;
  }
  const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(-1.5, 3, 1.5); scene.add(key);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; key.shadow.radius = 8;
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 7 });
  // 역광: 뒤에서 본체 윤곽을 따라 가는 빛(조명 모드에서 더 세게)
  const rim = new THREE.DirectionalLight(0xcfe0ff, 0.5); rim.position.set(0.6, 1.1, -3); scene.add(rim);
  // 밤 조명: 방 불을 끄고 스트로브 등 · 판 위 따뜻한 조명만(night 0→1로 서서히)
  let night = 0, nightT = 0;
  const spot = new THREE.SpotLight(0xffd8a8, 0, 3.2, 0.42, 0.65, 1.4); spot.position.set(-0.35, 1.9, 0.55);
  spot.target.position.set(-0.18, 0, -0.035); scene.add(spot, spot.target);
  const armLamp = new THREE.PointLight(0xfff1d6, 0, 0.45, 2); armLamp.position.set(0.5, 0.2, 0.42); scene.add(armLamp);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  // 디깅(카드덱) 불빛: 처음부터 장면에 두고 세기만 바꾼다(나중에 더하면 모든 셰이더를 다시 만듦)
  const digSpot = new THREE.SpotLight(0xffd8a8, 0, 6, 0.62, 0.75, 1); const digFront = new THREE.DirectionalLight(0xfff1df, 0);
  scene.add(digSpot, digSpot.target, digFront, digFront.target);

  const deck = new THREE.Group(); scene.add(deck);
  // 턴테이블(tt) · 황동 실린더 전축(phono). 시가를 꾹 눌러 바꿈(bar.dunk → setMode)
  let phono = null; // 황동 실린더 전축(phono.js, 처음 쓸 때 만듦)
  let deckMode = (() => { try { return localStorage.getItem('tll.deck') === 'phono' ? 'phono' : 'tt'; } catch { return 'tt'; } })();

  // 헤어라인 결(브러시드 알루미늄): 가로로 가는 줄을 촘촘히
  function brushed() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#c9ccd1'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { const y = Math.random() * 512, v = 180 + Math.random() * 70 | 0; g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.12 + Math.random() * 0.2})`; g.fillRect(Math.random() * 512 - 200, y, 120 + Math.random() * 500, 0.6 + Math.random()); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
  }
  const brush = brushed();
  // 받침(본체 밑 두께): AI 모델은 얇은 판이라 상자를 밑에 댄다. 하이엔드 느낌으로 헤어라인 알루미늄
  const BODY_H = PLATE + 0.165;
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(1.77, BODY_H, 1.44, 5, 0.035), new THREE.MeshPhysicalMaterial({ color: 0xdfe2e6, map: brush, metalness: 0.82, roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.4 }));
  plinth.position.set(0, PLATE - BODY_H / 2, 0); plinth.castShadow = true; plinth.receiveShadow = true; deck.add(plinth);
  // 윗판 단차: 한 단 올라온 판 + 둘레를 깎아 낸 반짝이는 테
  {
    const top = new THREE.Mesh(new RoundedBoxGeometry(1.71, 0.006, 1.38, 2, 0.012), new THREE.MeshPhysicalMaterial({ color: 0xe6e8ec, map: brush, metalness: 0.85, roughness: 0.28, clearcoat: 0.3 }));
    top.position.set(0, PLATE + 0.001, 0); top.receiveShadow = true; deck.add(top);
    const pol = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
    for (const [w, d, x, z] of [[1.71, 0.004, 0, 0.69], [1.71, 0.004, 0, -0.69], [0.004, 1.38, 0.855, 0], [0.004, 1.38, -0.855, 0]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0065, d), pol); e.position.set(x, PLATE + 0.0012, z); deck.add(e);
    }
    // 위쪽 모서리를 깎아 낸 면(빛이 한 줄로 맺힌다)
    const ch = new THREE.Mesh(new RoundedBoxGeometry(1.775, 0.008, 1.445, 3, 0.004), pol); ch.position.set(0, PLATE - 0.006, 0); deck.add(ch);
  }
  // 고무 발 4개(알루미늄 테 + 검은 고무)
  for (const [fx, fz] of [[-0.74, -0.6], [0.74, -0.6], [-0.74, 0.6], [0.74, 0.6]]) {
    const ft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.03, 32), new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.9 }));
    ft.position.set(fx, -0.165 - 0.015, fz); ft.castShadow = true; deck.add(ft);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.008, 32), new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.85, roughness: 0.3 }));
    rim.position.set(fx, -0.165 - 0.004, fz); deck.add(rim);
  }
  // 앞면 각인: 글자가 파인 것처럼(어두운 글자 + 아래 밝은 테)
  {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const g = c.getContext('2d');
    const eng = (txt, x, align, size, sp) => {
      g.font = `600 ${size}px "Roboto Flex", "JetBrains Mono", sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = sp + 'px';
      g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(txt, x, 66);
      g.fillStyle = 'rgba(40,42,48,.78)'; g.fillText(txt, x, 63);
    };
    eng('T/L/L', 90, 'left', 54, 14);
    eng('DIRECT DRIVE TURNTABLE', 520, 'left', 26, 8);
    eng('33⅓ · 45 RPM', 1958, 'right', 30, 8);
    g.fillStyle = 'rgba(40,42,48,.35)'; g.fillRect(470, 46, 2, 36);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.106), new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.6, roughness: 0.4 }));
    face.position.set(0, -0.07, 0.7205); deck.add(face);
  }
  // 책상에 떨어지는 그림자만(2026-11-17 사용자 선택 7: 0.22 → 0.35, 퍼짐 넓게) 그리는 바닥(배경은 비친다)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.196; floor.receiveShadow = true; deck.add(floor);
  // 바닥 그림자
  const sh = document.createElement('canvas'); sh.width = sh.height = 128;
  const sg = sh.getContext('2d'), gr = sg.createRadialGradient(64, 64, 10, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(.55, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.197; deck.add(shadow);

  // 탁자 위 온더락 잔(보드카·각얼음)과 그 앞 크리스털 재떨이에 걸쳐 둔 시가, 끝에서 피어오르는 리본 연기(2026-11-17 · 11-18 사용자 요청)
  // 본체 오른쪽 옆, 가죽 코스터 위. 실제 크기 비율(턴테이블 폭 45cm = 1.77): 잔 지름 8.5cm · 높이 8.5cm, 시가 12.5cm · 링 50
  // 유리는 PC·패드 실제 굴절 / 폰 조명 반응(아래 GMODE). 잔을 누르면 살짝 돌며 쨍(D.onBar)
  const bar = (() => {
    // 유리(2026-11-17 사용자 선택 D): PC·패드 = 실제 굴절(C), 폰 = 조명에 반응하는 유리(B). 둘 다 스스로 빛나지 않고 방 조명(잔 위 스포트·반짝 점광)을 따라 밝기가 바뀐다
    //  - 공통 겉면(specM): 검은 바탕 + 반사만 더하기 섞기 → 빛이 닿는 컷 면·테에만 하이라이트, 어두운 쪽은 투명
    //  - C: 잔 뒤 장면(앱 배경과 같은 그라데이션 판 + 턴테이블)을 반 해상도로 따로 그려(prepass, 4프레임에 한 번) 술·얼음·굽이 그걸 굴절해 보여 줌
    //    (예전 transmission은 화면 뒤 CSS 배경을 못 봐서 탁해졌다 → 배경판을 3D 안에 같은 모양으로 둠)
    //  - 강제: localStorage tll.glass = "b" | "c"
    const GMODE = (() => { try { const v = JSON.parse(localStorage.getItem('tll.glass')); if (v === 'b' || v === 'c') return v; } catch {} return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600 ? 'b' : 'c'; })();
    const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
    const specM = (flat, o = {}) => new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: o.r ?? 0.03, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1, envMapIntensity: o.env ?? 1.5, flatShading: !!flat, opacity: o.a ?? 0.05, side: o.side ?? THREE.FrontSide, ...ADD });
    // 잔 뒤 장면(굴절용)
    const rt = GMODE === 'c' ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }) : null;
    const bdC = document.createElement('canvas'); bdC.width = 256; bdC.height = 160; { const x = bdC.getContext('2d'); const r = x.createRadialGradient(115, 72, 0, 115, 72, 190); r.addColorStop(0, '#1c1d22'); r.addColorStop(0.7, '#0a0a0c'); r.addColorStop(1, '#0a0a0c'); x.fillStyle = r; x.fillRect(0, 0, 256, 160); }
    const bdT = new THREE.CanvasTexture(bdC); bdT.colorSpace = THREE.SRGBColorSpace;
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bdT, depthWrite: false, toneMapped: false })); backdrop.visible = false; backdrop.renderOrder = -10; scene.add(backdrop);
    const lampU = { dir: { value: new THREE.Vector3(0, 1, 0) }, col: { value: new THREE.Color(0xffe2b8) }, k: { value: 0 } };
    const resU = { value: new THREE.Vector2(1, 1) }, timeU = { value: 0 };
    // 굴절 셰이더: 화면 자리 + 면 기울기만큼 비켜 뒤 장면을 읽고(색마다 조금씩 달리: 분산), 투과색을 곱하고, 조명이 닿는 곳에 반사·가장자리
    const refrM = (o) => new THREE.ShaderMaterial({
      uniforms: { tBack: { value: rt && rt.texture }, res: resU, tint: { value: new THREE.Color(...o.tint) }, glow: { value: new THREE.Color(...(o.glow || [0, 0, 0])) }, str: { value: o.str }, rimK: { value: o.rim },
        lampDir: lampU.dir, lampCol: lampU.col, lampK: lampU.k, liqY: { value: -1e3 }, liqT: { value: new THREE.Color(...(o.liqT || [0.95, 0.97, 1.0])) }, tm: timeU },
      vertexShader: 'varying vec3 vN; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform sampler2D tBack; uniform vec2 res; uniform vec3 tint, glow, lampDir, lampCol, liqT; uniform float str, rimK, lampK, liqY, tm;
varying vec3 vN; varying vec3 vW;
void main(){
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = ${o.flat ? 'normalize(cross(dFdx(vW), dFdy(vW)))' : 'normalize(vN)'}; if (dot(N, V) < 0.0) N = -N;
  vec3 nv = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  vec2 uv = gl_FragCoord.xy / res, off = -nv.xy * str;
  ${o.shim ? 'float nt = 1.0 - smoothstep(0.0, 0.035, liqY - vW.y); off += vec2(sin(vW.x * 95.0 + tm * 3.1) + sin(vW.y * 140.0 + tm * 1.7), cos(vW.z * 85.0 + tm * 2.5)) * 0.0035 * nt; // 수면 근처 아지랑이' : ''}
  vec3 bg = vec3(texture2D(tBack, uv + off * 0.94).r, texture2D(tBack, uv + off).g, texture2D(tBack, uv + off * 1.06).b);
  vec3 col = bg * tint;
  if (vW.y < liqY && ${o.inLiq ? 'true' : 'false'}) col *= liqT;
  float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  float s = pow(max(dot(N, normalize(lampDir + V)), 0.0), 140.0);
  float hk = clamp(1.0 - (liqY - vW.y) / 0.105 * 0.8, 0.2, 1.0); // 술: 위(빛 들어오는 쪽)일수록 밝음. 술이 아니면 liqY가 아주 낮아 hk = 1
  col += lampCol * lampK * (s * 1.4 + f * rimK) + glow * lampK * hk * (0.55 + 0.45 * f);
  gl_FragColor = vec4(col, ${o.alpha ?? '1.0'});
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      transparent: o.alpha != null, depthWrite: o.alpha == null,
    });
    const g = new THREE.Group(); g.position.set(1.25, -0.196, 0.04); deck.add(g);
    // 가죽 코스터: 소가죽 적갈색 + 둘레 스티치
    const cc = document.createElement('canvas'); cc.width = cc.height = 256; const cg = cc.getContext('2d');
    const lg = cg.createRadialGradient(128, 118, 10, 128, 128, 128); lg.addColorStop(0, '#5a2318'); lg.addColorStop(0.8, '#3e160f'); lg.addColorStop(1, '#2a0d08');
    cg.fillStyle = lg; cg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) { cg.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '120,60,40'},${Math.random() * 0.12})`; cg.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1); }
    cg.strokeStyle = 'rgba(210,170,120,.55)'; cg.lineWidth = 2.4; cg.setLineDash([7, 5]); cg.beginPath(); cg.arc(128, 128, 112, 0, Math.PI * 2); cg.stroke();
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace;
    const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.012, 64), [new THREE.MeshStandardMaterial({ color: 0x2a0d08, roughness: 0.7 }), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.55 }), new THREE.MeshStandardMaterial({ color: 0x2a0d08 })]);
    coaster.position.y = 0.006; coaster.receiveShadow = true; g.add(coaster);
    // 코스터에 맺힌 빛(술·얼음을 지나 모인 하얀 무늬, 조명 반대쪽으로 비켜 남)
    const csC = document.createElement('canvas'); csC.width = csC.height = 128; { const x = csC.getContext('2d'); const r = x.createRadialGradient(64, 64, 6, 64, 64, 64); r.addColorStop(0, 'rgba(235,242,255,.9)'); r.addColorStop(0.35, 'rgba(210,225,245,.4)'); r.addColorStop(0.7, 'rgba(180,200,230,.1)'); r.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128); }
    const causM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(csC), color: 0xffffff, opacity: 0, ...ADD });
    const caus = new THREE.Mesh(new THREE.CircleGeometry(0.15, 40), causM); caus.rotation.x = -Math.PI / 2; caus.scale.set(1.15, 0.85, 1); caus.position.set(0.05, 0.0125, -0.04); caus.visible = GMODE === 'c'; g.add(caus); // 폰용에선 바닥에 방사선 무늬가 져서 끔
    const G = new THREE.Group(); G.position.y = 0.012; g.add(G);
    const R = 0.165, H = 0.33, W = 0.011, B = 0.058;
    // 잔: 바깥은 크리스털 컷(아래 2/3 세로 면 + 굽 위 다이아몬드 띠), 안은 매끈. 얇은 벽은 겉면 반사만(굴절은 두꺼운 굽·술·얼음)
    const prof = [[0, B], [R - W - 0.006, B], [R - W, B + 0.01], [R - W, H - 0.004], [R - W * 0.45, H], [R - 0.001, H - 0.004], [R, H * 0.68], [R - 0.004, 0.03], [R - 0.012, 0.006], [R - 0.022, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), specM(false, { side: THREE.DoubleSide, a: 0.04 })); glass.renderOrder = 6; G.add(glass);
    // 아주 옅은 유리 몸(빛을 조금 먹어 뒤가 살짝 어두워짐)
    const tintG = new THREE.Mesh(glass.geometry, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.1, depthWrite: false })); tintG.renderOrder = 3; G.add(tintG);
    // 테: 얇은 반사선 하나로 윤곽
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R - W * 0.45, 0.0022, 8, 96), new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.08, clearcoat: 1, envMapIntensity: 2, opacity: 0.06, ...ADD })); lip.rotation.x = Math.PI / 2; lip.position.y = H - 0.001; lip.renderOrder = 7; G.add(lip);
    // 두꺼운 굽
    const baseG = new THREE.CylinderGeometry(R - 0.012, R - 0.02, B - 0.006, 48);
    const base = new THREE.Mesh(baseG, GMODE === 'c' ? refrM({ tint: [0.86, 0.9, 0.93], str: 0.05, rim: 0.5 }) : new THREE.MeshPhysicalMaterial({ color: 0xc9d6df, roughness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, clearcoat: 1 }));
    base.position.y = (B - 0.006) / 2 + 0.003; base.renderOrder = 2; G.add(base);
    // 컷 면: 아래 2/3에 세로로 깎은 면 24개(빛이 닿는 몇 면만 반짝)
    const facet = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0015, R - 0.004, H * 0.62, 24, 1, true), specM(true, { a: 0.03, env: 2 })); facet.position.y = 0.03 + H * 0.31; facet.renderOrder = 6; G.add(facet);
    // 굽 위 다이아몬드 띠
    const cutM = specM(true, { a: 0.02, env: 2.5 });
    for (let i = 0; i < 12; i++) for (const s of [1, -1]) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.06, 0.006), cutM); const a = (i / 12) * Math.PI * 2 + (s > 0 ? 0 : Math.PI / 12);
      v.position.set(Math.cos(a) * (R - 0.001), 0.05, Math.sin(a) * (R - 0.001)); v.rotation.set(0, -a, s * 0.55); v.renderOrder = 6; G.add(v);
    }
    // 술: 보드카(2026-11-17 사용자 선택 B + 각얼음). 거의 투명, 물처럼 꺾임(술 너머 얼음·굽·코스터가 휘어 보임). 수면은 가장자리가 벽을 타고 살짝 올라가고(메니스커스)
    // 조명·테가 비침, 잔을 누르면 잔물결. 옆에서 보이는 수면 경계는 은빛 선. C = 굴절 셰이더(수면 근처 아지랑이 일렁임), B = 아주 옅은 반투명
    const LQ = 0.105, LR = R - W - 0.002;
    const liqG = new THREE.CylinderGeometry(LR, LR - 0.006, LQ, 64, 1, true);
    const liqM = GMODE === 'c' ? refrM({ tint: [0.97, 0.985, 1.0], glow: [0.02, 0.022, 0.026], str: 0.06, rim: 0.5, alpha: '0.6', shim: true })
      : new THREE.MeshPhysicalMaterial({ color: 0xe8eef2, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.14, depthWrite: false });
    const liq = new THREE.Mesh(liqG, liqM); liq.position.y = B + LQ / 2 + 0.002; liq.renderOrder = 5; G.add(liq);
    // 수면: 고리 12줄짜리 원판(잔물결을 꼭짓점으로 움직임). 가운데 평평, 벽 쪽 3mm에서 솟음
    const surfG = new THREE.RingGeometry(0.0005, LR - 0.0005, 64, 12); const surfP = surfG.attributes.position, surfR = new Float32Array(surfP.count);
    for (let i = 0; i < surfP.count; i++) surfR[i] = Math.hypot(surfP.getX(i), surfP.getY(i));
    const menis = (r) => { const d = LR - r; return d < 0.012 ? Math.pow(1 - d / 0.012, 2.2) * 0.0045 : 0; };
    let rip0 = -1;
    function shapeSurf(t) { const k = rip0 < 0 ? -1 : (t - rip0) / 2600; for (let i = 0; i < surfP.count; i++) { const r = surfR[i]; let z = menis(r); if (k >= 0 && k < 1) { const front = k * LR * 2.2; z += Math.sin((r - front) * 160) * Math.exp(-Math.abs(r - front) * 60) * 0.0028 * (1 - k) * (1 - k); } surfP.setZ(i, z); } surfP.needsUpdate = true; surfG.computeVertexNormals(); if (k >= 1) rip0 = -1; }
    shapeSurf(0);
    const liqTop = new THREE.Mesh(surfG, GMODE === 'c' ? refrM({ tint: [0.98, 0.99, 1.0], str: 0.03, rim: 0.9, alpha: '0.55' }) : specM(false, { a: 0.03, r: 0.02, env: 2.5 }));
    liqTop.rotation.x = -Math.PI / 2; liqTop.position.y = LQ / 2 + 0.0004; liqTop.renderOrder = 6; liq.add(liqTop);
    const liqSpec = new THREE.Mesh(surfG, specM(false, { a: 0.0, r: 0.015, env: 3 })); liqSpec.rotation.x = -Math.PI / 2; liqSpec.position.y = LQ / 2 + 0.0006; liqSpec.renderOrder = 7; liq.add(liqSpec);
    // 수면 경계 은빛 선(옆에서 볼 때 전반사로 빛나는 띠)
    const silver = new THREE.Mesh(new THREE.TorusGeometry(LR - 0.0006, 0.0011, 6, 96), new THREE.MeshBasicMaterial({ color: 0xdfe8f0, opacity: 0, ...ADD })); silver.rotation.x = Math.PI / 2; silver.position.y = LQ / 2 + 0.002; silver.renderOrder = 7; liq.add(silver);
    const tex = (w, h, draw, srgb) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    const rr = (() => { let sd = 23; return () => ((sd = (sd * 16807) % 2147483647) / 2147483647); })();
    // 술 다리(legs, PC·패드만): 수면 위 안쪽 벽에 술이 흘러내린 얇은 자국. 반사로만 보임(clearcoatMap). 잔을 돌리면 새로 생겨 몇 초 동안 흘러내림
    const legT = GMODE === 'c' ? tex(512, 256, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff';
      for (let i = 0; i < 26; i++) { const lx = rr() * w, top = h * (0.05 + rr() * 0.45), lw = 2 + rr() * 4; x.globalAlpha = 0.35 + rr() * 0.5; x.fillRect(lx, top, lw, h - top); x.beginPath(); x.ellipse(lx + lw / 2, top + 2, lw * 0.9, lw * 1.3, 0, 0, Math.PI * 2); x.fill(); }
      x.globalAlpha = 0.5; x.fillRect(0, h - 10, w, 10); }) : null;
    const legM = legT ? new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.04, clearcoat: 1, clearcoatMap: legT, clearcoatRoughness: 0.02, specularIntensity: 0, envMapIntensity: 0, side: THREE.BackSide, opacity: 0, ...ADD }) : null;
    const LEGH = 0.11;
    const legs = legM ? new THREE.Mesh(new THREE.CylinderGeometry(R - W - 0.0004, R - W - 0.0004, LEGH, 64, 1, true), legM) : null;
    if (legs) { legs.position.y = B + LQ + 0.004 + LEGH / 2; legs.renderOrder = 6; G.add(legs); }
    let legT0 = -1e9;
    // 차가움: 잔 바깥(술 높이 아래)에 뿌연 성에 + 맺힌 물방울. 몇 방울은 흘러내림(겹 하나를 아래로 흘림)
    const CH = B + LQ + 0.02;
    const frostT = tex(1024, 256, (x, w, h) => { x.clearRect(0, 0, w, h);
      for (let i = 0; i < 26000; i++) { x.fillStyle = `rgba(235,242,248,${rr() * 0.12})`; x.fillRect(rr() * w, rr() * h, 1.6, 1.6); }
      for (let i = 0; i < 520; i++) { const px = rr() * w, py = rr() * h, r = 0.8 + Math.pow(rr(), 3) * 5; x.fillStyle = 'rgba(200,215,228,.4)'; x.beginPath(); x.ellipse(px, py, r, r * 1.1, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.arc(px - r * 0.3, py - r * 0.35, r * 0.3, 0, Math.PI * 2); x.fill(); }
      const fade = x.createLinearGradient(0, 0, 0, 30); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = fade; x.fillRect(0, 0, w, 30); }, true);
    frostT.repeat.set(1, 1);
    const frost = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0022, R - 0.002, CH - 0.01, 72, 1, true), new THREE.MeshPhysicalMaterial({ map: frostT, transparent: true, depthWrite: false, roughness: 0.25, clearcoat: 0.6, color: 0xffffff }));
    frost.position.y = 0.01 + (CH - 0.01) / 2; frost.renderOrder = 8; G.add(frost);
    const runT = tex(1024, 512, (x, w, h) => { x.clearRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) { const px = rr() * w, top = rr() * h, len = 60 + rr() * 140, r = 2.2 + rr() * 1.8;
        const gr = x.createLinearGradient(0, top - len, 0, top); gr.addColorStop(0, 'rgba(210,225,236,0)'); gr.addColorStop(1, 'rgba(210,225,236,.35)'); x.fillStyle = gr; x.fillRect(px - r * 0.45, top - len, r * 0.9, len);
        x.fillStyle = 'rgba(205,220,232,.45)'; x.beginPath(); x.ellipse(px, top, r, r * 1.35, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(px - r * 0.3, top - r * 0.4, r * 0.35, 0, Math.PI * 2); x.fill(); } }, true);
    const runs = new THREE.Mesh(frost.geometry, new THREE.MeshPhysicalMaterial({ map: runT, transparent: true, depthWrite: false, roughness: 0.15, clearcoat: 1 }));
    runs.position.copy(frost.position); runs.renderOrder = 8; G.add(runs);
    // 각얼음: 손으로 깎은 덩어리(모서리를 비스듬히 쳐 내고 면마다 기울기가 조금씩 다름) — 각진 면으로 빛을 받음
    const iceG = (() => { const g0 = new THREE.BoxGeometry(0.17, 0.164, 0.17, 4, 4, 4); const P = g0.attributes.position; const n3 = (x, y, z) => Math.sin(x * 61 + y * 17) * Math.cos(z * 47 - x * 13) + Math.sin(y * 73 + z * 29) * 0.5;
      for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        const c = Math.abs(x) / 0.085 + Math.abs(y) / 0.082 + Math.abs(z) / 0.085; if (c > 2.55) { const k = 2.55 / c; x *= k; y *= k; z *= k; } // 모서리 쳐 냄
        const e = Math.abs(x) / 0.085 + Math.abs(z) / 0.085; if (e > 1.82) { const k = 1.82 / e; x *= k; z *= k; }
        const d = 1 + n3(x, y, z) * 0.025; P.setXYZ(i, x * d, y * (1 + n3(z, x, y) * 0.02), z * d); }
      const g1 = g0.toNonIndexed(); g1.computeVertexNormals(); return g1; })();
    const iceM = GMODE === 'c' ? refrM({ tint: [1.0, 1.0, 1.0], glow: [0.035, 0.04, 0.045], str: 0.08, rim: 1.1, inLiq: true, flat: true, alpha: '1.0', liqT: [0.94, 0.96, 0.99] })
      : new THREE.MeshPhysicalMaterial({ color: 0xe2ebf2, roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.32, depthWrite: false, flatShading: true });
    const ice = new THREE.Mesh(iceG, iceM);
    ice.position.set(0.006, B + 0.094, -0.004); ice.rotation.set(0.1, 0.55, -0.07); ice.renderOrder = 3; G.add(ice);
    // 녹은 겉: 젖은 광택 + 흘러내린 자국(반사로만)
    const meltT = tex(256, 256, (x, w, h) => { x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; for (let i = 0; i < 22; i++) { x.globalAlpha = 0.3 + rr() * 0.6; const px = rr() * w, top = rr() * h * 0.5; x.fillRect(px, top, 1.5 + rr() * 2.5, 30 + rr() * 120); } });
    const iceS = new THREE.Mesh(iceG, new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.03, clearcoat: 1, clearcoatMap: meltT, clearcoatRoughness: 0.01, specularIntensity: 0.7, envMapIntensity: 1.8, flatShading: true, opacity: 0.02, ...ADD })); iceS.renderOrder = 6; ice.add(iceS);
    // 얼음 속: 가운데 하얀 공기 기둥(겹친 흐린 덩어리), 가는 금 두 장, 작은 기포 점
    const inside = new THREE.Group(); ice.add(inside);
    const soft = tex(64, 64, (x) => { const g2 = x.createRadialGradient(32, 32, 0, 32, 32, 32); g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(0.5, 'rgba(255,255,255,.35)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g2; x.fillRect(0, 0, 64, 64); });
    for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xffffff, transparent: true, opacity: 0.09, depthWrite: false })); sp.position.set((rr() - 0.5) * 0.02, -0.03 + i * 0.012, (rr() - 0.5) * 0.02); sp.scale.set(0.03 + rr() * 0.02, 0.05 + rr() * 0.03, 1); sp.renderOrder = 4; inside.add(sp); }
    const crackT = tex(256, 256, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineCap = 'round';
      const branch = (px, py, a, len, lw, n) => { if (n <= 0 || len < 6) return; const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len; x.lineWidth = lw; x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey); x.stroke();
        for (let k = 0; k < 2; k++) branch(px + (ex - px) * rr(), py + (ey - py) * rr(), a + (rr() - 0.5) * 1.6, len * 0.55, lw * 0.6, n - 1); };
      branch(30, 200, -0.7, 150, 1.6, 4); x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.ellipse(110, 130, 80, 40, -0.7, 0, Math.PI * 2); x.fill(); });
    for (const [px, py, pz, ry, rz] of [[0.01, 0.01, 0.0, 0.6, 0.3], [-0.02, -0.02, 0.01, -0.9, -0.4]]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: crackT, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })); pl.position.set(px, py, pz); pl.rotation.set(0, ry, rz); pl.renderOrder = 4; inside.add(pl); }
    { const N2 = 40, pos = new Float32Array(N2 * 3); for (let i = 0; i < N2; i++) { pos[i * 3] = (rr() - 0.5) * 0.12; pos[i * 3 + 1] = (rr() - 0.5) * 0.11; pos[i * 3 + 2] = (rr() - 0.5) * 0.12; }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: soft, color: 0xffffff, size: 0.004, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true })); pts.renderOrder = 4; inside.add(pts); }
    // 녹기: 판을 올린 뒤 10분에 걸쳐 조금씩 작아지고 모서리가 둥글어짐(크기 88%까지), 술이 아주 조금 늘어남. 판을 바꾸면 새 얼음(newIce)
    let melt0 = performance.now();
    // 굴절용 앞 그리기: 잔 속(굴절하는 것들)만 감추고, 배경판을 카메라 뒤 먼 곳에 화면 가득 세워 반 해상도로 그림
    const refrParts = [base, ice, liq, glass, tintG, facet, lip, caus, frost, runs].concat(legs ? [legs] : []);
    const _ds = new THREE.Vector2(), _dir = new THREE.Vector3();
    function prepass(n) {
      if (!rt) return;
      renderer.getDrawingBufferSize(_ds); resU.value.copy(_ds);
      const w = Math.max(4, _ds.x >> 1), h = Math.max(4, _ds.y >> 1);
      const fresh = rt.width !== w || rt.height !== h; if (fresh) rt.setSize(w, h);
      if (!fresh && n % 4) return;
      const D0 = 9, hh = 2 * D0 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      cam.getWorldDirection(_dir); backdrop.position.copy(cam.position).addScaledVector(_dir, D0); backdrop.quaternion.copy(cam.quaternion); backdrop.scale.set(hh * cam.aspect * 1.05, hh * 1.05, 1);
      const vis = refrParts.map((m) => m.visible); refrParts.forEach((m) => { m.visible = false; }); backdrop.visible = true;
      const prevRT = renderer.getRenderTarget(), sm = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x0a0a0c, 1); renderer.clear(); renderer.render(scene, cam);
      renderer.setRenderTarget(prevRT); renderer.setClearColor(0x000000, 0); renderer.shadowMap.needsUpdate = sm;
      refrParts.forEach((m, i) => { m.visible = vis[i]; }); backdrop.visible = false;
    }
    // 누르는 자리(보이지 않는 원기둥, 잔·시가를 감쌈)
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.04, R + 0.04, H + 0.12, 16), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    hit.position.y = (H + 0.12) / 2; hit.userData.act = 'bar'; G.add(hit);
    // 시가(로부스토 12.5cm · 링 50, 2026-11-17 사용자 요청 '더 현실적이고 디테일 있게'): 잔 테에 가로로 걸침. 축(로컬 x) 머리 -0.16 ~ 불씨 +0.30, 재 ~ +0.35
    // 겉잎: 얼룩진 콜로라도 갈색 + 비스듬히 감긴 이음매 + 잎맥(울퉁불퉁: bump) + 기름기(클리어코트). 몸통 굵기도 손으로 만 것처럼 아주 조금씩 다름
    // 머리: 세 겹 캡 + 길로틴으로 자른 단면(속잎이 보임). 발: 탄 띠(그을음) → 불씨 고리(깜빡임) → 겹겹이 쌓인 재(금 간 회백색)
    // 크리스털 재떨이(2026-11-18 사용자 요청: 시가를 잔에서 떼어 따로 · 홈 대신 대각선 대칭의 아트 문양 음각): 잔 앞 탁자 위
    // 팔각 두꺼운 유리 + 둥근 우묵한 속. 바닥 가운데 큰 원형 문양(8방향 대칭: 90도 돌림 + 대각선 거울)과 옆면 여덟 칸 문양을 서리 낀 음각처럼(빛이 닿으면 하얗게)
    // 유리는 잔과 같은 방식(PC·패드 굴절 refrM / 폰 옅은 반투명) + 반사 겉면 specM
    const tray = new THREE.Group(); tray.position.set(1.17, -0.196, 0.56); tray.rotation.y = 0.18; deck.add(tray);
    const RO = 0.2, RI = 0.135, TH = 0.095, BF = 0.042, P8 = Math.PI / 8;
    const outerP = [[0, 0], [RO - 0.014, 0], [RO, 0.012], [RO, TH - 0.012], [RO - 0.008, TH], [RI + 0.014, TH]].map(([x, y]) => new THREE.Vector2(x, y));
    const bowlP = [[RI + 0.014, TH], [RI + 0.002, TH - 0.006], [RI - 0.006, TH - 0.022], [RI * 0.86, BF + 0.012], [RI * 0.7, BF + 0.002], [RI * 0.5, BF], [0, BF]].map(([x, y]) => new THREE.Vector2(x, y));
    const outerG = new THREE.LatheGeometry(outerP, 8, P8), bowlG = new THREE.LatheGeometry(bowlP, 64);
    const thickM = (flat) => (GMODE === 'c' ? refrM({ tint: [0.88, 0.92, 0.95], str: 0.07, rim: 0.6, flat }) : new THREE.MeshPhysicalMaterial({ color: 0xc9d6df, roughness: 0.08, transparent: true, opacity: 0.14, depthWrite: false, clearcoat: 1, flatShading: flat, side: THREE.DoubleSide }));
    const trayBody = new THREE.Mesh(outerG, thickM(true)), trayBowl = new THREE.Mesh(bowlG, thickM(false));
    const trayCut = new THREE.Mesh(outerG, specM(true, { a: 0.04, env: 2.4 })), traySpec = new THREE.Mesh(bowlG, specM(false, { a: 0.03, env: 2 }));
    trayBody.renderOrder = trayBowl.renderOrder = 4; trayCut.renderOrder = traySpec.renderOrder = 6;
    tray.add(trayBody, trayBowl, trayCut, traySpec);
    // 문양 그리기: 그린 것을 8번(90도씩 4번 × 거울 2번) 겹쳐 대각선까지 대칭
    const sym8 = (x, S, f) => { for (let r = 0; r < 4; r++) for (const m of [1, -1]) { x.save(); x.translate(S / 2, S / 2); x.rotate(r * Math.PI / 2); x.scale(1, m); f(x); x.restore(); } };
    const ES = 1024, ec8 = document.createElement('canvas'); ec8.width = ec8.height = ES; const e8 = ec8.getContext('2d');
    e8.fillStyle = '#000'; e8.fillRect(0, 0, ES, ES); e8.strokeStyle = '#fff'; e8.fillStyle = '#fff'; e8.lineCap = 'round'; e8.lineJoin = 'round';
    const oct = (x, r) => { x.beginPath(); for (let i = 0; i <= 8; i++) { const a = P8 + i * Math.PI / 4; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.stroke(); };
    sym8(e8, ES, (x) => {
      x.lineWidth = 3;
      // 가운데 8각 별
      x.beginPath(); x.moveTo(0, 0); x.lineTo(78, 0); x.lineTo(26, 26 * Math.tan(P8 / 2)); x.closePath(); x.globalAlpha = 0.5; x.fill(); x.globalAlpha = 1; x.stroke();
      x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(P8 * 2) * 52, Math.sin(P8 * 2) * 52); x.lineTo(26, 26 * Math.tan(P8 / 2)); x.stroke();
      x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 18, 0, Math.PI / 4); x.stroke(); x.beginPath(); x.arc(0, 0, 86, 0, Math.PI / 4); x.stroke();
      // 해살: 별에서 뻗는 가는 빛줄기(0~45도)
      x.lineWidth = 1.6; for (let a = 4; a < 45; a += 6) { const t = a * Math.PI / 180; x.beginPath(); x.moveTo(Math.cos(t) * 90, Math.sin(t) * 90); x.lineTo(Math.cos(t) * 185, Math.sin(t) * 185); x.stroke(); }
      // 8각 띠 두 줄 + 그 사이 눈금
      x.lineWidth = 3; oct(x, 200); oct(x, 228); x.lineWidth = 1.4;
      for (let a = 0; a < 45; a += 3) { const t = a * Math.PI / 180; x.beginPath(); x.moveTo(Math.cos(t) * 204, Math.sin(t) * 204); x.lineTo(Math.cos(t) * 224, Math.sin(t) * 224); x.stroke(); }
      // 대각선 위 부채꼴(아르데코 조개): 대각선 방향 바깥에서 안쪽으로 펼쳐짐
      const fc = 330; x.save(); x.translate(fc * Math.SQRT1_2, fc * Math.SQRT1_2); x.rotate(Math.PI * 1.25);
      for (let k = 0; k < 4; k++) { x.lineWidth = k ? 1.8 : 3; x.beginPath(); x.arc(0, 0, 34 + k * 26, -0.85, 0.85); x.stroke(); }
      x.lineWidth = 1.4; for (let i = -4; i <= 4; i++) { const t = i * 0.2; x.beginPath(); x.moveTo(Math.cos(t) * 20, Math.sin(t) * 20); x.lineTo(Math.cos(t) * 112, Math.sin(t) * 112); x.stroke(); }
      x.restore();
      // 축 위 마름모 줄
      x.lineWidth = 2.4; for (const [cx, w] of [[262, 16], [300, 11], [330, 7]]) { x.beginPath(); x.moveTo(cx - w, 0); x.lineTo(cx, w * 0.7); x.lineTo(cx + w, 0); x.lineTo(cx, -w * 0.7); x.closePath(); x.stroke(); }
      // 꽃잎처럼 겹친 호(네잎 고리)
      x.lineWidth = 2; x.beginPath(); x.arc(120, 120, 62, Math.PI * 0.95, Math.PI * 1.55); x.stroke();
      x.beginPath(); x.arc(0, 150, 70, -0.3, 0.3 + Math.PI * 0.5); x.stroke();
      // 바깥 원 띠 + 갈매기 무늬
      x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 440, 0, Math.PI / 4); x.stroke(); x.beginPath(); x.arc(0, 0, 470, 0, Math.PI / 4); x.stroke();
      x.lineWidth = 2; for (let a = 0; a < 45; a += 7.5) { const t0 = (a + 1) * Math.PI / 180, t1 = (a + 3.75) * Math.PI / 180, t2 = (a + 6.5) * Math.PI / 180;
        x.beginPath(); x.moveTo(Math.cos(t0) * 445, Math.sin(t0) * 445); x.lineTo(Math.cos(t1) * 465, Math.sin(t1) * 465); x.lineTo(Math.cos(t2) * 445, Math.sin(t2) * 445); x.stroke(); }
      // 띠와 바깥 원 사이: 대각선으로 엮인 격자(X)
      x.lineWidth = 1.2; for (let a = 0; a < 45; a += 5) { const t = a * Math.PI / 180, u = (a + 5) * Math.PI / 180;
        x.beginPath(); x.moveTo(Math.cos(t) * 240, Math.sin(t) * 240); x.lineTo(Math.cos(u) * 430, Math.sin(u) * 430); x.moveTo(Math.cos(u) * 240, Math.sin(u) * 240); x.lineTo(Math.cos(t) * 430, Math.sin(t) * 430); x.stroke(); }
    });
    // 잘린 면이 살짝 흐려 보이게(서리): 선 둘레를 조금 번지게
    { const t = document.createElement('canvas'); t.width = t.height = ES; const tx = t.getContext('2d'); tx.filter = 'blur(2px)'; tx.drawImage(ec8, 0, 0); e8.globalCompositeOperation = 'lighter'; e8.globalAlpha = 0.6; e8.drawImage(t, 0, 0); e8.globalAlpha = 1; e8.globalCompositeOperation = 'source-over'; }
    const engT = new THREE.CanvasTexture(ec8); engT.anisotropy = 8;
    const engM = new THREE.MeshBasicMaterial({ map: engT, color: 0x000000, side: THREE.DoubleSide, ...ADD });
    const floorEng = new THREE.Mesh(new THREE.CircleGeometry(RI * 0.98, 64), engM); floorEng.rotation.x = -Math.PI / 2; floorEng.position.y = BF + 0.0008; floorEng.renderOrder = 7; tray.add(floorEng);
    // 옆면 여덟 칸: 칸마다 가운데 마름모 + 대각선 X 격자 + 위아래 부채꼴(상하·좌우 거울 대칭)
    const sc8 = document.createElement('canvas'); sc8.width = 512; sc8.height = 256; const s8 = sc8.getContext('2d');
    s8.fillStyle = '#000'; s8.fillRect(0, 0, 512, 256); s8.strokeStyle = '#fff'; s8.lineCap = 'round';
    for (const mx of [1, -1]) for (const my of [1, -1]) { s8.save(); s8.translate(256, 128); s8.scale(mx, my);
      s8.lineWidth = 3; s8.beginPath(); s8.moveTo(0, 96); s8.lineTo(150, 0); s8.stroke(); // 큰 마름모
      s8.lineWidth = 1.6; s8.beginPath(); s8.moveTo(0, 70); s8.lineTo(110, 0); s8.stroke(); s8.beginPath(); s8.moveTo(0, 44); s8.lineTo(70, 0); s8.stroke();
      s8.lineWidth = 1.2; for (let k = 0; k < 6; k++) { s8.beginPath(); s8.moveTo(160 + k * 16, 0); s8.lineTo(160 + k * 16 + 70, 112); s8.stroke(); s8.beginPath(); s8.moveTo(160 + k * 16 + 70, 0); s8.lineTo(160 + k * 16, 112); s8.stroke(); }
      s8.lineWidth = 2; for (let k = 0; k < 3; k++) { s8.beginPath(); s8.arc(0, 128, 18 + k * 12, Math.PI * 1.15, Math.PI * 1.5); s8.stroke(); }
      s8.lineWidth = 2.6; s8.beginPath(); s8.moveTo(0, 118); s8.lineTo(256, 118); s8.stroke(); s8.lineWidth = 3; s8.beginPath(); s8.moveTo(252, 0); s8.lineTo(252, 128); s8.stroke();
      s8.restore(); }
    { const t = document.createElement('canvas'); t.width = 512; t.height = 256; const tx = t.getContext('2d'); tx.filter = 'blur(1.5px)'; tx.drawImage(sc8, 0, 0); s8.globalCompositeOperation = 'lighter'; s8.globalAlpha = 0.5; s8.drawImage(t, 0, 0); s8.globalCompositeOperation = 'source-over'; s8.globalAlpha = 1; }
    const sideT = new THREE.CanvasTexture(sc8); sideT.wrapS = THREE.RepeatWrapping; sideT.repeat.x = 8; sideT.anisotropy = 8;
    const sideEngM = new THREE.MeshBasicMaterial({ map: sideT, color: 0x000000, side: THREE.DoubleSide, ...ADD });
    const sideEng = new THREE.Mesh(new THREE.CylinderGeometry(RO + 0.0012, RO + 0.0012, TH - 0.03, 8, 1, true, P8), sideEngM);
    sideEng.position.y = TH / 2; sideEng.renderOrder = 7; tray.add(sideEng);
    // 바닥에 맺힌 빛(두꺼운 유리를 지난 조명)
    const trayCausM = new THREE.MeshBasicMaterial({ map: causM.map, color: 0x000000, ...ADD });
    const trayCaus = new THREE.Mesh(new THREE.CircleGeometry(0.24, 40), trayCausM); trayCaus.rotation.x = -Math.PI / 2; trayCaus.position.set(0.04, 0.001, -0.05); trayCaus.visible = GMODE === 'c'; tray.add(trayCaus);
    // 털어 둔 재 몇 덩이
    const ashBits = new THREE.Group(); tray.add(ashBits);
    for (const [x, z, r, sy] of [[-0.05, -0.06, 0.022, 0.45], [-0.075, -0.03, 0.015, 0.5], [-0.03, -0.085, 0.012, 0.6]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), new THREE.MeshBasicMaterial({ color: 0x55524e })); // 불씨 빛에 주황으로 물들지 않게 조명 없이 m.scale.y = sy; m.position.set(x, BF + r * sy * 0.6, z); m.userData.ns = true; ashBits.add(m);
    }
    const trayHit = new THREE.Mesh(new THREE.CylinderGeometry(RO + 0.06, RO + 0.06, 0.3, 16), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    trayHit.position.y = 0.15; trayHit.userData.act = 'cig'; tray.add(trayHit);
    [trayBody, trayBowl, trayCut, traySpec, floorEng, sideEng, trayCaus, trayHit].forEach((m) => { m.userData.ns = true; });
    if (GMODE === 'c') refrParts.push(trayBody, trayBowl);
    // 시가는 재떨이 테에 걸쳐 둠: 불씨·재는 우묵한 속 위, 머리는 테 밖(앞 왼쪽, 턴테이블 쪽)으로
    const CIG_P = new THREE.Vector3(-0.176, TH + 0.036, 0.29), CIG_R = new THREE.Euler(0, 0.785, 0.09);
    const cig = new THREE.Group(); cig.position.copy(CIG_P); cig.rotation.copy(CIG_R); tray.add(cig);
    const CR = 0.039, X0 = -0.155, X1 = 0.302, LEN = X1 - X0;
    const rndC = (() => { let sd = 11; return () => ((sd = (sd * 16807) % 2147483647) / 2147483647); })();
    // 겉잎 그림(가로 = 둘레, 세로 = 길이. 캔버스 아래쪽 = 불 붙은 끝)
    const WW = 1024, WH = 512;
    const wc = document.createElement('canvas'); wc.width = WW; wc.height = WH; const wg = wc.getContext('2d');
    const bc0 = document.createElement('canvas'); bc0.width = WW; bc0.height = WH; const bp = bc0.getContext('2d'); // bump(밝을수록 솟음)
    wg.fillStyle = '#6b4224'; wg.fillRect(0, 0, WW, WH); bp.fillStyle = '#808080'; bp.fillRect(0, 0, WW, WH);
    for (let i = 0; i < 260; i++) { // 얼룩(잎마다 색이 조금씩 다름)
      const x = rndC() * WW, y = rndC() * WH, r = 20 + rndC() * 90, d = rndC() < 0.55;
      const rg = wg.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, d ? `rgba(58,32,16,${0.12 + rndC() * 0.18})` : `rgba(150,96,52,${0.08 + rndC() * 0.14})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
      wg.fillStyle = rg; wg.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 이음매: 겉잎을 비스듬히 감아서 생긴 사선(둘레를 돌며 이어짐) — 어두운 홈 + 옆에 겹친 잎 가장자리 빛
    const seam = (y0) => { for (let k = -1; k <= 1; k++) { const dx = k * WW; wg.strokeStyle = 'rgba(30,16,8,.55)'; wg.lineWidth = 2.2; wg.beginPath(); wg.moveTo(dx, y0); wg.lineTo(dx + WW, y0 - WH * 0.42); wg.stroke(); wg.strokeStyle = 'rgba(190,140,90,.28)'; wg.lineWidth = 1.2; wg.beginPath(); wg.moveTo(dx, y0 + 3); wg.lineTo(dx + WW, y0 - WH * 0.42 + 3); wg.stroke(); bp.strokeStyle = '#3a3a3a'; bp.lineWidth = 3; bp.beginPath(); bp.moveTo(dx, y0); bp.lineTo(dx + WW, y0 - WH * 0.42); bp.stroke(); } };
    for (let y = -WH * 0.2; y < WH * 1.6; y += WH * 0.42) seam(y);
    // 잎맥: 굵은 맥에서 가는 맥이 비스듬히 갈라짐(살짝 솟고 조금 밝음)
    for (let i = 0; i < 26; i++) {
      let x = rndC() * WW, y = rndC() * WH; const ang = -0.5 + (rndC() - 0.5) * 0.5, len = 60 + rndC() * 220, w = 0.8 + rndC() * 2.2;
      wg.strokeStyle = `rgba(170,120,72,${0.18 + rndC() * 0.2})`; wg.lineWidth = w; bp.strokeStyle = '#c8c8c8'; bp.lineWidth = w + 1;
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      for (const c of [wg, bp]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + ex) / 2 + (rndC() - 0.5) * 30, (y + ey) / 2, ex, ey); c.stroke(); }
      for (let b = 0; b < 4; b++) { const t = rndC(), bx = x + (ex - x) * t, by = y + (ey - y) * t, ba = ang + (rndC() < 0.5 ? 0.9 : -0.9), bl = 20 + rndC() * 50;
        wg.lineWidth = w * 0.4; bp.lineWidth = w * 0.5 + 0.5;
        for (const c of [wg, bp]) { c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl); c.stroke(); } }
    }
    for (let i = 0; i < 9000; i++) { const x = rndC() * WW, y = rndC() * WH; wg.fillStyle = `rgba(${rndC() < 0.5 ? '30,15,6' : '170,120,70'},${rndC() * 0.12})`; wg.fillRect(x, y, 1 + rndC() * 1.5, 1); bp.fillStyle = `rgba(${rndC() < 0.5 ? '0,0,0' : '255,255,255'},${rndC() * 0.15})`; bp.fillRect(x, y, 1.5, 1.5); }
    // 탄 띠: 불씨 쪽 끝 3%가 검게 그을림(가장자리 울퉁불퉁), 그 위로 갈색이 짙어지는 열 자국
    { const cy = WH * 0.97; const hg = wg.createLinearGradient(0, WH * 0.88, 0, cy); hg.addColorStop(0, 'rgba(40,20,8,0)'); hg.addColorStop(1, 'rgba(40,20,8,.55)'); wg.fillStyle = hg; wg.fillRect(0, WH * 0.88, WW, cy - WH * 0.88);
      wg.fillStyle = '#140b07'; wg.beginPath(); wg.moveTo(0, WH); for (let x = 0; x <= WW; x += 8) wg.lineTo(x, cy - 4 - rndC() * 10); wg.lineTo(WW, WH); wg.fill(); }
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.anisotropy = 8; wt.wrapS = THREE.RepeatWrapping;
    const bt0 = new THREE.CanvasTexture(bc0); bt0.wrapS = THREE.RepeatWrapping;
    const wrapM = new THREE.MeshPhysicalMaterial({ map: wt, bumpMap: bt0, bumpScale: 2.2, roughness: 0.58, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x9a6a3a), clearcoat: 0.25, clearcoatRoughness: 0.55 });
    // 몸통: 원통을 눕혀 굵기를 조금씩 흔들고(손말이), 머리 쪽은 둥글게 좁아짐
    const bodyG = new THREE.CylinderGeometry(CR, CR, LEN, 64, 40, true);
    { const P = bodyG.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), x = P.getX(i), z = P.getZ(i), a = Math.atan2(z, x);
        const k = 1 + Math.sin(y * 70 + a * 3) * 0.006 + Math.sin(y * 23 - a * 2) * 0.008 + Math.sin(a * 5 + y * 140) * 0.003; P.setX(i, x * k); P.setZ(i, z * k); } bodyG.computeVertexNormals(); }
    const body = new THREE.Mesh(bodyG, wrapM); body.rotation.z = Math.PI / 2; body.position.x = (X0 + X1) / 2; cig.add(body);
    // 머리: 세 겹 캡(줄 두 개가 보이는 반구) + 잘린 단면
    const capC = document.createElement('canvas'); capC.width = 256; capC.height = 128; const cpg = capC.getContext('2d'); cpg.drawImage(wc, 0, 0, 256, 128);
    cpg.strokeStyle = 'rgba(25,12,5,.6)'; cpg.lineWidth = 2; for (const y of [40, 78]) { cpg.beginPath(); cpg.moveTo(0, y); cpg.lineTo(256, y + 6); cpg.stroke(); }
    const capT = new THREE.CanvasTexture(capC); capT.colorSpace = THREE.SRGBColorSpace;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(CR, 48, 18, 0, Math.PI * 2, 0, Math.PI * 0.42), new THREE.MeshPhysicalMaterial({ map: capT, roughness: 0.6, sheen: 0.4, sheenColor: new THREE.Color(0x9a6a3a), clearcoat: 0.2 }));
    cap.scale.set(1, 0.62, 1); cap.rotation.z = Math.PI / 2; cap.position.x = X0; cig.add(cap);
    const capR = CR * Math.sin(Math.PI * 0.42), capX = X0 - CR * Math.cos(Math.PI * 0.42) * 0.62;
    const fc = document.createElement('canvas'); fc.width = fc.height = 128; const fg = fc.getContext('2d'); // 속잎 단면: 짙은 갈색에 잘린 잎 결
    fg.fillStyle = '#6e4524'; fg.fillRect(0, 0, 128, 128); for (let i = 0; i < 260; i++) { fg.strokeStyle = `rgba(${rndC() < 0.5 ? '20,10,4' : '140,90,50'},${0.3 + rndC() * 0.4})`; fg.lineWidth = 0.6 + rndC(); fg.beginPath(); const a = rndC() * Math.PI * 2, r0 = rndC() * 60; fg.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); fg.lineTo(64 + Math.cos(a + 0.4) * (r0 + 8), 64 + Math.sin(a + 0.4) * (r0 + 8)); fg.stroke(); }
    const fillT = new THREE.CanvasTexture(fc); fillT.colorSpace = THREE.SRGBColorSpace;
    const cut = new THREE.Mesh(new THREE.CircleGeometry(capR * 0.98, 40), new THREE.MeshStandardMaterial({ map: fillT, roughness: 0.95 })); cut.rotation.y = -Math.PI / 2; cut.position.x = capX - 0.0005; cig.add(cut);
    // 띠: 진홍 바탕 + 금박 테(돋을새김) + 가운데 메달 + 작은 글자. 금박 부분만 금속(metalnessMap)
    const BW = 1024, BH = 96, bcv = document.createElement('canvas'); bcv.width = BW; bcv.height = BH; const bg2 = bcv.getContext('2d');
    const mcv = document.createElement('canvas'); mcv.width = BW; mcv.height = BH; const mg = mcv.getContext('2d'); mg.fillStyle = '#000'; mg.fillRect(0, 0, BW, BH);
    let lgB = bg2.createLinearGradient(0, 0, 0, BH); lgB.addColorStop(0, '#5e0a0e'); lgB.addColorStop(0.5, '#8e1418'); lgB.addColorStop(1, '#5e0a0e'); bg2.fillStyle = lgB; bg2.fillRect(0, 0, BW, BH);
    for (let x = 0; x < BW; x += 6) { bg2.fillStyle = 'rgba(0,0,0,.08)'; bg2.fillRect(x, 0, 3, BH); } // 종이 결
    const gold = (y, h) => { const gg = bg2.createLinearGradient(0, y, 0, y + h); gg.addColorStop(0, '#f6e3a1'); gg.addColorStop(0.5, '#b8862e'); gg.addColorStop(1, '#f0d27a'); bg2.fillStyle = gg; bg2.fillRect(0, y, BW, h); mg.fillStyle = '#fff'; mg.fillRect(0, y, BW, h); };
    gold(0, 12); gold(BH - 12, 12); bg2.fillStyle = 'rgba(60,30,0,.5)'; for (let x = 0; x < BW; x += 14) { bg2.fillRect(x, 4, 7, 4); bg2.fillRect(x + 7, BH - 8, 7, 4); } // 테 무늬
    bg2.fillStyle = '#e9c873'; bg2.font = '600 26px Georgia, serif'; bg2.textAlign = 'center'; bg2.textBaseline = 'middle';
    for (const x of [140, 884]) { bg2.fillText('RESERVA', x, BH / 2 + 1); mg.fillStyle = '#fff'; mg.font = bg2.font; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText('RESERVA', x, BH / 2 + 1); }
    for (const c of [bg2, mg]) { c.save(); c.translate(BW / 2, BH / 2); c.scale(1.5, 1); c.beginPath(); c.arc(0, 0, 34, 0, Math.PI * 2); c.restore(); }
    { const mgG = bg2.createRadialGradient(BW / 2 - 10, BH / 2 - 10, 2, BW / 2, BH / 2, 52); mgG.addColorStop(0, '#fff2c0'); mgG.addColorStop(0.6, '#c9973a'); mgG.addColorStop(1, '#7a5418'); bg2.fillStyle = mgG; bg2.fill(); mg.fillStyle = '#fff'; mg.fill(); }
    bg2.fillStyle = '#5e0a0e'; bg2.font = 'italic 700 30px Georgia, serif'; bg2.fillText('T/L/L', BW / 2, BH / 2 + 2);
    const bandT = new THREE.CanvasTexture(bcv); bandT.colorSpace = THREE.SRGBColorSpace; bandT.anisotropy = 8;
    const bandM = new THREE.MeshPhysicalMaterial({ map: bandT, metalnessMap: new THREE.CanvasTexture(mcv), metalness: 1, roughness: 0.32, clearcoat: 0.4, envMapIntensity: 3 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(CR * 1.035, CR * 1.035, 0.03, 64, 1, true), bandM); band.rotation.z = Math.PI / 2; band.position.x = -0.098; band.rotation.x = 0.0; cig.add(band);
    band.geometry.rotateY(Math.PI * 0.5); // 메달이 위(카메라 쪽)로
    // 불씨 고리: 탄 띠와 재 사이, 주황 잡음이 흐르며 깜빡임
    const ec = document.createElement('canvas'); ec.width = 256; ec.height = 32; const eg = ec.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, 256, 32);
    for (let i = 0; i < 500; i++) { const v = rndC(); eg.fillStyle = `rgba(255,${80 + v * 120 | 0},${v * 40 | 0},${0.3 + v * 0.7})`; eg.fillRect(rndC() * 256, rndC() * 32, 2 + rndC() * 6, 1 + rndC() * 3); }
    const emT = new THREE.CanvasTexture(ec); emT.wrapS = THREE.RepeatWrapping;
    const emberM = new THREE.MeshStandardMaterial({ color: 0x1a0904, emissive: 0xff5a14, emissiveMap: emT, emissiveIntensity: 2, roughness: 0.95 });
    const ember = new THREE.Mesh(new THREE.CylinderGeometry(CR * 0.985, CR * 0.995, 0.007, 64, 1, true), emberM); ember.rotation.z = Math.PI / 2; ember.position.x = X1 + 0.0035; cig.add(ember);
    // 재: 겹겹이 쌓인 층(회백·회색 띠, 세로로 간 금), 끝은 살짝 오므라들고 울퉁불퉁
    const ac = document.createElement('canvas'); ac.width = 512; ac.height = 128; const ag = ac.getContext('2d');
    for (let y = 0; y < 128; y += 3) { const v = 150 + rndC() * 80 | 0; ag.fillStyle = `rgb(${v},${v - 4},${v - 10})`; ag.fillRect(0, y, 512, 3); }
    for (let i = 0; i < 60; i++) { ag.strokeStyle = `rgba(40,38,36,${0.3 + rndC() * 0.4})`; ag.lineWidth = 0.8; ag.beginPath(); let x = rndC() * 512, y = 0; ag.moveTo(x, y); while (y < 128) { y += 6 + rndC() * 10; x += (rndC() - 0.5) * 10; ag.lineTo(x, y); } ag.stroke(); }
    for (let i = 0; i < 1500; i++) { ag.fillStyle = `rgba(${rndC() < 0.5 ? '255,255,255' : '30,30,30'},${rndC() * 0.25})`; ag.fillRect(rndC() * 512, rndC() * 128, 1.5, 1.5); }
    { const gl = ag.createLinearGradient(0, 100, 0, 128); gl.addColorStop(0, 'rgba(60,20,5,0)'); gl.addColorStop(1, 'rgba(60,20,5,.65)'); ag.fillStyle = gl; ag.fillRect(0, 100, 512, 28); } // 불씨 쪽 그을음
    const ashT = new THREE.CanvasTexture(ac); ashT.colorSpace = THREE.SRGBColorSpace; ashT.wrapS = THREE.RepeatWrapping;
    const ASH = 0.046, ashG = new THREE.CylinderGeometry(CR * 0.9, CR * 0.985, ASH, 64, 12, false);
    { const P = ashG.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i), a = Math.atan2(z, x); const k = 1 + Math.sin(a * 7 + y * 300) * 0.02 + Math.sin(a * 13) * 0.012 * (y / ASH + 0.5); P.setX(i, x * k); P.setZ(i, z * k); } ashG.computeVertexNormals(); }
    const ash = new THREE.Mesh(ashG, new THREE.MeshStandardMaterial({ map: ashT, roughness: 1, bumpMap: ashT, bumpScale: 1.5 })); ash.rotation.z = -Math.PI / 2; ash.position.x = X1 + 0.007 + ASH / 2; cig.add(ash);
    // 불씨 빛: 시가·시가렛이 같이 쓰는 불빛 하나를 장면에 두고 지금 끝으로 옮김(불빛 수가 바뀌면 셰이더를 다 다시 만들어 폰이 멈춤)
    const emberL = new THREE.PointLight(0xff6a20, 0.12, 0.35, 2); scene.add(emberL);
    cig.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // 꺼진 끝(재 밑 숯 단면): 잔에 담가 재가 떨어지면 보임. 토치로 다시 붙이면 주황으로 달아오름
    const footM = new THREE.MeshStandardMaterial({ color: 0x0e0806, emissive: 0xff5a14, emissiveMap: emT, emissiveIntensity: 0, roughness: 1 });
    { const f = new THREE.Mesh(new THREE.CircleGeometry(CR * 0.985, 40), footM); f.rotation.y = Math.PI / 2; f.position.x = X1 + 0.0042; cig.add(f); }
    // 시가렛(2026-11-24 사용자 요청: 실린더 전축으로 바뀌면 시가도 시가렛으로): 지름 8mm · 길이 84mm(코르크 필터 25mm)
    // 흰 종이(세로 결) + 필터 쪽 작은 T/L/L 과 금줄 · 코르크 무늬 필터 · 흰 필터 단면 · 탄 테 · 불씨 고리 · 짧은 재. 재떨이 같은 자리에 걸침
    const TR = 0.0158, T0 = -0.12, T1 = 0.21, TF = T0 + 0.098, TASH = 0.022;
    const CGT_P = new THREE.Vector3(-0.16, TH + 0.0145, 0.27), CGT_R = new THREE.Euler(0, 0.785, 0.05);
    const cgt = new THREE.Group(); cgt.position.copy(CGT_P); cgt.rotation.copy(CGT_R); tray.add(cgt);
    const pc = document.createElement('canvas'); pc.width = 512; pc.height = 512; const pg = pc.getContext('2d'); // 종이: 위 = 필터 쪽, 아래 = 불 쪽
    pg.fillStyle = '#f4f2ec'; pg.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 5) { pg.fillStyle = `rgba(150,140,120,${0.05 + rndC() * 0.05})`; pg.fillRect(x, 0, 1, 512); }
    pg.fillStyle = '#9a7a2e'; pg.font = 'italic 700 34px Georgia, serif'; pg.textAlign = 'center'; pg.textBaseline = 'middle'; pg.fillText('T/L/L', 256, 40);
    { const cg2 = pg.createLinearGradient(0, 430, 0, 512); cg2.addColorStop(0, 'rgba(120,80,40,0)'); cg2.addColorStop(0.55, 'rgba(90,50,20,.55)'); cg2.addColorStop(1, 'rgba(20,10,5,1)'); pg.fillStyle = cg2; pg.fillRect(0, 430, 512, 82); }
    const paperT = new THREE.CanvasTexture(pc); paperT.colorSpace = THREE.SRGBColorSpace; paperT.anisotropy = 8;
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(TR, TR, T1 - TF, 40, 1, true), new THREE.MeshPhysicalMaterial({ map: paperT, roughness: 0.75, sheen: 0.4, sheenColor: new THREE.Color(0xffffff) }));
    paper.rotation.z = Math.PI / 2; paper.position.x = (TF + T1) / 2; cgt.add(paper);
    const kc = document.createElement('canvas'); kc.width = 256; kc.height = 256; const kg = kc.getContext('2d'); // 코르크 필터: 위 = 입 쪽
    kg.fillStyle = '#c98a4c'; kg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { kg.fillStyle = `rgba(${rndC() < 0.6 ? '120,60,20' : '240,200,140'},${0.15 + rndC() * 0.35})`; kg.beginPath(); kg.ellipse(rndC() * 256, rndC() * 256, 1 + rndC() * 2.5, 0.6 + rndC() * 1.5, rndC() * 3, 0, 7); kg.fill(); }
    { const gg = kg.createLinearGradient(0, 228, 0, 246); gg.addColorStop(0, '#f6e3a1'); gg.addColorStop(0.5, '#b8862e'); gg.addColorStop(1, '#f0d27a'); kg.fillStyle = gg; kg.fillRect(0, 232, 256, 10); }
    const corkT = new THREE.CanvasTexture(kc); corkT.colorSpace = THREE.SRGBColorSpace;
    const filt = new THREE.Mesh(new THREE.CylinderGeometry(TR + 0.0003, TR + 0.0003, TF - T0, 40, 1, true), new THREE.MeshPhysicalMaterial({ map: corkT, roughness: 0.6, metalness: 0.05 }));
    filt.rotation.z = Math.PI / 2; filt.position.x = (T0 + TF) / 2; cgt.add(filt);
    const fcv = document.createElement('canvas'); fcv.width = fcv.height = 64; const fcg = fcv.getContext('2d'); fcg.fillStyle = '#ece6d6'; fcg.fillRect(0, 0, 64, 64); for (let i = 0; i < 300; i++) { fcg.fillStyle = `rgba(160,150,130,${rndC() * 0.4})`; fcg.fillRect(rndC() * 64, rndC() * 64, 1, 1); }
    const fcT = new THREE.CanvasTexture(fcv); fcT.colorSpace = THREE.SRGBColorSpace;
    { const m = new THREE.Mesh(new THREE.CircleGeometry(TR + 0.0003, 32), new THREE.MeshStandardMaterial({ map: fcT, roughness: 1 })); m.rotation.y = -Math.PI / 2; m.position.x = T0 - 0.0002; cgt.add(m); }
    const tEmberM = new THREE.MeshStandardMaterial({ color: 0x1a0904, emissive: 0xff5a14, emissiveMap: emT, emissiveIntensity: 2, roughness: 0.95 });
    { const m = new THREE.Mesh(new THREE.CylinderGeometry(TR * 0.98, TR * 0.99, 0.004, 32, 1, true), tEmberM); m.rotation.z = Math.PI / 2; m.position.x = T1 + 0.002; cgt.add(m); }
    const tFootM = new THREE.MeshStandardMaterial({ color: 0x0e0806, emissive: 0xff5a14, emissiveMap: emT, emissiveIntensity: 0, roughness: 1 });
    { const m = new THREE.Mesh(new THREE.CircleGeometry(TR * 0.98, 32), tFootM); m.rotation.y = Math.PI / 2; m.position.x = T1 + 0.0035; cgt.add(m); }
    const tAshG = new THREE.CylinderGeometry(TR * 0.88, TR * 0.97, TASH, 32, 6, false);
    { const P = tAshG.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i), a = Math.atan2(z, x); const k = 1 + Math.sin(a * 6 + y * 500) * 0.03; P.setX(i, x * k); P.setZ(i, z * k); } tAshG.computeVertexNormals(); }
    const tAsh = new THREE.Mesh(tAshG, new THREE.MeshStandardMaterial({ map: ashT, roughness: 1, color: 0xd8d6d2 })); tAsh.rotation.z = -Math.PI / 2; tAsh.position.x = T1 + 0.004 + TASH / 2; cgt.add(tAsh);
    const tEmberL = emberL;
    cgt.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // 지금 피우는 것(시가 · 시가렛). head = 입 끝, tip = 불 붙은 끝, ashL = 재 길이, rw = 연기 굵기
    const SMK = {
      cigar: { g: cig, P: CIG_P, R: CIG_R, head: capX - 0.004, tip: X1, ash, ashL: ASH, gap: 0.007, emberM, emberL, footM, rw: 1, eI: 1, lit: 1, ashK: 1 },
      cigt: { g: cgt, P: CGT_P, R: CGT_R, head: T0 - 0.002, tip: T1, ash: tAsh, ashL: TASH, gap: 0.004, emberM: tEmberM, emberL: tEmberL, footM: tFootM, rw: 0.55, eI: 0.6, lit: 1, ashK: 1 },
    };
    let sm = deckMode === 'phono' ? SMK.cigt : SMK.cigar;
    cig.visible = sm === SMK.cigar; cgt.visible = sm === SMK.cigt;
    const setAsh = (s, k) => { s.ashK = k; s.ash.visible = k > 0.02; s.ash.scale.y = Math.max(0.02, k); s.ash.position.x = s.tip + s.gap + s.ashL * Math.max(0.02, k) / 2; };
    // 잔 위 조명(위에서 떨어지는 빛): 컷 면·테·얼음이 반짝이게. 재즈바에선 더 따뜻하고 세게
    const lamp = new THREE.SpotLight(0xffe2b8, 0, 2.4, 0.3, 0.6, 1.3); lamp.position.set(0.85, 1.7, 0.35); lamp.target = G; scene.add(lamp);
    const glint = new THREE.PointLight(0xffffff, 0, 0.9, 2); glint.position.set(0.85, 0.55, 0.45); scene.add(glint);
    // 연기
    const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg2 = sc.getContext('2d');
    const sgr = sg2.createRadialGradient(32, 32, 0, 32, 32, 32); sgr.addColorStop(0, 'rgba(255,255,255,1)'); sgr.addColorStop(0.45, 'rgba(255,255,255,.45)'); sgr.addColorStop(1, 'rgba(255,255,255,0)');
    sg2.fillStyle = sgr; sg2.fillRect(0, 0, 64, 64);
    const smTex = new THREE.CanvasTexture(sc);
    // 위쪽에서 풀어져 흩어지는 연기(리본 끝에서 이어짐)
    const puffs = [], N = 18, src = new THREE.Vector3(), RIB_H = 0.5;
    for (let i = 0; i < N; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smTex, color: 0xc9ccd2, transparent: true, opacity: 0, depthWrite: false }));
      sp.renderOrder = 5; scene.add(sp); puffs.push({ sp, age: (i / N) * 4.4, life: 3.8 + Math.random() * 1.2, sd: Math.random() * 100, p: new THREE.Vector3() });
    }
    // 리본 연기(2026-11-18 사용자 선택 5번): 불씨에서 실처럼 곧게 오르다 높이 올라갈수록 꼬이고 넓어지며 풀어짐. 가닥 셋이 서로 감김
    // 화면을 향한 띠(점마다 카메라 쪽 옆 방향으로 폭), 결 그림은 가로 = 폭(가운데 진함), 세로 = 높이(아래·위 옅어짐 + 가는 결)
    const rc = document.createElement('canvas'); rc.width = 64; rc.height = 256; const rg = rc.getContext('2d');
    for (let y = 0; y < 256; y++) { const v = y / 255, a = Math.min(1, v / 0.06) * Math.pow(1 - v, 1.3);
      const gr = rg.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); rg.fillStyle = gr; rg.fillRect(0, 255 - y, 64, 1); }
    rg.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 40; i++) { rg.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.25})`; rg.fillRect(Math.random() * 64, 0, 1 + Math.random() * 3, 256); }
    const ribT = new THREE.CanvasTexture(rc);
    const NS = 56, ribs = [];
    for (let k = 0; k < 3; k++) {
      const geo = new THREE.BufferGeometry(), pos = new Float32Array((NS + 1) * 6), uv = new Float32Array((NS + 1) * 4), idx = [];
      for (let i = 0; i <= NS; i++) { uv.set([0, i / NS, 1, i / NS], i * 4); if (i < NS) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: ribT, color: 0xd2d5db, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.renderOrder = 5; scene.add(m); ribs.push({ m, pos, ph: k * 2.1, amp: [1, 0.75, 0.55][k], w: [1, 0.7, 0.5][k], h: [1, 0.85, 0.7][k] });
    }
    const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _t = new THREE.Vector3(), _v = new THREE.Vector3(), _side = new THREE.Vector3();
    const ribPts = Array.from({ length: NS + 1 }, () => new THREE.Vector3());
    function stepRibbons(T, op, grow) {
      for (const r of ribs) {
        const HR = RIB_H * r.h * grow;
        for (let i = 0; i <= NS; i++) {
          const t = i / NS, h = t * HR, a = Math.pow(Math.max(0, (t - 0.12) / 0.88), 1.6) * 0.1 * r.amp;
          const w1 = h * 24 - T * 1.7 + r.ph, w2 = h * 43 - T * 2.6 + r.ph * 1.7;
          ribPts[i].set(src.x + a * (Math.sin(w1) + 0.45 * Math.sin(w2)) - t * t * 0.05, src.y + h, src.z + a * 0.8 * Math.cos(w1 * 0.85 + 0.6) - t * 0.03);
        }
        for (let i = 0; i <= NS; i++) {
          const p0 = ribPts[Math.max(0, i - 1)], p1 = ribPts[Math.min(NS, i + 1)];
          _t.subVectors(p1, p0).normalize(); _v.subVectors(cam.position, ribPts[i]).normalize(); _side.crossVectors(_t, _v).normalize();
          const t = i / NS, w = (0.006 + 0.075 * t * t) * r.w * sm.rw * (0.85 + 0.15 * Math.sin(T * 1.3 + t * 9 + r.ph));
          _p.copy(ribPts[i]).addScaledVector(_side, -w); _q.copy(ribPts[i]).addScaledVector(_side, w);
          r.pos.set([_p.x, _p.y, _p.z, _q.x, _q.y, _q.z], i * 6);
        }
        r.m.geometry.attributes.position.needsUpdate = true;
        r.m.material.opacity = op * (r.h === 1 ? 1 : 0.7);
      }
    }
    // 한 모금(2026-11-18 사용자 요청): 시가가 재떨이에서 들려 화면 앞(보는 사람 입 앞)으로 와서 한 번 빨고(불씨가 확 밝아짐), 돌아가는 동안 화면 앞에서 연기를 내뿜음
    // 0~1.1초 다가옴 · 1.1~2.7초 빨기 · 2.7~3.9초 돌아감 · 2.9초부터 내뿜은 연기(4초쯤 흩어짐) · 그 뒤 리본 연기가 다시 자라 오름
    // 내뿜은 연기 결: 둥근 덩어리 대신 소용돌이 진 가는 결(작은 점을 흔들며 이어 찍고 흐리게)
    const wc2 = document.createElement('canvas'); wc2.width = wc2.height = 128; const wx = wc2.getContext('2d');
    { const rr = (() => { let sd = 7; return () => ((sd = (sd * 16807) % 2147483647) / 2147483647); })();
      wx.filter = 'blur(2.5px)';
      for (let k = 0; k < 9; k++) { let x = 64 + (rr() - 0.5) * 50, y = 64 + (rr() - 0.5) * 50, a = rr() * 7;
        for (let i = 0; i < 70; i++) { a += (rr() - 0.5) * 0.9; x += Math.cos(a) * 1.6; y += Math.sin(a) * 1.6; const d = Math.hypot(x - 64, y - 64) / 64; if (d > 0.95) break;
          wx.fillStyle = `rgba(255,255,255,${0.05 * (1 - d)})`; wx.beginPath(); wx.arc(x, y, 3 + rr() * 7 * (1 - d), 0, 7); wx.fill(); } }
      wx.filter = 'none'; const rg2 = wx.createRadialGradient(64, 64, 0, 64, 64, 64); rg2.addColorStop(0, 'rgba(255,255,255,.35)'); rg2.addColorStop(1, 'rgba(255,255,255,0)'); wx.fillStyle = rg2; wx.fillRect(0, 0, 128, 128); }
    const wispTex = new THREE.CanvasTexture(wc2);
    const exh = [];
    for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: wispTex, color: 0xd6d9de, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); sp.renderOrder = 30; sp.visible = false; scene.add(sp); exh.push({ sp, age: -1, life: 1, v: new THREE.Vector3(), sd: 0 }); }
    let pf0 = -1, exhOn = 0, ribGrow = 1, ribK = 1;
    const restP = new THREE.Vector3(), restQ = new THREE.Quaternion(), nearP = new THREE.Vector3(), nearQ = new THREE.Quaternion(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _ax = new THREE.Vector3(1, 0, 0);
    function restPose() { tray.updateMatrixWorld(); const o = new THREE.Object3D(); o.position.copy(sm.P); o.rotation.copy(sm.R); tray.add(o); o.updateMatrixWorld(); o.matrixWorld.decompose(restP, restQ, _v); tray.remove(o); }
    function nearPose(T) {
      cam.updateMatrixWorld(); cam.getWorldDirection(_f); _u.setFromMatrixColumn(cam.matrixWorld, 1); _r.setFromMatrixColumn(cam.matrixWorld, 0);
      const dir = _v.copy(_f).multiplyScalar(0.8).addScaledVector(_u, 0.42).addScaledVector(_r, -0.42).normalize(); // 오른쪽 아래(입) → 왼쪽 위로 비스듬히: 불씨가 화면 가운데 근처에서 보임
      nearQ.setFromUnitVectors(_ax, dir);
      const tip = _p.copy(cam.position).addScaledVector(_f, 0.55).addScaledVector(_u, -0.17 + Math.sin(T * 2.2) * 0.003).addScaledVector(_r, 0.2); // 머리 끝은 화면 오른쪽 아래 구석(입 쪽)
      nearP.copy(tip).addScaledVector(dir, -sm.head); // 머리 끝이 tip에 오게
    }
    function puff() {
      if (pf0 >= 0 || dk0 >= 0 || sm.lit < 0.5) return false;
      pf0 = performance.now(); restPose(); scene.attach(sm.g); return true;
    }
    // ---------- 꾹 누르기(2026-11-24 사용자 요청): 잔에 담가 불을 끄고 → 토치로 다시 붙이면 → 연기 속에서 턴테이블 ↔ 황동 실린더 전축, 시가 ↔ 시가렛 ----------
    // 0~0.9 잔 위로 · 0.9~1.45 불 쪽을 술에 담금(1.25 치익, 불 꺼짐·재 떨어짐·김) · 1.6~2.05 꺼내 · 물방울 · 2.35~3.2 재떨이로
    // 2.35~3.1 시가를 재떨이 위 허공으로 들어 끝을 아래로 · 3.0~3.5 라이터가 올라옴 · 3.55 뚜껑 '찡' · 3.85 휠 딸깍 · 3.9~5.0 노란 불꽃(4.2부터 끝이 달아오름)
    // 5.05 뚜껑 닫힘 · 5.05~5.75 시가는 재떨이로 · 5.1~ 연기가 크게 피어 화면을 덮음 → 6.0에 바꿔 치기 → 7.9까지 걷힘
    let dk0 = -1, dkHiss = 0, dkTorch = 0, dkWhoosh = 0, dkSwap = 0, dkPuff = 0, dkDraw = 0, hold0 = -1, onSwap = null;
    const overP = new THREE.Vector3(), dipP = new THREE.Vector3(), dipQ = new THREE.Quaternion(), _gw = new THREE.Vector3(), _dd = new THREE.Vector3();
    function dipPose(depth) { // 불 붙은 끝이 술 수면 아래 depth(음수면 위)에 오게
      G.updateMatrixWorld(); G.getWorldPosition(_gw);
      const ly = liq.getWorldPosition(_dir).y + LQ * liq.scale.y / 2;
      _dd.set(0.12, -1, 0.22).normalize(); dipQ.setFromUnitVectors(_ax, _dd);
      const tipL = sm.tip + (sm.ash.visible ? sm.gap + sm.ashL * sm.ashK : 0.004);
      const p = _p.set(_gw.x - 0.055, ly - depth, _gw.z + 0.075);
      return p.addScaledVector(_dd, -tipL);
    }
    // 김(치익): 수면에서 빠르게 솟는 흰 김
    const steam = [];
    for (let i = 0; i < 16; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smTex, color: 0xf2f4f6, transparent: true, opacity: 0, depthWrite: false })); sp.renderOrder = 9; sp.visible = false; scene.add(sp); steam.push({ sp, age: -1, life: 1, v: new THREE.Vector3(), sd: 0 }); }
    // 물방울(꺼낸 끝에서 떨어짐)
    const drips = [];
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0xdfe8f0, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.75 })); m.visible = false; m.scale.y = 1.4; scene.add(m); drips.push({ m, t0: 0, y0: 0, on: false }); }
    // 라이터(2026-11-25 사용자 요청: 토치 대신 듀퐁 라인 2 같은 가스 라이터. 상표는 빼고 T/L/L 각인): 팔라듐(은빛) 틀 + 검은 옻칠 판, 오른쪽 위 세로 홈 원통, 왼쪽 경첩 뚜껑
    // 뚜껑이 '찡' 하고 열리고 → 부싯돌 휠 딸깍(불똥) → 노란 불꽃이 시가 끝을 달굼 → 뚜껑 닫힘 '찡'. 처음 꾹 누를 때 만든다(prepare)
    // 크기: 3.7 × 6 × 1.2cm (이 장면 1cm ≈ 0.0366)
    let lighter = null;
    const LW = 0.135, LHB = 0.148, LHL = 0.072, LD = 0.044, LIDW = LW * 0.7;
    const LS = 1.3; // 화면에서 잘 보이게 조금 크게
    function makeLighter() {
      const t = new THREE.Group();
      const pal = new THREE.MeshPhysicalMaterial({ color: 0xdfe2e6, metalness: 1, roughness: 0.14, clearcoat: 0.3, envMapIntensity: 1.6 });
      // 옻칠 판: 깊은 검정 + 두꺼운 투명 칠(반사는 칠에서만)
      const lacq = (w, h, txt) => { const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w); const x = c.getContext('2d');
        x.fillStyle = '#060607'; x.fillRect(0, 0, c.width, c.height);
        if (txt) { x.fillStyle = '#d8dbe0'; x.textAlign = 'center'; x.font = 'italic 600 46px Georgia, serif'; x.fillText('T/L/L', c.width * 0.5, c.height * 0.48); x.font = '600 15px Georgia, serif'; if ('letterSpacing' in x) x.letterSpacing = '6px'; x.fillText('PARIS', c.width * 0.52, c.height * 0.48 + 26); }
        const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
        return new THREE.MeshPhysicalMaterial({ map: tx, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2 }); };
      const body = new THREE.Mesh(new RoundedBoxGeometry(LW, LHB, LD, 3, 0.004), pal); body.position.y = -LHB / 2; t.add(body);
      for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(LW - 0.014, LHB - 0.016), lacq(LW - 0.014, LHB - 0.016, false)); p.position.set(0, -LHB / 2 - 0.002, s * (LD / 2 + 0.0004)); p.rotation.y = s > 0 ? 0 : Math.PI; t.add(p); }
      // 오른쪽 위 세로 홈 원통(휠 덮개): 홈 24줄을 꼭짓점으로 깎음
      const fr = LW * 0.1, fh = LHL - 0.004;
      const flG = new THREE.CylinderGeometry(fr, fr, fh, 96, 1); { const P = flG.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), a = Math.atan2(z, x), k = 1 - 0.05 * Math.pow(Math.abs(Math.sin(a * 12)), 0.6); P.setX(i, x * k); P.setZ(i, z * k); } flG.computeVertexNormals(); }
      const flute = new THREE.Mesh(flG, pal); flute.position.set(LW / 2 - fr - 0.006, fh / 2 + 0.002, LD * 0.12); t.add(flute);
      const flC = new THREE.Mesh(new RoundedBoxGeometry(LW - LIDW - 0.002, 0.008, LD, 2, 0.003), pal); flC.position.set(LIDW / 2 + 0.001, LHL - 0.004, 0); t.add(flC);
      const flB = new THREE.Mesh(new RoundedBoxGeometry(LW - LIDW - 0.002, 0.006, LD, 2, 0.002), pal); flB.position.set(LIDW / 2 + 0.001, 0.003, 0); t.add(flB);
      // 굴뚝(뚜껑 속): 구멍 뚫린 은빛 통
      const ch = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.03, 0.022, 2, 0.004), pal); ch.position.set(-LW / 2 + LIDW * 0.55, 0.015, 0); t.add(ch);
      for (let i = 0; i < 3; i++) { const h = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 10), new THREE.MeshBasicMaterial({ color: 0x050505 })); h.position.set(ch.position.x - 0.008 + i * 0.008, 0.017, 0.0112); t.add(h); }
      // 뚜껑: 왼쪽 경첩에서 왼쪽 위로 젖혀짐
      const lid = new THREE.Group(); lid.position.set(-LW / 2, 0, 0); t.add(lid);
      const lidB = new THREE.Mesh(new RoundedBoxGeometry(LIDW, LHL, LD, 3, 0.004), pal); lidB.position.set(LIDW / 2, LHL / 2, 0); lid.add(lidB);
      for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(LIDW - 0.012, LHL - 0.012), lacq(LIDW - 0.012, LHL - 0.012, s > 0)); p.position.set(LIDW / 2 + 0.0005, LHL / 2, s * (LD / 2 + 0.0004)); p.rotation.y = s > 0 ? 0 : Math.PI; lid.add(p); }
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, LD + 0.002, 12), pal); pin.rotation.x = Math.PI / 2; pin.position.set(0.006, LHL - 0.008, 0); lid.add(pin);
      // 불꽃: 아래 파란 뿌리 + 노랑·흰 눈물 모양(더하기 섞기), 불똥
      const fc = document.createElement('canvas'); fc.width = 64; fc.height = 160; const fx = fc.getContext('2d');
      const tear = (cx, w, top, bot, stops) => { const g2 = fx.createRadialGradient(cx, bot - (bot - top) * 0.28, 1, cx, bot - (bot - top) * 0.3, (bot - top) * 0.7); stops.forEach(([o, c]) => g2.addColorStop(o, c)); fx.fillStyle = g2; fx.beginPath(); fx.moveTo(cx, top); fx.bezierCurveTo(cx + w * 0.25, top + (bot - top) * 0.35, cx + w, bot - (bot - top) * 0.25, cx, bot); fx.bezierCurveTo(cx - w, bot - (bot - top) * 0.25, cx - w * 0.25, top + (bot - top) * 0.35, cx, top); fx.fill(); };
      tear(32, 26, 6, 156, [[0, 'rgba(255,250,225,1)'], [0.35, 'rgba(255,210,90,.95)'], [0.7, 'rgba(255,130,30,.55)'], [1, 'rgba(255,90,20,0)']]);
      fx.globalCompositeOperation = 'lighter'; tear(32, 10, 110, 158, [[0, 'rgba(90,140,255,.7)'], [1, 'rgba(40,80,255,0)']]);
      const flT = new THREE.CanvasTexture(fc);
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.center.set(0.5, 0.03); flame.scale.set(0.034, 0.085, 1); flame.position.set(ch.position.x, 0.031, 0); flame.renderOrder = 11; t.add(flame);
      const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: smTex, color: 0xffd08a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); spark.scale.set(0.05, 0.05, 1); spark.position.set(LW / 2 - fr - 0.006, LHL, LD * 0.2); spark.renderOrder = 11; t.add(spark);
      t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      t.scale.setScalar(LS); t.visible = false; scene.add(t);
      return { t, lid, flame, spark };
    }
    const lighterL = new THREE.PointLight(0xffb060, 0, 0.9, 2); scene.add(lighterL); // 불빛은 처음부터 장면에(나중에 더하면 모든 셰이더를 다시 만들어 폰이 멈춤)
    // 큰 연기(바꿔 치기를 가림, 2026-11-26): 예전엔 큰 스프라이트 34장 + 화면 가득 장막 4장을 겹쳐 폰에서 그래픽이 깨지고 느렸음
    // → 화면 전체를 덮는 판 한 장(클립 좌표로 바로 그림, 카메라와 상관없음)에 잡음 셰이더로 뭉게구름. 입 자리(org)에서 번져 화면을 덮었다 위로 흐르며 걷힘
    const fogM = new THREE.ShaderMaterial({
      uniforms: { tm: { value: 0 }, k: { value: 0 }, fade: { value: 1 }, asp: { value: 1 }, org: { value: new THREE.Vector2(0.68, 0.12) }, col: { value: new THREE.Color(0.62, 0.6, 0.57) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float tm, k, fade, asp; uniform vec2 org; uniform vec3 col;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * n(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
void main(){
  vec2 q = vec2(vUv.x * asp, vUv.y) * 2.4;
  float rise = (1.0 - fade) * 0.8;
  float w = fbm(q + vec2(tm * 0.05, -tm * 0.12 - rise) + fbm(q * 1.3 - tm * 0.07) * 1.4);
  float r = length(vec2((vUv.x - org.x) * asp, vUv.y - org.y));
  float body = 1.0 - smoothstep(k * 1.9 * 0.45, k * 1.9 + 0.05, r - w * 0.35);
  float d = clamp(body * (0.62 + 0.75 * w), 0.0, 1.0);
  d = max(d, smoothstep(0.7, 1.0, k) * (0.93 + 0.2 * w));
  d *= fade * smoothstep(0.0, 0.5, fade + w * 0.4);
  gl_FragColor = vec4(col * (0.78 + 0.32 * w), clamp(d, 0.0, 0.99));
}`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    const fog = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fogM); fog.frustumCulled = false; fog.renderOrder = 50; fog.visible = false; scene.add(fog);
    refrParts.push(fog); // 굴절용 앞 그리기에선 숨김(한 번 더 화면 가득 그리지 않게)
    const _tp = new THREE.Vector3(), _hp = new THREE.Vector3(), _f2 = new THREE.Vector3(), _off = new THREE.Vector3(), _q2l = new THREE.Quaternion(), _q3l = new THREE.Quaternion();
    // 라이터 불을 붙이는 자리: 재떨이 위 허공(시가를 들고 끝을 아래·앞으로)
    function litePoint(out) { tray.updateMatrixWorld(); return tray.localToWorld(out.set(-0.06, 0.36, 0.02)); }
    // 꾹 누른 순간: 이번 연출에 쓸 것을 미리 보이게 해 두면 deck3d가 한꺼번에 셰이더를 만들어 둔다(연출 도중 멈춤 없음)
    function prepare(on) {
      if (!lighter) lighter = makeLighter();
      const list = [lighter.t, ...steam.map((q) => q.sp), ...drips.map((q) => q.m), ...exh.map((q) => q.sp), fog, SMK.cigar.g, SMK.cigt.g];
      if (on) { prepare.saved = list.map((o) => o.visible); list.forEach((o) => { o.visible = true; }); }
      else if (prepare.saved) { list.forEach((o, i) => { o.visible = prepare.saved[i]; }); prepare.saved = null; }
    }
    function tipWorld(out) { sm.g.updateMatrixWorld(); return sm.g.localToWorld(out.set(sm.tip + 0.003, 0, 0)); }
    function dunk(swap) {
      if (dk0 >= 0 || pf0 >= 0) return;
      onSwap = swap; dk0 = performance.now(); dkHiss = dkTorch = dkWhoosh = dkSwap = dkPuff = 0; dkDraw = 0; hold0 = -1;
      restPose(); scene.attach(sm.g);
    }
    function stepDunk(dt, T, nightK, now) {
      const e = (now - dk0) / 1000;
      ribK = 0;
      // 시가 자리
      const g0 = sm.g;
      if (e < 2.35) {
        if (e < 0.9) { const k = ease(e / 0.9); overP.copy(dipPose(-0.26)); g0.position.lerpVectors(restP, overP, k).y += Math.sin(k * Math.PI) * 0.08; g0.quaternion.slerpQuaternions(restQ, dipQ, k); }
        else if (e < 1.45) { const k = ease((e - 0.9) / 0.55); overP.copy(dipPose(-0.26)); dipP.copy(dipPose(0.035)); g0.position.lerpVectors(overP, dipP, k); g0.quaternion.copy(dipQ); }
        else if (e < 1.6) { dipP.copy(dipPose(0.035)); g0.position.copy(dipP); g0.position.x += Math.sin(e * 60) * 0.0015; g0.quaternion.copy(dipQ); }
        else if (e < 2.05) { const k = ease((e - 1.6) / 0.45); dipP.copy(dipPose(0.035)); overP.copy(dipPose(-0.24)); g0.position.lerpVectors(dipP, overP, k); g0.quaternion.copy(dipQ); }
        else if (e < 2.35) { overP.copy(dipPose(-0.24)); g0.position.copy(overP); g0.quaternion.copy(dipQ); }
      }
      // 치익: 불이 술에 닿는 순간 꺼지고 재는 떨어져 나감, 김이 솟고 수면에 잔물결·얼음 흔들림
      if (e >= 1.25 && !dkHiss) {
        dkHiss = 1; D.onSound && D.onSound('hiss'); sm.lit = 0; setAsh(sm, 0); rip0 = ring = now;
        const sp0 = tipWorld(_tp);
        for (const q of steam) { q.age = Math.random() * -0.25; q.life = 0.9 + Math.random() * 0.8; q.sd = Math.random() * 100; q.sp.position.copy(sp0); q.sp.position.y += 0.03; q.v.set((Math.random() - 0.5) * 0.12, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 0.12); }
      }
      if (e >= 1.45 && e < 1.6) sm.lit = 0;
      // 물방울: 꺼낸 끝에서 세 방울
      for (let i = 0; i < drips.length; i++) {
        const q = drips[i], at = 2.05 + i * 0.13;
        if (e >= at && !q.on && e < 2.9) { q.on = true; q.t0 = now; tipWorld(q.m.position); q.y0 = q.m.position.y; q.m.visible = true; }
        if (q.on) { const s = (now - q.t0) / 1000; const ly = liq.getWorldPosition(_dir).y + LQ * liq.scale.y / 2; q.m.position.y = q.y0 - 4.9 * s * s; if (q.m.position.y <= ly) { q.on = false; q.m.visible = false; rip0 = now; } }
        if (e < 1) { q.on = false; q.m.visible = false; }
      }
      // 라이터: 시가를 들어 끝을 아래로 → 오른쪽 아래에서 라이터가 올라옴 → 뚜껑 '찡'(3.55) → 휠 딸깍·불똥(3.85) → 불꽃(3.9~5.0, 시가를 천천히 돌림, 4.2부터 끝이 달아오름) → 닫힘 '찡'(5.05) → 빠짐
      if (e >= 2.35 && e < 5.75) {
        const F = litePoint(_tp);
        _dd.set(-0.3, -0.62, 0.5).normalize(); dipQ.setFromUnitVectors(_ax, _dd);
        const spinA = seg(e, 3.9, 5.0) * Math.PI * 1.2;
        _q2l.setFromAxisAngle(_ax, spinA); const holdQ = _q3l.copy(dipQ).multiply(_q2l);
        const tipL = sm.tip + 0.004, holdP = _hp.copy(F).addScaledVector(_dd, -tipL);
        if (e < 3.1) { const k = ease((e - 2.35) / 0.75); overP.copy(dipPose(-0.24)); g0.position.lerpVectors(overP, holdP, k); g0.quaternion.copy(dipQ); }
        else if (e < 5.05) { g0.position.copy(holdP); g0.position.y += Math.sin(T * 1.7) * 0.002; g0.quaternion.copy(holdQ); }
        // 라이터
        if (!lighter) lighter = makeLighter();
        const L = lighter, inK = ease(seg(e, 3.0, 3.5)), outK = easeIn(seg(e, 5.15, 5.6));
        L.t.visible = e < 5.6;
        const top = _q.copy(F); top.y -= 0.058 * LS; // 불꽃 끝이 시가 끝에 닿게(굴뚝 위 = 라이터 원점 + 0.031)
        top.x -= (-LW / 2 + LIDW * 0.55) * LS; // 굴뚝이 시가 끝 바로 밑에
        const from = _f2.copy(top).add(_off.set(0.45, -0.35, 0.25));
        L.t.position.lerpVectors(from, top, inK * (1 - outK));
        L.t.position.y -= 0.031 * LS;
        L.t.rotation.set(0, Math.atan2(cam.position.x - L.t.position.x, cam.position.z - L.t.position.z) * 0.6, (1 - inK) * -0.4 + outK * 0.4);
        const open = e < 5.05 ? easeOut(seg(e, 3.55, 3.68)) : 1 - easeIn(seg(e, 5.05, 5.15));
        L.lid.rotation.z = open * 1.75 + (open > 0.98 ? Math.sin(seg(e, 3.68, 3.9) * Math.PI * 3) * 0.04 * (1 - seg(e, 3.68, 3.9)) : 0);
        if (e >= 3.55 && dkTorch === 0) { dkTorch = 1; D.onSound && D.onSound('cling'); }
        if (e >= 3.85 && dkTorch === 1) { dkTorch = 2; D.onSound && D.onSound('strike'); }
        if (e >= 5.05 && dkTorch === 2) { dkTorch = 3; D.onSound && D.onSound('clang'); }
        const sk = seg(e, 3.85, 3.95); L.spark.visible = sk > 0 && sk < 1; L.spark.material.opacity = 1 - sk; L.spark.scale.setScalar(0.02 + sk * 0.06);
        const on = e >= 3.88 && e < 5.0;
        L.flame.visible = on;
        if (on) { const fk = seg(e, 3.88, 3.98), fl = 1 + Math.sin(T * 31) * 0.05 + (Math.random() - 0.5) * 0.08; L.flame.scale.set(0.034 * (0.95 + Math.random() * 0.1), 0.085 * fk * fl, 1); L.flame.material.rotation = Math.sin(T * 9) * 0.06; }
        L.t.updateMatrixWorld(); L.flame.getWorldPosition(lighterL.position); lighterL.position.y += 0.04;
        lighterL.intensity = on ? 0.7 + Math.random() * 0.15 : 0;
        if (on && e > 4.2) sm.lit = Math.max(sm.lit, seg(e, 4.2, 4.95) * (0.85 + Math.random() * 0.15));
      } else if (lighter && lighter.t.visible) { lighter.t.visible = false; lighterL.intensity = 0; }
      if (e >= 5.0) sm.lit = Math.max(sm.lit, 1);
      // 피우기(2026-11-26 사용자 '피우는 과정이 없어'): 붙인 시가를 입으로 가져와(5.05~6.0) 두 번 빨고(6.0~7.2 · 7.6~8.7, 불씨가 확 밝아짐)
      // 사이에 살짝 내뿜고(7.25~7.6), 마지막에 길게 내뿜은 연기가 화면을 덮음(8.75~9.3) → 9.45에 바꿔 치기 → 11.3까지 걷힘
      dkDraw = 0;
      if (e >= 5.05 && e < 9.45) {
        nearPose(T);
        if (e < 6.0) { const k = ease((e - 5.05) / 0.95); g0.position.lerpVectors(_hp, nearP, k).y += Math.sin(k * Math.PI) * 0.06; g0.quaternion.slerpQuaternions(_q3l, nearQ, k); }
        else {
          const d1 = seg(e, 6.0, 7.2), d2 = seg(e, 7.6, 8.7);
          dkDraw = Math.max(Math.sin(Math.min(1, d1 * 1.2) * Math.PI * 0.5) * (d1 < 1 ? 1 : 0) * (1 - Math.max(0, (d1 - 0.85) / 0.15)), Math.sin(Math.min(1, d2 * 1.2) * Math.PI * 0.5) * (d2 < 1 ? 1 : 0) * (1 - Math.max(0, (d2 - 0.85) / 0.15)));
          g0.position.copy(nearP).addScaledVector(_f, -0.012 * dkDraw); g0.quaternion.copy(nearQ);
          if (e > 8.75) { const k = ease(seg(e, 8.75, 9.4)); g0.position.addScaledVector(_u, -0.12 * k).addScaledVector(_r, 0.08 * k); } // 내뿜으며 입에서 뗌
        }
        if (e >= 5.6 && dkPuff === 0) { dkPuff = 1; D.onSound && D.onSound('puff'); }
        if (e >= 7.2 && dkPuff === 1) { dkPuff = 2; D.onSound && D.onSound('exhale'); }
        if (e >= 7.0 && dkPuff === 2) { dkPuff = 3; D.onSound && D.onSound('puff'); }
        if (e >= 8.75 && dkPuff === 3) { dkPuff = 4; D.onSound && D.onSound('exhale'); }
        if (e >= 7.25 && e < 7.6) blow(0.12, 0.6);
      }
      if (e >= 8.75 && e < 9.6) blow(0.08, 1);
      if (e >= 8.8 && !dkWhoosh) { dkWhoosh = 1; D.onSound && D.onSound('whoosh'); }
      // 화면 덮는 연기(화면 전체 한 장, 잡음 셰이더): 입(화면 오른쪽 아래)에서 번져 8.75~9.3에 다 덮고 9.65부터 위로 흐르며 걷힘
      const fk = ease(seg(e, 8.75, 9.3)), ff = 1 - ease(seg(e, 9.65, 11.3));
      fog.visible = fk * ff > 0.002;
      if (fog.visible) { fogM.uniforms.k.value = fk; fogM.uniforms.fade.value = ff; fogM.uniforms.tm.value = T; fogM.uniforms.asp.value = cam.aspect; fogM.uniforms.col.value.setRGB(...[0.6, 0.58, 0.55].map((c) => lerp(c + 0.18, c, nightK))); }
      // 바꿔 치기(연기가 가장 짙을 때)
      if (e >= 9.45 && !dkSwap) {
        dkSwap = 1;
        const was = sm; if (was.g.parent !== tray) tray.attach(was.g); was.g.position.copy(was.P); was.g.rotation.copy(was.R); was.g.visible = false; was.lit = 1; setAsh(was, 1);
        sm = sm === SMK.cigar ? SMK.cigt : SMK.cigar; sm.g.visible = true; sm.lit = 1; setAsh(sm, 0.2); sm.g.position.copy(sm.P); sm.g.rotation.copy(sm.R);
        onSwap && onSwap(sm === SMK.cigt ? 'phono' : 'tt');
        ribGrow = 0;
      }
      if (e >= 9.8) ribK = 1;
      if (e >= 11.4) { dk0 = -1; fog.visible = false; }
    }
    // 입 앞에서 연기 결 몇 개(한 모금 때와 같은 스프라이트). 화면 가득 큰 판을 여러 장 겹치면 폰이 느려져 개수를 줄임
    function blow(rate, power) {
      let live = 0; for (const q of exh) if (q.age >= 0) live++;
      for (const q of exh) { if (live >= 14) break; if (q.age >= 0 || Math.random() > rate) continue; live++;
        q.age = 0; q.life = 2.4 + Math.random() * 1.4; q.sd = Math.random() * 100; q.sp.visible = true;
        q.sp.position.copy(cam.position).addScaledVector(_f, 0.32).addScaledVector(_u, -0.1).addScaledVector(_r, (Math.random() - 0.5) * 0.03);
        q.v.copy(_f).multiplyScalar((0.45 + Math.random() * 0.5) * power).addScaledVector(_r, (Math.random() - 0.5) * 0.3).addScaledVector(_u, 0.03 + Math.random() * 0.12); }
    }
    function stepSteam(dt) {
      for (const q of steam) {
        if (q.age === -1) continue;
        q.age += dt; if (q.age < 0) { q.sp.visible = false; continue; }
        const k = q.age / q.life; if (k >= 1) { q.age = -1; q.sp.visible = false; continue; }
        q.sp.visible = true; q.v.multiplyScalar(Math.exp(-1.6 * dt)); q.sp.position.addScaledVector(q.v, dt);
        const s = 0.02 + k * 0.14; q.sp.scale.set(s, s, 1); q.sp.material.opacity = Math.min(1, k / 0.1) * Math.pow(1 - k, 1.5) * 0.5;
      }
    }

    // 잔을 누르면: 잔이 코스터 위에서 살짝 돌고(속 얼음은 늦게 따라 흔들림) 쨍. 누를 때마다 방향을 바꿔 제자리 근처를 오감
    let ring = -1, turn = 0, turnV = 0, turnT = 0, dir = 1;
    function step(dt, T, nightK) {
      const pulse = 0.75 + 0.25 * Math.sin(T * 2.1) * Math.sin(T * 0.7 + 1) + (Math.random() - 0.5) * 0.12;
      // 한 모금: 시가 자리·불씨 세기
      let draw = 0;
      if (pf0 >= 0) {
        const e = (performance.now() - pf0) / 1000;
        nearPose(T);
        if (e < 1.1) { const k = ease(e / 1.1); sm.g.position.lerpVectors(restP, nearP, k).y += Math.sin(k * Math.PI) * 0.12; sm.g.quaternion.slerpQuaternions(restQ, nearQ, k); ribK = Math.max(0, 1 - e / 0.3); }
        else if (e < 2.7) { const k = (e - 1.1) / 1.6; draw = Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5) * (1 - Math.max(0, (k - 0.85) / 0.15)); sm.g.position.copy(nearP).addScaledVector(_f, -0.012 * Math.sin(k * Math.PI)); sm.g.quaternion.copy(nearQ); }
        else if (e < 3.9) { const k = ease((e - 2.7) / 1.2); restPose(); sm.g.position.lerpVectors(nearP, restP, k).y += Math.sin(k * Math.PI) * 0.1; sm.g.quaternion.slerpQuaternions(nearQ, restQ, k); draw = Math.max(0, 0.35 - k); }
        else { tray.attach(sm.g); sm.g.position.copy(sm.P); sm.g.rotation.copy(sm.R); pf0 = -1; ribGrow = 0; ribK = 1; }
        if (e >= 2.9 && exhOn === 0) { exhOn = 1; D.onSound && D.onSound('exhale'); }
        if (e >= 2.9 && exhOn === 1 && e < 3.8) { // 0.9초 동안 입 앞에서 내뿜음
          blow(0.35, 1); // 개수 제한(화면 가득 큰 판이 여러 장 겹치면 폰이 느려짐)
        }
        if (e < 1) exhOn = 0;
      }
      if (dk0 >= 0) { stepDunk(dt, T, nightK, performance.now()); draw = Math.max(draw, dkDraw); }
      stepSteam(dt);
      if (hold0 >= 0) draw = Math.max(draw, Math.min(1, (performance.now() - hold0) / 600) * 0.7); // 꾹 누르는 동안 불씨가 점점 밝아짐
      const L0 = sm.lit;
      sm.emberM.emissiveIntensity = (1.5 + pulse * 1.1 + draw * 5) * L0 * sm.eI; sm.emberL.intensity = (0.06 + pulse * 0.1 + draw * 0.9) * L0 * sm.eI; sm.emberL.distance = (0.35 + draw * 0.5) * (0.6 + 0.4 * sm.eI); emT.offset.x = (T * 0.03) % 1; emT.offset.y = Math.sin(T * 1.7) * 0.05;
      sm.footM.emissiveIntensity = L0 * (1.2 + pulse * 0.8) * (sm.ash.visible ? 0 : 1);
      if (sm.lit > 0.9 && sm.ashK < 1 && dk0 < 0) setAsh(sm, Math.min(1, sm.ashK + dt / 240)); // 다시 붙인 뒤 재가 천천히 길어짐
      lamp.intensity = nightK * 2.6;
      glint.intensity = nightK * 0.35;
      // 유리 밝기는 실제 조명을 따라감: 잔 위 조명 세기·방향
      const lk = lamp.intensity / 2.6; lampU.k.value = lk * 0.9; lampU.dir.value.copy(lamp.position).sub(_dir.setFromMatrixPosition(G.matrixWorld)).normalize();
      causM.opacity = 0.1 * lk; causM.color.setScalar(0.16 * lk);
      // 재떨이 음각: 방 조명이 밝을수록 서리 낀 선이 하얗게
      engM.color.setScalar(0.07 + 0.2 * nightK); sideEngM.color.setScalar(0.05 + 0.14 * nightK); trayCausM.color.setScalar(0.06 * nightK);
      timeU.value = T;
      const now = performance.now();
      if (rip0 >= 0) shapeSurf(now);
      silver.material.color.setScalar(0.1 * lk); silver.material.opacity = 0.05 * lk;
      if (legM) { const lt = (now - legT0) / 1000, fresh = Math.max(0, 1 - lt / 9); legM.opacity = 0.02 * lk; legM.clearcoat = 0.25 + fresh * 0.75; legT.offset.y = -Math.min(lt, 9) * 0.035; }
      runs.material.map.offset.y = -((T * 0.006) % 1); // 맺힌 물방울이 천천히 흘러내림
      // 녹기(10분): 크기·둥근 정도, 술 높이
      const mk = Math.min(1, (now - melt0) / 600000), sc = 1 - 0.12 * mk;
      ice.scale.setScalar(sc); liq.scale.y = 1 + 0.03 * mk; liq.position.y = B + (LQ * liq.scale.y) / 2 + 0.002;
      if (GMODE === 'c') { G.updateMatrixWorld(); const ly = liq.getWorldPosition(_dir).y + LQ * liq.scale.y / 2; ice.material.uniforms.liqY.value = ly; liq.material.uniforms.liqY.value = ly; liqTop.material.uniforms.liqY.value = ly; }
      // 잔 돌기: 용수철(살짝 넘쳤다 돌아옴)
      turnV += ((turnT - turn) * 60 - turnV * 9) * Math.min(dt, 0.05); turn += turnV * Math.min(dt, 0.05);
      G.rotation.y = turn;
      if (ring >= 0) { const k = (performance.now() - ring) / 1100; if (k >= 1) { ring = -1; ice.rotation.z = -0.07; ice.position.x = 0.006; ice.rotation.y = 0.55; } else { const a = (1 - k) * (1 - k); ice.rotation.z = -0.07 + Math.sin(k * 38) * 0.05 * a; ice.position.x = 0.006 + Math.sin(k * 31) * 0.007 * a; ice.rotation.y = 0.55 - Math.sin(k * 9) * 0.25 * a * dir; } }
      sm.g.updateMatrixWorld(); sm.g.localToWorld(emberL.position.set(sm.tip + 0.004, 0, 0)); sm.g.localToWorld(src.set(sm.tip + (sm.ash.visible ? sm.gap + sm.ashL * sm.ashK : 0) + 0.005, 0.006 * sm.rw, 0));
      // 리본: 모금 중엔 숨기고, 돌아온 뒤 불씨에서 다시 자라 오름
      if (ribGrow < 1) ribGrow = Math.min(1, ribGrow + dt / 2.2);
      const sOp = lerp(0.32, 0.48, nightK) * ribK * (pf0 >= 0 ? 0 : 1) * (sm.lit > 0.5 ? 1 : 0);
      stepRibbons(T, sOp, Math.max(0.02, ribGrow));
      for (const q of exh) {
        if (q.age < 0) continue;
        q.age += dt; const k = q.age / q.life;
        if (k >= 1) { q.age = -1; q.sp.visible = false; q.sp.material.opacity = 0; continue; }
        q.v.multiplyScalar(Math.exp(-1.25 * dt)); q.v.y += 0.02 * dt;
        q.sp.position.addScaledVector(q.v, dt); q.sp.position.x += Math.sin(T * 1.1 + q.sd) * 0.01 * dt;
        const s = 0.03 + (1 - Math.pow(1 - k, 2)) * 0.3; q.sp.scale.set(s, s, 1);
        q.sp.material.opacity = Math.min(1, k / 0.06) * Math.pow(1 - k, 1.8) * lerp(0.28, 0.4, nightK);
        q.sp.material.rotation = q.sd + k * 1.5;
      }
      for (const q of puffs) {
        q.age += dt;
        if (q.age >= q.life) { q.age -= q.life; q.sd = Math.random() * 100; }
        const k = q.age / q.life, h = RIB_H * 0.8 * ribGrow + q.age * 0.08 + k * k * 0.18;
        const sway = Math.sin(T * 0.6 + q.sd + h * 9) * 0.035 * (0.2 + k * 1.6) + Math.sin(T * 0.23 + q.sd) * 0.05 * k * k;
        q.p.set(src.x + sway - k * k * 0.12, src.y + h, src.z + Math.cos(T * 0.5 + q.sd + h * 7) * 0.025 * (0.2 + k * 1.4) - k * 0.05);
        q.sp.position.copy(q.p);
        const s = 0.025 + k * 0.26; q.sp.scale.set(s, s, 1);
        q.sp.material.opacity = Math.min(1, k / 0.2) * Math.pow(1 - k, 1.6) * lerp(0.1, 0.16, nightK) * ribK * (pf0 >= 0 ? 0 : ribGrow) * (sm.lit > 0.5 ? 1 : 0) * (0.5 + 0.5 * sm.rw);
        q.sp.material.rotation = q.sd + k * 2;
      }
    }
    [glass, tintG, lip, base, facet, liq, ice, hit, caus, frost, runs, liqTop, liqSpec, silver].concat(legs ? [legs] : []).forEach((m) => { m.userData.ns = true; }); inside.traverse((m) => { m.userData.ns = true; }); iceS.userData.ns = true; G.children.forEach((m) => { if (m.material === cutM) m.userData.ns = true; });
    // 굴절용 앞 그리기(반 해상도 그림판)에서 쓸 셰이더도 미리(그림판에 그릴 땐 색 공간이 달라 따로 만들어짐)
    const withRT = (f) => { if (!rt) return; const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); try { f(); } finally { renderer.setRenderTarget(prev); } };
    return { step, prepass, hit, trayHit, g, tray, prepare, withRT, puff() { if (puff()) D.onSound && D.onSound('puff'); }, dunk, dunking: () => dk0 >= 0, hold(on) { hold0 = on && dk0 < 0 && pf0 < 0 ? performance.now() : -1; },
      lively: () => pf0 >= 0 || dk0 >= 0 || hold0 >= 0, clink() { if (dk0 >= 0) return; ring = rip0 = legT0 = performance.now(); dir = -dir; turnT = dir > 0 ? 0 : -0.42; }, newIce() { melt0 = performance.now(); },
      busy: () => pf0 >= 0 || dk0 >= 0 || hold0 >= 0 || ribGrow < 1 || exh.some((q) => q.age >= 0) || steam.some((q) => q.age !== -1) || ring >= 0 || rip0 >= 0 || Math.abs(turnT - turn) > 0.002 || Math.abs(turnV) > 0.002 };
  })();

  // 지금 면의 소리 홈(2026-12-01 면 나누기): go = 바깥 홈, gi = 이 면의 가장 안쪽 홈(짧은 면은 바깥에만), st[곡 번호] = 그 곡 시작 반지름(지금 면 곡만)
  // L.durs(곡 길이)가 없으면(트랙 목록 전) 예전처럼 앨범 전체 비율 L.tracks로 한 면
  function grooves(L, K) {
    const GO = K.go, GI = K.gi, Sd = globalThis.TLLSides, durs = L && L.durs;
    if (durs && durs.length && Sd) {
      const plan = L.plan || Sd.plan(durs, { single: !!K.big });
      const side = Math.max(0, Math.min(L.side || 0, plan.sides.length - 1)), sd = plan.sides[side];
      if (sd.etched) return { go: GO, gi: GO, st: [], gaps: [], side, plan, sd, n: 0, etched: true }; // 에칭면: 소리 홈 없음
      const gi = plan.one ? GI : GO - Sd.fill(sd.ms, !!K.big) * (GO - GI);
      const fr = Sd.starts(plan, side, durs), st = [];
      fr.forEach((f, k) => { st[sd.i0 + k] = GO - f * (GO - gi); });
      return { go: GO, gi, st, gaps: fr.slice(1).map((f) => GO - f * (GO - gi)), side, plan, sd, n: sd.i1 - sd.i0 };
    }
    const gaps = (L && L.tracks) || [], st = [];
    [0, ...gaps].forEach((f, i) => { st[i] = GO - f * (GO - GI); });
    return { go: GO, gi: GI, st: gaps.length || (L && L.tn === 1) ? st : null, gaps: gaps.map((f) => GO - f * (GO - GI)), side: 0, plan: null, sd: null, n: gaps.length + 1 };
  }
  const gapW = (G) => Math.max(1.5, Math.min(7, 280 / Math.max(1, G.n)));
  // 판(레코드): 홈 무늬(색) + 거칠기(무음 띠·런아웃은 매끈, 매트릭스 각인은 거칠게) / 라벨은 따로(종이 원판 메시)
  const cv = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  function recordTexture(K = LP) {
    const c = cv(1024), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const rc = cv(HQ ? 1024 : 512), rt = new THREE.CanvasTexture(rc); rt.anisotropy = 4;
    const bc = cv(HQ ? 512 : 256), bt = new THREE.CanvasTexture(bc); { const g = bc.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512); } // 판 범프(에칭면 펭귄이 솟음, 평소엔 평평)
    const lab = { c: cv(1024), m: cv(HQ ? 512 : 256), b: cv(HQ ? 512 : 256), blur: cv(HQ ? 512 : 256) };
    lab.t = new THREE.CanvasTexture(lab.c); lab.t.colorSpace = THREE.SRGBColorSpace; lab.t.anisotropy = 8;
    lab.mt = new THREE.CanvasTexture(lab.m); lab.bt = new THREE.CanvasTexture(lab.b);
    lab.blurT = new THREE.CanvasTexture(lab.blur); lab.blurT.colorSpace = THREE.SRGBColorSpace;
    return { c, t, rc, rt, bc, bt, lab, K };
  }
  // 홈 결 방향(비등방성 반사, 모든 판이 같이 씀): 홈은 원을 따라 돌므로 결은 반지름 방향으로 퍼진 빛 띠가 된다
  let ANI = null;
  function anisoTex() {
    if (ANI) return ANI;
    const n = 256, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n - 0.5, v = (y + 0.5) / n - 0.5, l = Math.hypot(u, v) || 1, i = (y * n + x) * 4;
      // DataTexture는 아래에서 위로(v 증가): 접선 방향 (-v, u)
      d[i] = (-v / l * 0.5 + 0.5) * 255; d[i + 1] = (u / l * 0.5 + 0.5) * 255; d[i + 2] = l * 2 > 0.33 ? 255 : 0; d[i + 3] = 255;
    }
    ANI = new THREE.DataTexture(d, n, n); ANI.needsUpdate = true; ANI.magFilter = THREE.LinearFilter; ANI.minFilter = THREE.LinearFilter;
    return ANI;
  }
  // 둘레를 따라 긁은 글자(런아웃 각인)
  function etch(g, s2, m, r, mid, size, font, k = 1) {
    g.save(); g.translate(m, m); g.font = `${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ch = [...s2], ws = ch.map((c) => g.measureText(c).width * k), tot = ws.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (let i = 0; i < ch.length; i++) { const a = mid - tot / (2 * r) + (acc + ws[i] / 2) / r; g.save(); g.rotate(a + Math.PI / 2); g.scale(k, 1); g.fillText(ch[i], 0, -r); g.restore(); acc += ws[i]; }
    g.restore();
  }
  // 라벨 그림에 넘길 정보(앨범 · 면 · 실제 발매판)
  function infoOf(L, K, img) {
    const G = grooves(L, K), rel = (L && L.rel) || {}, durs = (L && L.durs) || [], tt = (L && L.tt) || [];
    const sd = G.sd, i0 = sd ? sd.i0 : 0, i1 = sd ? sd.i1 : tt.length;
    const same = rel.tt && rel.tt.length === durs.length, nm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const relIdx = (i) => (same ? i : (rel.tt || []).findIndex((t) => nm(t) === nm(tt[i])));
    const wrOf = (i) => { const k = rel.wr ? relIdx(i) : -1; return k >= 0 ? rel.wr[k] : null; };
    const pubOf = (i) => { const k = rel.pub ? relIdx(i) : -1; return k >= 0 ? rel.pub[k] : null; };
    const yS = parseInt((L && L.year) || '', 10) || 0, yR = parseInt((rel.date || '').slice(0, 4), 10) || 0;
    let force = null; try { force = localStorage.getItem('tll.lbl'); } catch {}
    return {
      id: (L && (L.id || L.name)) || 'x', name: (L && L.name) || 'NO RECORD', artist: (L && L.artist) || '', year: yS && yR ? Math.min(yS, yR) : yS || yR || '',
      gen: (L && L.gen) || [], st: rel.st || '', lab: rel.lab || (L && L.lab) || '', cat: rel.cat || '', ctry: rel.ctry || '',
      side: G.side, sideName: sd ? sd.n : 'A', sideMs: sd ? sd.ms : 0, big: !!K.big,
      tracks: tt.slice(i0, i1).map((t, k) => ({ t, ms: durs[i0 + k] || 0, wr: wrOf(i0 + k), pub: pubOf(i0 + k) })),
      test: !!rel.none, pal: img ? paletteOf(img) : null, force,
    };
  }
  const labKey = (L, K, img) => (L ? [L.id, L.name, L.artist, L.year, L.side || 0, (L.durs || []).length, (L.tt || []).join('\u0001').length, L.rel ? (L.rel.cat || '') + (L.rel.none ? 'none' : '') + (L.rel.wr ? 'w' : '') : '-', (L.gen || []).join(), K.big ? 7 : 12, img ? 1 : 0].join('|') : '');
  // 라벨: 바뀔 때만 다시 인쇄(글꼴이 늦게 오면 한 번 더). 2026-12-01 아이패드 '소리가 늦게 나옴': 한 장을 한 번에 그리면 0.3~1초 멈춰
  // 효과음 타이머·3D가 밀렸다 → 대기열 LQ에 넣고 0.25초 모아(곡 목록·발매판·태그·표지가 연달아 와도 마지막 것만), 한 프레임에 6ms까지만 찍는다
  // 처음엔 종이 바탕만 바로 깔아 둠(검은 구멍처럼 보이지 않게). 지금 판이 먼저, 미리 만든 판(크레이트)은 그다음
  const LQ = [];
  let lqT = 0;
  function paintLabel(rec, L, img) {
    const R = rec.userData.R, K = R.K || LP, key = labKey(L, K, img);
    if (R.lk === key) return;
    R.lk = key;
    // 라벨을 다 찍기 전(하우스 표지): 앨범 표지 배색 그라데이션 + T/L/L 표시(2026-12-03 사용자 '제작 전 하우스 커버도 배색에 맞춘 그라데이션')
    if (R.painted !== 2) {
      const im = img || imgReady.get(L && L.img), pal = isNeon(L) ? ['#111113', '#0b0b0c', '#050506'] : (im && paletteOf(im)) || null, pk = pal ? pal.join() : '-';
      if (R.phk !== pk) { R.phk = pk; houseFill(R, pal); R.painted = 1; }
    }
    for (let i = LQ.length - 1; i >= 0; i--) if (LQ[i].R === R) LQ.splice(i, 1);
    LQ.push({ rec, R, key, L, img, at: performance.now() });
    kickLQ();
  }
  function houseFill(R, pal) {
    const g = R.lab.c.getContext('2d'), p = pal || ['#2b3a4a', '#4a5d70', '#1c2530'];
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 1024, 1024); g.beginPath(); g.arc(512, 512, 511, 0, 7); g.clip();
    const gr = g.createLinearGradient(0, 0, 1024, 1024); gr.addColorStop(0, p[0]); gr.addColorStop(0.55, p[1]); gr.addColorStop(1, p[2]);
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
    const rg = g.createRadialGradient(380, 330, 40, 512, 512, 560); rg.addColorStop(0, 'rgba(255,255,255,.22)'); rg.addColorStop(1, 'rgba(0,0,0,.25)');
    g.fillStyle = rg; g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '400 30px "Michroma", "Roboto Flex", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('T / L / L', 512, 300);
    g.fillStyle = '#121214'; g.beginPath(); g.arc(512, 512, 37, 0, 7); g.fill();
    g.restore(); R.lab.t.needsUpdate = true;
  }
  function kickLQ() { if (!lqT && LQ.length) lqT = setTimeout(runLQ, 16); }
  function runLQ() {
    lqT = 0;
    const now = performance.now(), t0 = now;
    // 지금 판 우선, 0.25초 안에 다시 바뀐 것은 기다림
    LQ.sort((x, y) => (x.rec === record ? 0 : 1) - (y.rec === record ? 0 : 1));
    for (let n = 0; n < LQ.length && performance.now() - t0 < 6; ) {
      const j = LQ[n];
      if (j.rec.userData.gone || j.R.lk !== j.key) { LQ.splice(n, 1); continue; }
      if (!j.steps && now - j.at < 120) { n++; continue; }
      const K = j.R.K || LP;
      if (!j.steps) { try { j.I = infoOf(j.L, K, j.img); j.res = drawLabel(j.I, j.R.lab, { defer: true }); } catch (err) { D._lqErr = String(err); LQ.splice(n, 1); continue; } j.steps = [...j.res.steps, () => blurLabel(j.R.lab.c, j.R.lab.blur, K.big ? 10 : 8)]; j.i = 0; continue; }
      if (j.i < j.steps.length) { const a = performance.now(); try { j.steps[j.i++](); } catch (err) { D._lqErr = String(err); } const d = performance.now() - a; D._lq = D._lq || []; D._lq.push(Math.round(d)); if (D._lq.length > 200) D._lq.shift(); continue; } // D._lq: 단계마다 걸린 ms(확인용)
      // 다 찍음: 한 번에 올림
      LQ.splice(n, 1);
      setGrad(j.rec, j.res.grad);
      for (const t of [j.R.lab.t, j.R.lab.mt, j.R.lab.bt, j.R.lab.blurT]) t.needsUpdate = true;
      if (j.rec.userData.lab) j.rec.userData.lab.rotation.y = (lhash(j.I.id + '|' + j.I.side) % 6283) / 1000; // 라벨이 붙은 각도는 판(면)마다 아무렇게나
      j.R.artDirty = true; j.R.painted = 2; poke = performance.now();
      let fp = null; try { fp = j.res.finish(); } catch {}
      if (j.fontTry > 1) fp = null; // 글꼴 때문에 다시 그리는 건 두 번까지
      if (fp) fp.then(() => { if (j.R.lk === j.key && !j.rec.userData.gone) { j.R.lk = ''; paintLabel(j.rec, j.L, j.img); const nj = LQ.find((x) => x.R === j.R); if (nj) { nj.fontTry = (j.fontTry || 0) + 1; nj.at = 0; } } });
    }
    if (LQ.length) lqT = setTimeout(runLQ, LQ.some((j) => j.steps) ? 0 : 60);
  }
  // 거칠기 그림(G 채널): 소리 홈 0.43 · 무음 띠와 런아웃은 거울처럼 · 매트릭스 각인은 거칠게 → 빛이 비칠 때만 보인다
  function paintRough(R, L, K, G, run) {
    const g = R.rc.getContext('2d'), k = R.rc.width / 1024, m = 512, LR = K.lr, lock = LR + (K.big ? 10 : 12);
    const ringF = (r0, r1, v) => { g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(m, m, r1, 0, 7); g.arc(m, m, r0, 0, 7, true); g.fill(); };
    g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = 'rgb(110,110,110)'; g.fillRect(0, 0, 1024, 1024);
    ringF(G.go + 2, 508, 70); ringF(508, 512, 130);
    ringF(LR, G.gi, 52); ringF(lock - 1.5, lock + 1.5, 150); ringF(LR + 2, LR + 7, 80);
    const w = gapW(G); for (const r of G.gaps) ringF(r - w / 2, r + w / 2, 44);
    g.fillStyle = 'rgb(210,210,210)';
    etch(g, run.stamp, m, lock + 10, -Math.PI / 2 + 0.3, 8, '"JetBrains Mono", monospace', 0.9);
    etch(g, run.hand, m, lock + 10, Math.PI / 2 + 0.2, 9, '"Gaegu", "Permanent Marker", cursive');
    if (run.extra && lock + 23 < G.gi - 4) etch(g, run.extra, m, lock + 22, Math.PI, 7, '"Gaegu", cursive');
    g.setTransform(1, 0, 0, 1, 0, 0); R.rt.needsUpdate = true;
  }
  // 에칭면 펭귄(2026-12-01 사용자 'A·B·C면만 있으면 D면은 펭귄 모양으로 튀어나오게'): 잼의 펭귄 p처럼 통통한 몸 · 흰 배 · 흰 눈 · 작은 부리 · 지느러미 · 발
  // 판 그림(1024) 위쪽 홈 자리에 머리를 바깥으로 두고 선다. part: 'body' | 'belly' | 'eyes' | 'beak' | 'flip' | 'feet' — 단위 s = 키
  function penguinPath(g, cx, cy, s, part) {
    g.beginPath();
    const E = (x, y, rx, ry, rot = 0) => { g.moveTo(cx + x * s + rx * s, cy + y * s); g.ellipse(cx + x * s, cy + y * s, rx * s, ry * s, rot, 0, Math.PI * 2); };
    if (part === 'body') { E(0, 0.1, 0.36, 0.42); E(0, -0.26, 0.27, 0.25); }
    if (part === 'belly') { E(0, 0.14, 0.25, 0.32); E(-0.1, -0.24, 0.12, 0.12); E(0.1, -0.24, 0.12, 0.12); }
    if (part === 'eyes') { E(-0.1, -0.27, 0.045, 0.055); E(0.1, -0.27, 0.045, 0.055); }
    if (part === 'beak') { g.moveTo(cx - 0.055 * s, cy - 0.19 * s); g.lineTo(cx + 0.055 * s, cy - 0.19 * s); g.lineTo(cx, cy - 0.12 * s); g.closePath(); }
    if (part === 'flip') { E(-0.37, 0.06, 0.07, 0.2, 0.45); E(0.37, 0.06, 0.07, 0.2, -0.45); }
    if (part === 'feet') { E(-0.13, 0.51, 0.1, 0.045); E(0.13, 0.51, 0.1, 0.045); }
  }
  // 에칭면: 소리 홈 대신 결이 거친 방사선 무늬 + 가운데 솟은 펭귄. 색·거칠기·범프를 함께 그린다
  function drawEtched(R, g, m, K) {
    const LR = K.lr, s = K.big ? 200 : 290, cx = m, cy = m - (LR + (512 - LR) / 2) - 6;
    // 바탕: 무광으로 깎인 결(방사선) + 고리 몇 개
    g.save(); g.beginPath(); g.arc(m, m, 507, 0, 7); g.arc(m, m, LR + 8, 0, 7, true); g.clip();
    g.fillStyle = '#141418'; g.fillRect(0, 0, 1024, 1024);
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 1;
    for (let i = 0; i < 360; i++) { const a = i / 360 * Math.PI * 2; g.beginPath(); g.moveTo(m + Math.cos(a) * (LR + 8), m + Math.sin(a) * (LR + 8)); g.lineTo(m + Math.cos(a) * 507, m + Math.sin(a) * 507); g.stroke(); }
    g.restore();
    // 펭귄: 솟은 면은 매끈한 검정 + 왼쪽 위 빛 테 · 오른쪽 아래 그림자
    const fillP = (part, col, dx = 0, dy = 0) => { g.save(); g.translate(dx, dy); penguinPath(g, cx, cy, s, part); g.fillStyle = col; g.fill(); g.restore(); };
    for (const part of ['flip', 'feet', 'body']) { fillP(part, 'rgba(0,0,0,.55)', 5, 6); fillP(part, 'rgba(255,255,255,.16)', -3, -3); fillP(part, '#0c0c0f'); }
    fillP('belly', 'rgba(255,255,255,.07)', -2, -2); fillP('belly', '#17171c');
    fillP('beak', 'rgba(255,255,255,.2)', -1, -1); fillP('beak', '#101013');
    fillP('eyes', 'rgba(255,255,255,.38)');
    // 거칠기: 바탕 무광, 펭귄 매끈(빛을 받으면 몸이 번쩍)
    const r = R.rc.getContext('2d'), kr = R.rc.width / 1024;
    r.save(); r.setTransform(kr, 0, 0, kr, 0, 0);
    r.fillStyle = 'rgb(205,205,205)'; r.beginPath(); r.arc(m, m, 507, 0, 7); r.arc(m, m, LR + 8, 0, 7, true); r.fill();
    for (const [part, v] of [['flip', 55], ['feet', 55], ['body', 50], ['belly', 85], ['beak', 60], ['eyes', 40]]) { penguinPath(r, cx, cy, s, part); r.fillStyle = `rgb(${v},${v},${v})`; r.fill(); }
    r.restore(); R.rt.needsUpdate = true;
    // 범프: 바탕은 조금 파이고, 펭귄은 솟음(배는 덜, 눈은 더)
    const b = R.bc.getContext('2d'), kb = R.bc.width / 1024;
    b.save(); b.setTransform(kb, 0, 0, kb, 0, 0); b.fillStyle = '#808080'; b.fillRect(0, 0, 1024, 1024);
    b.fillStyle = '#727272'; b.beginPath(); b.arc(m, m, 507, 0, 7); b.arc(m, m, LR + 8, 0, 7, true); b.fill();
    b.filter = 'blur(3px)';
    for (const [part, v] of [['flip', 205], ['feet', 200], ['body', 215], ['belly', 190], ['beak', 230], ['eyes', 240]]) { penguinPath(b, cx, cy, s, part); b.fillStyle = `rgb(${v},${v},${v})`; b.fill(); }
    b.filter = 'none'; b.restore(); R.bt.needsUpdate = true; R.flatB = false;
  }
  function drawRecord(R, L, img) {
    const g = R.c.getContext('2d'), S = 1024, m = S / 2, K = R.K || LP, G = grooves(L, K), LR = K.lr, lock = LR + (K.big ? 10 : 12);
    R.G = G;
    g.clearRect(0, 0, S, S);
    const neon = isNeon(L);
    setNeon(R, neon);
    if (neon) {
      // 투명판: 남색 연기 유리(가운데로 갈수록 조금 더 맑음). 홈·무음 띠는 아래에서 그대로 그림
      const gr = g.createRadialGradient(m, m, LR, m, m, m); gr.addColorStop(0, 'rgba(18,24,52,.34)'); gr.addColorStop(1, 'rgba(10,14,34,.5)');
      g.fillStyle = gr; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
    } else { g.fillStyle = '#0b0b0e'; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill(); }
    // 컬러 바이닐(위클리·데이리스트): 그 슬리브 그림과 같은 색 흐름 + 동심원 무늬
    const vc = L && L.vc && L.vc.length > 1 ? L.vc : null;
    if (vc) {
      const gr = g.createLinearGradient(0, 0, S, S); vc.forEach((x, i) => gr.addColorStop(i / (vc.length - 1), x));
      g.fillStyle = gr; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
      g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(m, m, LR + 40 + i * ((G.go - LR - 40) / 8), 0, 7); g.stroke(); }
    }
    if (R.body && !neon) R.body.color.set(vc ? vc[Math.floor(vc.length / 2)] : 0x0b0b0e).multiplyScalar(vc ? 0.7 : 1);
    const line = (r, a, w = 1) => { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); g.arc(m, m, r, 0, 7); g.stroke(); };
    if (G.etched) {
      drawEtched(R, g, m, K);
      const I0 = infoOf(L, K, null), run0 = runoutOf(I0, styleFor(I0));
      g.fillStyle = 'rgba(255,255,255,.075)'; etch(g, run0.stamp, m, lock + 10, -Math.PI / 2 + 0.3, 8, '"JetBrains Mono", monospace', 0.9);
      line(LR + 4.5, 0.1, 3);
      R.t.needsUpdate = true; R.rk = 'etched';
      if (R.rec) paintLabel(R.rec, L, img);
      return;
    }
    // 평소 면: 범프는 평평(에칭면에서 돌아왔으면 되돌림)
    if (R.flatB === false) { const b = R.bc.getContext('2d'); b.filter = 'none'; b.setTransform(1, 0, 0, 1, 0, 0); b.fillStyle = '#808080'; b.fillRect(0, 0, R.bc.width, R.bc.height); R.bt.needsUpdate = true; R.flatB = true; }
    // 들어가는 홈(리드인): 가장자리에서 간격 넓은 나선 서너 바퀴
    for (let r = G.go + 4; r < 507; r += 3.4) line(r, 0.05);
    line(G.go + 2.5, 0.08, 2);
    // 소리 홈: 이 면 길이만큼(짧은 면은 바깥에만)
    for (let r = G.gi; r < G.go; r += 2.2) line(r, 0.02 + (Math.sin(r * 0.37) + 1) * 0.013);
    // 곡 사이 무음 홈: 매끈한 띠(반사가 끊기는 자리)
    const gw = gapW(G);
    for (const r of G.gaps) {
      g.strokeStyle = vc || neon ? 'rgba(0,0,0,.35)' : '#060608'; g.lineWidth = gw; g.beginPath(); g.arc(m, m, r, 0, 7); g.stroke();
      line(r + gw / 2 + 0.6, 0.06, 1.2);
    }
    // 나가는 홈(리드아웃): 넓은 간격 나선 몇 바퀴 → 매끈한 런아웃 → 계속 도는 잠금 홈
    g.fillStyle = vc || neon ? 'rgba(0,0,0,.18)' : 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(m, m, G.gi, 0, 7); g.arc(m, m, LR, 0, 7, true); g.fill();
    for (let i = 1; i < 4; i++) { const r = G.gi - i * ((G.gi - lock) / 4); if (r > lock + 3) line(r, 0.045); }
    line(lock, 0.13, 1.6);
    // 매트릭스 번호(찍은 것 + 손으로 긁은 것). 색에는 아주 옅게, 빛을 받으면 거칠기 그림에서 드러남
    const I = infoOf(L, K, null), run = runoutOf(I, styleFor(I));
    g.fillStyle = 'rgba(255,255,255,.075)';
    etch(g, run.stamp, m, lock + 10, -Math.PI / 2 + 0.3, 8, '"JetBrains Mono", monospace', 0.9);
    etch(g, run.hand, m, lock + 10, Math.PI / 2 + 0.2, 9, '"Gaegu", "Permanent Marker", cursive');
    if (run.extra && lock + 23 < G.gi - 4) etch(g, run.extra, m, lock + 22, Math.PI, 7, '"Gaegu", cursive');
    // 프레스 링: 라벨 바로 바깥의 살짝 솟은 고리
    line(LR + 4.5, 0.1, 3);
    // 판 위 먼지 몇 점(판과 같이 돈다)
    let x = [...((L && L.name) || 'x')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 2147483647, 11) || 11; const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 16; i++) { const a = rnd() * 6.283, r = G.gi + rnd() * (G.go - G.gi); g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.45})`; g.beginPath(); g.arc(m + Math.cos(a) * r, m + Math.sin(a) * r, 0.8 + rnd() * 1.6, 0, 7); g.fill(); }
    R.t.needsUpdate = true;
    const rk = [G.go, G.gi, G.gaps.map((r) => r.toFixed(1)).join(), run.stamp, run.hand, run.extra || ''].join('|');
    if (R.rk !== rk) { R.rk = rk; paintRough(R, L, K, G, run); }
    if (R.rec) paintLabel(R.rec, L, img);
  }
  function wrap(g, s, w) { const out = []; let cur = ''; for (const word of s.split(/\s+/)) { const t = cur ? cur + ' ' + word : word; if (g.measureText(t).width > w && cur) { out.push(cur); cur = word; } else cur = t; } if (cur) out.push(cur); return out.map((x) => clip(g, x, w)); }
  function clip(g, s, w) { if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
  const imgCache = new Map();
  const imgReady = new Map(); // 다 받은 그림(기다림 없이 바로 쓴다)
  function loadImg(url) {
    if (!url) return Promise.resolve(null);
    if (!imgCache.has(url)) imgCache.set(url, new Promise((res) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { imgReady.set(url, i); res(i); }; i.onerror = () => res(null); i.src = url; }));
    return imgCache.get(url);
  }
  // 하우스 라벨 흐르는 그라데이션(2026-12-02): 라벨 재질 둘(종이·회전 흐림)에 셰이더를 덧대 둔다(처음부터 같은 프로그램 → 양식이 바뀌어도 셰이더를 다시 만들지 않음)
  // uOn 1이면 라벨 그림을 투명 바탕 위 글자로 보고(미리 곱한 알파), 밑에 표지 색 세 개가 천천히 돌며 섞이는 그라데이션을 깐다. 라벨과 같이 돈다
  const GRAD_T = { value: 0 };
  const GRAD_GLSL = `
uniform float uOn; uniform float uTime; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
vec3 tllGrad(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0; float t = uTime * 0.16, r = length(p);
  float an = atan(p.y, p.x) + 0.7 * sin(t * 1.3 + r * 2.6);
  vec2 q = r * vec2(cos(an), sin(an));
  vec2 a = 0.62 * vec2(cos(t * 1.1), sin(t * 1.6)), b = 0.62 * vec2(cos(t * 0.8 + 2.1), sin(t * 1.2 + 4.0)), c = 0.62 * vec2(cos(t * 1.45 + 4.2), sin(t * 0.7 + 1.3));
  float wa = 1.0 / (0.07 + dot(q - a, q - a)), wb = 1.0 / (0.07 + dot(q - b, q - b)), wc = 1.0 / (0.07 + dot(q - c, q - c));
  wa *= wa; wb *= wb; wc *= wc;
  vec3 col = (uC1 * wa + uC2 * wb + uC3 * wc) / (wa + wb + wc);
  return col * (1.0 - 0.18 * smoothstep(0.55, 1.0, r));
}
`;
  function gradMat(m) {
    const u = { uOn: { value: 0 }, uTime: GRAD_T, uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uC3: { value: new THREE.Color() } };
    m.userData.grad = u;
    m.customProgramCacheKey = () => 'tllGrad';
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GRAD_GLSL).replace('#include <map_fragment>',
        '#ifdef USE_MAP\n vec4 sdc = texture2D( map, vMapUv );\n if (uOn > 0.5) diffuseColor.rgb *= tllGrad(vMapUv) * (1.0 - sdc.a) + sdc.rgb; else diffuseColor *= sdc;\n#endif');
    };
    return m;
  }
  // 라벨 인쇄가 끝났을 때: 하우스 라벨이면 그라데이션 켜고 색을, 아니면 끔. 투명 바탕이라 미리 곱한 알파로 올린다(글자 가장자리 검은 테 방지)
  function setGrad(rec, cols) {
    const R = rec.userData.R; R.grad = cols || null;
    for (const t of [R.lab.t, R.lab.blurT]) t.premultiplyAlpha = !!cols;
    for (const m of [rec.userData.mats[2], rec.userData.mats[3]]) { const u = m.userData.grad; if (!u) continue; u.uOn.value = cols ? 1 : 0; if (cols) [u.uC1, u.uC2, u.uC3].forEach((c, i) => c.value.set(cols[i])); }
  }

  // 네온 투명판(2026-12-03 사용자 요청, 시안 https://claude.ai/artifact/YB8LgDRFMSB6VQTonmrbsT D안): Oasis (What's the Story) Morning Glory?를 올리면
  // 판이 비치는 투명 판이 되고, Don't Look Back in Anger 싱글의 회오리 드럼 헤드에서 가져온 유니언 잭 회오리의 경계선만 네온으로 빛난다(재킷 사진은 안 씀, 깃발을 셰이더로 그려 비틂)
  // 겹 한 장(더하기 섞기, 판과 같이 돎) + 판 밑 번짐 고리. 재질은 판마다 처음부터 만들어 두고 보이기만 바꿈. 미리보기 localStorage tll.neon = '1'(모든 판)
  const NEON_T = { value: 0 }, NEON_LIT = { value: 0 };
  const neonForce = (() => { try { return localStorage.getItem('tll.neon') === '1'; } catch { return false; } })();
  const isNeon = (L) => !!L && (neonForce || (/oasis/i.test(String(L.artist || '')) && /morning glory/i.test(String(L.name || ''))));
  const NEON_FRAG = `
uniform float uT; uniform float uLit; uniform float uIn;
varying vec2 vUv;
float flagC(vec2 f) {
  vec2 a = abs(f);
  if (a.y > 15.0) return 0.0;
  if (a.x < 3.0 || a.y < 3.0) return 2.0;
  if (a.x < 5.0 || a.y < 5.0) return 1.0;
  float d1 = (f.x - 2.0 * f.y) * 0.4472136, d2 = (f.x + 2.0 * f.y) * 0.4472136, s = f.x < 0.0 ? -1.0 : 1.0;
  if (s * d1 > 0.0 && s * d1 < 2.0) return 2.0;
  if (s * d2 < 0.0 && s * d2 > -2.0) return 2.0;
  if (abs(d1) < 3.0 || abs(d2) < 3.0) return 1.0;
  return 0.0;
}
float gl2(float d) { return exp(-d * d * 7.0) + 0.28 * exp(-d * d * 0.9); }
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p);
  if (r > 1.0 || r < uIn) discard;
  float tw = 1.2 * pow(1.0 - r, 1.7) + 0.25 * sin(uT * 0.3);
  float th = atan(p.y, p.x) - tw;
  vec2 f = r * vec2(cos(th), sin(th)) * 17.0;
  // 경계선까지의 거리로 빛(심 + 번짐). 빨강 = 빨간 십자·대각 띠 가장자리, 흰빛 = 흰 테와 파랑 사이
  vec2 a = abs(f);
  float d1 = (f.x - 2.0 * f.y) * 0.4472136, d2 = (f.x + 2.0 * f.y) * 0.4472136, s = f.x < 0.0 ? -1.0 : 1.0;
  float dm = smoothstep(4.6, 5.4, min(a.x, a.y));
  float red = gl2(a.x - 3.0) * smoothstep(2.6, 3.4, a.y) + gl2(a.y - 3.0) * smoothstep(2.6, 3.4, a.x)
            + (gl2(d1) + gl2(s * d1 - 2.0) + gl2(d2) + gl2(s * d2 + 2.0)) * dm;
  float wht = gl2(a.x - 5.0) * smoothstep(4.6, 5.4, a.y) + gl2(a.y - 5.0) * smoothstep(4.6, 5.4, a.x)
            + (gl2(abs(d1) - 3.0) + gl2(abs(d2) - 3.0)) * dm;
  float inside = 1.0 - smoothstep(14.6, 15.4, a.y);
  float c0 = flagC(f);
  vec3 col = (vec3(1.0, 0.13, 0.27) * red + vec3(0.9, 0.94, 1.0) * wht) * inside + (c0 < 0.5 ? vec3(0.004, 0.13, 0.41) * 0.2 : vec3(0.0));
  float fade = smoothstep(uIn, uIn + 0.03, r) * (1.0 - smoothstep(0.975, 1.0, r));
  gl_FragColor = vec4(col * uLit * fade, 1.0);
}`;
  const NEON_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const NEON_ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  function neonParts(K) {
    const over = new THREE.Mesh(new THREE.CircleGeometry(REC_R, 128), new THREE.ShaderMaterial({ ...NEON_ADD, uniforms: { uT: NEON_T, uLit: NEON_LIT, uIn: { value: (K.lr + 6) / 512 } }, vertexShader: NEON_VERT, fragmentShader: NEON_FRAG }));
    over.rotation.x = -Math.PI / 2; over.position.y = 0.0043; over.renderOrder = 2; over.visible = false; over.userData.ns = true;
    const glow = new THREE.Mesh(new THREE.RingGeometry(REC_R * 0.9, REC_R * 1.22, 96), new THREE.ShaderMaterial({ ...NEON_ADD, side: THREE.DoubleSide, uniforms: { uT: NEON_T, uLit: NEON_LIT },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT; uniform float uLit; varying vec2 vP;
void main() { float r = length(vP) / ${REC_R.toFixed(3)}; float a = atan(vP.y, vP.x);
  float k = smoothstep(0.9, 1.0, r) * (1.0 - smoothstep(1.0, 1.22, r)); k *= k;
  float m = 0.5 + 0.5 * sin(a * 2.0 + uT * 0.9);
  vec3 c = mix(vec3(0.95, 0.12, 0.3), vec3(0.15, 0.3, 1.0), m);
  gl_FragColor = vec4(c * k * 0.55 * uLit, 1.0); }` }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = -0.0035; glow.renderOrder = 1; glow.visible = false; glow.userData.ns = true;
    return { over, glow };
  }
  // 판 하나를 네온 투명판으로(또는 되돌림). 윗면 그림은 drawRecord가 옅은 남색 연기 유리로 칠한다
  function setNeon(R, on) {
    if (!R.np || R.neon === on) return;
    R.neon = on; R.np.over.visible = R.np.glow.visible = on;
    const top = R.topM, body = R.body;
    top.transparent = on; top.opacity = 1; top.depthWrite = !on; top.needsUpdate = true;
    body.transparent = on; body.opacity = on ? 0.38 : 1; body.depthWrite = !on; body.needsUpdate = true;
    if (on) body.color.set(0x1a2348);
  }
  // 판 = 검은 원기둥(옆·밑) + 윗면 원판(홈, 비등방성 반사) + 종이 라벨(무광 원판, 돌 때는 회전 흐림 겹)
  // 구멍(회전 중심)에서 홈이 0.2~0.5mm 비켜 눌린 판(편심): 홈 묶음만 옮기고 라벨·구멍은 가운데
  function makeRecord(K = LP) {
    const R = recordTexture(K);
    const black = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.45 });
    const g = new THREE.Group(), vin = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(REC_R, REC_R, 0.008, 128), black);
    const top = new THREE.Mesh(new THREE.CircleGeometry(REC_R, 128), new THREE.MeshPhysicalMaterial({ map: R.t, roughnessMap: R.rt, bumpMap: R.bt, bumpScale: 2.5, roughness: 1, metalness: 0.0, clearcoat: 0.12, clearcoatRoughness: 0.3, anisotropy: 0.8, anisotropyMap: anisoTex(), envMapIntensity: 0.55 }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.0042;
    body.castShadow = true; top.receiveShadow = true;
    // 실제 LP처럼 가장자리가 살짝 두껍게 말려 올라간 테
    const rim = new THREE.Mesh(new THREE.TorusGeometry(REC_R - 0.004, 0.0045, 8, 128), black); rim.rotation.x = Math.PI / 2; rim.position.y = 0.003;
    vin.add(body, top, rim);
    const ea = Math.random() * Math.PI * 2, ed = (0.2 + Math.random() * 0.3) * MM / K.s;
    vin.position.set(Math.cos(ea) * ed, 0, Math.sin(ea) * ed);
    const lr = REC_R * K.lr / 512, lgeo = new THREE.CircleGeometry(lr, 96);
    const labM = gradMat(new THREE.MeshStandardMaterial({ map: R.lab.t, roughnessMap: R.lab.mt, metalnessMap: R.lab.mt, bumpMap: R.lab.bt, bumpScale: 1.2, roughness: 1, metalness: 1, envMapIntensity: 0.8 }));
    const blurM = gradMat(new THREE.MeshStandardMaterial({ map: R.lab.blurT, roughnessMap: R.lab.mt, metalnessMap: R.lab.mt, roughness: 1, metalness: 1, envMapIntensity: 0.8, transparent: true, opacity: 0, depthWrite: false }));
    const lab = new THREE.Mesh(lgeo, labM), labB = new THREE.Mesh(lgeo, blurM);
    lab.rotation.x = labB.rotation.x = -Math.PI / 2; lab.position.y = 0.00436; labB.position.y = 0.00446; labB.visible = false;
    lab.receiveShadow = true; labB.userData.ns = true;
    const lg = new THREE.Group(); lg.add(lab, labB);
    g.add(vin, lg);
    g.rotation.x = 0.004; // 판 휨: 살짝 기운 채로 돌아 출렁여 보인다
    g.scale.set(K.s, 1, K.s); // 싱글은 지름만 줄인다(두께 그대로)
    const np = neonParts(K); vin.add(np.over); g.add(np.glow);
    R.body = black; R.rec = g; R.topM = top.material; R.np = np; R.neon = false;
    g.userData.R = R; g.userData.K = K; g.userData.mats = [black, top.material, labM, blurM, np.over.material, np.glow.material];
    g.userData.lab = lg; g.userData.blur = labB; g.userData.ecc = { a: ea, d: ed * K.s };
    return g;
  }
  // 버린 판의 그림판·GPU 텍스처를 놓는다(폰 메모리)
  function disposeRecord(rec) {
    if (!rec || !rec.userData || !rec.userData.R || rec.userData.gone) return;
    rec.userData.gone = true;
    const R = rec.userData.R;
    rec.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    (rec.userData.mats || []).forEach((mt) => mt.dispose());
    for (const t of [R.t, R.rt, R.bt, R.lab.t, R.lab.mt, R.lab.bt, R.lab.blurT]) t.dispose();
    for (const c of [R.c, R.rc, R.bc, R.lab.c, R.lab.m, R.lab.b, R.lab.blur]) { c.width = c.height = 1; }
  }

  // 슬리브(앨범 표지)와 클립보드(플레이리스트)
  // 낡음 w(0~1, 많이 들을수록): 링 자국 진하게 · 모서리 하얗게 닳음 · 긁힘
  function wearOn(g, W, H, w, seed) {
    if (!w) return;
    let x = seed || 7; const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    g.save();
    g.strokeStyle = `rgba(255,252,245,${0.1 + w * 0.45})`; g.lineWidth = 3 + w * 9; g.beginPath(); g.arc(W / 2, H / 2, W * 0.43, 0, 7); g.stroke();
    const eg = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(255,250,240,${w * 0.7})`); gr.addColorStop(1, 'rgba(255,250,240,0)'); return gr; };
    const e = 10 + w * 26;
    g.fillStyle = eg(0, 0, e, 0); g.fillRect(0, 0, e, H); g.fillStyle = eg(W, 0, W - e, 0); g.fillRect(W - e, 0, e, H);
    g.fillStyle = eg(0, 0, 0, e); g.fillRect(0, 0, W, e); g.fillStyle = eg(0, H, 0, H - e); g.fillRect(0, H - e, W, e);
    g.strokeStyle = `rgba(255,255,255,${w * 0.35})`; g.lineWidth = 1.5;
    for (let i = 0; i < w * 40; i++) { const a = rnd() * W, b = rnd() * H, l = 10 + rnd() * 50, t = rnd() * 6.28; g.beginPath(); g.moveTo(a, b); g.lineTo(a + Math.cos(t) * l, b + Math.sin(t) * l); g.stroke(); }
    g.restore();
  }
  const lblSrc = (L) => L && L.img;
  const wearOf = (a) => Math.min(1, ((a && a.p) || 0) / 20);
  const seedOf = (a) => [...String((a && a.id) || 'x')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 2147483647, 7) || 7;
  function coverMat(img, a) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#2b2b30'; g.fillRect(0, 0, 512, 512); if (img) g.drawImage(img, 0, 0, 512, 512);
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 3; g.beginPath(); g.arc(256, 256, 220, 0, 7); g.stroke();
    wearOn(g, 512, 512, wearOf(a), seedOf(a));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
  }
  function clipMat(a, img) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
    const bgd = g.createLinearGradient(0, 0, 512, 512); bgd.addColorStop(0, '#a3723f'); bgd.addColorStop(1, '#77502a');
    g.fillStyle = bgd; g.beginPath(); g.roundRect(0, 0, 512, 512, 26); g.fill();
    g.fillStyle = '#fbfaf5'; g.fillRect(40, 36, 432, 450);
    g.strokeStyle = '#d7e1ee'; g.lineWidth = 2; for (let y = 120; y < 480; y += 34) { g.beginPath(); g.moveTo(40, y); g.lineTo(472, y); g.stroke(); }
    g.strokeStyle = 'rgba(230,0,18,.35)'; g.beginPath(); g.moveTo(66, 36); g.lineTo(66, 486); g.stroke();
    if (img) { g.save(); g.translate(400, 120); g.rotate(0.05); g.drawImage(img, -50, -50, 100, 100); g.restore(); }
    g.fillStyle = '#1f2430'; g.font = '700 38px "Roboto Flex", "Pretendard Variable", sans-serif'; g.textBaseline = 'top';
    wrap(g, a.name || 'Playlist', 290).slice(0, 2).forEach((s, i) => g.fillText(s, 80, 80 + i * 42));
    g.fillStyle = '#6b7280'; g.font = '500 22px "JetBrains Mono", monospace'; g.fillText(clip(g, [a.artist, a.n ? a.n + ' tracks' : ''].filter(Boolean).join(' · '), 290), 80, 172);
    g.fillStyle = '#b9c0cb'; [0.78, 0.62, 0.84, 0.55, 0.7, 0.48, 0.66].forEach((w, i) => g.fillRect(80, 232 + i * 34, 360 * w, 9));
    const cg = g.createLinearGradient(0, 0, 0, 64); cg.addColorStop(0, '#fafafa'); cg.addColorStop(0.5, '#a1a1aa'); cg.addColorStop(1, '#e4e4e7');
    g.fillStyle = cg; g.beginPath(); g.roundRect(170, 0, 172, 62, 14); g.fill();
    // 많이 튼 플레이리스트: 커피 자국
    const w = wearOf(a);
    if (w > 0.25) { g.strokeStyle = `rgba(120,72,30,${0.15 + w * 0.3})`; g.lineWidth = 8; g.beginPath(); g.arc(360, 380, 62, 0.3, 5.9); g.stroke(); g.fillStyle = `rgba(120,72,30,${w * 0.08})`; g.beginPath(); g.arc(360, 380, 58, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
  }
  const side = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.8 });

  // 플래터: 알루미늄 원판(옆면에 스트로브 점 4줄) + 고무 매트 + 가운데 축 + 밑 그림자
  // 스트로브 점: 오디오테크니카·테크닉스 플래터 테두리의 땡땡이 4줄(50/60Hz × 33/45). 비스듬한 테두리라 위에서도 보인다
  function strobeTexture() {
    const c = document.createElement('canvas'); c.width = 4096; c.height = 256; const g = c.getContext('2d');
    const al = g.createLinearGradient(0, 0, 0, 256); al.addColorStop(0, '#9da1a8'); al.addColorStop(0.5, '#7d8188'); al.addColorStop(1, '#6a6e75');
    g.fillStyle = al; g.fillRect(0, 0, 4096, 256);
    [[118, 38], [121, 96], [90, 154], [88, 212]].forEach(([n, y]) => {
      const w = 4096 / n, dw = w * 0.5, dh = 34;
      for (let i = 0; i < n; i++) {
        const x = i * w + (w - dw) / 2;
        g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + 2, y - dh / 2 + 3, dw, dh);
        const dg = g.createLinearGradient(0, y - dh / 2, 0, y + dh / 2); dg.addColorStop(0, '#ffffff'); dg.addColorStop(0.55, '#e4e6ea'); dg.addColorStop(1, '#b8bcc2');
        g.fillStyle = dg; g.fillRect(x, y - dh / 2, dw, dh);
      }
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function buildPlatter(node) {
    const H = PL_TOP - PLATE - 0.006;
    // 플래터 윗면: 선반으로 깎은 동심원 결
    const lc = document.createElement('canvas'); lc.width = lc.height = 1024; const lg = lc.getContext('2d');
    lg.fillStyle = '#cfd3d8'; lg.fillRect(0, 0, 1024, 1024);
    for (let r = 2; r < 512; r += 1.6) { const v = 190 + Math.random() * 60 | 0; lg.strokeStyle = `rgba(${v},${v + 2},${v + 6},.5)`; lg.lineWidth = 0.9; lg.beginPath(); lg.arc(512, 512, r, 0, 7); lg.stroke(); }
    const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace;
    const alu = new THREE.MeshStandardMaterial({ color: 0xe1e4e8, map: lt, metalness: 0.9, roughness: 0.22 });
    strobeTex = strobeTexture(); strobeTex.wrapS = THREE.RepeatWrapping;
    const sideM = new THREE.MeshStandardMaterial({ map: strobeTex, metalness: 0.75, roughness: 0.35 });
    // 옆면을 바깥으로 벌려(위 0.645 → 아래 0.69) 땡땡이 테두리가 위에서 보이게
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(PL_R, PL_R + 0.045, H, 160, 1), [sideM, alu, alu]);
    pl.position.y = PL_TOP - H / 2; node.add(pl);
    // 스트로브 등(앞 왼쪽 본체 위, 빨간 불이 땡땡이를 비춘다)
    const lampAt = new THREE.Vector3(-0.726, 0, 0.688).multiplyScalar(0.79).add(PLATTER);
    // 스트로브 등: 크롬 받침 · 홈 파인 몸통 · 위에 빨간 렌즈(플래터 쪽을 본다)
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.043, 0.008, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 }));
    lampBase.position.set(lampAt.x, PLATE + 0.004, lampAt.z); deck.add(lampBase);
    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.05, 32), new THREE.MeshStandardMaterial({ color: 0xdcdfe3, metalness: 0.8, roughness: 0.3 }));
    lampBody.position.set(lampAt.x, PLATE + 0.033, lampAt.z); deck.add(lampBody);
    for (const yy of [0.02, 0.03, 0.04]) { const gr2 = new THREE.Mesh(new THREE.TorusGeometry(0.0295, 0.0018, 6, 32), new THREE.MeshStandardMaterial({ color: 0x3a3c42, metalness: 0.5, roughness: 0.5 })); gr2.rotation.x = Math.PI / 2; gr2.position.set(lampAt.x, PLATE + yy, lampAt.z); deck.add(gr2); }
    const cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.008, 32), new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.5 })); cap2.position.set(lampAt.x, PLATE + 0.062, lampAt.z); deck.add(cap2);
    const lens = D._lens = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3aa8e0, emissive: 0x1f8fd0, emissiveIntensity: 1.6 }));
    lens.position.set(lampAt.x + 0.02, PLATE + 0.046, lampAt.z - 0.019); deck.add(lens);
    const glow = new THREE.PointLight(0x2f9fd8, 0.35, 0.5, 2); glow.position.set(lampAt.x + 0.03, PLATE + 0.05, lampAt.z - 0.03); deck.add(glow); D._glow = glow;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(PL_R - 0.003, 0.004, 8, 128), alu); lip.rotation.x = Math.PI / 2; lip.position.y = PL_TOP - 0.001; node.add(lip);
    // 고무 매트: 동심원 무늬
    const mc = document.createElement('canvas'); mc.width = mc.height = 512; const mg = mc.getContext('2d');
    mg.fillStyle = '#1c1d21'; mg.fillRect(0, 0, 512, 512);
    for (let r = 30; r < 256; r += 9) { mg.strokeStyle = r % 27 < 9 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.35)'; mg.lineWidth = 3; mg.beginPath(); mg.arc(256, 256, r, 0, 7); mg.stroke(); }
    const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace;
    const matTop = new THREE.MeshStandardMaterial({ map: mt, roughness: 0.95 }), matSide = new THREE.MeshStandardMaterial({ color: 0x1c1d21, roughness: 0.95 });
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(MAT_R, MAT_R, 0.004, 128), [matSide, matTop, matSide]);
    mat.position.y = PL_TOP + 0.002; node.add(mat);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.04, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 }));
    spindle.position.y = REC_Y + 0.02; node.add(spindle);
    // 본체 위 접지 그림자(돌지 않게 deck에 붙인다)
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const rg = g.createRadialGradient(128, 128, 100, 128, 128, 128); rg.addColorStop(0, 'rgba(0,0,0,.42)'); rg.addColorStop(0.85, 'rgba(0,0,0,.12)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    const shd = new THREE.Mesh(new THREE.PlaneGeometry(PL_R * 2.3, PL_R * 2.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    shd.rotation.x = -Math.PI / 2; shd.position.set(PLATTER.x, PLATE + 0.0055, PLATTER.z); deck.add(shd);
  }

  // 톤암: AI 톤암은 납작한 부조라 비스듬히 보면 휘어 보여서 숨기고 코드로 새로 만든다(S자 관 · 기둥 · 무게추 · 헤드셸 · 카트리지 · 받침대)
  function buildArm(lift, yawNode) {
    // armLift 노드 자체가 AI 톤암 메시라 visible을 끄면 자식(새 톤암)까지 숨는다 → 재질만 안 보이게
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe8eaed, metalness: 0.95, roughness: 0.18 });
    const satin = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 0.8, roughness: 0.38 });
    const black = new THREE.MeshStandardMaterial({ color: 0x1d1f24, metalness: 0.2, roughness: 0.55 });
    const add = (m, x, y, z, parent = lift) => { m.position.set(x, y, z); parent.add(m); return m; };
    // ---- 톤암 받침(본체 고정): 2단으로 깎은 받침 · 나사 6개 · 높이 조절 링(톱니 + 눈금) · 고정 레버 · 들림 받침대 ----
    const polish = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.09 });
    const B = (geo, m, x, y, z, parent = deck) => add(new THREE.Mesh(geo, m), PIV.x + x, y, PIV.z + z, parent);
    B(new THREE.CylinderGeometry(0.128, 0.134, 0.012, 72), satin, 0, PLATE + 0.006, 0);
    const e1 = B(new THREE.TorusGeometry(0.129, 0.0022, 8, 96), polish, 0, PLATE + 0.012, 0); e1.rotation.x = Math.PI / 2;
    B(new THREE.CylinderGeometry(0.088, 0.094, 0.012, 64), satin, 0, PLATE + 0.018, 0);
    const e2 = B(new THREE.TorusGeometry(0.089, 0.002, 8, 72), polish, 0, PLATE + 0.024, 0); e2.rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.3;
      B(new THREE.CylinderGeometry(0.0065, 0.0065, 0.003, 16), polish, Math.cos(a) * 0.111, PLATE + 0.0135, Math.sin(a) * 0.111);
      const sl = B(new THREE.BoxGeometry(0.009, 0.0012, 0.0013), black, Math.cos(a) * 0.111, PLATE + 0.0152, Math.sin(a) * 0.111); sl.rotation.y = a;
    }
    // 높이 조절 링: 톱니 + 숫자 눈금
    const kc = document.createElement('canvas'); kc.width = 1024; kc.height = 128; const kg = kc.getContext('2d');
    kg.fillStyle = '#b9bdc3'; kg.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 128; i++) { kg.fillStyle = i % 2 ? '#e9ebee' : '#8d9198'; kg.fillRect(i * 8, 0, 4, 60); }
    kg.fillStyle = '#1d1f24'; kg.font = '700 28px "JetBrains Mono", monospace'; kg.textAlign = 'center';
    for (let i = 0; i < 24; i++) { const xx = i * 42.7 + 20; kg.fillRect(xx, 68, 2, i % 2 ? 10 : 18); if (i % 4 === 0) kg.fillText(String(i / 4), xx + 1, 116); }
    const kt = new THREE.CanvasTexture(kc); kt.colorSpace = THREE.SRGBColorSpace; kt.anisotropy = 4;
    B(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 72), [new THREE.MeshStandardMaterial({ map: kt, metalness: 0.8, roughness: 0.3 }), satin, satin], 0, PLATE + 0.039, 0);
    const e3 = B(new THREE.TorusGeometry(0.062, 0.0018, 8, 72), polish, 0, PLATE + 0.054, 0); e3.rotation.x = Math.PI / 2;
    // 고정 레버(링 옆으로 튀어나온 막대 + 공)
    const lockA = 2.4, lk = B(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 10), polish, Math.cos(lockA) * 0.085, PLATE + 0.045, Math.sin(lockA) * 0.085);
    lk.rotation.z = Math.PI / 2; lk.rotation.y = -lockA;
    B(new THREE.SphereGeometry(0.009, 14, 10), black, Math.cos(lockA) * 0.11, PLATE + 0.045, Math.sin(lockA) * 0.11);
    // 들림 받침대(큐 레버가 올리는 가로대, 관 아래)
    B(new THREE.CylinderGeometry(0.009, 0.011, ARM_H - 0.045 - PLATE, 14), chrome, 0.06, PLATE + (ARM_H - 0.045 - PLATE) / 2, 0.15);
    const bar = B(new THREE.BoxGeometry(0.075, 0.008, 0.012), black, 0.035, ARM_H - 0.043, 0.15); void bar;
    // ---- 돌아가는 부분: 기둥 · 짐벌 요크(양쪽 받침 + 베어링 캡) ----
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.016, 40), satin), 0, PLATE + 0.062, 0, yawNode);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, ARM_H - PLATE - 0.09, 28), chrome), 0, PLATE + 0.07 + (ARM_H - PLATE - 0.09) / 2, 0, yawNode);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.014, 0.05), satin), 0, ARM_H - 0.032, 0, yawNode);
    for (const sx of [-1, 1]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.06, 0.05), satin), sx * 0.058, ARM_H - 0.006, 0, yawNode);
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 24), polish), sx * 0.071, ARM_H, 0, yawNode); cap.rotation.z = Math.PI / 2;
      const dot = add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.013, 12), black), sx * 0.072, ARM_H, 0, yawNode); dot.rotation.z = Math.PI / 2;
    }
    // 무게추 눈금(숫자 링)
    const cwc = document.createElement('canvas'); cwc.width = 512; cwc.height = 64; const cg2 = cwc.getContext('2d');
    cg2.fillStyle = '#cfd2d6'; cg2.fillRect(0, 0, 512, 64); cg2.fillStyle = '#1d1f24'; cg2.font = '700 26px "JetBrains Mono", monospace'; cg2.textAlign = 'center';
    for (let i = 0; i < 20; i++) { const xx = i * 25.6 + 12; cg2.fillRect(xx, 0, 2, i % 5 ? 14 : 24); if (i % 5 === 0) cg2.fillText(String((i / 5) % 4), xx + 1, 54); }
    const cwt = new THREE.CanvasTexture(cwc); cwt.colorSpace = THREE.SRGBColorSpace;
    // 짐벌 안쪽(톤암과 같이 들린다): 가로축 + 블록
    const ax = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.13, 12), chrome), 0, ARM_H, 0); ax.rotation.z = Math.PI / 2;
    add(new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.05, 0.06, 2, 0.01), satin), 0, ARM_H, 0);
    // 뒤쪽 축대와 무게추
    const stub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 16), chrome), 0, ARM_H, -0.1); stub.rotation.x = Math.PI / 2;
    const cw = add(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.095, 40), satin), 0, ARM_H, -0.165); cw.rotation.x = Math.PI / 2;
    for (const z of [-0.205, -0.125]) { const st = add(new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0025, 8, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 })), 0, ARM_H, z); void st; }
    const cwEnd = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.012, 32), black), 0, ARM_H, -0.218); cwEnd.rotation.x = Math.PI / 2;
    const cwr = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.016, 48), [new THREE.MeshStandardMaterial({ map: cwt, metalness: 0.5, roughness: 0.4 }), black, black]), 0, ARM_H, -0.128); cwr.rotation.x = Math.PI / 2;
    // S자 관: 축 → 앞으로 곧게 → 끝에서 안쪽으로 휜다
    const hx = HEAD.x, hz = HEAD.z;
    // S자: 축에서 곧게 나와 → 가운데에서 바깥(+x)으로 살짝 부풀고 → 앞쪽에서 판 안쪽으로 크게 휘었다가 → 끝에서 다시 펴져 헤드셸에 붙는다
    const end = new THREE.Vector3(hx + 0.04, ARM_H - 0.016, hz - 0.125);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, ARM_H, 0.03), new THREE.Vector3(0.004, ARM_H, 0.22), new THREE.Vector3(0.026, ARM_H - 0.002, 0.42),
      new THREE.Vector3(0.022, ARM_H - 0.005, 0.56), new THREE.Vector3(-0.03, ARM_H - 0.009, 0.68), new THREE.Vector3(-0.09, ARM_H - 0.013, 0.74),
      new THREE.Vector3(end.x + 0.012, end.y, end.z - 0.03), end,
    ], false, 'centripetal');
    lift.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.021, 18, false), chrome));
    // 헤드셸(관 끝에서 비스듬히) + 카트리지 + 손잡이
    const hs = new THREE.Group(); hs.position.copy(end); hs.rotation.y = -0.4; lift.add(hs);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.015, 0.155), black), 0, 0, 0.075, hs);
    const cart = add(new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.036, 0.07), D._cartM = new THREE.MeshStandardMaterial({ color: 0x026395, roughness: 0.45 })), 0, -0.025, 0.092, hs);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.014, 0.028), black), 0, -0.047, 0.108, hs);
    const fl = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.016), chrome), 0.05, 0.006, 0.11, hs); fl.rotation.z = 0.35;
    // 바늘 끝(헤드셸 기준 -0.054)이 판 윗면(REC_Y + 0.004 = 0.078)에 닿도록 ARM_H = 0.078 + 0.016 + 0.054 + 여유
    void cart;
    // 받침대(쉴 때 관이 얹히는 기둥) — 본체에 고정
    const restW = new THREE.Vector3(0.012, 0, 0.45).add(yawNode.position);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, ARM_H - 0.03 - PLATE, 16), satin), restW.x, PLATE + (ARM_H - 0.03 - PLATE) / 2, restW.z, deck);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.012, 0.03), black), restW.x, ARM_H - 0.026, restW.z, deck);
    // 톤암 클립: 쉴 때 관을 잡고, 재생하면 열린다
    for (const sgn of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.03, 0.022), satin);
      c.geometry.translate(0, 0.015, 0); c.position.set(restW.x + sgn * 0.024, ARM_H - 0.02, restW.z); deck.add(c); clips.push({ m: c, sgn });
    }
  }

  let parts = null, record = null, label = null, labelKey = '';
  let playing = false, progress = 0, spin = 0, vel = 0, yaw = 0, lift = 0;
  // 면(2026-12-01): sideP = 지금 면 안 진행, runout = 면이 끝나 바늘이 잠금 홈을 돎, flip = 판 뒤집는 중
  let sideP = 0, runout = false, flip = null, lockRev = null, lastOnRec = false;
  // LP 관찰 모드(2026-12-01 사용자 '톤암 올리는 레버를 누르면 LP를 자세히 관찰'): 큐 레버 = 들어가기/나가기, 끌기 = 돌려 보기, 휠·두 손가락 = 가까이/멀리, Esc = 나가기
  const insp = { t: 0, k: 0, yaw: 0.35, pitch: 0.95, dist: 0.95, drag: null, pts: new Map(), pinch: 0 };
  function setInspect(on) { insp.t = on ? 1 : 0; insp.drag = null; insp.pts.clear(); poke = performance.now(); if (on) { coverT = 0; idle = 0; } D.onInspect && D.onInspect(!!on); }
  D.inspect = (on) => setInspect(on == null ? !insp.t : on);
  D.inspecting = () => !!insp.t;
  let drop = null; // { t0, slam, sleeve, disc, done }
  let grab = null;  // { phi, spin0, t, last, v } 판을 손으로 잡은 상태
  let shakeT = -1;
  let strobeTex = null, strobeAng = 0;
  const clips = [], clickables = [bar.hit, bar.trayHit];
  // 카드덱(2026-11-26): 재떨이 왼쪽 앞. 누르면 카메라가 턴테이블 앞으로 와서 섞고 세 장(public/dig/table.js)
  const dig = createDigTable({ deck, scene, cam, renderer, lights: { spot: digSpot, front: digFront }, onState: (on) => { D._dig = on; poke = performance.now(); D.onDig && D.onDig(on); } });
  clickables.push(...dig.hits);
  let speed45 = false, volume = 50, cueUp = 1, coverK = 0, coverT = 0, idle = 0, dragCtl = null;
  // 덮개 움직임: coverK 0 열림 ~ 1 닫힘, cvA = 지금 움직임(from → to, 지난 시간). coverMan = 손으로 닫음(재생해도 닫힌 채)
  let coverMan = false, cvA = { from: 0, to: 0, t: 9 };
  // 마지막으로 뭔가 바뀐 시각(만짐·라벨·색·볼륨…). 2초 넘게 조용하면 프레임을 낮춘다(배터리)
  let poke = 0, touchAt = 0; // poke: 깨우기(시간창 글자 등), touchAt: 손으로 만진 시각
  // 판을 간 뒤 음악 전 손놀림: cue = 'spin'(플래터만 돎) · 'lead'(톤암을 들어 판 가장자리 위로) · 'down'(큐 레버를 내려 바늘이 천천히 내려감). null이면 재생 상태를 따름
  let cue = null, brushT0 = -1, dustBrush = null;

  // ---------- 조작부 ----------
  const satinM = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 0.8, roughness: 0.38 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x1d1f24, metalness: 0.25, roughness: 0.5 });
  function labelTex(lines, w = 256, h = 96, size = 30) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#26282d'; g.fillRect(0, 0, w, h); g.fillStyle = '#e4e6ea'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${size}px "Roboto Flex", "JetBrains Mono", sans-serif`; lines.forEach((t, i) => g.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.1));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function engrave(text, x, z, w, size = 34) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d');
    g.font = `600 ${size}px "Roboto Flex", "JetBrains Mono", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(text, 256, 34); g.fillStyle = 'rgba(40,42,48,.75)'; g.fillText(text, 256, 31);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.5, roughness: 0.4, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, PLATE + 0.0048, z); deck.add(m); return m;
  }
  const ctl = {};
  function buildControls() {
    // START/STOP: 크고 납작한 사각 버튼
    const sb = new THREE.Group(); sb.position.set(-0.615, PLATE, 0.645); deck.add(sb);
    const bez = new THREE.Mesh(new RoundedBoxGeometry(0.142, 0.006, 0.07, 2, 0.008), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); bez.position.y = 0.004; sb.add(bez);
    const well = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.008, 0.06), darkM); well.position.y = 0.004; sb.add(well);
    // 전원 LED(재생 중 초록)
    const pled = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshStandardMaterial({ color: 0x1b3a22, emissive: 0x33ff77, emissiveIntensity: 0 })); pled.position.set(-0.058, 0.006, -0.05); sb.add(pled); ctl.pled = pled;
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.05), [satinM, satinM, new THREE.MeshStandardMaterial({ map: labelTex(['START·STOP'], 256, 108, 34), metalness: 0.4, roughness: 0.45 }), satinM, satinM, satinM]);
    btn.position.y = 0.012; btn.userData.act = 'start'; sb.add(btn); clickables.push(btn); ctl.start = btn;
    // 33 / 45: 둥근 버튼 + 불 들어오는 테
    ctl.speed = {};
    for (const [k, x] of [['s33', -0.5], ['s45', -0.44]]) {
      const g = new THREE.Group(); g.position.set(x, PLATE, 0.645); deck.add(g);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0245, 0.003, 8, 32), new THREE.MeshStandardMaterial({ color: 0x3a3c42, emissive: 0xff5a2a, emissiveIntensity: 0 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.004; g.add(ring);
      const bz = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0028, 10, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); bz.rotation.x = Math.PI / 2; bz.position.y = 0.006; g.add(bz);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 32), [satinM, new THREE.MeshStandardMaterial({ map: labelTex([k === 's33' ? '33' : '45'], 128, 128, 56), metalness: 0.4, roughness: 0.45 }), satinM]);
      b.position.y = 0.008; b.userData.act = k; g.add(b); clickables.push(b); ctl.speed[k] = { b, ring };
    }
    engrave('SPEED', -0.47, 0.6, 0.08, 34);
    // 전원 노브(왼쪽 앞 구석): 돌리는 손잡이 + 크롬 테 + ON/OFF 표시. 누르면 딸깍 돌아간다(장식)
    {
      const pk = new THREE.Group(); pk.position.set(-0.77, PLATE, 0.645); deck.add(pk);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0028, 10, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.004; pk.add(ring);
      const kc = document.createElement('canvas'); kc.width = kc.height = 256; const kg = kc.getContext('2d');
      const kgr = kg.createRadialGradient(128, 128, 10, 128, 128, 128); kgr.addColorStop(0, '#e8eaee'); kgr.addColorStop(1, '#a9adb3'); kg.fillStyle = kgr; kg.beginPath(); kg.arc(128, 128, 128, 0, 7); kg.fill();
      for (let r = 20; r < 128; r += 4) { kg.strokeStyle = 'rgba(255,255,255,.18)'; kg.lineWidth = 1; kg.beginPath(); kg.arc(128, 128, r, 0, 7); kg.stroke(); }
      kg.fillStyle = '#026395'; kg.fillRect(124, 14, 8, 50);
      const kt = new THREE.CanvasTexture(kc); kt.colorSpace = THREE.SRGBColorSpace;
      const knurl = document.createElement('canvas'); knurl.width = 512; knurl.height = 32; const ng = knurl.getContext('2d'); for (let i = 0; i < 128; i++) { ng.fillStyle = i % 2 ? '#eef0f3' : '#7d8188'; ng.fillRect(i * 4, 0, 2, 32); }
      const nt = new THREE.CanvasTexture(knurl); nt.colorSpace = THREE.SRGBColorSpace;
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 48), [new THREE.MeshStandardMaterial({ map: nt, metalness: 0.9, roughness: 0.3 }), new THREE.MeshStandardMaterial({ map: kt, metalness: 0.85, roughness: 0.25 }), satinM]);
      knob.position.y = 0.011; knob.rotation.y = -0.6; knob.userData.act = 'power'; pk.add(knob); clickables.push(knob); ctl.power = knob;
      // ON · OFF 표시(본체에 새김)
      const on = engrave('ON', -0.735, 0.6, 0.03, 40), off = engrave('OFF', -0.805, 0.6, 0.036, 40); void on; void off;
    }
    // QUARTZ 표시등(속도가 맞으면 초록)
    {
      const q = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 16), new THREE.MeshStandardMaterial({ color: 0x1b3a22, emissive: 0x44ff88, emissiveIntensity: 0 }));
      q.position.set(-0.66, PLATE + 0.006, 0.545); deck.add(q); ctl.quartz = q;
      const qb = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 8, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); qb.rotation.x = Math.PI / 2; qb.position.set(-0.66, PLATE + 0.006, 0.545); deck.add(qb);
    }
    // 볼륨 슬라이더(피치 슬라이더 자리): 오른쪽 앞, 위(뒤)로 밀수록 크게
    const sl = new THREE.Group(); sl.position.set(0.8, PLATE, 0.3); deck.add(sl);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.52), darkM); slot.position.y = 0.002; sl.add(slot);
    for (let i = 0; i <= 10; i++) { const tk = new THREE.Mesh(new THREE.BoxGeometry(i % 5 ? 0.02 : 0.035, 0.002, 0.003), darkM); tk.position.set(-0.04, 0.0015, -0.25 + i * 0.05); sl.add(tk); }
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.04), [satinM, satinM, new THREE.MeshStandardMaterial({ color: 0xe6e8ea, metalness: 0.9, roughness: 0.25 }), satinM, satinM, satinM]);
    knob.position.y = 0.018; knob.userData.act = 'slider'; sl.add(knob); clickables.push(knob); ctl.knob = knob; ctl.slider = sl;
    const kl = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.002, 0.006), (D._klM = new THREE.MeshStandardMaterial({ color: 0x026395 }))); kl.position.y = 0.034; knob.add(kl); kl.position.set(0, 0.016, 0);
    engrave('VOLUME', 0.8, 0.578, 0.1, 34);
    // 오른쪽 아래: 앰버 시간 표시창 · 템포 범위 버튼(8/16, 장식) · RESET(볼륨 50)
    {
      const dc = document.createElement('canvas'); dc.width = 512; dc.height = 192; const dg = dc.getContext('2d');
      const dt = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.SRGBColorSpace;
      const win = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.006, 0.05, 2, 0.006), [darkM, darkM, new THREE.MeshStandardMaterial({ map: dt, emissiveMap: dt, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.15, metalness: 0.1 }), darkM, darkM, darkM]);
      win.position.set(0.545, PLATE + 0.004, 0.645); deck.add(win);
      const bz = new THREE.Mesh(new RoundedBoxGeometry(0.142, 0.005, 0.062, 2, 0.008), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); bz.position.set(0.545, PLATE + 0.002, 0.645); deck.add(bz);
      ctl.lcd = { c: dc, g: dg, t: dt, last: '' };
      engrave('TIME', 0.545, 0.6, 0.06, 34);
      ctl.range = 8;
      for (const [k, x] of [['r8', 0.655], ['r16', 0.715]]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 32), [satinM, new THREE.MeshStandardMaterial({ map: labelTex([k === 'r8' ? '8' : '16'], 128, 128, 56), metalness: 0.4, roughness: 0.45 }), satinM]);
        const bzr = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0028, 10, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); bzr.rotation.x = Math.PI / 2; bzr.position.set(x, PLATE + 0.006, 0.645); deck.add(bzr);
        b.position.set(x, PLATE + 0.009, 0.645); b.userData.act = k; deck.add(b); clickables.push(b);
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.005, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3a2a10, emissive: 0xffa030, emissiveIntensity: 0 })); led.position.set(x, PLATE + 0.006, 0.605); deck.add(led);
        ctl[k] = { b, led };
      }
      engrave('RANGE ±%', 0.685, 0.686, 0.08, 34);
      const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 32), [satinM, new THREE.MeshStandardMaterial({ map: labelTex(['R'], 128, 128, 56), metalness: 0.4, roughness: 0.45 }), satinM]);
      rb.position.set(0.795, PLATE + 0.009, 0.645); rb.userData.act = 'reset'; deck.add(rb); clickables.push(rb); ctl.reset = rb;
      const rbz = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0028, 10, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 })); rbz.rotation.x = Math.PI / 2; rbz.position.set(0.795, PLATE + 0.006, 0.645); deck.add(rbz);
      engrave('RESET', 0.795, 0.686, 0.05, 34);
    }
    // 큐 레버: 톤암 받침 앞, 올리면 바늘이 들린다
    const cue = new THREE.Group(); cue.position.set(PIV.x + 0.105, PLATE, PIV.z + 0.16); deck.add(cue);
    const cb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.06), satinM); cb.position.y = 0.015; cue.add(cb);
    const lever = new THREE.Group(); lever.position.set(0, 0.03, 0.02); cue.add(lever);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0xe6e8ea, metalness: 0.95, roughness: 0.2 }));
    stick.geometry.translate(0, 0.035, 0); lever.add(stick);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), darkM); tip.position.y = 0.07; lever.add(tip);
    for (const o of [cb, stick, tip]) { o.userData.act = 'cue'; clickables.push(o); }
    ctl.lever = lever;
    // 안티스케이팅 다이얼(손으로 돌아간다)
    const dial = new THREE.Group(); dial.position.set(PIV.x - 0.13, PLATE, PIV.z - 0.11); deck.add(dial);
    const dc = document.createElement('canvas'); dc.width = dc.height = 128; const dg = dc.getContext('2d');
    dg.fillStyle = '#cfd2d6'; dg.beginPath(); dg.arc(64, 64, 64, 0, 7); dg.fill(); dg.fillStyle = '#1d1f24'; dg.font = '700 18px "JetBrains Mono", monospace'; dg.textAlign = 'center'; dg.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) { const a = -Math.PI / 2 + i * Math.PI / 2; dg.fillText(String(i), 64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); }
    dg.fillStyle = '#026395'; dg.fillRect(62, 6, 4, 22);
    const dt2 = new THREE.CanvasTexture(dc); dt2.colorSpace = THREE.SRGBColorSpace;
    const dk = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.024, 40), [satinM, new THREE.MeshStandardMaterial({ map: dt2, metalness: 0.5, roughness: 0.4 }), satinM]);
    dk.position.y = 0.012; dk.userData.act = 'dial'; dial.add(dk); clickables.push(dk); ctl.dial = dk;
    engrave('ANTI-SKATE', PIV.x - 0.13, PIV.z - 0.04, 0.13, 30);
    // 명판: 뒤 왼쪽 구석, 나사 4개
    {
      const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
      const bgd = g.createLinearGradient(0, 0, 512, 160); bgd.addColorStop(0, '#2a2c31'); bgd.addColorStop(1, '#1a1b1f'); g.fillStyle = bgd; g.fillRect(0, 0, 512, 160);
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 3; g.strokeRect(10, 10, 492, 140);
      g.fillStyle = '#e8eaee'; g.textBaseline = 'middle'; g.font = '700 46px "Roboto Flex", sans-serif'; if ('letterSpacing' in g) g.letterSpacing = '10px'; g.fillText('T/L/L', 44, 66);
      g.font = '600 20px "JetBrains Mono", monospace'; if ('letterSpacing' in g) g.letterSpacing = '3px'; g.fillStyle = '#9ca3af'; g.fillText('SD-01 · DIRECT DRIVE · No. 0011', 46, 116);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const plate = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.005, 0.082, 2, 0.006), [satinM, satinM, new THREE.MeshStandardMaterial({ map: t, metalness: 0.6, roughness: 0.35 }), satinM, satinM, satinM]);
      plate.position.set(-0.7, PLATE + 0.0065, -0.6); deck.add(plate);
      for (const [sx, sz] of [[-0.118, -0.03], [0.118, -0.03], [-0.118, 0.03], [0.118, 0.03]]) {
        const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 16), new THREE.MeshStandardMaterial({ color: 0xd9dce1, metalness: 1, roughness: 0.2 })); sc.position.set(-0.7 + sx, PLATE + 0.0095, -0.6 + sz); deck.add(sc);
        const sl = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.0012, 0.0012), darkM); sl.position.set(-0.7 + sx, PLATE + 0.011, -0.6 + sz); sl.rotation.y = sx * 9; deck.add(sl);
      }
    }
    // 바늘 조명(타깃 라이트): 조명 모드에서 솟아올라 바늘 끝을 비춘다
    const tl = new THREE.Group(); tl.position.set(0.44, PLATE, 0.6); deck.add(tl);
    const tlBase = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.008, 24), darkM); tlBase.position.y = 0.004; tl.add(tlBase);
    const tlPop = new THREE.Group(); tl.add(tlPop);
    const tlCol = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.07, 20), satinM); tlCol.position.y = 0.035; tlPop.add(tlCol);
    const tlHead = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 0 })); tlHead.position.y = 0.075; tlPop.add(tlHead);
    const tlLight = new THREE.SpotLight(0xffe6c0, 0, 0.9, 0.22, 0.7, 2); tlLight.position.set(0, 0.08, 0); tlPop.add(tlLight); deck.add(tlLight.target);
    ctl.target = { pop: tlPop, head: tlHead, light: tlLight };
    // 45 어댑터(뒤 오른쪽 구석)
    const ad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.014, 40), new THREE.MeshStandardMaterial({ color: 0xe6e8ea, metalness: 0.95, roughness: 0.2 }));
    ad.position.set(0.79, PLATE + 0.007, -0.6); ad.castShadow = true; deck.add(ad); D._adapter = [ad];
    const adh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.016, 24), darkM); adh.position.set(0.79, PLATE + 0.008, -0.6); deck.add(adh); D._adapter.push(adh);
    const adw = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.004, 40), darkM); adw.position.set(0.79, PLATE + 0.002, -0.6); deck.add(adw); D._adapter.push(adw);
    // 뒤쪽 RCA 케이블(빨강·흰색) — 낮은 각도에서 보인다
    for (const [cx, col] of [[0.5, 0xc8102e], [0.58, 0xf1f1f1]]) {
      const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 16), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }));
      plug.rotation.x = Math.PI / 2; plug.position.set(cx, -0.08, -0.745); deck.add(plug);
      const cv = new THREE.CatmullRomCurve3([new THREE.Vector3(cx, -0.08, -0.77), new THREE.Vector3(cx + 0.02, -0.12, -0.95), new THREE.Vector3(cx + 0.08, -0.19, -1.3), new THREE.Vector3(cx + 0.2, -0.19, -2.2)]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(cv, 32, 0.008, 8, false), darkM); cable.castShadow = true; deck.add(cable);
    }
    // 먼지 덮개(2026-12-02 사용자 '진짜 아크릴커버처럼, 누르면 내려오게'): 두께 있는 스모크 아크릴 상자 + 뒤 경첩
    //   판마다 두 겹: tint(옅은 회갈색, 비스듬히 볼수록 진해짐 = 프레넬) + spec(검은 바탕 반사만 더하기, 지문·먼지·잔흠집은 거칠기 그림)
    //   열림은 들어 올려 경첩 마찰로 서 있음, 누르면 천천히 내려와 살짝 튀며 닫힘. 닫혀 있으면 아무 곳이나 눌러 엶
    const cover = new THREE.Group(); cover.position.set(0, PLATE + 0.004, -0.722); deck.add(cover);
    const CW = 1.75, CH = 0.26, CD = 1.43, AT = 0.012; // 폭 · 높이 · 깊이 · 판 두께(약 3mm)
    const smudge = (() => { // 거칠기(G): 바탕은 아주 매끈, 먼지 점·지문 결·닦은 자국·잔흠집은 거칠게
      const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
      g.fillStyle = 'rgb(10,10,10)'; g.fillRect(0, 0, S, S);
      let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      g.lineCap = 'round';
      for (let i = 0; i < 26; i++) { // 닦은 자국: 길고 옅은 호
        const x = rnd() * S, y = rnd() * S, r = 60 + rnd() * 200, a0 = rnd() * 6.3;
        g.strokeStyle = `rgba(90,90,90,${0.05 + rnd() * 0.07})`; g.lineWidth = 1 + rnd() * 5;
        g.beginPath(); g.arc(x, y, r, a0, a0 + 0.3 + rnd() * 0.8); g.stroke();
      }
      for (let i = 0; i < 160; i++) { // 잔흠집: 아주 가는 직선
        const x = rnd() * S, y = rnd() * S, a = rnd() * 6.3, l = 3 + rnd() * 24;
        g.strokeStyle = `rgba(150,150,150,${0.12 + rnd() * 0.2})`; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      for (let i = 0; i < 5; i++) { // 지문: 동심 타원 결
        const x = 40 + rnd() * (S - 80), y = 40 + rnd() * (S - 80), rot = rnd() * 3.1, k = 0.55 + rnd() * 0.3;
        g.save(); g.translate(x, y); g.rotate(rot);
        for (let j = 2; j < 15; j++) { g.strokeStyle = `rgba(170,170,170,${0.22 * (1 - j / 16)})`; g.lineWidth = 1.1; g.beginPath(); g.ellipse(0, 0, j * 1.5, j * 1.5 / k, 0, 0, 6.3); g.stroke(); }
        g.restore();
      }
      for (let i = 0; i < 140; i++) { // 먼지 점(빛을 받을 때만 반짝)
        const x = rnd() * S, y = rnd() * S, r = rnd() < 0.92 ? 0.5 + rnd() * 0.5 : 1 + rnd();
        g.fillStyle = `rgba(200,200,200,${0.15 + rnd() * 0.3})`; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
      }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    const ADDB = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    const tintM = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.25, metalness: 0, envMapIntensity: 0.2, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
    tintM.onBeforeCompile = (s) => { // 비스듬히 볼수록 두께를 많이 지나 진해짐(판 가장자리·옆면이 어둡게 보임)
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
        { float fr = 1.0 - abs(dot(normalize(vViewPosition), normal)); gl_FragColor.a = min(0.78, gl_FragColor.a * (1.0 + 5.0 * fr * fr * fr)); }`);
    };
    tintM.customProgramCacheKey = () => 'tllAcrTint';
    const specM = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 1, roughnessMap: smudge, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.015, specularIntensity: 1, envMapIntensity: 1.3, side: THREE.DoubleSide, ...ADDB });
    const edgeM = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.01, envMapIntensity: 2.2, side: THREE.FrontSide, ...ADDB });
    const glow = new THREE.MeshBasicMaterial({ color: 0x9fb3a8, transparent: true, opacity: 0.11, depthWrite: false, blending: THREE.AdditiveBlending }); // 연마한 모서리가 빛을 모아 옅게 빛남
    const acrParts = [];
    const panel = (w, h, d, x, y, z, uv) => {
      const geo = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.45);
      if (uv) { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * uv[0], a.getY(i) * uv[1]); }
      const t = new THREE.Mesh(geo, tintM), s = new THREE.Mesh(geo, specM);
      for (const m of [t, s]) { m.position.set(x, y, z); m.userData.act = 'cover'; cover.add(m); acrParts.push(m); }
      t.renderOrder = 8; s.renderOrder = 9;
    };
    panel(CW, AT, CD, 0, CH - AT / 2, CD / 2, [1, 0.82]);                     // 윗판
    panel(CW, CH - AT, AT, 0, (CH - AT) / 2, CD - AT / 2, [1, 0.15]);         // 앞판
    panel(CW, CH - AT, AT, 0, (CH - AT) / 2, AT / 2, [1, 0.15]);              // 뒤판
    for (const sx of [-1, 1]) panel(AT, CH - AT, CD - 2 * AT, sx * (CW / 2 - AT / 2), (CH - AT) / 2, CD / 2, [0.15, 0.82]); // 옆판
    // 연마한 모서리 띠: 윗판 테두리·세로 모서리에 가는 빛 + 반사
    const rimG = (len, along) => new THREE.BoxGeometry(along === 'x' ? len : AT * 0.9, along === 'y' ? len : AT * 0.9, along === 'z' ? len : AT * 0.9);
    const rim = (len, along, x, y, z) => { for (const m of [glow, edgeM]) { const r = new THREE.Mesh(rimG(len, along), m); r.position.set(x, y, z); r.renderOrder = 10; cover.add(r); } };
    rim(CW, 'x', 0, CH - AT / 2, CD - AT / 2); rim(CW, 'x', 0, CH - AT / 2, AT / 2);
    for (const sx of [-1, 1]) { rim(CD, 'z', sx * (CW / 2 - AT / 2), CH - AT / 2, CD / 2); for (const zz of [AT / 2, CD - AT / 2]) rim(CH, 'y', sx * (CW / 2 - AT / 2), CH / 2, zz); }
    rim(CW, 'x', 0, 0.002, CD - AT / 2); // 앞판 밑 모서리(닫힐 때 본체에 닿는 곳)
    // 앞판 밑 가운데 손잡이 홈(살짝 튀어나온 턱)
    const lipG = new RoundedBoxGeometry(0.22, 0.016, 0.022, 2, 0.006);
    for (const m of [tintM, specM]) { const l = new THREE.Mesh(lipG, m); l.position.set(0, 0.012, CD + 0.008); l.userData.act = 'cover'; l.renderOrder = 9; cover.add(l); acrParts.push(l); }
    // 윗판 뒷면 실크 인쇄(앞 왼쪽 구석, 아주 작게, 위에서 바로 읽힘)
    {
      const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d');
      g.fillStyle = 'rgba(235,235,235,.85)'; g.font = '600 30px "Space Grotesk", "JetBrains Mono", sans-serif'; g.textBaseline = 'middle';
      g.fillText('T/L/L', 6, 33); g.font = '500 17px "Space Grotesk", "JetBrains Mono", sans-serif'; g.fillText('HANDLE WITH CARE · DO NOT PLACE OBJECTS ON COVER', 108, 34);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.065), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.38, depthWrite: false }));
      p.rotation.x = -Math.PI / 2; p.position.set(-CW / 2 + 0.33, CH - AT - 0.0008, CD - 0.09); p.renderOrder = 7; cover.add(p);
    }
    // 경첩: 본체 뒤 받이(검은 수지 상자 + 크롬 판) · 덮개 쪽 금속 팔(뒤판 나사 둘)
    const hingeM = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.2, roughness: 0.55 });
    const chromeM = new THREE.MeshStandardMaterial({ color: 0xe9ebee, metalness: 1, roughness: 0.12 });
    for (const hx of [-0.6, 0.6]) {
      const base = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.05, 0.06, 2, 0.008), hingeM); base.position.set(hx, PLATE + 0.018, -0.748); base.castShadow = true; deck.add(base);
      const cap = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.006, 0.05, 2, 0.002), chromeM); cap.position.set(hx, PLATE + 0.045, -0.748); deck.add(cap);
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.11, 0.006, 2, 0.0025), chromeM); arm.position.set(hx, 0.045, -0.008); arm.castShadow = true; cover.add(arm);
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.085, 16), chromeM); knuckle.rotation.z = Math.PI / 2; knuckle.position.set(hx, 0.0, -0.012); cover.add(knuckle);
      for (const sx of [-0.022, 0.022]) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 14), chromeM); sc.rotation.x = Math.PI / 2; sc.position.set(hx + sx, 0.07, -0.012); cover.add(sc); }
    }
    ctl.cover = cover; clickables.push(...acrParts);
  }

  // 빛 번짐: LED·등 둘레의 은은한 후광(가벼운 스프라이트)
  const haloTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const halos = [];
  function halo(parent, pos, color, size, fn) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); sp.scale.set(size, size, 1); sp.position.copy(pos); parent.add(sp); halos.push({ sp, fn }); }
  // ---------- 연출: 무지개 반사광 · 조명 속 먼지 · 곡 바뀔 때 홈 빛남 ----------
  const fx = {};
  function buildFx() {
    // 무지개 반사광: 판 홈에 부채꼴로 번지는 빛(판과 같이 돌지 않는다 = 빛은 제자리, 홈만 돈다)
    const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
    g.save(); g.beginPath(); g.arc(512, 512, GO_PX, 0, 7); g.arc(512, 512, GI_PX, 0, 7, true); g.clip();
    const fan = (a0) => {
      const cg = g.createConicGradient ? g.createConicGradient(a0 - 0.35, 512, 512) : null;
      if (!cg) return;
      const stops = ['rgba(255,60,60,0)', 'rgba(255,120,60,.55)', 'rgba(255,230,80,.6)', 'rgba(80,255,140,.55)', 'rgba(70,170,255,.6)', 'rgba(170,90,255,.5)', 'rgba(170,90,255,0)'];
      stops.forEach((st, i) => cg.addColorStop((i / (stops.length - 1)) * 0.11, st)); cg.addColorStop(0.12, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = cg; g.fillRect(0, 0, 1024, 1024);
    };
    fan(-2.25); fan(0.9);
    g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const rb = new THREE.Mesh(new THREE.CircleGeometry(REC_R, 96), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3 }));
    rb.rotation.x = -Math.PI / 2; rb.position.set(PLATTER.x, REC_Y + 0.0075, PLATTER.z); deck.add(rb); fx.rainbow = rb;
    // 조명 속 먼지
    const N = 180, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = -0.9 + Math.random() * 1.4; pos[i * 3 + 1] = 0.15 + Math.random() * 1.4; pos[i * 3 + 2] = -0.6 + Math.random() * 1.1; seed[i] = Math.random() * 100; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dc = document.createElement('canvas'); dc.width = dc.height = 32; const dg = dc.getContext('2d'); const rgd = dg.createRadialGradient(16, 16, 0, 16, 16, 16); rgd.addColorStop(0, 'rgba(255,240,215,1)'); rgd.addColorStop(1, 'rgba(255,240,215,0)'); dg.fillStyle = rgd; dg.fillRect(0, 0, 32, 32);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.012, map: new THREE.CanvasTexture(dc), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(pts); fx.dust = { pts, seed, base: pos.slice() };
    fx.gaps = [];
  }

  // ---------- 본체 조립(맨 끝에서 부른다: 아래 상수·함수가 다 준비된 뒤) ----------
  function init() {
    const root = new THREE.Group(); deck.add(root);
    const platter = new THREE.Group(); platter.name = 'platter'; platter.position.copy(PLATTER); root.add(platter);
    const yawN = new THREE.Group(); yawN.name = 'armYaw'; yawN.position.copy(PIV); root.add(yawN);
    const liftN = new THREE.Group(); liftN.name = 'armLift'; yawN.add(liftN);
    parts = { platter, yaw: yawN, lift: liftN };
    buildPlatter(platter);
    buildArm(liftN, yawN);
    buildControls();
    buildFx();
    // 후광: 스트로브 등 · 33/45 불 · 전원 LED · 바늘 조명
    halo(deck, D._glow.position.clone().add(new THREE.Vector3(-0.012, -0.01, 0.013)), 0x3aa8e0, 0.16, () => 0.55 + night * 0.4); D._lampHalo = halos[halos.length - 1].sp;
    halo(ctl.speed.s33.ring.parent, new THREE.Vector3(0, 0.01, 0), 0xff7a3a, 0.08, () => (speed45 ? 0 : 0.45));
    halo(ctl.speed.s45.ring.parent, new THREE.Vector3(0, 0.01, 0), 0xff7a3a, 0.08, () => (speed45 ? 0.45 : 0));
    halo(ctl.pled.parent, ctl.pled.position.clone(), 0x44ff88, 0.07, () => (playing ? 0.8 : 0));
    halo(ctl.target.pop, new THREE.Vector3(0, 0.075, 0), 0xffd9a0, 0.06, () => night * 0.45);
    record = makeRecord(); record.position.set(0, REC_Y, 0); platter.add(record);
    // 그림자: 판·플래터·톤암·조작부가 드리우고, 본체·매트가 받는다
    deck.traverse((o) => { if (o.isMesh && o !== floor && !o.userData.ns && !(o.material && o.material.transparent)) { o.castShadow = true; o.receiveShadow = true; } });
    applyLabel();
    D.mode = deckMode;
    if (deckMode === 'phono') setMode('phono', true);
    D.ok = true;
    // 3D가 늦게 떴으면 화면이 먼저 정한 앨범 색을 받아 온다
    if (window.__tllAccent) { D.setTint(window.__tllAccent[2]); D.setAccent(window.__tllAccent[0], window.__tllAccent[1]); }
    document.body.classList.add('d3');
    resize();
    loop.last = performance.now(); requestAnimationFrame(loop);
  }

  const recK = () => (record && record.userData.K) || LP;
  // 판 내용이 같은지(라벨·홈·면·표시까지)
  const fullKey = (L) => (L ? [L.name, L.artist, L.img, (L.vc || []).join(), (L.tracks || []).map((f) => f.toFixed(3)).join(','), (L.durs || []).length, L.side || 0, L.rel ? (L.rel.cat || '') + (L.rel.none ? 'n' : '') + (L.rel.wr ? 'w' : '') : '', (L.gen || []).join(), L.year || '', L.tn || 0, JSON.stringify(L.marks || 0)].join('|') : '');
  const discKey = (L) => fullKey(L && { ...L, marks: 0, tn: 0 });
  // 싱글은 45 rpm에 어댑터를 끼운다(뒤 구석 어댑터가 판 가운데로), LP는 33⅓
  function kindOn() {
    const big = !!recK().big; speed45 = big; RPS = (big ? 45 : 33.333) / 60;
    (D._adapter || []).forEach((o) => { o.visible = !big; });
  }
  function applyLabel(target = record) {
    // 판 갈기 없이 라벨만 바뀌는데 판 종류(LP·싱글)가 다르면(처음 열 때 · 움직임 줄이기) 판을 바꿔 끼운다
    if (target === record && record && !drop && kindOf(label) !== record.userData.K) {
      const n = makeRecord(kindOf(label)), p = record.parent;
      n.position.copy(record.position); n.rotation.copy(record.rotation); p.remove(record); disposeRecord(record); p.add(n);
      record = target = n; labelKey = ''; kindOn();
    }
    const L = label, key = fullKey(L);
    if (target === record && key === labelKey) return;
    poke = performance.now();
    if (target === record) labelKey = key;
    drawRecord(target.userData.R, L, null);
    loadImg(lblSrc(L)).then((img) => { if (img && (target !== record || labelKey === key)) drawRecord(target.userData.R, L, img); });
  }

  // 바늘 끝이 판 중심에서 반지름 r에 오는 톤암 각(이분법). 각이 작아질수록(음수 쪽) 안쪽으로 간다
  function yawFor(r) {
    const piv = parts.yaw.position;
    const rad = (th) => { const c = Math.cos(th), s2 = Math.sin(th); const x = piv.x + HEAD.x * c + HEAD.z * s2, z = piv.z - HEAD.x * s2 + HEAD.z * c; return Math.hypot(x - PLATTER.x, z - PLATTER.z); };
    let lo = -1.2, hi = 0;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (rad(mid) > r) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  }

  const camBase = new THREE.Vector3(), camLook = new THREE.Vector3(0.27, -0.02, 0);
  const LOOK = { tt: new THREE.Vector3(0.27, -0.02, 0) }; // 전축은 나팔 모양마다 phono.cam(보는 곳·거리)
  let camZoom = 0;
  function resize() {
    poke = performance.now();
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // 판 전체(1.8 × 1.5)가 들어오게 거리를 맞춘다. 위에서 비스듬히(약 62도) 내려다본다
    // 잔·시가가 오른쪽 뒤에 있어 폭·높이를 넓히고 중심을 오른쪽으로 옮김(2026-11-17)
    const fitW = 2.6 / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * cam.aspect), fitH = 1.78 / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    const dist = Math.max(fitW, fitH) * (deckMode === 'phono' && phono ? phono.cam.fit : 1); // 전축은 나팔 모양마다 화면에 맞게
    const el = THREE.MathUtils.degToRad(48);
    camBase.set(camLook.x, Math.sin(el) * dist + camLook.y + 0.02, Math.cos(el) * dist + camLook.z);
    cam.position.copy(camBase);
    cam.lookAt(camLook);
    cam.updateProjectionMatrix();
    try { dig.resize(); } catch {}
  }
  new ResizeObserver(resize).observe(host);

  // 판 잡기: 판을 누르면 멈추고, 돌리는 만큼 판이 따라 돈다(스크래치 소리). 놓으면 모터가 다시 돌린다
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function recordAngle(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    plane.constant = -(REC_Y + 0.004 + deck.position.y);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const dx = hit.x - PLATTER.x, dz = hit.z - PLATTER.z, d = Math.hypot(dx, dz);
    return { phi: Math.atan2(dz, dx), d };
  }
  const el = renderer.domElement;
  el.style.touchAction = 'none';
  function hitControl(e) {
    const r = el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const h = ray.intersectObjects(clickables, false).find((x) => shown(x.object)); // 숨은 쪽(턴테이블 · 전축)의 조작부는 건너뜀
    return h ? h.object.userData.act : null;
  }
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function planeHit(e, y) {
    const r = el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam); plane.constant = -y;
    return ray.ray.intersectPlane(plane, hit) ? hit.clone() : null;
  }
  const press = (m) => { m.position.y -= 0.007; setTimeout(() => { m.position.y += 0.007; }, 140); };
  el.addEventListener('pointerdown', (e) => {
    if (!parts) return;
    idle = 0;
    if (dig.active()) { e.preventDefault(); dig.pointerdown(e); return; }
    if (hitControl(e) === 'dig') { e.preventDefault(); touchAt = performance.now(); dig.enter(); return; }
    if (insp.t) { // 관찰 중: 레버를 다시 누르면 나가고, 그 밖은 끌어 돌려 보기
      e.preventDefault(); touchAt = performance.now();
      if (hitControl(e) === 'bar') { bar.clink(); D.onBar && D.onBar(); setInspect(false); return; }
      insp.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture && el.setPointerCapture(e.pointerId);
      insp.drag = { x: e.clientX, y: e.clientY }; return;
    }
    // 덮개가 닫혀 있으면(닫히는 중 포함) 어디를 눌러도 들어 올린다. 열린 덮개를 누르면 내려온다
    if (coverT === 1 || coverK > 0.3) { coverT = 0; coverMan = false; idle = 0; e.preventDefault(); return; }
    const act = hitControl(e);
    if (act) {
      e.preventDefault();
      if (act === 'cover') { coverT = 1; coverMan = true; return; }
      if (act === 'start') { press(ctl.start); D.onSound && D.onSound('click'); D.onButton && D.onButton('start'); }
      else if (act === 's33' || act === 's45') { press(ctl.speed[act].b); speed45 = act === 's45'; RPS = (speed45 ? 45 : 33.333) / 60; D.onSound && D.onSound('click'); }
      else if (act === 'r8' || act === 'r16') { press(ctl[act].b); ctl.range = act === 'r8' ? 8 : 16; D.onSound && D.onSound('click'); }
      else if (act === 'reset') { press(ctl.reset); D.onSound && D.onSound('click'); D.onButton && D.onButton('reset'); }
      else if (act === 'power') { ctl.power.rotation.y += ctl.power.rotation.y < 0 ? 1.2 : -1.2; D.onSound && D.onSound('click'); }
      else if (act === 'bar') { bar.clink(); D.onBar && D.onBar(); setInspect(true); } // 온더락 잔 = LP 관찰 모드(2026-12-01 사용자 '레버에서 온더락으로')
      else if (act === 'cig') { // 톡 = 한 모금, 꾹(0.65초) = 잔에 담가 끄고 토치로 다시 붙임 → 턴테이블 ↔ 전축
        if (bar.dunking()) return;
        el.setPointerCapture(e.pointerId); bar.hold(true);
        cigT0 = performance.now(); cigHold = setTimeout(() => { cigHold = 0; bar.hold(false); startDunk(); }, 650);
      }
      else if (act === 'phono') { if (!playing) { phono.crank(); D.onSound && D.onSound('crank'); } else D.onSound && D.onSound('click'); D.onButton && D.onButton('start'); }
      else if (act === 'cue') { D.onSound && D.onSound('cue'); D.onButton && D.onButton('cue'); }
      else if (act === 'slider' || act === 'dial') { dragCtl = { act, x: e.clientX, y: e.clientY, rot: ctl.dial.rotation.y }; el.setPointerCapture(e.pointerId); }
      return;
    }
    if (drop || !record || deckMode === 'phono') return;
    const a = recordAngle(e); if (!a || a.d > recK().r || a.d < 0.04) return;
    e.preventDefault(); el.setPointerCapture(e.pointerId);
    grab = { phi: a.phi, spin0: spin, t: performance.now(), last: performance.now(), v: 0 };
    el.style.cursor = 'grabbing';
    D.onScratch && D.onScratch('start');
  });
  el.addEventListener('pointermove', (e) => {
    if (insp.t && insp.pts.has(e.pointerId)) {
      touchAt = poke = performance.now();
      const pr = insp.pts.get(e.pointerId); insp.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (insp.pts.size >= 2) { const [a, b] = [...insp.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (insp.pinch) insp.dist = Math.min(2.2, Math.max(0.32, insp.dist * insp.pinch / d)); insp.pinch = d; return; }
      insp.yaw -= (e.clientX - pr.x) * 0.006; insp.pitch = Math.min(1.45, Math.max(0.18, insp.pitch + (e.clientY - pr.y) * 0.005));
      return;
    }
    if (insp.t) return;
    if (dig.active()) { dig.pointermove(e); return; }
    if (dragCtl) {
      if (dragCtl.act === 'slider') {
        const h = planeHit(e, PLATE + 0.03); if (!h) return;
        const zz = Math.max(-0.25, Math.min(0.25, h.z - ctl.slider.position.z));
        volume = Math.round((0.25 - zz) / 0.5 * 100); D.onVolume && D.onVolume(volume);
      } else { ctl.dial.rotation.y = dragCtl.rot - (e.clientX - dragCtl.x) * 0.02; }
      return;
    }
    if (cigHold) return;
    if (!grab) { const act = parts && hitControl(e); if (act) { el.style.cursor = 'pointer'; return; } if (deckMode === 'phono') { el.style.cursor = ''; return; } const a = parts && recordAngle(e); el.style.cursor = a && a.d < recK().r && a.d > 0.04 && !drop ? 'grab' : ''; return; }
    const a = recordAngle(e); if (!a) return;
    let dphi = a.phi - grab.phi; if (dphi > Math.PI) dphi -= 2 * Math.PI; if (dphi < -Math.PI) dphi += 2 * Math.PI;
    grab.phi = a.phi;
    const now = performance.now(), dts = Math.max(0.008, (now - grab.last) / 1000); grab.last = now;
    spin -= dphi; // 점의 각이 φ면 돌린 뒤 각은 φ - spin 쪽이라 반대로 더한다
    grab.v = grab.v * 0.6 + (-dphi / dts) * 0.4;
    D.onScratch && D.onScratch('move', grab.v / (RPS * Math.PI * 2)); // 1 = 정상 속도, 음수 = 거꾸로
  });
  const release = () => {
    if (cigHold) { clearTimeout(cigHold); cigHold = 0; bar.hold(false); if (performance.now() - cigT0 >= 600) startDunk(); else bar.puff(); return; } // 타이머가 늦어도 오래 눌렀으면 꾹
    if (dragCtl) { if (dragCtl.act === 'dial') D.onSound && D.onSound('click'); dragCtl = null; return; }
    if (!grab) return;
    // 앞으로 돈 각(시계 방향이 앞) → 초. 한 바퀴 = 1.8초(33⅓ rpm)
    const sec = (-(spin - grab.spin0)) / (Math.PI * 2) * (1 / RPS);
    const held = (performance.now() - grab.t) / 1000;
    vel = Math.max(0, grab.v * 0.5);
    grab = null; el.style.cursor = '';
    D.onScratch && D.onScratch('end', sec, held);
  };
  const inspUp = (e) => { if (insp.pts.delete(e.pointerId) && insp.pts.size < 2) insp.pinch = 0; if (!insp.pts.size) insp.drag = null; };
  el.addEventListener('pointerup', inspUp); el.addEventListener('pointercancel', inspUp);
  el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release);
  el.addEventListener('wheel', (e) => { if (!insp.t) return; e.preventDefault(); poke = touchAt = performance.now(); insp.dist = Math.min(2.2, Math.max(0.32, insp.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && insp.t) { setInspect(false); e.stopPropagation(); } }, true);
  el.addEventListener('contextmenu', (e) => e.preventDefault()); // 꾹 누를 때 폰의 길게 누르기 메뉴가 뜨지 않게
  let cigHold = 0, cigT0 = 0;
  // ---------- 턴테이블 ↔ 황동 실린더 전축 ----------
  // 전축 불빛 둘은 처음부터 장면에(꺼 둠). 나중에 더하거나 숨기면 불빛 수가 바뀌어 모든 셰이더를 다시 만들고 폰이 멈췄다(2026-11-25 사용자 제보)
  const phLights = { lamp: new THREE.PointLight(0xffd6a0, 0, 2.6, 1.6), bell: new THREE.PointLight(0xffc880, 0, 1.0, 2) };
  deck.add(phLights.lamp, phLights.bell);
  function ensurePhono() {
    if (phono) return phono;
    phono = buildPhono({ THREE, RoundedBoxGeometry, loadImg, renderer, lights: phLights });
    phono.g.visible = false; deck.add(phono.g); clickables.push(...phono.hits);
    phono.setLabel(label);
    return phono;
  }
  function setMode(m, quiet) {
    deckMode = m === 'phono' ? 'phono' : 'tt';
    try { localStorage.setItem('tll.deck', deckMode); } catch {}
    const ph = deckMode === 'phono';
    if (ph) ensurePhono();
    if (ph) camLook.fromArray(phono.cam.look); else camLook.copy(LOOK.tt); resize();
    // 바꾸는 순간 판·실린더 갈기가 돌고 있으면 바로 끝낸다(숨는 쪽 모션이 장면에 남거나 멈춰 있지 않게)
    if (ph && drop) {
      const d = drop; drop = null; scene.remove(d.sleeve); if (d.old) scene.remove(d.old);
      if (!d.handed) { scene.remove(d.disc); if (record && record.parent) record.parent.remove(record); record = d.disc; record.visible = true; record.position.set(0, REC_Y, 0); record.rotation.set(0, 0, 0); parts.platter.add(record); labelKey = d.key; kindOn(); }
    }
    if (!ph && phono) phono.finish();
    // 턴테이블 숨기기: 불빛은 숨기지 않고(불빛 수 그대로) 세기만 0, 불빛이 든 묶음은 속을 하나씩
    const keep = new Set([floor, shadow, bar.g, bar.tray, dig.g, phono && phono.g, phLights.lamp, phLights.bell]);
    const vis = (o) => { if (o.isLight) return; let hasL = false; o.traverse((x) => { if (x.isLight) hasL = true; }); if (!hasL) { o.visible = !ph; return; } o.children.forEach(vis); };
    deck.children.forEach((c) => { if (!keep.has(c)) vis(c); });
    if (!ph) kindOn(); // 45 어댑터는 판 종류대로
    if (phono) { phono.g.visible = ph; if (ph) phono.setLabel(label); }
    if (ph) { coverT = coverK = 0; brushT0 = -1; if (dustBrush) dustBrush.visible = false; }
    renderer.shadowMap.needsUpdate = true; poke = performance.now();
    D.mode = deckMode;
    if (!quiet && D.onMode) D.onMode(deckMode);
  }
  function startDunk() {
    if (bar.dunking() || D.dropping()) return;
    ensurePhono(); // 연기 속에서 바로 바꿀 수 있게 미리 만들어 둔다
    // 이번 연출에 나올 것(라이터·김·연기·전축·턴테이블)을 잠깐 보이게 해 셰이더를 지금 한꺼번에 만든다(가능하면 병렬, 연출 도중엔 새로 만들지 않음)
    const ph = deckMode === 'phono', ttKids = deck.children.filter((c) => c !== phono.g && !c.isLight), ttVis = ttKids.map((c) => c.visible);
    bar.prepare(true); phono.g.visible = true; ttKids.forEach((c) => { c.visible = true; });
    try { renderer.compileAsync ? renderer.compileAsync(scene, cam).catch(() => {}) : renderer.compile(scene, cam); bar.withRT(() => renderer.compile(scene, cam)); } catch {}
    bar.prepare(false); phono.g.visible = ph; ttKids.forEach((c, i) => { c.visible = ttVis[i]; });
    bar.dunk((m) => setMode(m));
  }
  D.setMode = (m) => setMode(m, true);
  D.digging = () => dig.active();
  D._digSt = () => dig._st();
  D.digOpen = () => dig.enter();
  D.dunking = () => bar.dunking();
  D._prog = () => renderer.info.programs.length;
  D.dunk = startDunk;

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const easeIn = (t) => t * t * t, easeOut = (t) => 1 - (1 - t) ** 3;
  const lerp = THREE.MathUtils.lerp, clamp01 = (t) => Math.min(1, Math.max(0, t));
  const seg = (t, a, b) => clamp01((t - a) / (b - a));

  // 판 먼지 털이(카본 브러시): 오른쪽 앞에서 들어와 도는 판에 대고 있다가 들어서 빠짐. 1.5초
  function makeBrush() {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.018, 0.06), new THREE.MeshStandardMaterial({ color: 0x8a2230, roughness: 1 }));
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.03, 0.075), new THREE.MeshStandardMaterial({ color: 0x4a4e57, roughness: 0.3, metalness: 0.6 }));
    body.position.y = 0.024;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.3, metalness: 0.9 }));
    grip.position.set(0.04, 0.06, 0);
    [pad, body, grip].forEach((m) => { m.castShadow = true; g.add(m); });
    g.visible = false; scene.add(g);
    return g;
  }
  function stepBrush(now) {
    if (brushT0 < 0) return;
    if (!dustBrush) dustBrush = makeBrush();
    const k = D._bk != null ? D._bk : (now - brushT0) / 1500; // D._bk: 화면 확인용으로 시점 고정(0~1)
    if (k >= 1) { dustBrush.visible = false; brushT0 = -1; return; }
    const inK = easeOut(seg(k, 0, 0.25)), downK = ease(seg(k, 0.2, 0.32)), upK = easeIn(seg(k, 0.75, 0.86)), outK = easeIn(seg(k, 0.82, 1));
    const P = PLATTER, touch = REC_Y + 0.012 + 0.002 * Math.sin(now / 40);
    dustBrush.visible = true;
    dustBrush.position.set(P.x + lerp(1.1, 0.3, inK) + outK * 0.9, lerp(0.35, lerp(0.12, touch, downK), inK) + upK * 0.14 + outK * 0.2, P.z + lerp(0.55, 0.06, inK) + outK * 0.3);
    dustBrush.rotation.set(0, lerp(0.5, 0, inK) + Math.sin(k * 12) * 0.02 * downK * (1 - upK), lerp(-0.25, 0, inK) - upK * 0.2);
  }

  // 화면에 안 보이면(잼 모드로 가려짐 · 탭 숨김 · 칸이 화면 밖) 그리지 않는다
  let onScreen = true;
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; }).observe(host);
  let frameN = 0;
  function loop(now) {
    if (!parts) return;
    // 화면 전체를 덮는 것이 떠 있으면 그리지 않는다(아이폰 사파리 메모리)
    if (D._off) { loop.last = now; setTimeout(() => requestAnimationFrame(loop), 500); return; }
    if (document.hidden || window.MusicJamOn || !onScreen) { loop.last = now; requestAnimationFrame(loop); return; }
    // 조용할 때(멈춤 · 움직이는 것 없음 · 2초 넘게 안 만짐)는 초당 10번, 덮개가 닫혔으면 초당 2번만 그린다
    const phOn = !!(phono && phono.g.visible);
    const calm = !(dig.active() || bar.busy() || (phOn && phono.busy()) || playing || grab || drop || flip || dragCtl || cue || brushT0 >= 0 || shakeT >= 0 || fx.gaps.length) &&
      vel < 0.005 && Math.abs(yaw) < 0.001 && lift < 0.0005 && Math.abs(cueUp - 1) < 0.005 &&
      cvA.t >= 9 && coverT === coverK && Math.abs(nightT - night) < 0.001 &&
      Math.abs((0.25 - volume / 100 * 0.5) - ctl.knob.position.z) < 0.0005 && now - poke > 2000;
    // 시가 연기가 있어 조용할 때도 초당 15번(덮개 닫힘은 2번 그대로)
    if (calm && now - loop.last < (coverK > 0.99 ? 500 : 66)) { requestAnimationFrame(loop); return; }
    // 판만 도는 평소 재생은 초당 30번이면 충분하다(120Hz 화면에서 4배 덜 그림). 판 갈기·잡기·조작 중엔 매 프레임
    const lively = !!(dig.lively() || grab || drop || flip || Math.abs(insp.t - insp.k) > 0.002 || insp.pts.size || dragCtl || cue || brushT0 >= 0 || shakeT >= 0 || bar.lively() || (phOn && phono.lively())) || now - touchAt < 1200;
    if (!calm && !lively && now - loop.last < 31) { requestAnimationFrame(loop); return; }
    const dt = Math.min(calm ? 0.6 : 0.05, (now - loop.last) / 1000); loop.last = now;
    const busy = !!drop || !!flip;
    // 플래터: 재생 중이면 33⅓ rpm까지 0.8초에 올라가고, 멈추면 천천히 선다
    const target = (playing || cue) && !busy ? RPS * Math.PI * 2 : 0;
    if (!grab) { vel += (target - vel) * Math.min(1, dt * (target ? 2.6 : 1.6)); if (flip) vel *= Math.max(0, 1 - dt * 4); spin -= vel * dt; }
    parts.platter.rotation.y = spin;
    // 톤암: 판을 가는 중엔 쉼 자리, 재생 중이면 곡 진행에 따라 안쪽으로. 움직이는 동안엔 들려 있다
    const cueArm = !playing && !busy && !grab && (cue === 'lead' || cue === 'down');
    // 지금 판(LP·싱글)·지금 면의 소리 홈 바깥·안쪽. 면이 끝나면(runout) 잠금 홈
    const rk = recK(), Gq = (record && record.userData.R.G) || rk, gO = rk.r * Gq.go / 512, gI = rk.r * Gq.gi / 512, lockW = rk.r * (rk.lr + (rk.big ? 10 : 12)) / 512;
    const rNow = runout ? lockW : gO - clamp01(sideP) * (gO - gI);
    const yawT = playing && !busy && !grab ? yawFor(rNow) : grab ? yaw : cueArm ? yawFor(gO) : playing && !busy ? yaw : 0;
    const far = Math.abs(yawT - yaw) > 0.012;
    // 들림: 옮길 땐 LIFT_UP, 판 위에선 LIFT_ON(판 높이만큼), 쉴 땐 0. 큐로 띄워 둔 동안은 들린 채, 내릴 땐 기름 댐퍼처럼 천천히
    const liftT = far ? LIFT_UP : cueArm && cue === 'lead' ? LIFT_UP : yawT !== 0 ? LIFT_ON : 0;
    lift += (liftT - lift) * Math.min(1, dt * (cueArm && cue === 'down' ? 2.6 : 7));
    if (!far || lift > LIFT_UP * 0.85) yaw += (yawT - yaw) * Math.min(1, dt * (far ? 3.2 : 1.5));
    // 편심: 구멍에서 홈이 비켜 있어 바늘이 한 바퀴에 한 번 좌우로 아주 살짝 흔들린다
    const ec = record && record.userData.ecc, wob = lastOnRec && ec ? yawFor(rNow + ec.d * Math.sin(spin + (record.rotation.y || 0) + ec.a)) - yawFor(rNow) : 0;
    parts.yaw.rotation.y = yaw + wob;
    // 판 휨: 바늘이 판 위에 있으면 휜 판을 따라 톤암이 아주 살짝 오르내린다
    const onRec = playing && !busy && !far && yaw < -0.1;
    // 바늘이 판에 닿고 떨어질 때 '퍽' · 잠금 홈에선 한 바퀴마다 '틱'
    if (onRec !== lastOnRec) { if (!grab && D.onSound) D.onSound(onRec ? 'ndown' : 'nup'); lastOnRec = onRec; }
    if (runout && onRec && !grab) { const rev = Math.floor(-spin / (Math.PI * 2)); if (lockRev != null && rev !== lockRev && D.onSound) D.onSound('lock'); lockRev = rev; } else lockRev = null;
    parts.lift.rotation.x = -lift - (onRec ? 0.0025 * (1 + Math.sin(spin)) : 0);
    if (drop) stepDrop(now);
    if (flip) stepFlip(now);
    // 돌 때 라벨 글자는 흐려 안 읽히고, 멈추면 읽힌다(1/30초 동안 도는 만큼 흐린 겹을 속도만큼 얹음)
    if (record && record.userData.blur) { const b = record.userData.blur, w = grab ? Math.abs(grab.v || 0) : Math.abs(vel), k = clamp01((w / (RPS * Math.PI * 2) - 0.12) / 0.6); b.material.opacity = k * 0.95; b.visible = k > 0.01; }
    // 라벨 그림이 바뀌면 화면(지금 재생 판·CSS 턴테이블)에도 작게 넘긴다
    if (record && record.userData.R.artDirty && D.onLabelArt) { const R = record.userData.R; R.artDirty = false; try { const c = document.createElement('canvas'); c.width = c.height = 256; const g2 = c.getContext('2d'); if (R.grad) { const gr = g2.createLinearGradient(0, 0, 256, 256); R.grad.forEach((x, i) => gr.addColorStop(i / 2, x)); g2.fillStyle = gr; g2.beginPath(); g2.arc(128, 128, 128, 0, 7); g2.fill(); } g2.drawImage(R.lab.c, 0, 0, 256, 256); D.onLabelArt(c.toDataURL('image/webp', 0.86)); } catch {} }
    const T = now / 1000;
    // 스트로브 착시: 속도가 맞으면 점이 멈춰 보이고, 잡거나 속도가 오르내리면 흘러간다
    const nominal = RPS * Math.PI * 2, apparent = vel > 0.05 || grab ? (grab ? -(grab.v || 0) : vel) - nominal : 0;
    strobeAng += apparent * dt * 0.25;
    // 스트로브 착시는 껐다(사용자: 재생 중 플래터가 멈춰 보임). 땡땡이는 플래터와 같이 돈다
    if (strobeTex) strobeTex.offset.x = 0;
    // 큐 레버: 바늘이 판 위면 내려가고 아니면 올라간다
    cueUp += ((onRec || grab || (cueArm && cue === 'down') ? 0 : 1) - cueUp) * Math.min(1, dt * 6);
    stepBrush(now);
    ctl.lever.rotation.x = lerp(0.5, -0.35, cueUp);
    // 톤암 클립: 쉴 때 닫힘
    const rest = Math.abs(yaw) < 0.02 && !playing;
    clips.forEach((c) => { c.m.rotation.z += ((rest ? 0 : c.sgn * 0.9) - c.m.rotation.z) * Math.min(1, dt * 5); });
    halos.forEach((h) => { h.sp.material.opacity = h.fn(); });
    ctl.pled.material.emissiveIntensity = playing ? 2 : 0;
    ctl.r8.led.material.emissiveIntensity = ctl.range === 8 ? 2 : 0; ctl.r16.led.material.emissiveIntensity = ctl.range === 16 ? 2 : 0;
    ctl.quartz.material.emissiveIntensity = playing && !grab && Math.abs(vel - RPS * Math.PI * 2) < 0.05 ? 2 : 0;
    // 33/45 불
    ctl.speed.s33.ring.material.emissiveIntensity = speed45 ? 0 : 1.6; ctl.speed.s45.ring.material.emissiveIntensity = speed45 ? 1.6 : 0;
    // 볼륨 슬라이더 손잡이
    ctl.knob.position.z += ((0.25 - volume / 100 * 0.5) - ctl.knob.position.z) * Math.min(1, dt * 10);
    // 먼지 덮개: 멈춘 채 25초 지나면 닫힘, 만지거나 재생하면 열림
    if (playing || grab || drop || dragCtl || cue) idle = 0; else idle += dt;
    if (coverMan && coverT === 0) coverMan = false; // 판 갈기·뒤집기·큐·관찰 등이 열었으면 손 닫힘 풀림
    if (!coverMan) { if (idle > 25 && !phOn) coverT = 1; else if (playing || drop || phOn) coverT = 0; }
    if (phOn) { coverT = 0; coverMan = false; }
    // 열기: 들어 올려 끝에서 살짝 넘쳤다 경첩에 걸림(0.8초) · 닫기: 경첩 마찰로 천천히 내려와(1.3초) 앞판이 닿고 두 번 작게 튐
    if (coverT !== cvA.to) { cvA = { from: coverK, to: coverT, t: 0 }; if (D.onSound) D.onSound(coverT ? 'coverDown' : 'coverUp'); }
    if (cvA.t < 9) {
      const dur = (cvA.to ? 1.3 : 0.8) * Math.max(0.35, Math.abs(cvA.to - cvA.from)), u0 = cvA.t / dur;
      cvA.t += dt; const u = Math.min(1, cvA.t / dur);
      let f;
      if (cvA.to) { const L = 0.8; f = u < L ? 0.5 - 0.5 * Math.cos(Math.PI * (u / L) ** 1.25) : 1 - Math.abs(Math.sin((u - L) / (1 - L) * Math.PI * 2)) * 0.018 * (1 - (u - L) / (1 - L)); if (u0 < L && u >= L && D.onSound) D.onSound('coverShut'); }
      else { const c1 = 1.1, x = u - 1; f = 1 + (c1 + 1) * x * x * x + c1 * x * x; }
      coverK = cvA.from + (cvA.to - cvA.from) * f;
      if (u >= 1) { coverK = cvA.to; cvA.t = 9; }
    }
    ctl.cover.rotation.x = lerp(-1.36, 0, coverK);
    // 바늘 조명: 조명 모드에서 솟아 바늘 끝을 비춘다
    const tp = ctl.target; tp.pop.position.y = lerp(-0.07, 0, night); tp.head.material.emissiveIntensity = night * 1.1; tp.light.intensity = phOn ? 0 : night * 0.2;
    const headW = new THREE.Vector3(HEAD.x, REC_Y, HEAD.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(PIV); tp.light.target.position.copy(headW);
    // 무지개 반사광 · 먼지
    fx.rainbow.visible = false; // 무지개 반사광은 사용자 요청으로 끔(2026-11-12)
    const dp = fx.dust.pts.geometry.attributes.position, b0 = fx.dust.base;
    for (let i = 0; i < fx.dust.seed.length; i++) { const sd = fx.dust.seed[i]; dp.array[i * 3] = b0[i * 3] + Math.sin(T * 0.13 + sd) * 0.06; dp.array[i * 3 + 1] = b0[i * 3 + 1] + Math.sin(T * 0.09 + sd * 2) * 0.05; dp.array[i * 3 + 2] = b0[i * 3 + 2] + Math.cos(T * 0.11 + sd) * 0.05; }
    dp.needsUpdate = true; fx.dust.pts.material.opacity = night * 0.75;
    // 곡이 바뀔 때 그 무음 홈이 빛났다 사라짐
    bar.step(dt, T, night);
    dig.step(dt, now);
    if (phOn) phono.step(dt, T, { playing, progress, cue, night, now });
    fx.gaps = fx.gaps.filter((gp) => { const k = (now - gp.t0) / 1600; if (k >= 1) { scene.remove(gp.m); return false; } gp.m.material.opacity = (1 - k) * 0.9; return true; });
    // 카메라 숨쉬기 + 판 갈 때 플래터 쪽으로 살짝 다가감
    camZoom += ((drop || (phOn && phono.dropping()) ? 1 : 0) - camZoom) * Math.min(1, dt * 1.5);
    if (!D._camLock) {
      cam.position.set(camBase.x + Math.sin(T * 0.11) * 0.06, camBase.y + Math.sin(T * 0.07) * 0.03, camBase.z + Math.cos(T * 0.09) * 0.04);
      cam.position.lerp(new THREE.Vector3(PLATTER.x, camBase.y * 0.72, camBase.z * 0.72), camZoom * 0.22);
      cam.lookAt(new THREE.Vector3().copy(camLook).lerp(PLATTER, camZoom * 0.35));
    }
    dig.blendCam();
    // 관찰 모드: 플래터 가운데를 중심으로 도는 카메라로 섞음
    insp.k += (insp.t - insp.k) * Math.min(1, dt * 3);
    if (insp.k > 0.001) {
      const e2 = ease(clamp01(insp.k)), c = new THREE.Vector3(PLATTER.x, REC_Y, PLATTER.z);
      const tp = new THREE.Vector3(c.x + Math.sin(insp.yaw) * Math.cos(insp.pitch) * insp.dist, c.y + Math.sin(insp.pitch) * insp.dist, c.z + Math.cos(insp.yaw) * Math.cos(insp.pitch) * insp.dist);
      const look = new THREE.Vector3().copy(camLook).lerp(c, e2);
      cam.position.lerp(tp, e2); cam.lookAt(look);
    }
    if (digFront.intensity > 0) { digFront.position.copy(cam.position); digFront.target.position.copy(cam.position).add(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)); }
    night += (nightT - night) * Math.min(1, dt * 2.2);
    scene.environmentIntensity = lerp(1, 0.1, night);
    key.intensity = lerp(1.1, 0.06, night);
    rim.intensity = lerp(0.5, 1.4, night);
    spot.intensity = lerp(0, 3.2, night); spot.color.lerp(tintC, Math.min(1, dt * 1.5));
    armLamp.intensity = phOn ? 0 : lerp(0, 0.5, night);
    if (D._glow) { D._glow.intensity = phOn ? 0 : lerp(0.35, 1.6, night); D._glow.distance = lerp(0.5, 1.1, night); }
    if (!phOn) phLights.lamp.intensity = phLights.bell.intensity = 0;
    renderer.toneMappingExposure = lerp(1.05, 1.25, night);
    // 쾅 흔들림
    if (shakeT >= 0) {
      const t = (now - shakeT) / 380;
      if (t >= 1) { deck.position.set(0, 0, 0); deck.rotation.z = 0; shakeT = -1; }
      else { const a = (1 - t) * (1 - t); deck.position.set(Math.sin(t * 60) * 0.018 * a, -Math.abs(Math.sin(t * 30)) * 0.012 * a, Math.cos(t * 47) * 0.012 * a); deck.rotation.z = Math.sin(t * 41) * 0.006 * a; }
    }
    // 그림자: 판·톤암·덮개가 움직이는 동안은 매번, 판만 돌 땐 6번에 한 번(돌아가는 원판 그림자는 거의 안 바뀐다)
    frameN++;
    if (lively || far || cvA.t < 9 || frameN % 6 === 0) renderer.shadowMap.needsUpdate = true;
    GRAD_T.value = now / 1000;
    // 네온 투명판: 돌 때 회오리가 흐르고 밝음, 멈추면 천천히 어두워짐(완전히 꺼지지는 않음)
    NEON_LIT.value += ((playing ? 1 : 0.28) - NEON_LIT.value) * Math.min(1, dt * 2.2); if (playing) NEON_T.value += dt;
    bar.prepass(frameN);
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  }

  // ---------- 판 갈아 끼우기 ----------
  // 앨범(3초): 옛 판이 들려 사라짐 → 슬리브가 들어와 판을 꺼냄 → 슬리브는 빠지고 판이 플래터 위로 와서 2.52초에 내려앉음
  // 플레이리스트(1.9초): 클립보드가 위에서 날아와 0.646초에 쾅 → 튐 → 옆으로 걷어내면 밑에 새 판
  // 앨범 판 갈기 모션 1~4 (0번은 stepDrop 안의 기본 '옆으로 꺼내기'). 모두 3초, 0.76까지 플래터 위 0.12에 와서 0.84에 내려앉는다(효과음 시각 공통)
  // 1 세로로 뽑기 · 2 프리스비(소용돌이) · 3 공중 한 바퀴 · 4 쏟기
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
  const _qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const _n = new THREE.Vector3(), _u = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
  function albumPath(d, t, wp) {
    const s = d.sleeve, disc = d.disc, v = d.v;
    let pull0 = 0.16, pull1, pullDir, pullLen;
    if (v === 1) { // 세로로 뽑기: 슬리브가 위에서 내려와 서 있고, 판을 위로 뽑아 눕히며 내려놓음
      const inK = easeOut(seg(t, 0, 0.14)), outK = easeIn(seg(t, 0.48, 0.68));
      s.position.copy(wp(0.1, lerp(1.3, 0.4, inK) + outK * 1.3, -0.05));
      s.rotation.set(lerp(-0.95, -0.75, inK), 0, lerp(0.15, 0, inK));
      pull1 = 0.46; pullDir = [0, 1, 0]; pullLen = 0.55;
    } else if (v === 2) { // 프리스비: 왼쪽 앞에서 슬리브, 판이 튀어나와 플래터 둘레를 돌며 빙글빙글 내려앉음
      const inK = easeOut(seg(t, 0, 0.12)), outK = easeIn(seg(t, 0.4, 0.58));
      s.position.copy(wp(lerp(-1.2, -0.7, inK) - outK * 1.0, 0.35 + outK * 0.1, lerp(0.35, 0.25, inK)));
      s.rotation.set(-Math.PI / 2 + 0.45, 0, lerp(-0.4, 0.1, inK) - outK * 0.5);
      pull0 = 0.14; pull1 = 0.32; pullDir = [1, 0, 0]; pullLen = 0.6;
    } else if (v === 3) { // 공중 한 바퀴: 앞쪽 아래에서 올라온 슬리브에서 판이 뒤로 빠져 높이 떠서 한 바퀴 뒤집혀 내려앉음
      const inK = easeOut(seg(t, 0, 0.14)), outK = easeIn(seg(t, 0.46, 0.64));
      s.position.copy(wp(0.45, lerp(-0.3, 0.3, inK) - outK * 0.7, lerp(0.8, 0.35, inK) + outK * 0.4));
      s.rotation.set(-Math.PI / 2 + 0.6, 0, lerp(0.35, -0.05, inK));
      pull1 = 0.42; pullDir = [0, 1, 0]; pullLen = 0.7;
    } else { // 쏟기: 오른쪽 위에서 슬리브가 기울고 흔들리며 판이 아래로 미끄러져 나옴
      const wk = seg(t, 0.18, 0.5), inK = easeOut(seg(t, 0, 0.16)), outK = easeIn(seg(t, 0.5, 0.7));
      s.position.copy(wp(lerp(1.1, 0.45, inK) + outK * 1.0, lerp(0.9, 0.6, inK) + outK * 0.5, -0.1));
      s.rotation.set(lerp(-0.4, -0.2, inK), 0, lerp(0.1, -0.55, ease(seg(t, 0.1, 0.3))) + Math.sin(wk * Math.PI * 3) * 0.05 * (1 - wk));
      pull0 = 0.2; pull1 = 0.5; pullDir = [-0.55, -0.83, 0]; pullLen = 0.8;
    }
    s.visible = t < 0.72;
    if (d.handed) return;
    const spin = -Math.PI * (v === 2 ? 6 : 2) * ease(seg(t, pull1, 0.84));
    disc.visible = t >= pull0;
    // 마지막: 플래터 위 0.12에서 똑바로 내려앉음(handed에서 rotation.y를 읽으므로 Euler로 둔다)
    if (t >= 0.76) { disc.position.copy(wp(0, REC_Y + 0.12 - easeIn(seg(t, 0.76, 0.84)) * 0.12, 0)); disc.rotation.set(0, spin, 0); return; }
    // 슬리브 속 자리(슬리브 면 바로 뒤, 같은 방향). 뽑는 동안 슬리브는 멈춰 있으므로 pull1 전의 자세를 기억해 둔다
    if (t < pull1 || !d.sp) { d.sp = s.position.clone(); d.sq = s.quaternion.clone(); }
    _n.copy(_Z).applyQuaternion(d.sq); _u.set(pullDir[0], pullDir[1], pullDir[2]).applyQuaternion(d.sq);
    const out = d.sp.clone().addScaledVector(_n, -0.02).addScaledVector(_u, pullLen * ease(seg(t, pull0, pull1)));
    _q1.copy(d.sq).multiply(_qx);
    if (t < pull1) { disc.position.copy(out); disc.quaternion.copy(_q1); return; }
    const k = ease(seg(t, pull1, 0.76)), dst = wp(0, REC_Y + 0.12, 0);
    if (v === 2) {
      const r0 = Math.hypot(out.x - dst.x, out.z - dst.z), a0 = Math.atan2(out.z - dst.z, out.x - dst.x), r = r0 * (1 - k), a = a0 - k * Math.PI * 1.6;
      disc.position.set(dst.x + Math.cos(a) * r, lerp(out.y, dst.y, k) + Math.sin(k * Math.PI) * 0.12, dst.z + Math.sin(a) * r);
    } else {
      disc.position.lerpVectors(out, dst, k); disc.position.y += Math.sin(k * Math.PI) * (v === 3 ? 0.35 : 0.15);
    }
    _q2.setFromAxisAngle(_Y, spin);
    disc.quaternion.slerpQuaternions(_q1, _q2, k);
    if (v === 3) disc.quaternion.premultiply(_q3.setFromAxisAngle(_X, Math.PI * 2 * k));
    if (v === 2) disc.quaternion.premultiply(_q3.setFromAxisAngle(_Z, Math.sin(k * Math.PI) * 0.35));
  }

  // 판 뒤집기(3초): 톤암이 쉼 자리로 · 플래터가 섬 → 판을 들어 → 옆으로 뒤집어(모서리가 보일 때 면을 바꿔 그림) → 내려놓음
  function stepFlip(now) {
    const f = flip, t = D._fk != null ? D._fk : clamp01((now - f.t0) / 3000); // D._fk: 화면 확인용으로 시점 고정(0~1)
    if (!record) { flip = null; f.res(); return; }
    const up = ease(seg(t, 0.2, 0.4)) - easeIn(seg(t, 0.74, 0.9));
    if (!f.s1 && t > 0.2) { f.s1 = true; D.onSound && D.onSound('flipside'); }
    record.position.y = REC_Y + up * 0.17;
    const k = ease(seg(t, 0.38, 0.72));
    if (!f.swapped && k >= 0.5) { f.swapped = true; if (label) label = { ...label, side: f.to }; labelKey = ''; applyLabel(); }
    record.rotation.z = k * Math.PI - (f.swapped ? Math.PI : 0);
    if (!f.s2 && t > 0.9) { f.s2 = true; D.onSound && D.onSound('drop'); }
    if (t >= 1) { record.position.y = REC_Y; record.rotation.z = 0; flip = null; applyLabel(); f.res(); }
  }
  function stepDrop(now) {
    const d = drop, T = d.slam ? 1900 : 3000, t = (D._at != null ? D._at : now - d.t0) / T; // D._at: 화면 확인용으로 시점 고정(ms)
    const P = PLATTER, wp = (x, y, z) => new THREE.Vector3(P.x + x, y, P.z + z);
    if (d.old) { const k = seg(t, 0, d.slam ? 0.3 : 0.12); d.old.position.y = REC_Y + easeIn(k) * (d.slam ? 0 : 0.5); d.old.userData.mats.forEach((m) => { m.transparent = true; m.opacity = 1 - k; }); if (k >= 1) { d.old.parent && d.old.parent.remove(d.old); disposeRecord(d.old); d.old = null; } }
    if (!d.slam && d.v) albumPath(d, t, wp);
    else if (!d.slam) {
      const s = d.sleeve, disc = d.disc;
      // 0번(기본) 옆으로 꺼내기. 슬리브: 오른쪽 위에서 들어와 플래터 위 높이 0.55에 머물다 오른쪽으로 빠짐
      const inK = easeOut(seg(t, 0, 0.1)), outK = easeIn(seg(t, 0.5, 0.7));
      s.position.copy(wp(lerp(0.95, 0.4, inK) + outK * 1.3, 0.34 + outK * 0.12, lerp(-0.05, 0.02, inK)));
      s.rotation.set(-Math.PI / 2 + 0.25, 0, lerp(0.5, -0.06, inK) + outK * 0.4);
      s.visible = t < 0.72;
      // 판: 슬리브 속에서 왼쪽으로 빠져나옴 → 플래터 위로 → 내려앉음
      const pullK = ease(seg(t, 0.16, 0.44)), toK = ease(seg(t, 0.44, 0.76)), downK = easeIn(seg(t, 0.76, 0.84));
      const sx = s.position.x - P.x, sz = s.position.z - P.z;
      const px = lerp(sx, sx - 0.75, pullK), pz = sz;
      // 판을 플래터에 붙인 뒤(handed)엔 더 건드리지 않는다. 플래터 안 좌표에 세계 좌표를 넣으면 판이 한쪽으로 쏠려 돈다
      if (!d.handed) {
        disc.position.copy(wp(lerp(px, 0, toK), lerp(lerp(0.328, 0.38, pullK), REC_Y + 0.12, toK) - downK * 0.12, lerp(pz, 0, toK)));
        disc.rotation.set(lerp(-Math.PI / 2 + 0.25 + Math.PI / 2, 0, toK), lerp(0, -Math.PI * 2, ease(seg(t, 0.16, 0.84))), 0);
        disc.visible = t >= 0.16;
      }
    } else {
      const c = d.sleeve, disc = d.disc;
      const fall = seg(t, 0.07, 0.34), bounce = seg(t, 0.34, 0.47), flick = easeIn(seg(t, 0.55, 0.72));
      const y = t < 0.34 ? lerp(2.2, 0.14, easeIn(fall)) : 0.14 + Math.sin(bounce * Math.PI) * 0.07;
      c.position.copy(wp(lerp(-0.9, 0, easeIn(fall)) + flick * 2.2, y + flick * 0.25, lerp(-0.6, 0.02, easeIn(fall)) + flick * 0.3));
      c.rotation.set(-Math.PI / 2 + lerp(-0.9, 0, fall), 0, lerp(-0.7, -0.07, fall) - Math.sin(bounce * Math.PI) * 0.04 + flick * 0.9);
      c.visible = t < 0.74 && t > 0.0;
      if (!d.handed) { disc.visible = t >= 0.34; disc.position.copy(wp(0, REC_Y, 0)); disc.rotation.set(0, lerp(0, -Math.PI * 2, ease(seg(t, 0.34, 0.76))), 0); }
    }
    // 내려앉는 순간: 새 판을 플래터에 붙인다(회전은 지금 플래터 각도 기준 0)
    const hand = d.slam ? 0.76 : 0.84;
    if (t >= hand && !d.handed) {
      d.handed = true;
      const disc = d.disc; scene.remove(disc);
      if (record && record.parent) record.parent.remove(record);
      const ry = disc.rotation.y - parts.platter.rotation.y;
      record = disc; record.position.set(0, REC_Y, 0); record.rotation.set(0, ry, 0); parts.platter.add(record);
      labelKey = d.key; vel = 0;
      kindOn();
      // 장면에 남은 판(옛 판 등)이 있으면 치운다
      for (const o of [...scene.children]) if (o !== d.old && o.userData && o.userData.R) { scene.remove(o); disposeRecord(o); }
    }
    if (t >= 1) { scene.remove(d.sleeve); drop = null; }
  }

  // 판 갈기 준비 중(표지 그림을 기다리는 동안)에는 플래터 위 옛 판 라벨을 바꾸지 않는다
  let preparing = 0;
  // 판 갈기에 쓸 새 판·슬리브를 미리 만들어 둔다(크레이트에서 고른 판). 누르는 순간엔 그리기 없이 바로 시작
  const preKey = (a, slam) => [a.id, discKey(a), slam ? 1 : 0, a.single ? 1 : 0, (a.p || 0) >> 2].join('|');
  let pre = null; // { k, disc, sleeve, L }
  let lastDropV = -1;
  function build(a, slam, img) {
    const L = { name: a.name, artist: a.artist, img: a.img, vc: a.vc || null, single: !!a.single, tracks: a.tracks || null, id: a.id, year: a.year, durs: a.durs || null, tt: a.tt || null, plan: a.plan || null, side: a.side || 0, rel: a.rel || null, gen: a.gen || null, lab: a.lab || '', marks: a.marks, tn: a.tn, mk: a.mk };
    const K = kindOf(L), disc = makeRecord(K);
    drawRecord(disc.userData.R, L, img); if (!img && a.img) loadImg(a.img).then((im) => im && drawRecord(disc.userData.R, L, im));
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(slam ? 1.24 : 1.26, slam ? 1.3 : 1.26, slam ? 0.03 : 0.012), slam ? [side, side, side, side, clipMat(a, img), side] : [side, side, side, side, coverMat(img, a), side]);
    if (K.big) sleeve.scale.set(K.s * 1.04, K.s * 1.04, 1); // 7인치 슬리브(7¼인치)
    // 미리 GPU에 올려 둔다(처음 그릴 때 멈칫하지 않게)
    renderer.initTexture && [disc.userData.R.t, sleeve.material[4].map].forEach((t) => t && renderer.initTexture(t));
    return { disc, sleeve, L };
  }
  D.prebuild = (a, slam) => {
    if (!a) return;
    const k = preKey(a, slam); if (pre && pre.k === k) return;
    const go = (img) => { if (pre && pre.k === k) return; if (pre) disposeRecord(pre.disc); pre = { k, ...build(a, slam, img) }; };
    const im = imgReady.get(a.img); if (im || !a.img) go(im || null); else loadImg(a.img).then(go);
  };
  // 전축일 때: 숨은 턴테이블 판은 모션 없이 바로 바꿔 두고(돌아갈 때 맞는 판), 전축은 실린더 갈기
  function phonoDrop(a, slam) {
    idle = 0; preparing = 0;
    const k = preKey(a, slam), P = pre && pre.k === k ? pre : build(a, slam, imgReady.get(a.img) || null);
    pre = null;
    if (drop) { scene.remove(drop.sleeve); if (!drop.handed) { scene.remove(drop.disc); disposeRecord(drop.disc); } if (drop.old) { scene.remove(drop.old); disposeRecord(drop.old); } drop = null; }
    if (record && record.parent) { record.parent.remove(record); disposeRecord(record); }
    record = P.disc; record.visible = true; record.position.set(0, REC_Y, 0); record.rotation.set(0, 0, 0); parts.platter.add(record);
    label = P.L; labelKey = fullKey(label); kindOn();
    phono.drop(P.L, slam, imgReady.get(a.img) || null);
  }
  D.drop = (a, slam) => {
    bar.newIce && bar.newIce(); // 판을 바꾸면 새 얼음
    if (deckMode === 'phono' && phono) { phonoDrop(a, slam); return; }
    ++preparing; idle = 0; coverT = 0;
    // 판을 가는 도중에 또 갈면(3D가 멈춘 동안 등) 옛 판이 장면에 남아 새 판과 겹쳤다(2026-11-13) → 옛 판은 이어받아 사라지게
    let carry = null;
    if (drop) { scene.remove(drop.sleeve); if (!drop.handed) { scene.remove(drop.disc); disposeRecord(drop.disc); } carry = drop.old; drop = null; }
    const k = preKey(a, slam);
    const P = pre && pre.k === k ? pre : build(a, slam, imgReady.get(a.img) || null);
    pre = null;
    const { disc, sleeve, L } = P;
    scene.add(sleeve); scene.add(disc); sleeve.visible = false; disc.visible = false;
    // 옛 판: 플래터에서 떼어 장면에 두고 사라지게
    let old = null;
    if (record) { old = record; const wpos = new THREE.Vector3(); old.getWorldPosition(wpos); old.parent.remove(old); old.position.copy(wpos); scene.add(old); record = null; }
    if (carry && carry !== old) { if (old) { scene.remove(carry); disposeRecord(carry); } else old = carry; }
    label = L;
    // 앨범은 판 갈기 모션 0~4 중 바로 전과 다른 하나(D._dropV로 고정 가능: 화면 확인용)
    let v = 0;
    if (!slam) { if (D._dropV != null) v = D._dropV; else { do { v = Math.floor(Math.random() * 5); } while (v === lastDropV); } lastDropV = v; }
    drop = { v, t0: performance.now(), slam: !!slam, sleeve, disc, old, handed: false, key: fullKey(L) };
    preparing = 0;
  };
  // prog = 앨범 전체 진행(전축 실린더), sp = 지금 면 안 진행(턴테이블 바늘)
  D.setPlaying = (on, prog, sp) => { playing = !!on; if (Number.isFinite(prog)) progress = prog; sideP = Number.isFinite(sp) ? sp : progress; };
  // 면이 끝남: 바늘이 리드아웃을 지나 잠금 홈을 돈다(index.html이 음악을 멈추고 플래터는 계속 돌게 둔다)
  D.runout = (on) => { runout = !!on; };
  D.inRunout = () => runout;
  // 판 뒤집기: 다 뒤집고 내려놓으면 풀리는 약속. 전축이면 그림만 바꿈
  D.flipSide = (side) => new Promise((res) => {
    runout = false;
    if (deckMode === 'phono' || !record || matchMedia('(prefers-reduced-motion: reduce)').matches) { if (label) { label = { ...label, side }; applyLabel(); } res(); return; }
    if (flip) { const o = flip; flip = null; record.rotation.z = 0; record.position.y = REC_Y; o.res(); }
    flip = { t0: performance.now(), to: side, swapped: false, res }; idle = 0; coverT = 0;
  });
  D.flipping = () => !!flip;
  // 곡이 바뀔 때 그 곡 시작 무음 홈이 빛남(지금 면 곡만). f = 앨범 전체 비율(전축용)
  D.flashTrack = (i, f) => {
    if (deckMode === 'phono' && phono) { if (Number.isFinite(f)) phono.flashGap(f); return; }
    const R = record && record.userData.R, G = R && R.G, rk = recK(); if (!G || !G.st || G.st[i] == null) return;
    const r = rk.r * G.st[i] / 512;
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.006, r + 0.006, 160), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(PLATTER.x, REC_Y + 0.008, PLATTER.z); scene.add(m); fx.gaps.push({ m, t0: performance.now() });
  };
  D.setNight = (on) => { nightT = on ? 1 : 0; };
  // 앨범 대표색: 밤 조명이 그 색을 조금 머금는다
  const warm = new THREE.Color(0xffd8a8), tintC = new THREE.Color(0xffd8a8);
  D.setTint = (hex) => { const h = hex || '#ffd8a8'; if (h === D.setTint.last) return; D.setTint.last = h; poke = performance.now(); tintC.copy(warm).lerp(new THREE.Color(h), 0.45); };
  // 포인트 색(앨범 표지에서 뽑은 색, 없으면 바하마 블루): 카트리지·노브 표시·램프 렌즈·불빛·후광
  D.setAccent = (main, glow) => {
    const k = main + glow; if (k === D.setAccent.last) return; D.setAccent.last = k; poke = performance.now();
    const m = new THREE.Color(main), g = new THREE.Color(glow);
    if (D._cartM) D._cartM.color.copy(m);
    if (D._klM) D._klM.color.copy(m);
    if (D._lens) { D._lens.material.color.copy(g); D._lens.material.emissive.copy(g).multiplyScalar(0.8); }
    if (D._glow) D._glow.color.copy(g);
    if (D._lampHalo) D._lampHalo.material.color.copy(g);
  };
  D.suspend = (on) => { D._off = !!on; renderer.domElement.style.display = on ? 'none' : ''; if (!on) { poke = performance.now(); resize(); } };
  D.grabbing = () => !!grab;
  D.dropping = () => !!drop || !!(phono && phono.dropping());
  D.setLabel = (L) => { label = flip && L ? { ...L, side: flip.swapped ? flip.to : (label && label.side) || 0 } : L; if (!drop && !preparing && !flip && record) applyLabel(); if (phono && !phono.dropping() && !preparing) phono.setLabel(L); };
  D.preload = (url) => { if (url) loadImg(url); };
  // 판 갈기 직전에 불러 옛 판 라벨을 잠근다(drop이 조금 늦게 불려도)
  D.prepare = () => { if (!preparing) preparing = 1; };
  // 앰버 7세그먼트 느낌 표시창: 곡 번호 + 지난 시간
  D.setTime = (txt, no) => {
    const L = ctl.lcd; if (!L) return;
    const s2 = `${no > 0 ? String(no).padStart(2, '0') : '--'} ${txt}`; if (s2 === L.last) return; L.last = s2; poke = performance.now();
    const g = L.g; g.fillStyle = '#0b0906'; g.fillRect(0, 0, 512, 192);
    g.font = '700 118px "JetBrains Mono", monospace'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillStyle = 'rgba(255,150,40,.12)'; g.fillText('88 88:88', 256, 100);
    g.shadowColor = 'rgba(255,150,40,.9)'; g.shadowBlur = 18; g.fillStyle = '#ffae42'; g.fillText(s2, 256, 100); g.shadowBlur = 0;
    L.t.needsUpdate = true;
  };
  D.shake = () => { shakeT = performance.now(); };
  D._dbg = () => ({ scene, parts, record, cam });
  D.setVolume = (v) => { if (!dragCtl) volume = v; };
  D.flashGap = (f) => {
    if (deckMode === 'phono' && phono) { phono.flashGap(f); return; }
    const rk = recK(), gO = rk.r * rk.go / 512, gI = rk.r * rk.gi / 512;
    const r = gO - Math.min(1, Math.max(0, f)) * (gO - gI);
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.006, r + 0.006, 160), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(PLATTER.x, REC_Y + 0.008, PLATTER.z); scene.add(m); fx.gaps.push({ m, t0: performance.now() });
  };
  D.coverOpen = () => { idle = 0; coverT = 0; };
  D.cue = (m) => { cue = m || null; idle = 0; coverT = 0; poke = performance.now(); if (m === 'spin') press(ctl.start); };
  D.brush = () => { if (deckMode === 'phono') return; brushT0 = performance.now(); poke = brushT0; };
  // 깨우기: 판 갈기·흔들기·홈 빛·덮개 열기. 라벨·색·시간창은 실제로 바뀔 때만, 재생·조명·볼륨은 calm 조건이 본다
  for (const k of ['drop', 'shake', 'flashGap', 'flashTrack', 'coverOpen', 'flipSide', 'runout']) {
    const f = D[k]; D[k] = (...a) => { poke = performance.now(); return f(...a); };
  }
  for (const ev of ['pointerdown', 'pointermove', 'wheel']) el.addEventListener(ev, () => { poke = touchAt = performance.now(); }, { passive: true });
  init();
}
