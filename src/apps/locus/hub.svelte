<script lang="ts">
  import { C, markSvg, wordmarkSvg, SUB } from './brand';
  import { SCENES, coverUrl, type SceneCard, type SceneId } from './registry';
  import * as sfx from './sfx';
  import { audio } from '../../lib/sfx';
  import { closeCore, minCore } from '../../desktop/wm.svelte';

  let { quality, clock, onenter, onquality }: {
    quality: string; clock: string;
    onenter: (id: SceneId) => void;
    onquality: (q: string) => void;
  } = $props();
  let q = $state(quality);

  let sel = $state(0);
  let muted = $state(audio.muted);
  let bad = $state<Record<string, number>>({});
  const imgSrc = (s: SceneCard) => { const u = coverUrl(s); return u && !bad[s.id] ? u : bad[s.id] === 1 ? (s.cover ?? '') : ''; };
  const nLive = SCENES.filter((s) => s.status === 'live').length;
  function tilt(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect();
    el.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    el.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }
  function untilt(e: PointerEvent) { const el = e.currentTarget as HTMLElement; el.style.removeProperty('--mx'); el.style.removeProperty('--my'); }
  const focusable = $derived(SCENES.map((s, i) => ({ s, i })).filter((x) => x.s.status === 'live'));

  function hover() { sfx.tick(); }
  function enter(s: SceneCard) {
    if (s.status !== 'live') { sfx.paper(); return; }
    sfx.enter(); onenter(s.id);
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      const ids = focusable;
      if (!ids.length) return;
      const cur = ids.findIndex((x) => x.i === sel);
      const n = ids[(cur + dir + ids.length) % ids.length];
      sel = n.i; sfx.tick();
    } else if (e.key === 'Enter') enter(SCENES[sel]);
  }
  function toggleMute() { audio.setMuted(!audio.muted); muted = audio.muted; sfx.tick(); }
</script>

<svelte:window onkeydown={key} />

<div class="hub" data-locus="hub" data-nolb style:--void={C.void} style:--panel={C.panel} style:--line={C.line} style:--paper={C.paper} style:--ink={C.ink} style:--mute={C.mute} style:--accent={C.accent}>
  <div class="grid" aria-hidden="true"></div>
  <header class="top">
    <span class="logo">{@html markSvg(22)}</span>
    <span class="wm" aria-label="LOCUS">{@html wordmarkSvg()}</span>
    <span class="sub">{SUB}</span>
    <span class="clock mono">{clock}</span>
    <label class="q">Kalite
      <select bind:value={q} onchange={() => onquality(q)}>
        <option value="auto">Otomatik</option>
        <option value="high">Yüksek</option>
        <option value="low">Düşük</option>
      </select>
    </label>
    <button class="t" onclick={toggleMute} aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}>{muted ? 'SES KAPALI' : 'SES AÇIK'}</button>
    <button class="t" onclick={() => minCore()} title="Küçült">KÜÇÜLT</button>
    <button class="t out" onclick={() => closeCore()}>ÇIK</button>
  </header>

  <main class="stage">
    <div class="head">
      <p class="lead">Bir mekân seç. <span>← → ile gez, Enter ile gir.</span></p>
      <span class="cnt mono">{nLive} MEKÂN AÇIK · {SCENES.length - nLive} YOLDA</span>
    </div>
    <ul class="cards" role="list">
      {#each SCENES as s, i (s.id)}
        <li class="card" class:hero={s.hero} class:soon={s.status !== 'live'} class:sel={sel === i} style:--d="{i * 60}ms">
          <button class="face" data-locus-card={s.id} data-live={s.status === 'live' ? '1' : '0'}
            onmouseenter={() => { sel = i; hover(); }}
            onpointermove={tilt} onpointerleave={untilt}
            onfocus={() => (sel = i)}
            onclick={() => enter(s)}
            aria-disabled={s.status !== 'live'}
            aria-label="{s.title} · {s.status === 'live' ? 'Gir' : s.badge}">
            <div class="cover">
              {#if imgSrc(s)}<img src={imgSrc(s)} alt="" onerror={() => (bad[s.id] = (bad[s.id] ?? 0) + 1)} />
              {:else if s.id === 'kervan'}
                <div class="typo"><em>LİMİT TESTİ</em><b>DEMİR KERVAN</b><span>İÇ MEKÂN</span></div>
              {:else}
                <div class="typo city"><i></i><i></i><i></i><i></i><em>PLAN</em><b>ŞEHİR</b><span>HARİTASI</span></div>
              {/if}
              {#if s.badge}<abbr>{s.badge}</abbr>{/if}
            </div>
            <div class="meta">
              <small>{s.kicker}</small>
              <h2>{s.title}</h2>
              <p>{s.blurb}</p>
              <div class="tags">{#each s.tags as t (t)}<span>{t}</span>{/each}</div>
            </div>
          </button>
        </li>
      {/each}
    </ul>
    <p class="foot mono">Dokunmatik desteklenmez · WASD + fare ile yürünür</p>
  </main>
</div>

<style>
  .hub{position:absolute;inset:0;background:var(--void);color:var(--ink);overflow:hidden;font-family:system-ui,sans-serif}
  .grid{position:absolute;inset:0;pointer-events:none;opacity:.22;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:48px 48px;background-position:center 46px}
  .top{position:absolute;top:0;left:0;right:0;height:46px;display:flex;align-items:center;gap:12px;padding:0 16px;z-index:3;border-bottom:1px solid var(--line);background:var(--void)}
  .logo{display:grid;width:22px;height:22px;flex:none}.logo :global(svg){width:22px;height:22px;display:block}
  .wm{width:108px;height:16px;color:var(--paper);flex:none;display:grid}.wm :global(svg){width:108px;height:16px;display:block}
  .sub{font-size:9px;letter-spacing:.32em;color:var(--mute);white-space:nowrap}
  .clock{margin-left:auto;font-size:11px;letter-spacing:.16em;color:var(--paper)}
  .q{display:flex;align-items:center;gap:6px;font-size:10px;letter-spacing:.14em;color:var(--mute);text-transform:uppercase}
  .q select{background:var(--panel);color:var(--paper);border:1px solid var(--line);font:inherit;letter-spacing:.1em;padding:3px 6px}
  .t{font:inherit;font-size:10px;letter-spacing:.16em;color:var(--paper);background:none;border:1px solid var(--line);padding:5px 9px;cursor:pointer}
  .t:hover{border-color:var(--accent);color:var(--accent)}
  .t.out{border-color:rgba(236,232,222,.28)}
  .stage{position:absolute;inset:46px 0 0;overflow:auto;padding:36px 48px 48px}
  .head{display:flex;align-items:baseline;justify-content:space-between;gap:16px;margin:0 0 28px;border-bottom:1px solid var(--line);padding-bottom:12px}
  .lead{margin:0;font-size:13px;letter-spacing:.06em;color:var(--ink)}.lead span{color:var(--mute);margin-left:8px}
  .cnt{font-size:9.5px;letter-spacing:.26em;color:var(--accent);white-space:nowrap}
  .cards{list-style:none;margin:0;padding:0;display:flex;gap:28px;align-items:stretch}
  .card{width:260px;flex:none;opacity:0;transform:translateY(12px);animation:up .5s ease forwards;animation-delay:var(--d)}
  .card.hero{width:340px}
  .card.hero .meta h2{font-size:19px}
  @keyframes up{to{opacity:1;transform:none}}
  .face{display:flex;flex-direction:column;width:100%;height:100%;background:var(--panel);border:1px solid var(--line);color:inherit;text-align:left;padding:0;cursor:pointer;font:inherit;transition:transform .35s cubic-bezier(.2,.7,.2,1),border-color .2s}
  .face{--mx:0;--my:0;position:relative}
  .card.sel .face,.face:hover,.face:focus-visible{border-color:var(--accent);transform:perspective(900px) rotateY(calc(var(--mx) * 7deg - 1deg)) rotateX(calc(var(--my) * -5deg + .6deg)) translateY(-4px);outline:none;box-shadow:0 18px 40px -18px rgba(0,0,0,.8),0 0 0 1px rgba(236,232,222,.04)}
  .face::after{content:'';position:absolute;left:0;top:0;height:2px;width:0;background:var(--accent);transition:width .45s cubic-bezier(.2,.7,.2,1)}
  .card.sel .face::after{width:100%}
  .card:not(.soon).sel .cover img{transform:scale(1.06) translate(calc(var(--mx) * -6px),calc(var(--my) * -6px))}
  .cover img{transition:transform .9s cubic-bezier(.2,.7,.2,1)}
  .cover::after{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,transparent 55%,rgba(11,12,14,.55));}
  .card.sel:not(.soon) .cover abbr{border-color:var(--accent);color:var(--accent)}
  .card.soon .face{cursor:default}
  .card.soon.sel .face,.card.soon .face:hover{transform:none;border-color:var(--line)}
  .cover{position:relative;aspect-ratio:3/4;background:#101114;overflow:hidden;border-bottom:1px solid var(--line)}
  .cover img{width:100%;height:100%;object-fit:cover;filter:saturate(.85) contrast(1.05)}
  .typo{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:22px 18px 28px;letter-spacing:.18em}
  .typo::before{content:'';position:absolute;inset:14px;border:1px solid rgba(236,232,222,.22);pointer-events:none}
  .typo em{font-style:normal;font-size:9px;letter-spacing:.32em;color:var(--accent);margin-bottom:10px}
  .typo b{font-weight:650;font-size:22px;letter-spacing:.2em;line-height:1.15}
  .typo span{margin-top:6px;font-size:12px;letter-spacing:.28em;color:var(--mute)}
  .typo.city{color:var(--mute)}
  .typo.city i{position:absolute;bottom:38%;width:18%;background:rgba(236,232,222,.12);border:1px solid rgba(236,232,222,.2)}
  .typo.city i:nth-child(1){left:18%;height:22%}.typo.city i:nth-child(2){left:38%;height:32%}.typo.city i:nth-child(3){left:54%;height:18%}.typo.city i:nth-child(4){left:70%;height:26%}
  .cover abbr{position:absolute;top:12px;left:12px;font-size:9px;letter-spacing:.22em;border:1px solid rgba(236,232,222,.35);padding:3px 6px;color:var(--paper);text-decoration:none;background:rgba(11,12,14,.65)}
  .meta{padding:14px 14px 16px}
  .meta small{display:block;font-size:9px;letter-spacing:.28em;color:var(--accent);margin-bottom:6px}
  .meta h2{margin:0 0 8px;font-size:16px;font-weight:650;letter-spacing:.1em}
  .meta p{margin:0 0 12px;font-size:12px;line-height:1.45;color:var(--mute);letter-spacing:.02em}
  .tags{display:flex;flex-wrap:wrap;gap:4px}
  .tags span{font-size:9px;letter-spacing:.16em;border:1px solid var(--line);padding:2px 6px;color:var(--mute)}
  .foot{margin:32px 0 0;font-size:10px;letter-spacing:.16em;color:var(--mute)}
  .card.soon{opacity:0;animation:up .5s ease forwards;animation-delay:var(--d)}
  .card.soon .cover{filter:grayscale(.35) brightness(.85)}
  @media (prefers-reduced-motion:reduce){.card{animation:none;opacity:1;transform:none}.face,.cover img,.face::after{transition:none}}
  @media (max-width:960px){.stage{padding:24px 16px}.cards{flex-wrap:wrap}.card,.card.hero{width:min(320px,100%)}}
</style>
