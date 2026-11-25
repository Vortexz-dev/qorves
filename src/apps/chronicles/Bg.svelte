<script lang="ts">
  // Arka plan: perspektif bant ızgarası, yukarı süzülen hafıza parçaları, ara sıra bant bozulması. Küçültülünce/gizliyken durur.
  import { onMount } from 'svelte';
  import { wm } from '../../desktop/wm.svelte';
  let cv: HTMLCanvasElement;
  onMount(() => {
    const x = cv.getContext('2d')!; let W = 0, H = 0, raf = 0, t0 = performance.now(), glitch = 0;
    const G = '01ABCDEFΣΔΛΞΨ#%&/<>[]{}=+-:'.split('');
    type P = { x: number; y: number; z: number; s: string; v: number; w: number; h: number; hue: number };
    const ps: P[] = [];
    const fit = () => { const r = devicePixelRatio > 1.5 ? 1.5 : devicePixelRatio; W = cv.clientWidth; H = cv.clientHeight; cv.width = W * r; cv.height = H * r; x.setTransform(r, 0, 0, r, 0, 0); };
    const spawn = (y?: number): P => ({ x: Math.random() * W, y: y ?? H + 20, z: 0.25 + Math.random() * 0.75, s: Array.from({ length: 2 + (Math.random() * 6) | 0 }, () => G[(Math.random() * G.length) | 0]).join(''), v: 6 + Math.random() * 14, w: 30 + Math.random() * 120, h: 1 + Math.random() * 2, hue: Math.random() < 0.72 ? 32 : Math.random() < 0.5 ? 186 : 320 });
    fit(); for (let i = 0; i < 46; i++) ps.push(spawn(Math.random() * H));
    const ro = new ResizeObserver(fit); ro.observe(cv);
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (wm.coreMin || document.hidden) return;
      const dt = Math.min(0.05, (now - t0) / 1000); t0 = now; const T = now / 1000;
      x.clearRect(0, 0, W, H);
      // ufuk ışıması
      const hz = H * 0.62; const gr = x.createRadialGradient(W * 0.6, hz, 0, W * 0.6, hz, W * 0.7); gr.addColorStop(0, 'rgba(255,150,60,.10)'); gr.addColorStop(0.5, 'rgba(255,60,140,.035)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
      // perspektif ızgara (zemin)
      x.lineWidth = 1;
      for (let i = 0; i < 18; i++) { const p = ((i + (T * 0.35) % 1) / 18); const y = hz + (H - hz) * p * p; x.strokeStyle = `rgba(255,170,80,${0.02 + p * 0.09})`; x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
      for (let i = -14; i <= 14; i++) { x.strokeStyle = 'rgba(0,240,255,.045)'; x.beginPath(); x.moveTo(W * 0.6 + i * 14, hz); x.lineTo(W * 0.6 + i * W * 0.12, H); x.stroke(); }
      // hafıza parçaları
      x.font = '10px "Share Tech Mono", monospace'; x.textBaseline = 'middle';
      for (const p of ps) {
        p.y -= p.v * p.z * dt * 1.4; if (p.y < -30) Object.assign(p, spawn());
        const a = 0.08 + p.z * 0.32, flick = Math.sin(T * 3 + p.x) > 0.96 ? 1.8 : 1;
        x.fillStyle = `hsla(${p.hue},100%,62%,${a * 0.28 * flick})`; x.fillRect(p.x, p.y, p.w * p.z, p.h);
        if (p.z > 0.55) { x.fillStyle = `hsla(${p.hue},100%,72%,${a * 0.5 * flick})`; x.fillText(p.s, p.x, p.y - 7 * p.z); }
      }
      // bant bozulması
      if (glitch <= 0 && Math.random() < 0.004) glitch = 0.28;
      if (glitch > 0) { glitch -= dt; const y = (Math.random() * H) | 0, h = 2 + Math.random() * 18; x.fillStyle = 'rgba(255,190,120,.06)'; x.fillRect(0, y, W, h); x.fillStyle = 'rgba(0,240,255,.05)'; x.fillRect(Math.random() * 40, y + h, W, 1); }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  });
</script>
<canvas bind:this={cv}></canvas>
<div class="grain"></div><div class="scan"></div><div class="vig"></div>
<style>
  canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(0,0,0,.18) 0 1px,transparent 1px 3px);mix-blend-mode:multiply;opacity:.55}
  .vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 60% 45%,transparent 45%,rgba(0,0,0,.72) 100%)}
  .grain{position:absolute;inset:-50%;pointer-events:none;opacity:.07;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");animation:gr 1.2s steps(6) infinite}
  @keyframes gr{0%{transform:translate(0,0)}20%{transform:translate(-4%,3%)}40%{transform:translate(3%,-5%)}60%{transform:translate(-6%,-2%)}80%{transform:translate(5%,4%)}}
</style>
