<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { settings } from '../lib/settings.svelte';
  import { closeCore, minCore, coreBack } from '../desktop/wm.svelte';
  import { ROUTES, type Route } from './periplus/routes';
  import Explorer from './periplus/Explorer.svelte';
  import * as au from './periplus/audio';

  const reduce = settings.reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let view = $state<'intro' | 'atlas' | 'walk'>('intro');
  let route = $state<Route | null>(null);
  let wipe = $state(false);

  function toAtlas() { if (view === 'intro') { view = 'atlas'; au.tick(1200, 0.04); } }
  function open(r: Route) {
    if (r.locked) return;
    au.whoosh(); wipe = true;
    setTimeout(() => { route = r; view = 'walk'; }, reduce ? 50 : 520);
    setTimeout(() => (wipe = false), reduce ? 120 : 1150);
  }
  function back() { au.tick(900, 0.05); wipe = true; setTimeout(() => { view = 'atlas'; route = null; }, reduce ? 50 : 420); setTimeout(() => (wipe = false), reduce ? 120 : 900); }

  onMount(() => { const t = setTimeout(toAtlas, reduce ? 300 : 3400); const k = (e: KeyboardEvent) => { if (view === 'intro') toAtlas(); }; addEventListener('keydown', k); return () => { clearTimeout(t); removeEventListener('keydown', k); }; });
  $effect(() => { if (view === 'walk') { if (coreBack.go !== back) coreBack.go = back; } else if (coreBack.go === back) coreBack.go = null; });
  onDestroy(() => { if (coreBack.go === back) coreBack.go = null; au.dispose(); });
</script>

<div class="pp" data-nolb data-pp-view={view}>
  {#if view === 'intro'}
    <button type="button" class="intro" onclick={toAtlas} aria-label="Başla">
      <div class="mark">
        <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="r1"/><circle cx="60" cy="60" r="38" class="r2"/><path d="M60 8v20M60 92v20M8 60h20M92 60h20" class="r3"/><path d="M60 30l7 30-7 30-7-30z" class="nd"/></svg>
      </div>
      <h1>PERIPLUS</h1>
      <p>Qorves Sokak Atlası · yürünebilir panoramalar</p>
      <small>devam etmek için tıkla</small>
    </button>
  {/if}

  {#if view === 'atlas'}
    <div class="atlas">
      <header>
        <div class="brand"><b>PERIPLUS</b><span>Qorves Sokak Atlası</span></div>
        <nav><button type="button" onclick={() => minCore()}>KÜÇÜLT</button><button type="button" class="out" onclick={() => closeCore()}>ÇIK</button></nav>
      </header>
      <section class="lead">
        <h2>Bir yer seç, içine yürü.</h2>
        <p>Her durak birkaç metre ileride. Etrafına bak, okları takip et, beğendiğin kareyi kartpostal yap.</p>
      </section>
      <div class="grid">
        {#each ROUTES as r, i (r.id)}
          {#if r.locked}
            <div class="pc locked" style:--acc={r.accent} style:animation-delay="{i * 120}ms" aria-disabled="true">
              <div class="ph"><img src={r.cover} alt="" loading="eager" /><span class="stamp lock">ARŞİVDE · GELİŞTİRİLİYOR</span></div>
              <div class="tx">
                <div class="pl">{r.place}</div>
                <h3>{r.title}</h3>
                <p>{r.blurb}</p>
                <div class="meta"><span>{r.nodes.length} durak</span><span>Arşivde</span></div>
                <div class="tags">{#each r.tags as t}<i>{t}</i>{/each}</div>
              </div>
            </div>
          {:else}
            <button type="button" class="pc" style:--acc={r.accent} style:animation-delay="{i * 120}ms" onclick={() => open(r)}>
              <div class="ph"><img src={r.cover} alt="" loading="eager" /><span class="stamp">{r.system.toUpperCase()}</span></div>
              <div class="tx">
                <div class="pl">{r.place}</div>
                <h3>{r.title}</h3>
                <p>{r.blurb}</p>
                <div class="meta"><span>{r.nodes.length} durak</span><span>Tehlike {r.danger}</span><span>{r.time}</span></div>
                <div class="tags">{#each r.tags as t}<i>{t}</i>{/each}</div>
              </div>
            </button>
          {/if}
        {/each}
        {#if !ROUTES.some((r) => !r.locked)}
          <div class="pc soon"><div class="tx"><div class="pl">Yakında</div><h3>Yeni rotalar hazırlanıyor</h3><p>Qorves'un sokakları ve güzel yerleri yakında buraya eklenecek. Yeni bir konum üzerinde çalışıyoruz.</p></div></div>
        {/if}
      </div>
    </div>
  {/if}

  {#if view === 'walk' && route}
    <Explorer {route} {reduce} onexit={back} />
  {/if}

  {#if wipe}<div class="wipe"><i></i></div>{/if}
</div>

<style>
  .pp{position:absolute;inset:0;background:#12110f;color:#efe9dc;overflow:hidden;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .intro{position:absolute;inset:0;border:0;background:radial-gradient(ellipse at 50% 40%,#25211b,#0d0c0a 70%);color:inherit;font:inherit;cursor:pointer;display:grid;place-content:center;justify-items:center;gap:14px}
  .mark svg{width:120px;height:120px}
  .mark circle,.mark path{fill:none;stroke:#efe9dc;stroke-width:1.4}
  .r1{stroke-dasharray:330;stroke-dashoffset:330;animation:dr 1.6s .2s cubic-bezier(.6,0,.2,1) forwards}
  .r2{stroke-dasharray:240;stroke-dashoffset:240;animation:dr 1.4s .6s cubic-bezier(.6,0,.2,1) forwards;opacity:.5}
  .r3{opacity:0;animation:fi .6s 1.2s forwards}
  .mark .nd{fill:#d9a441;stroke:none;transform-origin:60px 60px;opacity:0;animation:nd 1.6s 1.1s cubic-bezier(.2,.8,.2,1) forwards}
  @keyframes dr{to{stroke-dashoffset:0}}
  @keyframes fi{to{opacity:1}}
  @keyframes nd{0%{opacity:0;transform:rotate(-200deg) scale(.4)}70%{opacity:1;transform:rotate(12deg) scale(1)}100%{opacity:1;transform:rotate(0)}}
  .intro h1{margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:54px;letter-spacing:.42em;padding-left:.42em;opacity:0;animation:up 1s 1.4s forwards}
  .intro p{margin:0;font-size:11px;letter-spacing:.3em;color:#bfb6a3;opacity:0;animation:up 1s 1.8s forwards}
  .intro small{margin-top:30px;font-size:9px;letter-spacing:.3em;color:#7a7263;opacity:0;animation:up 1s 2.6s forwards}
  @keyframes up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  .atlas{position:absolute;inset:0;overflow:auto;background:#efe9dc;color:#1b1a17;animation:fi2 .6s ease}
  @keyframes fi2{from{opacity:0}to{opacity:1}}
  .atlas header{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:16px 28px;background:#efe9dc;border-bottom:1px solid #cfc6b3}
  .brand b{font-family:Georgia,serif;font-weight:400;font-size:20px;letter-spacing:.38em}
  .brand span{margin-left:14px;font-size:10px;letter-spacing:.22em;color:#7a7263}
  nav{display:flex;gap:8px}
  nav button{font:inherit;font-size:10px;letter-spacing:.18em;background:none;border:1px solid #bdb39f;color:#1b1a17;padding:6px 10px;cursor:pointer}
  nav button:hover{background:#1b1a17;color:#efe9dc}
  .lead{padding:42px 28px 10px;max-width:760px}
  .lead h2{margin:0 0 8px;font-family:Georgia,serif;font-weight:400;font-size:36px}
  .lead p{margin:0;font-family:Georgia,serif;font-size:15px;color:#4a453c;line-height:1.5}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:26px;padding:28px}
  .pc{all:unset;cursor:pointer;background:#f8f4ea;box-shadow:0 1px 0 #cfc6b3,0 14px 30px -18px rgba(0,0,0,.35);display:flex;flex-direction:column;transition:transform .25s,box-shadow .25s;animation:cardin .6s both cubic-bezier(.2,.8,.2,1)}
  @keyframes cardin{from{opacity:0;transform:translateY(16px) rotate(-.6deg)}to{opacity:1;transform:none}}
  .pc:hover{transform:translateY(-4px) rotate(-.4deg);box-shadow:0 1px 0 #cfc6b3,0 22px 40px -18px rgba(0,0,0,.45)}
  .ph{position:relative;margin:12px 12px 0;aspect-ratio:16/10;overflow:hidden;background:#222}
  .ph img{width:100%;height:100%;object-fit:cover;display:block;transition:transform 6s ease}
  .pc:hover .ph img{transform:scale(1.08)}
  .stamp{position:absolute;right:10px;top:10px;font-size:9px;letter-spacing:.24em;padding:6px 8px;border:1.5px solid var(--acc);color:#fff;background:rgba(0,0,0,.35);transform:rotate(4deg)}
  .tx{padding:14px 16px 18px}
  .pl{font-size:9px;letter-spacing:.26em;color:#7a7263;text-transform:uppercase}
  .tx h3{margin:6px 0 8px;font-family:Georgia,serif;font-weight:400;font-size:24px}
  .tx p{margin:0 0 12px;font-family:Georgia,serif;font-size:13.5px;line-height:1.5;color:#3d3932}
  .meta{display:flex;gap:14px;font-size:10px;letter-spacing:.12em;color:#5d574c}
  .tags{display:flex;gap:6px;margin-top:10px}.tags i{font-style:normal;font-size:9px;letter-spacing:.14em;padding:3px 6px;border:1px solid #cfc6b3}
  .locked{cursor:not-allowed;filter:grayscale(.55);opacity:.78}
  .locked:hover{transform:none;box-shadow:0 1px 0 #cfc6b3,0 14px 30px -18px rgba(0,0,0,.35)}
  .locked:hover .ph img{transform:none}
  .stamp.lock{border-color:#e8dcc2;letter-spacing:.18em}
  .soon{cursor:default;background:transparent;box-shadow:none;border:1px dashed #bdb39f}
  .soon:hover{transform:none;box-shadow:none}
  .wipe{position:absolute;inset:0;z-index:50;pointer-events:none}
  .wipe i{position:absolute;inset:0;background:#0d0c0a;animation:wp 1.1s cubic-bezier(.6,0,.3,1) forwards}
  @keyframes wp{0%{clip-path:circle(0% at 50% 50%)}45%{clip-path:circle(75% at 50% 50%)}55%{clip-path:circle(75% at 50% 50%);opacity:1}100%{clip-path:circle(75% at 50% 50%);opacity:0}}
</style>
