<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { session } from '../lib/session.svelte';
  import { settings } from '../lib/settings.svelte';
  import { wm, closeCore, minCore, coreBack } from '../desktop/wm.svelte';
  import { C, markSvg } from './locus/brand';
  import Boot from './locus/boot.svelte';
  import Hub from './locus/hub.svelte';
  import { sceneById, type SceneId } from './locus/registry';
  import { locusOpen } from './locus/open.svelte';
  import * as sfx from './locus/sfx';

  type View = 'boot' | 'hub' | 'trans' | 'scene';
  const consume = locusOpen.scene; locusOpen.scene = '';
  const startScene = consume && sceneById(consume)?.status === 'live' ? (consume as SceneId) : '';
  const reduce = settings.reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const seen = typeof localStorage !== 'undefined' && localStorage.getItem('qv.locus.seen') === '1';
  let view = $state<View>(startScene ? 'trans' : 'boot');
  let sceneId = $state<SceneId | ''>(startScene);
  let transTo = $state<'scene' | 'hub'>(startScene ? 'scene' : 'hub');
  let quality = $state(localStorage.getItem('qv.locus.q') || 'auto');
  let clock = $state('');
  let SceneComp = $state<any>(null);
  let stopAmb: (() => void) | undefined;
  const name = session.user?.username ?? 'yolcu';

  function tickClock() {
    clock = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
  }
  function setQ(q: string) { quality = q; localStorage.setItem('qv.locus.q', q); }

  function booted() {
    try { localStorage.setItem('qv.locus.seen', '1'); } catch { /* */ }
    view = 'hub';
    stopAmb ??= sfx.startHub();
  }

  async function enter(id: SceneId) {
    const s = sceneById(id); if (!s || s.status !== 'live' || !s.load) return;
    transTo = 'scene'; sceneId = id; view = 'trans'; sfx.enter(); stopAmb?.(); stopAmb = undefined;
    const mod = await s.load(); SceneComp = mod.default;
    const wait = reduce ? 200 : 700;
    setTimeout(() => { if (sceneId === id) view = 'scene'; }, wait);
  }

  function backToHub() {
    transTo = 'hub'; view = 'trans'; sfx.shutter();
    const wait = reduce ? 180 : 560;
    setTimeout(() => {
      view = 'hub'; SceneComp = null; sceneId = '';
      stopAmb ??= sfx.startHub();
    }, wait);
  }

  $effect(() => {
    if (view === 'scene') {
      if (coreBack.go !== backToHub) coreBack.go = backToHub;
    } else if (coreBack.go === backToHub) coreBack.go = null;
  });
  $effect(() => { sfx.pause(!!wm.coreMin); });

  onMount(() => {
    tickClock();
    const t = setInterval(tickClock, 15_000);
    if (startScene) void enter(startScene);
    else if (view === 'hub') stopAmb ??= sfx.startHub();
    return () => { clearInterval(t); };
  });
  onDestroy(() => { if (coreBack.go === backToHub) coreBack.go = null; stopAmb?.(); sfx.dispose(); });
</script>

<div class="locus" data-nolb data-locus-view={view} style:--void={C.void} style:--paper={C.paper} style:--accent={C.accent} style:--mute={C.mute} style:--line="#2c2d31">
  {#if view === 'boot'}
    <Boot {name} short={seen} {reduce} ondone={booted} />
  {/if}

  {#if view === 'hub' || (view === 'trans' && transTo === 'scene')}
    <Hub {quality} {clock} onenter={enter} onquality={setQ} />
  {/if}

  {#if (view === 'scene' || (view === 'trans' && transTo === 'hub')) && SceneComp}
    <div class="scene">
      <header class="bar">
        <span class="mk">{@html markSvg(18)}</span>
        <b>LOCUS</b>
        <span class="nm">{sceneById(sceneId)?.title ?? ''}</span>
        <button type="button" class="tb" onclick={backToHub}>HUB'A DÖN</button>
        <button type="button" class="tb" onclick={() => minCore()}>KÜÇÜLT</button>
        <button type="button" class="tb out" onclick={() => closeCore()}>ÇIK</button>
      </header>
      <div class="host"><SceneComp /></div>
    </div>
  {/if}

  {#if view === 'trans'}
    <div class="wipe" class:rev={transTo === 'hub'} data-locus="wipe"><i></i><i></i></div>
  {/if}
</div>

<style>
  .locus{position:absolute;inset:0;background:var(--void);color:var(--paper);overflow:hidden}
  .scene{position:absolute;inset:0;display:flex;flex-direction:column}
  .bar{height:46px;flex:none;display:flex;align-items:center;gap:10px;padding:0 14px;border-bottom:1px solid var(--line);background:var(--void);z-index:6}
  .mk{display:grid;width:18px;height:18px}.mk :global(svg){width:18px;height:18px;display:block}
  .bar b{font-weight:650;letter-spacing:.28em;font-size:12px}
  .nm{margin-left:4px;font-size:11px;letter-spacing:.14em;color:var(--mute);flex:1}
  .tb{margin-left:4px;font:inherit;font-size:10px;letter-spacing:.16em;color:var(--paper);background:none;border:1px solid var(--line);padding:5px 9px;cursor:pointer}
  .tb:hover{border-color:var(--accent);color:var(--accent)}
  .tb.out{margin-left:auto}
  .host{position:relative;flex:1;min-height:0}
  .wipe{position:absolute;inset:0;z-index:30;pointer-events:none;display:flex;flex-direction:column}
  .wipe i{flex:1;background:#0b0c0e;transform-origin:center}
  .wipe i:first-child{animation:shutT .55s cubic-bezier(.6,0,.3,1) forwards;border-bottom:1px solid var(--accent)}
  .wipe i:last-child{animation:shutB .55s cubic-bezier(.6,0,.3,1) forwards}
  .wipe.rev i:first-child{animation:openT .55s cubic-bezier(.2,.7,.2,1) forwards}
  .wipe.rev i:last-child{animation:openB .55s cubic-bezier(.2,.7,.2,1) forwards}
  @keyframes shutT{from{transform:translateY(-100%)}to{transform:none}}
  @keyframes shutB{from{transform:translateY(100%)}to{transform:none}}
  @keyframes openT{from{transform:none}to{transform:translateY(-100%)}}
  @keyframes openB{from{transform:none}to{transform:translateY(100%)}}
</style>
