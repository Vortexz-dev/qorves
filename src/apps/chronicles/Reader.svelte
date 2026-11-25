<script lang="ts">
  import { onMount } from 'svelte';
  import type { Chronicle } from '../../lib/chronicles';
  import { KEY_LABEL } from '../../lib/knowledge';
  import { idByName, kb } from '../../lib/kb.svelte';
  import { openTag } from '../../lib/tags.svelte';
  import Txt from './Txt.svelte';
  import { cs } from './audio';
  let { c, prev, next, go, total }: { c: Chronicle; prev: Chronicle | null; next: Chronicle | null; go: (id: string, fwd: boolean) => void; total: number } = $props();
  const kl = (k?: string) => (k ? KEY_LABEL[k] ?? k : '');
  const storyKey = (s: string) => /^\{(k\.[a-z.]+)\}\s*/.exec(s)?.[1];
  const storyTxt = (s: string) => s.replace(/^\{k\.[a-z.]+\}\s*/, '');
  const SECS = $derived([
    ['story', 'HİKÂYE', c.story.length], ['events', 'ÖNEMLİ OLAYLAR', c.events.length], ['chars', 'KARAKTERLER', c.chars.length],
    ['npcs', "NPC'LER", c.npcs.length], ['loot', 'GANİMET', c.loot.length], ['threads', 'AÇIK KONULAR', c.threads.length],
  ].filter((x) => x[2]) as [string, string, number][]);
  let cur = $state('story'), scroller: HTMLDivElement;
  // önceki bölümde: daktilo
  let typed = $state(0);
  const recap = $derived(c.recap || prev?.teaser || '');
  // görünür olunca açılan öğeler: eylem (use:rv) sonradan gelen kilitli öğeleri de yakalar
  let rvo: IntersectionObserver | null = null, so: IntersectionObserver | null = null;
  const getRvo = () => (rvo ??= new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const el = e.target as HTMLElement; el.classList.add('seen'); if (el.dataset.k) cs.decrypt(); rvo!.unobserve(el); } }, { threshold: 0.15 }));
  const getSo = () => (so ??= new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) cur = (e.target as HTMLElement).dataset.s!; }, { rootMargin: '-30% 0px -60% 0px' }));
  function rv(node: HTMLElement) { getRvo().observe(node); return { destroy: () => rvo?.unobserve(node) }; }
  function sec(node: HTMLElement) { getSo().observe(node); return { destroy: () => so?.unobserve(node) }; }
  onMount(() => {
    let i = 0; const iv = setInterval(() => { i += 2; typed = i; if (i % 6 === 0) cs.type(); if (i >= recap.length) clearInterval(iv); }, 16);
    return () => { clearInterval(iv); rvo?.disconnect(); so?.disconnect(); };
  });
  const jump = (s: string) => { cs.section(); const el = scroller.querySelector(`[data-s="${s}"]`) as HTMLElement | null; if (el) scroller.scrollTo({ top: el.offsetTop - 96, behavior: 'smooth' }); };
  const fmtD = (ms: number) => new Date(ms).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' });
  const lootBy = $derived(Object.entries(c.loot.reduce((m, l) => ((m[l.who] = (m[l.who] ?? 0) + (l.bk ?? 0)), m), {} as Record<string, number>)).filter(([, v]) => v));
  const lootSum = $derived(c.loot.reduce((s, l) => s + (l.bk ?? 0), 0));
  let shownSum = $state(0);
  function countUp(el: HTMLElement) {
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect(); if (!lootSum) return; cs.coin(); const t0 = performance.now(); const f = (t: number) => { const p = Math.min(1, (t - t0) / 900); shownSum = Math.round(lootSum * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { root: scroller, threshold: 0.4 });
    io.observe(el); return { destroy: () => io.disconnect() };
  }
  const mono = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toLocaleUpperCase('tr');
  const codex = (n: string) => (kb.ready ? idByName(n) : undefined);
</script>

<div class="rd" bind:this={scroller}>
  <header class="hero">
    <div class="big" aria-hidden="true">{String(c.n).padStart(2, '0')}</div>
    <div class="meta mono"><span>SESSION {c.n}</span><i></i><span>{fmtD(c.date)}</span><i></i><span>{c.campaignName}</span><i></i><span>BÖLÜM {c.n} / {total}</span>{#if c.status === 'draft'}<b class="draft">TASLAK · YALNIZ DM</b>{/if}</div>
    <h2 class="glitch" data-text={c.title || 'Adsız oturum'}>{c.title || 'Adsız oturum'}</h2>
    {#if c.teaser}<p class="teaser">{c.teaser}</p>{/if}
    {#if recap}
      <div class="recap">
        <span class="rw mono">◀◀ ÖNCEKİ BÖLÜMDE{#if prev} · SESSION {prev.n}{/if}</span>
        <p>{recap.slice(0, typed)}<span class="car" class:done={typed >= recap.length}></span></p>
        {#if prev}<button class="mini mono" onclick={() => go(prev.id, false)} onmouseenter={cs.hover}>Session {prev.n}'i aç ‹</button>{/if}
      </div>
    {/if}
  </header>

  <nav class="sn">{#each SECS as [k, l] (k)}<button class:on={cur === k} onclick={() => jump(k)} onmouseenter={cs.hover}><span class="mono">{l}</span></button>{/each}</nav>

  {#if c.story.length}
    <section data-s="story" use:sec class="story">
      <h3 class="sh mono"><em>01</em>HİKÂYE</h3>
      {#each c.story as p, i (i)}
        {@const k = storyKey(p)}
        {#if k}<div class="rv gate" use:rv data-k={k}><span class="gk mono">ŞİFRE ÇÖZÜLDÜ · {kl(k)}</span><p><Txt t={storyTxt(p)} /></p></div>
        {:else}<p class="rv" use:rv class:first={i === 0}><Txt t={p} /></p>{/if}
      {/each}
    </section>
  {/if}

  {#if c.events.length}
    <section data-s="events" use:sec>
      <h3 class="sh mono"><em>02</em>ÖNEMLİ OLAYLAR</h3>
      <ol class="ev">{#each c.events as e, i (i)}<li class="rv" use:rv class:gate={!!e.key} data-k={e.key} style:--i={i}><span class="t mono">{e.t || String(i + 1).padStart(2, '0')}</span><div><Txt t={e.x} />{#if e.key}<span class="gk mono">{kl(e.key)}</span>{/if}</div></li>{/each}</ol>
    </section>
  {/if}

  {#if c.chars.length}
    <section data-s="chars" use:sec>
      <h3 class="sh mono"><em>03</em>KARAKTER GELİŞİMİ</h3>
      <div class="cards">{#each c.chars as ch, i (i)}
        {@const id = codex(ch.name)}
        <article class="rv card" use:rv class:gate={!!ch.key} data-k={ch.key} style:--i={i}>
          <div class="hx"><span>{mono(ch.name)}</span></div>
          <div class="cb"><h4>{#if id}<button class="nm" onclick={() => { cs.click(); openTag(id); }}>{ch.name} <small class="mono">CODEX ›</small></button>{:else}{ch.name}{/if}</h4><p><Txt t={ch.x} /></p>{#if ch.key}<span class="gk mono">{kl(ch.key)}</span>{/if}</div>
        </article>{/each}</div>
    </section>
  {/if}

  {#if c.npcs.length}
    <section data-s="npcs" use:sec>
      <h3 class="sh mono"><em>04</em>TANIŞILAN NPC'LER</h3>
      <div class="npcs">{#each c.npcs as n, i (i)}
        {@const id = codex(n.name)}
        <article class="rv npc" use:rv class:gate={!!n.key} data-k={n.key} style:--i={i}>
          <header>{#if id}<button class="nm" onclick={() => { cs.click(); openTag(id); }}>{n.name}</button>{:else}<b>{n.name}</b>{/if}{#if n.role}<span class="mono role">{n.role}</span>{/if}</header>
          <p><Txt t={n.x} /></p>{#if n.key}<span class="gk mono">{kl(n.key)}</span>{/if}
        </article>{/each}</div>
    </section>
  {/if}

  {#if c.loot.length}
    <section data-s="loot" use:sec>
      <h3 class="sh mono"><em>05</em>GANİMET VE PARA</h3>
      <div class="ledger rv" use:rv>
        {#each c.loot as l, i (i)}<div class="lr" class:gate={!!l.key}><span class="who">{l.who}</span><span class="it"><Txt t={l.item} />{#if l.key} <span class="gk mono">{kl(l.key)}</span>{/if}</span><span class="bk mono" class:neg={(l.bk ?? 0) < 0}>{l.bk !== undefined ? (l.bk > 0 ? '+' : '') + l.bk.toLocaleString('tr-TR') + ' BK' : '—'}</span></div>{/each}
        {#if lootSum}<div class="lr sum" use:countUp><span class="who mono">TOPLAM</span><span class="it">{#each lootBy as [w, v] (w)}<em class="mono">{w} {v > 0 ? '+' : ''}{v.toLocaleString('tr-TR')}</em>{/each}</span><span class="bk mono">{shownSum.toLocaleString('tr-TR')} BK</span></div>{/if}
      </div>
    </section>
  {/if}

  {#if c.threads.length}
    <section data-s="threads" use:sec>
      <h3 class="sh mono"><em>06</em>AÇIK KONULAR</h3>
      <ul class="th">{#each c.threads as t, i (i)}<li class="rv" use:rv class:done={t.done} class:gate={!!t.key} data-k={t.key} style:--i={i}><i></i><span><Txt t={t.x} />{#if t.key} <span class="gk mono">{kl(t.key)}</span>{/if}</span><b class="mono">{t.done ? 'ÇÖZÜLDÜ' : 'AÇIK'}</b></li>{/each}</ul>
    </section>
  {/if}

  <footer class="pn">
    {#if prev}<button onclick={() => go(prev.id, false)} onmouseenter={cs.hover}><span class="mono">◀◀ SESSION {prev.n}</span><b>{prev.title || 'Adsız'}</b></button>{:else}<span></span>{/if}
    {#if next}<button class="nx" onclick={() => go(next.id, true)} onmouseenter={cs.hover}><span class="mono">SESSION {next.n} ▶▶</span><b>{next.title || 'Adsız'}</b></button>{/if}
  </footer>
</div>

<style>
  .rd{position:absolute;inset:0;overflow:auto;background:linear-gradient(90deg,rgba(6,5,8,.78) 0,rgba(6,5,8,.55) 55%,rgba(6,5,8,.15) 100%);padding:0 clamp(24px,5vw,80px) 80px;scroll-behavior:smooth;scrollbar-width:thin;scrollbar-color:rgba(255,176,74,.4) transparent;mask-image:linear-gradient(to bottom,transparent 0,transparent 38px,#000 64px);-webkit-mask-image:linear-gradient(to bottom,transparent 0,transparent 38px,#000 64px)}
  .hero{position:relative;padding:86px 0 26px}
  .big{position:absolute;right:0;top:40px;font-family:var(--f-disp);font-weight:900;font-size:clamp(160px,22vw,320px);line-height:1;color:transparent;-webkit-text-stroke:1.5px rgba(255,176,74,.32);letter-spacing:-.04em;pointer-events:none;animation:bigIn 1.1s cubic-bezier(.2,.8,.2,1) both}
  @keyframes bigIn{from{transform:translateX(60px);opacity:0;-webkit-text-stroke-color:#fff}}
  .meta{display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:11px;letter-spacing:.26em;color:#ffb04a}.meta i{width:4px;height:4px;background:#ff3c8c;transform:rotate(45deg)}
  .draft{font-weight:400;color:#04050a;background:#fcee0a;padding:2px 8px;letter-spacing:.2em}
  h2{position:relative;margin:14px 0 10px;font-family:var(--f-disp);font-weight:800;font-size:clamp(30px,3.6vw,54px);letter-spacing:.04em;color:#fff4e4;max-width:18em;line-height:1.08;text-shadow:0 0 28px rgba(255,140,60,.35);animation:tIn .9s .1s cubic-bezier(.2,.8,.2,1) both}
  @keyframes tIn{0%{clip-path:inset(0 100% 0 0);filter:blur(6px)}60%{clip-path:inset(0 0 0 0)}100%{filter:none}}
  .glitch::before,.glitch::after{content:attr(data-text);position:absolute;inset:0;pointer-events:none;opacity:0}
  .glitch::before{color:#ff3c8c;animation:gl1 6s 1.2s infinite}.glitch::after{color:#00f0ff;animation:gl2 6s 1.2s infinite}
  @keyframes gl1{0%,93%,100%{opacity:0;transform:none}94%{opacity:.8;transform:translate(-3px,1px);clip-path:inset(20% 0 55% 0)}96%{opacity:.6;transform:translate(2px,-1px);clip-path:inset(60% 0 10% 0)}}
  @keyframes gl2{0%,93%,100%{opacity:0;transform:none}94.5%{opacity:.7;transform:translate(3px,0);clip-path:inset(40% 0 35% 0)}96.5%{opacity:.5;transform:translate(-2px,1px);clip-path:inset(5% 0 80% 0)}}
  .teaser{font-size:19px;line-height:1.5;color:#d9c7b0;max-width:46em;margin:0 0 22px}
  .recap{position:relative;max-width:820px;padding:16px 20px 14px 22px;background:linear-gradient(90deg,rgba(255,176,74,.09),rgba(255,60,140,.03) 60%,transparent);border-left:2px solid #ffb04a;clip-path:polygon(0 0,calc(100% - 18px) 0,100% 18px,100% 100%,0 100%)}
  .rw{font-size:11px;letter-spacing:.32em;color:#ff7aa8;display:block;margin-bottom:6px;animation:blink 1.6s steps(2) 3}
  @keyframes blink{50%{opacity:.3}}
  .recap p{margin:0;font-size:16.5px;line-height:1.6;color:#efe3d3;min-height:1.6em}
  .car{display:inline-block;width:.55em;height:1em;background:#ffb04a;vertical-align:-2px;margin-left:2px;animation:blink .8s steps(2) infinite}.car.done{opacity:.4}
  .mini{margin-top:10px;background:none;border:1px solid rgba(255,176,74,.4);color:#ffb04a;font-size:10.5px;letter-spacing:.2em;padding:4px 10px;cursor:var(--cur-p)}.mini:hover{background:#ffb04a;color:#120a06}
  .sn{position:sticky;top:46px;z-index:3;display:flex;gap:4px;flex-wrap:wrap;padding:10px 0;margin:6px 0 10px;background:linear-gradient(rgba(6,5,8,.92),rgba(6,5,8,.75));backdrop-filter:blur(6px);border-bottom:1px solid rgba(255,176,74,.18)}
  .sn button{background:none;border:0;padding:6px 12px;color:#8f8a86;font-size:11px;letter-spacing:.22em;position:relative;cursor:var(--cur-p)}
  .sn button::after{content:'';position:absolute;left:12px;right:12px;bottom:0;height:2px;background:#ffb04a;transform:scaleX(0);transition:transform .25s;box-shadow:0 0 8px #ffb04a}
  .sn button.on{color:#fff}.sn button.on::after{transform:scaleX(1)}.sn button:hover{color:#ffcf8a}
  section{padding:22px 0 18px;scroll-margin-top:100px}
  .sh{display:flex;align-items:center;gap:12px;font-size:12px;letter-spacing:.34em;color:#ffb04a;margin:0 0 18px;font-weight:400}
  .sh em{font-style:normal;color:#04050a;background:#ffb04a;padding:1px 6px;letter-spacing:.1em}
  .sh::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,rgba(255,176,74,.45),transparent)}
  .rv{opacity:0;transform:translateY(16px);transition:opacity .6s cubic-bezier(.2,.8,.2,1),transform .6s cubic-bezier(.2,.8,.2,1);transition-delay:calc(var(--i,0) * 60ms)}
  :global(.rv.seen){opacity:1!important;transform:none!important}
  .story p{font-size:18px;line-height:1.75;color:#e9e1d6;max-width:44em;margin:0 0 18px}
  .story p.first::first-letter{float:left;font-family:var(--f-disp);font-weight:800;font-size:64px;line-height:.9;margin:6px 12px 0 0;color:#ffb04a;text-shadow:0 0 22px rgba(255,140,60,.6)}
  .gate{position:relative;border:1px solid rgba(0,240,255,.35);background:linear-gradient(135deg,rgba(0,240,255,.06),rgba(255,60,242,.04));padding:14px 16px;max-width:44em;margin:0 0 18px}
  :global(.gate.seen)::before{content:'';position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(0,240,255,.35),transparent);animation:dec 1s ease-out forwards;pointer-events:none}
  @keyframes dec{from{transform:translateX(-100%)}to{transform:translateX(100%);opacity:0}}
  .gate p{margin:6px 0 0}
  .gk{display:inline-block;font-size:9.5px;letter-spacing:.24em;color:#00f0ff;border:1px solid rgba(0,240,255,.4);padding:1px 6px;margin-top:6px}
  .ev{list-style:none;margin:0;padding:0 0 0 18px;border-left:1px solid rgba(255,176,74,.3);max-width:52em}
  .ev li{position:relative;display:grid;grid-template-columns:70px 1fr;gap:14px;padding:10px 0 12px;font-size:16px;line-height:1.55;color:#e6ded3}
  .ev li::before{content:'';position:absolute;left:-23px;top:16px;width:9px;height:9px;background:#120a06;border:2px solid #ffb04a;transform:rotate(45deg);box-shadow:0 0 10px rgba(255,176,74,.8)}
  .ev li.gate{padding:12px 14px;margin:6px 0}.ev li.gate::before{border-color:#00f0ff;left:-37px}
  .ev .t{font-size:12px;color:#ffb04a;letter-spacing:.12em;padding-top:3px}
  .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}
  .card{display:grid;grid-template-columns:64px 1fr;gap:14px;padding:16px;background:linear-gradient(160deg,rgba(255,176,74,.07),rgba(10,8,12,.6));border:1px solid rgba(255,176,74,.22);clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px));transition:transform .25s,border-color .25s}
  .card:hover{transform:translateY(-3px);border-color:rgba(255,176,74,.6)}
  .card.gate{max-width:none;margin:0}
  .hx{width:64px;height:72px;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);background:linear-gradient(160deg,#ffb04a,#ff3c8c);display:grid;place-items:center}
  .hx span{width:60px;height:68px;clip-path:inherit;background:#120a10;display:grid;place-items:center;font-family:var(--f-disp);font-weight:800;font-size:20px;color:#ffcf8a}
  .cb h4{margin:2px 0 6px;font-family:var(--f-disp);font-size:16px;letter-spacing:.08em;color:#fff}
  .cb p,.npc p{margin:0;font-size:15px;line-height:1.55;color:#d9d0c4}
  .nm{background:none;border:0;padding:0;font:inherit;color:#fff;cursor:var(--cur-p)}.nm small{font-size:9px;color:#ffb04a;letter-spacing:.2em;margin-left:4px}.nm:hover{color:#ffcf8a}
  .npcs{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
  .npc{padding:14px;border:1px solid rgba(255,60,140,.25);background:rgba(255,60,140,.04)}.npc.gate{max-width:none;margin:0}
  .npc header{display:flex;align-items:baseline;gap:8px;margin-bottom:6px;flex-wrap:wrap}.npc header b,.npc header .nm{font-family:var(--f-disp);font-size:14.5px;letter-spacing:.06em;color:#fff}
  .role{font-size:9.5px;letter-spacing:.2em;color:#ff7aa8}
  .ledger{max-width:820px;border:1px solid rgba(255,176,74,.25)}
  .lr{display:grid;grid-template-columns:150px 1fr 140px;gap:12px;padding:9px 14px;border-bottom:1px solid rgba(255,176,74,.1);font-size:15px;align-items:center}
  .lr.gate{max-width:none;margin:0;border-left:0;border-right:0;border-top:0}
  .who{color:#ffcf8a;font-weight:600}.bk{text-align:right;color:#7dffb0;font-size:14px}.bk.neg{color:#ff7aa8}
  .lr.sum{background:rgba(255,176,74,.08)}.lr.sum .who{letter-spacing:.3em;font-size:11px}.lr.sum .bk{font-size:18px;color:#fff;text-shadow:0 0 12px rgba(125,255,176,.6)}
  .lr.sum em{font-style:normal;font-size:11px;color:#bfae98;margin-right:12px}
  .th{list-style:none;margin:0;padding:0;max-width:820px;display:flex;flex-direction:column;gap:8px}
  .th li{display:grid;grid-template-columns:14px 1fr auto;gap:14px;align-items:center;padding:11px 14px;border:1px solid rgba(255,176,74,.22);font-size:15.5px;color:#e6ded3}
  .th li.gate{max-width:none;margin:0}
  .th i{width:10px;height:10px;border:2px solid #ffb04a;transform:rotate(45deg);animation:pls 1.8s infinite}
  @keyframes pls{50%{box-shadow:0 0 12px #ffb04a}}
  .th b{font-size:10px;letter-spacing:.24em;color:#ffb04a}
  .th li.done{opacity:.6}.th li.done>span{text-decoration:line-through;text-decoration-color:rgba(125,255,176,.6)}.th li.done i{border-color:#7dffb0;background:#7dffb0;animation:none}.th li.done b{color:#7dffb0}
  .pn{display:flex;justify-content:space-between;gap:16px;margin-top:40px;padding-top:20px;border-top:1px solid rgba(255,176,74,.2)}
  .pn button{display:flex;flex-direction:column;gap:4px;align-items:flex-start;background:none;border:1px solid rgba(255,176,74,.25);padding:12px 18px;color:#fff;cursor:var(--cur-p);min-width:240px;transition:all .2s}
  .pn button.nx{align-items:flex-end;margin-left:auto}
  .pn button span{font-size:10.5px;letter-spacing:.24em;color:#ffb04a}.pn button b{font-family:var(--f-disp);font-size:14px;letter-spacing:.06em}
  .pn button:hover{background:rgba(255,176,74,.1);border-color:#ffb04a}
</style>
