<script lang="ts">
  // CHRONICLES açılışı: bant çizgisi kıvılcımla çekilir → makara sayacı döner → harfler çözülerek kilitlenir → arşive dalış.
  import { onMount } from 'svelte';
  import { cs } from './audio';
  let { ondone }: { ondone: () => void } = $props();
  const WORD = 'CHRONICLES'; const GL = 'ΣΔΛΞΨ#%&01<>/=+*';
  let letters = $state(WORD.split('').map(() => ' ')), locked = $state(0), stage = $state(0), ctr = $state('00:00:00'), out = $state(false);
  let finished = false;
  const finish = () => { if (finished) return; finished = true; out = true; cs.whoosh(); setTimeout(ondone, 520); };
  onMount(() => {
    const T: ReturnType<typeof setTimeout>[] = []; const at = (ms: number, f: () => void) => T.push(setTimeout(f, ms));
    cs.spin();
    at(80, () => (stage = 1));                                   // bant çizgisi
    let k = 0; const iv = setInterval(() => { k += 7919; ctr = [k % 24, (k >> 3) % 60, (k >> 5) % 60].map((x) => String(x).padStart(2, '0')).join(':'); }, 40);
    at(520, () => (stage = 2));                                  // halkalar + sayaç
    const scr = setInterval(() => { letters = letters.map((l, i) => (i < locked ? WORD[i] : stage >= 2 ? GL[(Math.random() * GL.length) | 0] : ' ')); }, 45);
    for (let i = 0; i < WORD.length; i++) at(760 + i * 85, () => { locked = i + 1; cs.tick(i); });
    at(760 + WORD.length * 85 + 40, () => { stage = 3; clearInterval(iv); ctr = 'SS 214'; cs.lock(); });
    at(2750, finish);
    const skip = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return; finish(); };
    addEventListener('keydown', skip);
    return () => { T.forEach(clearTimeout); clearInterval(iv); clearInterval(scr); removeEventListener('keydown', skip); };
  });
</script>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="in" class:out onclick={finish}>
  <div class={'tape s' + stage}><i></i><b></b></div>
  {#if stage >= 2}
    <svg class="rings" viewBox="-100 -100 200 200" aria-hidden="true">
      <circle r="78" class="r1"/><circle r="64" class="r2"/><circle r="92" class="r3"/>
      {#each Array(24) as _, i}<line x1="0" y1="-86" x2="0" y2={i % 6 ? -82 : -76} transform={`rotate(${i * 15})`}/>{/each}
    </svg>
  {/if}
  <div class="ttl" class:on={stage >= 2}>
    <span class="ctr mono">{stage >= 3 ? 'ARŞİV KİLİDİ AÇIK · ' : 'BANT ARANIYOR · '}{ctr}</span>
    <h1 class:lock={stage >= 3}>{#each letters as l, i}<span class:ok={i < locked} style:--d={i}>{l}</span>{/each}</h1>
    <span class="sub mono" class:on={stage >= 3}>QORVES · OTURUM ARŞİVİ</span>
  </div>
  <span class="skip mono">tıkla · geç</span>
</div>
<style>
  .in{position:absolute;inset:0;z-index:20;background:radial-gradient(ellipse at center,#120a08 0%,#030305 70%);display:grid;place-items:center;overflow:hidden;cursor:var(--cur-p)}
  .in.out{animation:dive .52s cubic-bezier(.6,0,.4,1) forwards}
  @keyframes dive{to{transform:scale(1.6);filter:blur(10px) brightness(1.8);opacity:0}}
  .tape{position:absolute;left:0;right:0;top:50%;height:2px;transform:translateY(-1px)}
  .tape i{position:absolute;inset:0;background:linear-gradient(90deg,transparent,#ffb04a 20%,#fff 50%,#ffb04a 80%,transparent);box-shadow:0 0 18px #ff9a3c,0 0 40px rgba(255,80,140,.5);transform:scaleX(0);transform-origin:left}
  .tape b{position:absolute;top:-6px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 22px 8px #ffb04a;left:0;opacity:0}
  .tape.s1 i,.tape.s2 i,.tape.s3 i{animation:draw .45s cubic-bezier(.7,0,.2,1) forwards}
  .tape.s1 b{animation:spark .45s cubic-bezier(.7,0,.2,1) forwards}
  .tape.s3 i{animation:draw .01s forwards,thin .6s .1s forwards}
  @keyframes draw{to{transform:scaleX(1)}}
  @keyframes spark{0%{left:0;opacity:1}100%{left:100%;opacity:0}}
  @keyframes thin{to{opacity:.25;transform:scaleX(1) scaleY(.5)}}
  .rings{position:absolute;width:min(70vh,620px);height:min(70vh,620px);fill:none;stroke-linecap:round;animation:rin .7s cubic-bezier(.2,.8,.2,1) both}
  .rings circle{stroke:rgba(255,170,80,.4);stroke-width:.5}.rings .r1{stroke-dasharray:6 4 40 6;animation:rot 6s linear infinite}.rings .r2{stroke:rgba(0,240,255,.35);stroke-dasharray:2 6;animation:rot 9s linear infinite reverse}.rings .r3{stroke:rgba(255,60,160,.25);stroke-dasharray:120 30 8 30;animation:rot 14s linear infinite}
  .rings line{stroke:rgba(255,190,120,.55);stroke-width:.6}
  @keyframes rot{to{transform:rotate(360deg)}}@keyframes rin{from{transform:scale(.4) rotate(-40deg);opacity:0}}
  .ttl{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;opacity:0}.ttl.on{opacity:1}
  .ctr{font-size:11px;letter-spacing:.4em;color:#ffb04a;text-shadow:0 0 8px rgba(255,150,60,.6)}
  h1{margin:0;font-family:var(--f-disp);font-weight:800;font-size:clamp(44px,7.2vw,112px);letter-spacing:.16em;color:#ffcf8a;display:flex}
  h1 span{display:inline-block;min-width:.72em;text-align:center;color:rgba(255,190,120,.35)}
  h1 span.ok{color:#fff2dc;text-shadow:0 0 18px rgba(255,150,60,.9),3px 0 rgba(255,40,140,.55),-3px 0 rgba(0,240,255,.55);animation:pop .3s both}
  h1.lock span.ok{animation:pop .3s both,settle .9s calc(var(--d) * 30ms) both}
  @keyframes pop{from{transform:translateY(-14px) scale(1.4);filter:blur(4px)}}
  @keyframes settle{0%{text-shadow:0 0 30px #fff,6px 0 rgba(255,40,140,.8),-6px 0 rgba(0,240,255,.8)}100%{text-shadow:0 0 22px rgba(255,150,60,.7),1px 0 rgba(255,40,140,.4),-1px 0 rgba(0,240,255,.4)}}
  .sub{font-size:13px;letter-spacing:.6em;color:#9fb0c3;opacity:0;transform:translateY(8px);transition:all .5s}.sub.on{opacity:1;transform:none}
  .skip{position:absolute;bottom:26px;right:30px;font-size:10px;letter-spacing:.3em;color:rgba(255,255,255,.25)}
</style>
