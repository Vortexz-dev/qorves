<script lang="ts">
  // LOCUS · Demir Kervan kokpiti (M2): pişmiş ışıklı, yürünebilir kokpit + uzun burun + uzay manzarası. Ekranlar canlı gemi kaydından beslenir.
  import { onMount } from 'svelte';
  import { CockpitScene, type SeatInfo } from './engine';
  import { KMOODS, KMOOD_ORDER, type KMood } from './moods';
  import type { ScreenData } from './screens';
  import { watchShip } from '../../../../ship/live';
  import { stats, part, BRAND, chassisOf, startDoc, type ShipDoc, type Engine, type Core } from '../../../../ship/sys';
  import { wm } from '../../../../desktop/wm.svelte';

  let host: HTMLDivElement; let scene: CockpitScene | null = null;
  let ready = $state(false), prog = $state(0), label = $state('BAŞLATILIYOR'), fail = $state('');
  let fps = $state(0), calls = $state(0), tris = $state(0), locked = $state(false), hud = $state(true), help = $state(true);
  let mood = $state<KMood>('park'), seat = $state<SeatInfo>({ near: '', seated: '' });
  const qStore = localStorage.getItem('qv.locus.q'); let quality = $state<'auto' | 'high' | 'low'>(qStore === 'high' || qStore === 'low' ? qStore : 'auto');
  const brand = (id: string) => (BRAND[id] ?? id).replace(/\s*\(.*\)\s*/, '');
  const fmt = (n: number) => n.toLocaleString('tr-TR');
  function toData(d: ShipDoc): Partial<ScreenData> {
    let st; try { st = stats(d); } catch { return {}; }
    const eng = part(d.engine) as Engine | null, core = part(d.core) as Core | null, ch = chassisOf(d);
    return { name: d.name || 'Demir Kervan', chassis: `${ch?.name ?? 'T1 Outrider'}`, engine: eng ? `${brand(eng.brand)} ${eng.model}` : d.engine, core: core ? `${brand(core.brand)} ${core.model}` : d.core,
      armor: st.armor, shield: st.shield, thrust: st.thrust, powerDraw: st.powerDraw, powerOutput: st.powerOutput, skarnit: st.skarnit, skarnitMax: st.skarnitMax, mass: st.mass, maxMass: st.maxMass, cargoUsed: st.cargoUsed, cargoCap: st.cargoCap, warnings: st.warnings };
  }
  const base: ScreenData = { name: 'Demir Kervan', chassis: 'T1 Outrider', engine: 'Anvilheart Twin', core: 'Emberhold', armor: 0, shield: 0, thrust: 0, powerDraw: 0, powerOutput: 1, skarnit: 0, skarnitMax: 1, mass: 0, maxMass: 1, cargoUsed: 0, cargoCap: 1, warnings: [], mood: 'park', moodLabel: KMOODS.park.label, t: 0 };

  onMount(() => {
    const data: ScreenData = { ...base, ...toData(startDoc()) };
    try {
      scene = new CockpitScene(host, {
        progress: (p, l) => { prog = p; label = l; },
        ready: () => (ready = true),
        stats: (f, c, t) => { fps = f; calls = c; tris = t; },
        lock: (on) => { locked = on; if (on) help = false; },
        seat: (s) => (seat = s),
        error: (m) => (fail = m),
      }, { quality, data });
    } catch (e) { fail = String((e as Error)?.message ?? e); }
    if (new URLSearchParams(location.search).has('qc')) (window as unknown as { __kv: unknown }).__kv = scene;
    const stop = watchShip((s) => { if (s) scene?.setData(toData(s)); });
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.key === 'Escape') { if (scene && (scene.locked || performance.now() - scene.lastUnlock < 600)) { e.stopImmediatePropagation(); } return; }
      if (e.code === 'KeyH') hud = !hud;
      else if (/^Digit[1-4]$/.test(e.code)) setMood(KMOOD_ORDER[Number(e.code.slice(5)) - 1]);
    };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); stop(); scene?.dispose(); scene = null; };
  });
  $effect(() => { const m = wm.coreMin; scene?.pauseExt(!!m); });
  function setMood(m: KMood) { mood = m; scene?.setMood(m); }
  function setQ(q: 'auto' | 'high' | 'low') { quality = q; localStorage.setItem('qv.locus.q', q); scene?.setQuality(q); }
  const seatName = (s: string) => (s === 'driver' ? 'SÜRÜCÜ KOLTUĞU' : 'YARDIMCI KOLTUK');
  const accent = $derived(KMOODS[mood].accent);
</script>

<div class="kv" style={`--ac:${accent}`} data-kervan={ready ? 'ready' : 'loading'}>
  <div class="gl" bind:this={host}></div>

  {#if fail}
    <div class="load"><b>Kokpit açılamadı</b><span class="mono">{fail.slice(0, 180)}</span><small>Tarayıcıda donanım hızlandırma (WebGL 2) açık olmalı.</small></div>
  {:else if !ready}
    <div class="load">
      <div class="k mono">DEMİR KERVAN · KOKPİT</div>
      <div class="bar"><i style={`width:${Math.round(prog * 100)}%`}></i></div>
      <div class="l mono"><span>{label}</span><span>%{Math.round(prog * 100)}</span></div>
    </div>
  {/if}

  {#if ready && hud}
    {#if !seat.seated}<div class="cross"></div>{/if}
    <header class="tl">
      <h1>Demir Kervan</h1>
      <div class="sub mono">KOKPİT · T1 OUTRIDER · {KMOODS[mood].hint}</div>
    </header>
    <aside class="tr mono">
      <div class="perf"><b class:warn={fps < 45}>{fps}</b><span>FPS</span><em>{calls} çağrı · {fmt(Math.round(tris / 1000))}k üçgen</em></div>
      <div class="seg">{#each [['auto', 'Oto'], ['high', 'Yüksek'], ['low', 'Düşük']] as [q, l] (q)}<button class:on={quality === q} onclick={() => setQ(q as 'auto' | 'high' | 'low')}>{l}</button>{/each}</div>
    </aside>
    {#if seat.near && !seat.seated}<div class="prompt mono"><kbd>F</kbd> {seatName(seat.near)} · OTUR</div>{/if}
    {#if seat.seated}<div class="prompt mono"><kbd>F</kbd> KALK · {seatName(seat.seated)}</div>{/if}
    <nav class="moods">
      {#each KMOOD_ORDER as m, i (m)}<button class:on={mood === m} style={`--mc:${KMOODS[m].accent}`} onclick={() => setMood(m)}><i></i><span>{KMOODS[m].label}</span><kbd class="mono">{i + 1}</kbd></button>{/each}
    </nav>
    <div class="keys mono"><span><kbd>W A S D</kbd> yürü</span><span><kbd>Shift</kbd> koş</span><span><kbd>Fare</kbd> bak</span><span><kbd>F</kbd> otur / kalk</span><span><kbd>1–4</kbd> mod</span><span><kbd>H</kbd> arayüz</span></div>
    {#if !locked && help}<div class="hint mono">Tıkla: fareyi kilitle (ESC bırakır) · Basılı tutup sürükle: serbest bakış</div>{/if}
  {/if}
  {#if ready && !hud}<div class="hint mono dim">H · arayüzü geri getir</div>{/if}
</div>

<style>
  .kv{position:absolute;inset:0;background:#000;color:#ece8de;overflow:hidden;font-family:inherit}
  .gl{position:absolute;inset:0}
  .mono{font-family:'JetBrains Mono',ui-monospace,monospace}
  .load{position:absolute;inset:0;display:grid;place-content:center;gap:12px;background:#0b0c0e;z-index:5;text-align:left;width:100%;justify-items:center}
  .load .k{font-size:11px;letter-spacing:.32em;color:#8a8a84}
  .load .bar{width:min(380px,70vw);height:2px;background:#2c2d31}.load .bar i{display:block;height:100%;background:#ece8de;transition:width .25s}
  .load .l{width:min(380px,70vw);display:flex;justify-content:space-between;font-size:10px;letter-spacing:.18em;color:#8a8a84}
  .load b{font-size:15px}.load small{color:#8a8a84;font-size:11px}
  .cross{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:rgba(236,232,222,.7);box-shadow:0 0 0 1px rgba(0,0,0,.4);pointer-events:none}
  .tl{position:absolute;left:18px;top:14px;pointer-events:none;text-shadow:0 1px 8px rgba(0,0,0,.8)}
  .tl h1{margin:0;font-size:20px;font-weight:650;letter-spacing:.02em}
  .tl .sub{font-size:10px;letter-spacing:.2em;color:var(--ac);margin-top:3px}
  .tr{position:absolute;right:14px;top:12px;display:grid;gap:6px;justify-items:end}
  .perf{display:flex;align-items:baseline;gap:5px;font-size:10px;color:#a8a49a;text-shadow:0 1px 6px #000}.perf b{font-size:15px;color:#ece8de}.perf b.warn{color:#ffb347}.perf em{font-style:normal;margin-left:6px}
  .seg{display:flex;border:1px solid rgba(236,232,222,.18);background:rgba(11,12,14,.55)}
  .seg button{font:inherit;font-size:10px;letter-spacing:.08em;color:#a8a49a;background:none;border:0;padding:5px 9px;cursor:pointer}.seg button.on{color:#0b0c0e;background:#ece8de}
  .prompt{position:absolute;left:50%;top:calc(50% + 34px);transform:translateX(-50%);font-size:11px;letter-spacing:.16em;color:#ece8de;background:rgba(11,12,14,.6);border:1px solid rgba(236,232,222,.2);padding:6px 10px;pointer-events:none;white-space:nowrap}
  kbd{font-family:inherit;font-size:10px;border:1px solid rgba(236,232,222,.35);padding:1px 5px;margin-right:4px;color:#ece8de}
  .moods{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:6px}
  .moods button{display:flex;align-items:center;gap:7px;font:inherit;font-size:11px;color:#d8d4ca;background:rgba(11,12,14,.6);border:1px solid rgba(236,232,222,.14);padding:7px 10px;cursor:pointer}
  .moods button i{width:7px;height:7px;border-radius:50%;background:var(--mc);opacity:.55}
  .moods button.on{border-color:var(--mc);color:#fff}.moods button.on i{opacity:1;box-shadow:0 0 8px var(--mc)}
  .moods kbd{margin:0 0 0 2px;opacity:.6}
  .keys{position:absolute;left:18px;bottom:18px;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:10px;color:#a8a49a;max-width:300px;text-shadow:0 1px 6px #000}
  .hint{position:absolute;left:50%;top:64px;transform:translateX(-50%);font-size:10.5px;letter-spacing:.08em;color:#d8d4ca;background:rgba(11,12,14,.55);padding:6px 10px;pointer-events:none}.hint.dim{opacity:.6;top:auto;bottom:14px}
  @media (max-width:900px){.keys{display:none}.moods button span{display:none}}
</style>
