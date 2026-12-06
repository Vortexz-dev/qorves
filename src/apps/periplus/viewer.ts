// PERIPLUS panorama viewer: one sphere, two textures, crossfade + directional zoom on step.
import * as THREE from 'three';

const VS = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FS = `
precision highp float;
varying vec3 vDir;
uniform sampler2D tA; uniform sampler2D tB;
uniform float mixT; uniform float zA; uniform float zB; uniform vec3 H;
uniform float vSpan; uniform vec3 topA; uniform vec3 botA; uniform vec3 topB; uniform vec3 botB;
uniform float grade; uniform float time; uniform float rotB;
const float PI = 3.141592653589793;
vec3 samp(sampler2D t, vec3 d, vec3 top, vec3 bot, float rot){
  float yaw = atan(d.x, -d.z) + rot;            // 0 = forward (-Z), + = right
  float pitch = asin(clamp(d.y, -1.0, 1.0));
  float u = fract(0.5 + yaw / (2.0*PI));
  float u2 = fract(u + 0.5) - 0.5;         // seam-free twin for derivatives
  float v = 0.5 + pitch / vSpan;           // vSpan = vertical radians covered by image
  vec2 du = vec2(dFdx(u), dFdy(u)); vec2 du2 = vec2(dFdx(u2), dFdy(u2));
  vec2 g = dot(du, du) < dot(du2, du2) ? du : du2;
  vec2 uv = vec2(u, clamp(v, 0.002, 0.998));
  vec3 c = textureGrad(t, uv, vec2(g.x, dFdx(v)), vec2(g.y, dFdy(v))).rgb;
  float fe = 0.10;
  if (v > 1.0 - fe) c = mix(c, top, smoothstep(1.0 - fe, 1.0 + 0.25, v));
  if (v < fe) c = mix(c, bot, smoothstep(fe, -0.25, v));
  return c;
}
void main(){
  vec3 d = normalize(vDir);
  vec3 dA = normalize(mix(d, H, zA));
  vec3 dB = normalize(mix(d, H, zB));
  vec3 a = samp(tA, dA, topA, botA, 0.0);
  vec3 b = samp(tB, dB, topB, botB, rotB);
  vec3 c = mix(a, b, mixT);
  // subtle film grade
  float l = dot(c, vec3(0.299,0.587,0.114));
  c = mix(c, c*vec3(1.02,1.0,0.97), grade);
  c = mix(vec3(l), c, 1.0 + 0.06*grade);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export interface PanoHandle {
  setNode(url: string, instant?: boolean): Promise<void>;
  step(url: string, moveYaw: number, ms?: number, turn?: number): Promise<void>;
  look(yaw: number, pitch?: number): void;
  get yaw(): number; get pitch(): number; get fov(): number;
  project(yaw: number, pitch: number): { x: number; y: number; vis: boolean };
  setFov(f: number): void;
  snapshot(): string;
  dispose(): void;
}

const V_SPAN = (112.5 * Math.PI) / 180;
const loader = new THREE.TextureLoader();
const cache = new Map<string, Promise<{ tex: THREE.Texture; top: THREE.Color; bot: THREE.Color }>>();

function edgeColors(img: HTMLImageElement) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 32, 32);
  const avg = (y0: number, y1: number) => { const d = g.getImageData(0, y0, 32, y1 - y0).data; let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace); };
  return { top: avg(0, 2), bot: avg(30, 32) };
}

export function loadTex(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 8; tex.generateMipmaps = true;
      return { tex, ...edgeColors(tex.image as HTMLImageElement) };
    });
    cache.set(url, p);
  }
  return p;
}
export function preload(urls: string[]) { urls.forEach((u) => void loadTex(u).catch(() => cache.delete(u))); }

export function createViewer(host: HTMLElement, opts: { reduce?: boolean; onframe?: () => void } = {}): PanoHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
  const blank = new THREE.DataTexture(new Uint8Array([10, 10, 12, 255]), 1, 1); blank.needsUpdate = true;
  const u = {
    tA: { value: blank as THREE.Texture }, tB: { value: blank as THREE.Texture }, mixT: { value: 0 }, zA: { value: 0 }, zB: { value: 0 },
    H: { value: new THREE.Vector3(0, 0, -1) }, vSpan: { value: V_SPAN }, grade: { value: 1 }, time: { value: 0 }, rotB: { value: 0 },
    topA: { value: new THREE.Color(0.1, 0.1, 0.12) }, botA: { value: new THREE.Color(0.05, 0.05, 0.05) },
    topB: { value: new THREE.Color(0.1, 0.1, 0.12) }, botB: { value: new THREE.Color(0.05, 0.05, 0.05) },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, side: THREE.BackSide, depthWrite: false });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 96, 64), mat));

  let yaw = 0, pitch = 0, fov = 72, tYaw = 0, tPitch = 0, tFov = 72;
  const P_MAX = 0.42; // ~35° clamp keeps the faded poles mostly out of view
  let anim: { t0: number; ms: number; res: () => void; zoom: number; turn: number } | null = null;

  function resize() { const w = host.clientWidth || 1, h = host.clientHeight || 1; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  // drag look
  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
  const el = renderer.domElement;
  const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, yaw: tYaw, pitch: tPitch }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; };
  const move = (e: PointerEvent) => { if (!drag) return; const k = (fov / (host.clientHeight || 1)) * (Math.PI / 180); tYaw = drag.yaw - (e.clientX - drag.x) * k; tPitch = Math.max(-P_MAX, Math.min(P_MAX, drag.pitch + (e.clientY - drag.y) * k)); };
  const up = () => { drag = null; el.style.cursor = 'grab'; };
  const wheel = (e: WheelEvent) => { e.preventDefault(); tFov = Math.max(34, Math.min(90, tFov + Math.sign(e.deltaY) * 6)); };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false });
  el.style.cursor = 'grab';

  let raf = 0; let last = performance.now();
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const k = 1 - Math.exp(-dt * 12);
    yaw += (tYaw - yaw) * k; pitch += (tPitch - pitch) * k; fov += (tFov - fov) * k;
    if (anim) {
      const x = Math.min(1, (now - anim.t0) / anim.ms); const e = ease(x);
      u.mixT.value = Math.min(1, Math.max(0, (e - 0.12) / 0.7));
      u.zA.value = anim.zoom * e; u.zB.value = anim.zoom * 0.55 * (1 - e);
      if (x >= 1) { yaw -= anim.turn; tYaw -= anim.turn; u.rotB.value = 0; u.tA.value = u.tB.value; u.topA.value.copy(u.topB.value); u.botA.value.copy(u.botB.value); u.mixT.value = 0; u.zA.value = 0; u.zB.value = 0; const r = anim.res; anim = null; r(); }
    }
    u.time.value = now / 1000;
    cam.fov = fov; cam.updateProjectionMatrix();
    cam.rotation.set(0, 0, 0); cam.rotation.order = 'YXZ'; cam.rotation.y = -yaw; cam.rotation.x = pitch;
    renderer.render(scene, cam);
    opts.onframe?.();
  }
  raf = requestAnimationFrame(frame);

  const dirOf = (yw: number, pt = 0) => new THREE.Vector3(Math.sin(yw) * Math.cos(pt), Math.sin(pt), -Math.cos(yw) * Math.cos(pt));
  const tmp = new THREE.Vector3();

  return {
    async setNode(url) {
      const t = await loadTex(url);
      u.tA.value = t.tex; u.topA.value.copy(t.top); u.botA.value.copy(t.bot); u.mixT.value = 0;
    },
    async step(url, moveYaw, ms = 900, turn = 0) {
      const t = await loadTex(url);
      if (anim) { const r = anim.res; anim = null; r(); }
      u.tB.value = t.tex; u.topB.value.copy(t.top); u.botB.value.copy(t.bot);
      u.H.value.copy(dirOf(moveYaw)); u.rotB.value = -turn;
      if (opts.reduce) ms = 260;
      await new Promise<void>((res) => { anim = { t0: performance.now(), ms, res, zoom: opts.reduce ? 0 : 0.34, turn }; });
    },
    look(y, p) { tYaw = y; if (p !== undefined) tPitch = p; },
    get yaw() { return yaw; }, get pitch() { return pitch; }, get fov() { return fov; },
    setFov(f) { tFov = f; },
    project(yw, pt) { tmp.copy(dirOf(yw, pt)).multiplyScalar(5); tmp.project(cam); const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2; return { x: (tmp.x * 0.5 + 0.5) * host.clientWidth, y: (-tmp.y * 0.5 + 0.5) * host.clientHeight, vis }; },
    snapshot() { return renderer.domElement.toDataURL('image/jpeg', 0.92); },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); mat.dispose(); renderer.dispose(); el.remove(); },
  };
}
