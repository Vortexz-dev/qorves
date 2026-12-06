<script lang="ts">
  import { onMount } from 'svelte';
  import { appById } from './apps';
  import { wm, closeCore, minCore, coreBack } from './wm.svelte';
  import { ask } from '../lib/confirm.svelte';
  import CoreIntro from './CoreIntro.svelte';
  let { id }: { id: string } = $props();
  const app = $derived(appById(id));
  const mod = $derived(app.load());
  // giriş animasyonu bitene kadar ağır uygulama kurulmaz; böylece giriş takılmadan oynar
  const intro = $derived(id === 'timeline' || id === 'codex' || id === 'starmap' || id === 'gods' || id === 'persona' || id === 'ghoskey' || id === 'ship');
  const gods = $derived(id === 'gods');
  const canMin = $derived(true);
  async function close() { if (gods) { if (await ask('Emin misin?', "God's Eye kapanacak. Sahne kaybolmaz; yeniden açınca kaldığın yerden devam eder. Yalnızca gizlemek için küçült düğmesini kullanabilirsin.", 'Kapat', false)) closeCore(); } else closeCore(); }
  let go = $state(false);
  onMount(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !gods && !wm.coreMin) { if (coreBack.go) coreBack.go(); else closeCore(); } };
    const t = setTimeout(() => (go = true), 1800);
    addEventListener('keydown', k); return () => { clearTimeout(t); removeEventListener('keydown', k); };
  });
</script>

<div class={'core ' + id} class:closing={wm.coreClosing} class:min={wm.coreMin}>
  {#if intro}{#key id}<CoreIntro id={id as 'ship'} ondone={() => (go = true)} />{/key}{:else}<div class="fx"></div>{/if}
  <div class="stage">
    {#if !intro || go}{#await mod then m}<m.default />{:catch e}<div class="fail"><b>Uygulama açılamadı</b><span>Site az önce güncellenmiş olabilir. Sayfayı yenileyince düzelir.</span><small class="mono">{String((e as Error)?.message ?? e).slice(0, 140)}</small><div><button onclick={() => location.reload()}>Yenile</button><button onclick={() => closeCore()}>Masaüstüne dön</button></div></div>{/await}{/if}
  </div>
  <div class="top">
    <span class="t">{app.title}</span><span class="mono k">{gods ? 'CANLI · OTOMATİK KAYIT' : coreBack.go ? 'ESC · GERİ' : 'ESC · ÇIKIŞ'}</span>
    {#if canMin}<button class="m" onclick={minCore} aria-label="Küçült" title="Küçült (görev çubuğuna)"><svg viewBox="0 0 12 12"><path d="M2.5 9h7" stroke="currentColor" stroke-width="1.6"/></svg></button>{/if}
    {#if coreBack.go}<button class="b mono" onclick={() => coreBack.go?.()} aria-label="Geri" title="Geri">‹ Geri</button>{/if}
    <button class="x" onclick={close} aria-label="Kapat"><svg viewBox="0 0 12 12"><path d="m2.5 2.5 7 7m0-7-7 7" stroke="currentColor" stroke-width="1.6"/></svg></button>
  </div>
</div>

<style>
  .core{position:fixed;inset:0;z-index:9500;background:#04050a;overflow:hidden}
  .stage{position:absolute;inset:0;animation:st .7s .35s both}
  .timeline .stage,.codex .stage,.starmap .stage,.gods .stage,.persona .stage,.ghoskey .stage,.ship .stage{animation-delay:.85s}
  @keyframes st{from{opacity:0;transform:scale(1.04);filter:blur(8px)}}
  .top{position:absolute;top:0;left:0;right:0;height:46px;display:flex;align-items:center;gap:14px;padding:0 10px 0 22px;z-index:5;
    background:linear-gradient(rgba(4,5,10,.85),transparent);animation:fd .4s .6s both}
  .t{font-family:var(--f-disp);font-weight:700;letter-spacing:.3em;font-size:13px;color:var(--cy)}
  .k{font-size:10.5px;color:var(--mut);letter-spacing:.2em;margin-left:auto}
  .x{width:40px;height:32px;display:grid;place-items:center;background:rgba(255,42,85,.1);border:1px solid rgba(255,42,85,.5);color:var(--rd)}
  .m{width:40px;height:32px;display:grid;place-items:center;background:rgba(0,240,255,.08);border:1px solid rgba(0,240,255,.45);color:var(--cy)}.m svg{width:13px;height:13px}.m:hover{background:var(--cy);color:#04050a}
  .b{height:32px;padding:0 10px;display:grid;place-items:center;background:rgba(0,240,255,.08);border:1px solid rgba(0,240,255,.45);color:var(--cy);font-size:11px;letter-spacing:.14em;text-transform:uppercase}.b:hover{background:var(--cy);color:#04050a}
  .core.min{visibility:hidden;pointer-events:none;animation:none}
  .gods .k{color:#39ff8a}
  .fail{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:10px;text-align:center;color:var(--tx,#cfe3ee)}.fail b{font-family:var(--f-disp);letter-spacing:.2em;color:var(--rd)}.fail small{color:var(--mut);font-size:10px}.fail div{display:flex;gap:10px}.fail button{padding:7px 16px;border:1px solid rgba(0,240,255,.5);background:rgba(0,240,255,.08);color:var(--cy)}.fail button:hover{background:var(--cy);color:#04050a}
  .x svg{width:13px;height:13px}.x:hover{background:var(--rd);color:#fff}
  @keyframes fd{from{opacity:0;transform:translateY(-10px)}}
  .fx{position:absolute;inset:0;pointer-events:none;z-index:6}
  /* uygulamaya özel açılış efektleri */
  .timeline .fx{background:linear-gradient(90deg,transparent calc(50% - 1px),var(--cy) calc(50% - 1px),var(--cy) calc(50% + 1px),transparent calc(50% + 1px));animation:tl .8s cubic-bezier(.7,0,.2,1) forwards}
  @keyframes tl{0%{clip-path:inset(50% 0 50% 0);filter:drop-shadow(0 0 12px var(--cy))}45%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0);opacity:0}}
  .codex .fx{background:repeating-linear-gradient(90deg,rgba(0,240,255,.0) 0 22px,rgba(0,240,255,.5) 22px 24px);animation:cx .75s steps(8) forwards}
  @keyframes cx{0%{clip-path:inset(0 0 100% 0)}60%{clip-path:inset(0 0 0 0);opacity:1}100%{opacity:0;transform:translateY(30%)}}
  .starmap .fx{background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(0,240,255,.0) 0 4deg,rgba(0,240,255,.55) 4deg 4.6deg);
    mask-image:radial-gradient(circle at center,transparent 6%,#000 40%);animation:wp .9s cubic-bezier(.6,0,.2,1) forwards}
  @keyframes wp{0%{transform:scale(.2);opacity:0}30%{opacity:1}100%{transform:scale(3.2);opacity:0}}
  .ship .fx{background:linear-gradient(0deg,rgba(255,138,0,0) 0,rgba(255,138,0,.55) 48%,#fff 50%,rgba(255,138,0,.55) 52%,rgba(255,138,0,0) 100%);background-size:100% 30%;background-repeat:no-repeat;
    animation:shp .95s cubic-bezier(.5,0,.2,1) forwards;mix-blend-mode:screen}
  @keyframes shp{0%{background-position:0 120%;filter:hue-rotate(0)}15%{opacity:1}60%{background-position:0 -20%;filter:hue-rotate(-30deg)}70%{opacity:.8;transform:skewX(-6deg)}75%{transform:skewX(4deg)}100%{background-position:0 -20%;opacity:0}}
  .locus .top,.locus .fx,.periplus .top,.periplus .fx{display:none}.locus .stage,.periplus .stage{animation:none}
  .core{animation:cin .35s both}
  @keyframes cin{0%{clip-path:inset(49.5% 0 49.5% 0)}100%{clip-path:inset(0)}}
  .core.closing{animation:cout .42s cubic-bezier(.7,0,.3,1) forwards}
  @keyframes cout{0%{clip-path:inset(0);filter:none}40%{filter:hue-rotate(80deg) brightness(1.6)}100%{clip-path:inset(50% 0 50% 0)}}
</style>
