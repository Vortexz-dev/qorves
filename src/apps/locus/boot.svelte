<script lang="ts">
  import { onMount } from 'svelte';
  import { C, wordmarkSvg, SUB } from './brand';
  import * as sfx from './sfx';

  let { name, short = false, reduce = false, ondone }: { name: string; short?: boolean; reduce?: boolean; ondone: () => void } = $props();
  let phase = $state(0);
  let done = false;
  const lines = ['MEKÂN DİZİNİ OKUNUYOR', 'KOORDİNAT IZGARASI HAZIR', `HOŞ GELDİN, ${name.toUpperCase()}`];

  function finish() {
    if (done) return;
    done = true; phase = 99;
    setTimeout(ondone, reduce ? 80 : 220);
  }

  onMount(() => {
    sfx.air();
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    if (reduce) {
      phase = 6; at(400, finish);
    } else if (short) {
      phase = 5; sfx.soft(); at(700, finish);
    } else {
      at(280, () => { phase = 1; sfx.axis(); });
      at(500, () => { phase = 2; sfx.axis(); });
      at(1000, () => { phase = 3; sfx.ring(); });
      at(1350, () => { phase = 4; sfx.soft(); });
      at(1550, () => { phase = 5; sfx.letter(); });
      at(1750, () => sfx.letter());
      at(1950, () => sfx.letter());
      at(2100, () => { phase = 6; });
      at(3200, finish);
    }
    const skip = (e: Event) => { e.preventDefault(); finish(); };
    addEventListener('keydown', skip, { once: true });
    addEventListener('pointerdown', skip, { once: true });
    return () => { timers.forEach(clearTimeout); removeEventListener('keydown', skip); removeEventListener('pointerdown', skip); };
  });
</script>

<div class="boot" class:short class:reduce data-locus="boot" style:--void={C.void} style:--paper={C.paper} style:--accent={C.accent} style:--mute={C.mute} style:--ink={C.ink}>
  <svg class="mark" class:on={phase >= 1} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <line class="ax v" class:on={phase >= 2} x1="24" y1="3" x2="24" y2="45" stroke="currentColor" stroke-width="1.1"/>
    <line class="ax h" class:on={phase >= 1} x1="3" y1="24" x2="45" y2="24" stroke="currentColor" stroke-width="1.1"/>
    <line class="tk" x1="24" y1="3" x2="24" y2="7" stroke="currentColor" stroke-width="1.2"/>
    <line class="tk" x1="24" y1="41" x2="24" y2="45" stroke="currentColor" stroke-width="1.2"/>
    <line class="tk" x1="3" y1="24" x2="7" y2="24" stroke="currentColor" stroke-width="1.2"/>
    <line class="tk" x1="41" y1="24" x2="45" y2="24" stroke="currentColor" stroke-width="1.2"/>
    <circle class="ring" class:on={phase >= 3} cx="24" cy="24" r="11" stroke="currentColor" stroke-width="1.5"/>
    <circle class="dot" class:on={phase >= 4} cx="24" cy="24" r="1.7" fill={C.accent} stroke="none"/>
  </svg>
  <div class="word" class:on={phase >= 5} aria-label="LOCUS">{@html wordmarkSvg()}</div>
  <div class="sub" class:on={phase >= 5}>{SUB}</div>
  <ul class="lines" class:on={phase >= 6}>
    {#each lines as l, i (l)}<li style:--i={i}>{l}</li>{/each}
  </ul>
  <div class="hint">{reduce || short ? '' : 'Devam etmek için bir tuşa bas'}</div>
</div>

<style>
  .boot{position:absolute;inset:0;background:var(--void);color:var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:20;letter-spacing:.18em}
  .mark{width:88px;height:88px;color:var(--paper);margin-bottom:28px}
  .ax{stroke-dasharray:42;stroke-dashoffset:42;opacity:0}
  .ax.on{animation:draw .55s cubic-bezier(.2,.7,.2,1) forwards}
  .ax.v.on{animation-delay:.02s}
  .ring{stroke-dasharray:70;stroke-dashoffset:70;opacity:0}
  .ring.on{animation:draw .7s cubic-bezier(.2,.7,.2,1) forwards}
  .dot{transform-origin:24px 24px;transform:scale(0);opacity:0}
  .dot.on{animation:pop .35s cubic-bezier(.2,1.2,.3,1) forwards}
  .tk{opacity:0}.mark:has(.ring.on) .tk{opacity:1;transition:opacity .4s .2s}
  @keyframes draw{to{stroke-dashoffset:0;opacity:1}}
  @keyframes pop{to{transform:scale(1);opacity:1}}
  .word{width:min(280px,70vw);height:auto;color:var(--ink);opacity:0;transform:translateY(6px)}.word :global(svg){width:100%;height:auto;display:block}
  .word.on{animation:in .5s ease forwards}
  .sub{margin-top:14px;font-size:10px;letter-spacing:.42em;color:var(--mute);opacity:0}
  .sub.on{animation:in .5s .08s ease forwards}
  .lines{list-style:none;margin:36px 0 0;padding:0;min-height:72px;font-family:var(--f-mono,ui-monospace,monospace);font-size:11px;letter-spacing:.22em;color:var(--mute)}
  .lines li{opacity:0;padding:4px 0;border-bottom:1px solid rgba(236,232,222,.08)}
  .lines.on li{animation:in .4s ease forwards;animation-delay:calc(var(--i) * 160ms)}
  @keyframes in{to{opacity:1;transform:none}}
  .hint{position:absolute;bottom:28px;font-size:10px;letter-spacing:.22em;color:var(--mute);opacity:.55}
  .reduce .ax,.reduce .ring{stroke-dashoffset:0;opacity:1;animation:none}
  .reduce .dot{transform:scale(1);opacity:1;animation:none}
  .short .word,.short .sub,.reduce .word,.reduce .sub,.reduce .lines,.reduce .lines li{opacity:1;transform:none;animation:none}
</style>
