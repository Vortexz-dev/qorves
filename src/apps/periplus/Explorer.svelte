<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { createViewer, type PanoHandle, type Stop3 } from './viewer3';
  import type { Route, PNode } from './routes';
  import * as au from './audio';

  let { route, reduce = false, onexit }: { route: Route; reduce?: boolean; onexit: () => void } = $props();
  let host: HTMLDivElement;
  let v: PanoHandle | null = null;
  let node = $state.raw<PNode>(route.nodes.find((n) => n.id === route.start) ?? route.nodes[0]);
  let busy = $state(false);
  let ready = $state(false);
  let yawDeg = $state(0);
  let arrows = $state<{ i: number; x: number; y: number; vis: boolean; rot: number; label: string }[]>([]);
  let infoOpen = $state(true);
  let toast = $state('');
  let flash = $state(false);
  let muted = $state(au.isMuted());
  const idx = $derived(route.nodes.indexOf(node));
  const byId = (id: string) => route.nodes.find((n) => n.id === id)!;

  // minimap extents
  const xs = route.nodes.map((n) => n.x), ys = route.nodes.map((n) => n.y);
  const pad = 6, minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad, minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad;
  const sc = Math.min(150 / (maxX - minX), 150 / (maxY - minY));
  const mx = (x: number) => 15 + (x - minX) * sc + (150 - (maxX - minX) * sc) / 2;
  const my = (y: number) => 165 - ((y - minY) * sc + (150 - (maxY - minY) * sc) / 2);
  // node heading on map = direction to next node
  const edges = route.nodes.flatMap((n) => n.links.filter((l) => l.to > n.id).map((l) => [n, byId(l.to)] as const));
  const seen = $state<Record<string, true>>({});

  const s3 = (n: PNode): Stop3 => ({ id: n.id, base: n.base ?? '', wx: n.x, wy: n.y, ez: n.ez ?? 1.65, heading: n.heading, hasDepth: n.hasDepth });
  const pre = (ns: PNode[]) => (v as unknown as { preload?: (x: Stop3[]) => void })?.preload?.(ns.map(s3));
  function onframe() {
    if (!v) return;
    yawDeg = ((v.yaw * 180) / Math.PI) % 360;
    arrows = node.links.map((l, i) => {
      const rel = l.yaw - v!.yaw; const p = v!.project(l.yaw, -0.42);
      return { i, x: p.x, y: p.y, vis: p.vis, rot: (rel * 180) / Math.PI, label: l.label ?? (Math.cos(l.yaw) > 0.5 ? 'İLERİ' : Math.cos(l.yaw) < -0.5 ? 'GERİ' : 'YAN') };
    });
  }

  async function go(li: number) {
    if (busy || !v) return; const l = node.links[li]; if (!l) return;
    busy = true; const next = byId(l.to);
    au.steps(route.surface, reduce ? 1 : 3);
    await v.step(s3(next), l.yaw, reduce ? 260 : 950, next.heading - node.heading);
    node = next; seen[node.id] = true; busy = false;
    pre([node, ...node.links.map((x) => byId(x.to))]);
    if (node.note) { toast = node.note; setTimeout(() => { if (toast === node.note) toast = ''; }, 5200); }
    if (node.links.length === 1) au.tick(980, 0.06);
  }
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    const best = (sg: number) => { let bi = -1, bc = 0.3; node.links.forEach((l, i) => { const c = sg * Math.cos(l.yaw - (v?.yaw ?? 0)); if (c > bc) { bc = c; bi = i; } }); return bi; };
    if (k === 'w' || k === 'arrowup') { const f = best(1); if (f >= 0) void go(f); }
    if (k === 's' || k === 'arrowdown') { const b = best(-1); if (b >= 0) void go(b); }
    if (k === 'a' || k === 'arrowleft') v?.look((v?.yaw ?? 0) - 0.35);
    if (k === 'd' || k === 'arrowright') v?.look((v?.yaw ?? 0) + 0.35);
    if (k === 'i') infoOpen = !infoOpen;
    if (k === 'p') snap();
  }
  function snap() {
    if (!v) return; au.shutter(); flash = true; setTimeout(() => (flash = false), 380);
    const src = v.snapshot(); const img = new Image();
    img.onload = () => {
      const W = 1600, H = Math.round((W * img.height) / img.width), P = 56, B = 150; const c = document.createElement('canvas'); c.width = W + P * 2; c.height = H + P + B;
      const g = c.getContext('2d')!; g.fillStyle = '#efe9dc'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, P, P, W, H);
      g.fillStyle = '#1b1a17'; g.font = '600 34px Georgia, serif'; g.fillText(route.title, P, H + P + 62);
      g.font = '20px ui-monospace, monospace'; g.fillStyle = '#6d665a'; g.fillText(`${route.place.toUpperCase()} · ${route.system.toUpperCase()} · DURAK ${idx + 1}/${route.nodes.length}`, P, H + P + 100);
      g.strokeStyle = route.accent; g.lineWidth = 3; g.beginPath(); g.arc(c.width - P - 60, H + P + 70, 44, 0, Math.PI * 2); g.stroke();
      g.font = '600 15px ui-monospace, monospace'; g.fillStyle = route.accent; g.textAlign = 'center'; g.fillText('PERIPLUS', c.width - P - 60, H + P + 75);
      const a = document.createElement('a'); a.href = c.toDataURL('image/jpeg', 0.9); a.download = `periplus_${route.id}_${node.id}.jpg`; a.click();
    };
    img.src = src;
  }
  function toggleMute() { muted = !muted; au.setMuted(muted); }

  onMount(async () => {
    v = createViewer(host, { reduce, onframe });
    await v.setNode(s3(node)); ready = true; seen[node.id] = true;
    pre([node, ...node.links.map((x) => byId(x.to))]);
    au.startAmbience(route.amb);
    if (node.note) { toast = node.note; setTimeout(() => (toast = ''), 5200); }
    (window as any).__pp = { go, get node() { return node.id; }, v };
    addEventListener('keydown', key);
  });
  onDestroy(() => { removeEventListener('keydown', key); au.stopAmbience(); v?.dispose(); v = null; });
</script>

<div class="ex" style:--acc={route.accent} data-pp-node={node.id}>
  <div class="gl" bind:this={host}></div>
  <div class="vig"></div><div class="grain"></div>
  {#if !ready}<div class="load"><i></i><span>Panorama açılıyor…</span></div>{/if}

  {#each arrows as a (a.i)}
    {#if a.vis}
      <button type="button" class="arw" class:dis={busy} style:left="{a.x}px" style:top="{a.y}px" onclick={() => go(a.i)} aria-label={a.label}>
        <svg viewBox="0 0 64 40" style:transform="rotateX(58deg) rotate({a.rot}deg)"><path d="M6 30L32 8l26 22-9 0L32 18 15 30z"/></svg>
        <em>{a.label}</em>
      </button>
    {/if}
  {/each}

  <header class="top">
    <button type="button" class="back" onclick={onexit}>← ATLAS</button>
    <div class="ttl"><b>{route.title}</b><span>{route.place} · {route.system}</span></div>
    <div class="cmp" title="Yön"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><g style:transform="rotate({-yawDeg}deg)" style:transform-origin="20px 20px"><path d="M20 5l4 15h-8z" class="n"/><path d="M20 35l4-15h-8z"/></g></svg></div>
  </header>

  {#if infoOpen}
    <aside class="card">
      <div class="k">KONUM KARTI</div>
      <h3>{route.place}</h3>
      <dl>
        <dt>Sistem</dt><dd>{route.system}</dd>
        <dt>Sahip</dt><dd>{route.owner}</dd>
        <dt>Tehlike</dt><dd>{route.danger}</dd>
        <dt>Saat</dt><dd>{route.time}</dd>
      </dl>
      <p>{route.blurb}</p>
      <div class="stop">GEZİLEN {String(Object.keys(seen).length).padStart(2, '0')} / {String(route.nodes.length).padStart(2, '0')}</div>
      <div class="bar"><i style:width="{(Object.keys(seen).length / route.nodes.length) * 100}%"></i></div>
    </aside>
  {/if}

  <div class="map">
    <svg viewBox="0 0 180 180">
      <rect x="1" y="1" width="178" height="178" rx="2" class="bg"/>
      {#each edges as [a, b]}<line x1={mx(a.x)} y1={my(a.y)} x2={mx(b.x)} y2={my(b.y)} class="path"/>{/each}
      {#each route.nodes as n (n.id)}<circle cx={mx(n.x)} cy={my(n.y)} r={n === node ? 0 : 2.2} class="dot" class:seen={seen[n.id]}/>{/each}
      <g transform="translate({mx(node.x)},{my(node.y)}) rotate({(node.heading * 180) / Math.PI + yawDeg})">
        <path d="M0 0L-16 -34A38 38 0 0 1 16 -34Z" class="cone"/>
        <circle r="5" class="me"/><circle r="9" class="pulse"/>
      </g>
    </svg>
    <span>{route.nodes.length} durak · {Object.keys(seen).length} gezildi</span>
  </div>

  <div class="tools">
    <button type="button" onclick={() => (infoOpen = !infoOpen)} title="Konum kartı (I)">KART</button>
    <button type="button" onclick={snap} title="Kartpostal (P)">KARTPOSTAL</button>
    <button type="button" onclick={toggleMute} title="Ses">{muted ? 'SES KAPALI' : 'SES AÇIK'}</button>
  </div>
  <div class="hint">Sürükle: bak · Tekerlek: yakınlaş · W/S veya oklar: yürü · P: kartpostal</div>

  {#if toast}<div class="toast">{toast}</div>{/if}
  {#if flash}<div class="flash"></div>{/if}
</div>

<style>
  .ex{position:absolute;inset:0;overflow:hidden;background:#0b0b0c;color:#efe9dc;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .gl{position:absolute;inset:0}
  .vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 50%,transparent 55%,rgba(0,0,0,.42) 100%)}
  .grain{position:absolute;inset:-50%;pointer-events:none;opacity:.07;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");animation:gr 1s steps(6) infinite}
  @keyframes gr{0%{transform:translate(0,0)}20%{transform:translate(-3%,2%)}40%{transform:translate(2%,-3%)}60%{transform:translate(-2%,-1%)}80%{transform:translate(3%,3%)}}
  .load{position:absolute;inset:0;display:grid;place-content:center;gap:12px;justify-items:center;font-size:11px;letter-spacing:.2em;color:#a39b8b}
  .load i{width:120px;height:1px;background:linear-gradient(90deg,transparent,var(--acc),transparent);animation:ld 1.1s ease-in-out infinite}
  @keyframes ld{from{transform:scaleX(.1)}50%{transform:scaleX(1)}to{transform:scaleX(.1)}}
  .arw{position:absolute;transform:translate(-50%,-50%);background:none;border:0;cursor:pointer;padding:0;width:96px;height:80px;display:grid;place-items:center;perspective:300px;z-index:4}
  .arw svg{width:74px;height:46px;transition:transform .2s}
  .arw path{fill:rgba(239,233,220,.86);stroke:rgba(0,0,0,.55);stroke-width:2;filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}
  .arw:hover path{fill:var(--acc)}
  .arw em{position:absolute;bottom:-4px;font-style:normal;font-size:9px;letter-spacing:.24em;opacity:0;transition:opacity .2s;text-shadow:0 1px 3px #000}
  .arw:hover em{opacity:1}
  .arw.dis{pointer-events:none;opacity:.35}
  .top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:16px;padding:14px 18px;background:linear-gradient(#0009,transparent);pointer-events:none}
  .top>*{pointer-events:auto}
  .back,.tools button{font:inherit;font-size:10px;letter-spacing:.2em;color:#efe9dc;background:rgba(15,14,12,.55);border:1px solid rgba(239,233,220,.25);padding:7px 11px;cursor:pointer;backdrop-filter:blur(6px)}
  .back:hover,.tools button:hover{border-color:var(--acc);color:var(--acc)}
  .ttl{display:flex;flex-direction:column;gap:2px;flex:1}
  .ttl b{font-family:Georgia,'Times New Roman',serif;font-weight:500;font-size:20px;letter-spacing:.02em}
  .ttl span{font-size:10px;letter-spacing:.22em;color:#c9c0ad;text-transform:uppercase}
  .cmp svg{width:40px;height:40px}
  .cmp circle{fill:rgba(15,14,12,.5);stroke:rgba(239,233,220,.4)}
  .cmp path{fill:rgba(239,233,220,.55)}.cmp path.n{fill:var(--acc)}
  .card{position:absolute;left:18px;top:78px;width:280px;padding:16px 16px 14px;background:rgba(239,233,220,.94);color:#1b1a17;box-shadow:0 10px 30px rgba(0,0,0,.45);animation:cin .5s cubic-bezier(.2,.8,.2,1)}
  @keyframes cin{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
  .card .k{font-size:9px;letter-spacing:.3em;color:#7a7263}
  .card h3{margin:6px 0 10px;font-family:Georgia,serif;font-weight:500;font-size:21px;line-height:1.15}
  .card dl{display:grid;grid-template-columns:70px 1fr;gap:3px 8px;margin:0 0 10px;font-size:11px}
  .card dt{color:#7a7263;letter-spacing:.08em}.card dd{margin:0}
  .card p{font-family:Georgia,serif;font-size:13px;line-height:1.5;margin:0 0 12px}
  .stop{font-size:10px;letter-spacing:.24em}
  .bar{height:2px;background:#d6cebd;margin-top:6px}.bar i{display:block;height:100%;background:var(--acc);transition:width .6s}
  .map{position:absolute;right:18px;bottom:18px;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
  .map svg{width:180px;height:180px}
  .map .bg{fill:rgba(15,14,12,.62);stroke:rgba(239,233,220,.25)}
  .map .path{fill:none;stroke:rgba(239,233,220,.45);stroke-width:2;stroke-dasharray:3 3}
  .map .dot{fill:rgba(239,233,220,.35)}.map .dot.seen{fill:var(--acc)}
  .map .cone{fill:var(--acc);opacity:.28}
  .map .me{fill:var(--acc);stroke:#0b0b0c;stroke-width:2}
  .map .pulse{fill:none;stroke:var(--acc);animation:pl 1.8s ease-out infinite;transform-origin:0 0}
  @keyframes pl{from{opacity:.9;transform:scale(.6)}to{opacity:0;transform:scale(2.2)}}
  .map span{font-size:9px;letter-spacing:.2em;color:#c9c0ad;text-shadow:0 1px 3px #000}
  .tools{position:absolute;left:18px;bottom:18px;display:flex;gap:8px}
  .hint{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);font-size:10px;letter-spacing:.14em;color:rgba(239,233,220,.6);text-shadow:0 1px 3px #000;pointer-events:none;white-space:nowrap}
  .toast{position:absolute;left:50%;top:84px;transform:translateX(-50%);max-width:520px;text-align:center;font-family:Georgia,serif;font-size:15px;line-height:1.45;padding:10px 18px;background:rgba(15,14,12,.6);border-left:2px solid var(--acc);backdrop-filter:blur(6px);animation:tin .6s ease}
  @keyframes tin{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}
  .flash{position:absolute;inset:0;background:#fff;animation:fl .38s ease-out forwards;pointer-events:none}
  @keyframes fl{from{opacity:.85}to{opacity:0}}
  @media (max-width:900px){.card{display:none}.hint{display:none}}
</style>
