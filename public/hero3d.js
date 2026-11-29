// The phone on the bench: a 3D phone that opens into the parts the shop repairs.
// Colours come from the CSS tokens; the legend links in the HTML carry all content without it.
// three@0.170.0 (same version as package.json), self-hosted so the site's CSP (script-src 'self') allows it.
import * as THREE from './vendor/three.module.min.js';

const stage = document.getElementById('bench');
const legend = [...document.querySelectorAll('.parts a[data-part]')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
// data-mode="whole" keeps the phone closed (phones, contest); data-focus="<part>" rests on one repair.
const whole = stage?.dataset.mode === 'whole';
const focus = stage?.dataset.focus || null;

// Resolve a CSS custom property (oklch) to a THREE.Color through a 1px canvas.
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function token(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  probe.clearRect(0, 0, 1, 1); probe.fillStyle = v; probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return new THREE.Color(r / 255, g / 255, b / 255);
}

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

if (stage && webglOK()) init();

function slab(w, h, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -d / 2);
  return g;
}

function crackTexture(ink) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024;
  const g = c.getContext('2d');
  g.strokeStyle = `rgb(${ink.r * 255 | 0},${ink.g * 255 | 0},${ink.b * 255 | 0})`;
  g.lineWidth = 1.6; g.lineCap = 'round';
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ox = 330, oy = 300;
  for (let i = 0; i < 14; i++) {
    let a = (i / 14) * Math.PI * 2 + rnd() * 0.4, x = ox, y = oy;
    g.beginPath(); g.moveTo(x, y);
    const len = 6 + (rnd() * 8 | 0);
    for (let k = 0; k < len; k++) { a += (rnd() - 0.5) * 0.6; x += Math.cos(a) * (30 + rnd() * 40); y += Math.sin(a) * (30 + rnd() * 40); g.lineTo(x, y); }
    g.globalAlpha = 0.55 + rnd() * 0.4; g.stroke();
  }
  for (let ring = 1; ring <= 2; ring++) {
    g.beginPath(); g.globalAlpha = 0.35;
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2, rr = ring * 38 + rnd() * 14; const x = ox + Math.cos(a) * rr, y = oy + Math.sin(a) * rr; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function init() {
  const C = {
    paper: token('--color-paper'), paper2: token('--color-paper-2'), paper3: token('--color-paper-3'),
    ink: token('--color-ink'), ink2: token('--color-ink-2'), muted: token('--color-muted'),
    rule: token('--color-rule'), rule2: token('--color-rule-2'), accent: token('--color-accent'),
  };

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0, 21);

  scene.add(new THREE.AmbientLight(C.ink, 0.55));
  const key = new THREE.DirectionalLight(C.ink, 1.6); key.position.set(6, 8, 10); scene.add(key);
  const rim = new THREE.DirectionalLight(C.accent, 0.5); rim.position.set(-8, -2, -6); scene.add(rim);

  const phone = new THREE.Group();
  scene.add(phone);

  const parts = {}; // name -> { group, edges[], home, open, nudge }
  function part(name, mesh, home, open) {
    const group = new THREE.Group(); group.add(mesh); phone.add(group);
    const edges = [], meshes = [];
    mesh.traverse((m) => {
      if (!m.isMesh) return;
      meshes.push(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: C.rule2.clone(), transparent: true, opacity: 0.9 }));
      m.add(e); edges.push(e);
      m.userData.part = name;
    });
    parts[name] = { group, edges, meshes, home: new THREE.Vector3(...home), open: new THREE.Vector3(...open), nudge: 0, nudgeTo: 0 };
    return parts[name];
  }
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, ...o });

  // back glass
  part('back', new THREE.Mesh(slab(3, 6.2, 0.06, 0.42), mat(C.paper2, { roughness: 0.3 })), [0, 0, -0.22], [0, 0, -2.9]);

  // camera module, on the back
  const cam = new THREE.Group();
  const plate = new THREE.Mesh(slab(1.25, 1.25, 0.1, 0.28), mat(C.paper3));
  cam.add(plate);
  [[-0.27, 0.27], [-0.27, -0.27], [0.27, 0.0]].forEach(([x, y]) => {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 32), mat(C.paper, { metalness: 0.6, roughness: 0.2 }));
    lens.rotation.x = Math.PI / 2; lens.position.set(x, y, -0.08); cam.add(lens);
  });
  cam.position.set(-0.72, 2.28, 0);
  part('camera', cam, [0, 0, -0.3], [0, 0, -4.1]);

  // frame
  part('frame', new THREE.Mesh(slab(3.04, 6.24, 0.32, 0.44), mat(C.paper3, { metalness: 0.7, roughness: 0.35 })), [0, 0, 0], [0, 0, 0]);

  // logic board with chips, the part water damage reaches
  const board = new THREE.Group();
  board.add(new THREE.Mesh(slab(2.5, 2.1, 0.05, 0.12), mat(C.paper2)));
  [[-0.6, 0.3, 0.7, 0.5], [0.45, 0.4, 0.5, 0.5], [0.4, -0.5, 0.9, 0.35], [-0.7, -0.55, 0.4, 0.3]].forEach(([x, y, w, h]) => {
    const chip = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), mat(C.paper, { metalness: 0.2 }));
    chip.position.set(x, y, 0.06); board.add(chip);
  });
  board.position.set(0, 1.75, 0);
  part('board', board, [0, 0, 0.14], [0, 0, 1.55]);

  // battery
  const bat = new THREE.Mesh(slab(2.45, 3.3, 0.14, 0.12), mat(C.paper3, { metalness: 0.15, roughness: 0.7 }));
  bat.position.set(0, -1.05, 0);
  part('battery', bat, [0, 0, 0.12], [0, 0, 2.8]);

  // charging port, slides out of the bottom edge
  const port = new THREE.Mesh(slab(0.78, 0.16, 0.18, 0.07), mat(C.paper, { metalness: 0.8, roughness: 0.25 }));
  port.position.set(0, -3.05, 0);
  part('port', port, [0, 0, 0], [0, -1.3, 0.2]);

  // display and cover glass, the crack fades when the screen is repaired
  part('display', new THREE.Mesh(slab(2.92, 6.12, 0.05, 0.4), mat(C.paper, { roughness: 0.2, metalness: 0.1 })), [0, 0, 0.22], [0, 0, 4.0]);
  const crack = crackTexture(C.ink2);
  const glassMat = new THREE.MeshPhysicalMaterial({ color: C.paper3, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, map: crack });
  part('screen', new THREE.Mesh(slab(3, 6.2, 0.05, 0.42), glassMat), [0, 0, 0.3], [0, 0, 5.3]);
  parts.display.alias = 'screen';

  // keep the spread inside the frame
  for (const p of Object.values(parts)) p.open.multiplyScalar(0.68);

  // pose
  const baseRot = new THREE.Euler(-0.16, 0.95, 0.05);
  phone.rotation.copy(baseRot);
  phone.position.set(0, -0.2, 0);

  // state
  let t = whole ? 1 : reduce ? 1 : 0, active = undefined, crackFade = 1, crackTo = 1, start = 0;
  if (whole) for (const p of Object.values(parts)) p.open.copy(p.home);
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let dirty = true, visible = true;

  function setActive(name) {
    if (name == null) name = focus;
    if (name === active) return;
    active = name;
    for (const [n, p] of Object.entries(parts)) {
      const on = n === name || p.alias === name;
      p.nudgeTo = on && n !== 'frame' ? 1 : 0;
      p.edges.forEach((e) => { e.material.color.copy(on ? C.accent : C.rule2); e.material.opacity = name && !on ? 0.3 : 0.9; });
      p.meshes.forEach((m) => { if (m.material.emissive && !m.material.transparent) { m.material.emissive.copy(C.accent); m.material.emissiveIntensity = on ? 0.14 : 0; } });
    }
    crackTo = name === 'screen' ? 0 : 1;
    legend.forEach((a) => a.classList.toggle('is-active', a.dataset.part === name));
    stage.style.cursor = name && name !== focus ? 'pointer' : '';
    dirty = true;
  }
  setActive(focus);

  legend.forEach((a) => {
    a.addEventListener('pointerenter', () => setActive(a.dataset.part));
    a.addEventListener('focus', () => setActive(a.dataset.part));
    a.addEventListener('pointerleave', () => setActive(null));
    a.addEventListener('blur', () => setActive(null));
  });

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(phone.children, true).find((h) => h.object.isMesh);
    if (!hit) return null;
    let o = hit.object; while (o && !o.userData.part) o = o.parent;
    const n = o?.userData.part;
    return n === 'display' ? 'screen' : n === 'back' || n === 'frame' ? null : n;
  }
  stage.addEventListener('pointermove', (ev) => {
    const r = stage.getBoundingClientRect();
    pointer.tx = ((ev.clientX - r.left) / r.width - 0.5) * 2;
    pointer.ty = ((ev.clientY - r.top) / r.height - 0.5) * 2;
    if (ev.pointerType === 'mouse' && !whole) setActive(pick(ev));
    dirty = true;
  });
  stage.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; setActive(null); dirty = true; });
  stage.addEventListener('click', (ev) => {
    if (whole) return;
    const n = pick(ev); if (!n || n === focus) return;
    const link = legend.find((a) => a.dataset.part === n); if (link) location.href = link.href;
  });

  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const narrow = width / height < 1.1;
    camera.position.z = narrow ? 24 : 20;
    baseRot.y = narrow ? 0.62 : 0.95;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); }).observe(stage);

  const ease = (x) => 1 - Math.pow(1 - x, 3);
  let last = performance.now(), raf = 0;
  function loop() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    let moving = false;
    const step = (cur, to, k) => { const d = to - cur; if (Math.abs(d) > 0.001) moving = true; return Math.abs(d) < 0.001 ? to : cur + d * Math.min(1, k * dt); };

    if (t < 1) { if (!start) start = now; t = Math.min(1, (now - start) / 1800); moving = true; }
    if (!reduce) { pointer.x = step(pointer.x, pointer.tx, 4); pointer.y = step(pointer.y, pointer.ty, 4); }
    crackFade = step(crackFade, crackTo, reduce ? 60 : 6);
    glassMat.opacity = 0.3 + 0.25 * crackFade;
    const want = crackFade > 0.02 ? crack : null;
    if (glassMat.map !== want) { glassMat.map = want; glassMat.needsUpdate = true; }

    const e = ease(t);
    for (const p of Object.values(parts)) {
      p.nudge = step(p.nudge, p.nudgeTo, reduce ? 60 : 8);
      p.group.position.lerpVectors(p.home, p.open, e);
      const dir = p.open.clone().sub(p.home); if (dir.lengthSq()) p.group.position.addScaledVector(dir.normalize(), p.nudge * 0.45);
    }
    phone.rotation.set(baseRot.x + pointer.y * 0.12, baseRot.y + pointer.x * 0.22, baseRot.z);

    if (moving || dirty) { renderer.render(scene, camera); dirty = false; }
    if (visible && (moving || dirty)) raf = requestAnimationFrame(frame);
    else raf = 0;
  }
  // re-enter the loop on any input
  ['pointermove', 'pointerleave'].forEach((ev) => stage.addEventListener(ev, () => { if (!raf) { last = performance.now(); loop(); } }));
  legend.forEach((a) => ['pointerenter', 'pointerleave', 'focus', 'blur'].forEach((ev) => a.addEventListener(ev, () => { if (!raf) { last = performance.now(); loop(); } })));

  loop();
}
