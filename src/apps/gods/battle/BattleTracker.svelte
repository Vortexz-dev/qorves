<script lang="ts">
  // Küresel Battle Tracker barı: savaş varken her ekranın üstünde (God's Eye kapalı/küçük olsa da), bitince kendiliğinden kalkar.
  // DM'de motoru da çalıştırır (oyuncu eylemlerini işler). Gizli birimler oyuncuların verisinde hiç yoktur.
  import { onMount, untrack } from 'svelte';
  import { fly, fade, scale } from 'svelte/transition';
  import { flip } from 'svelte/animate';
  import { cubicOut, backOut } from 'svelte/easing';
  import { session } from '../../../lib/session.svelte';
  import { wm, openApp } from '../../../desktop/wm.svelte';
  import { ask } from '../../../lib/confirm.svelte';
  import { saveRoll, diceHook, type Roll } from '../../../lib/live';
  import { discordPayload } from '../../../lib/dice';
  import { postRoll } from '../tools';
  import { bat, startDm, startPlayer, next, beginRounds, rollNpc, endCombat, playerInit, playerEnd } from './store.svelte';
  import { order, fxPath, BAND, SIDE_COL, initials, type PubFx } from './model';
  import { bsfx } from './sfx';
  import UnitEditor from './UnitEditor.svelte';

  const me = session.user!;
  const dm = me.role === 'dm';
  onMount(() => (dm ? startDm() : startPlayer()));

  type Chip = { id: string; kind: 'pc' | 'npc'; uid?: string; name: string; col: string; img?: string; side: string; init: number | null; nat?: string; st: string; hp?: number; mhp?: number; sh?: number; band?: number; fx: (PubFx & { sec?: boolean })[]; hid?: boolean };
  const on = $derived(dm ? !!bat.dm && bat.dm.phase !== 'draft' : !!bat.live?.on);
  const L = $derived(bat.live);
  const chips = $derived<Chip[]>(dm ? order(bat.dm?.units ?? []).map((u) => ({ ...u, fx: u.fx })) : (L?.units ?? []));
  const phase = $derived(dm ? bat.dm?.phase : L?.phase);
  const round = $derived(dm ? bat.dm?.round ?? 0 : L?.round ?? 0);
  const active = $derived(dm ? bat.dm?.active ?? '' : L?.active ?? '');
  const tkey = $derived(L?.tk ?? '');
  const mine = $derived(chips.find((c) => c.kind === 'pc' && c.uid === me.uid));
  const actC = $derived(chips.find((c) => c.id === active));
  const myTurn = $derived(phase === 'run' && !!mine && active === mine.id);

  let min = $state(localStorage.getItem('qv.bat.min') === '1');
  const toggleMin = () => { min = !min; localStorage.setItem('qv.bat.min', min ? '1' : '0'); };
  const top = $derived(wm.core && !wm.coreMin ? 52 : 10);

  // ---------- olay sesleri / bayraklar (oyuncu tarafı; DM kendi eylemlerinde zaten duyar) ----------
  let banner = $state<'' | 'mine' | 'start' | 'end' | 'round'>(''), bT: ReturnType<typeof setTimeout> | undefined;
  const flash = (k: typeof banner, ms = 1900) => { clearTimeout(bT); banner = k; bT = setTimeout(() => (banner = ''), ms); };
  let pOn = false, pTk = '', pRound = 0, first = true;
  $effect(() => {
    const o = on, k = tkey, r = round, mt = myTurn;
    untrack(() => {
      if (first) { first = false; pOn = o; pTk = k; pRound = r; if (o && mt) flash('mine', 2400); return; }
      if (o && !pOn) { if (!dm) bsfx.start(); flash('start', 2200); if (min) { min = false; } }
      else if (!o && pOn) { if (!dm) bsfx.end(); flash('end', 2200); ended = ''; rolled = null; }
      else if (o && k !== pTk) {
        if (mt) { bsfx.mine(); flash('mine', 2400); }
        else if (!dm) (r !== pRound ? bsfx.round : bsfx.turn)();
        if (r !== pRound && r > 1 && !mt) flash('round', 1500);
      }
      pOn = o; pTk = k; pRound = r;
    });
  });

  // ---------- oyuncu: inisiyatif ----------
  let rolling = $state(false), reel = $state(0), rolled = $state<{ total: number; die: number; nat: string; bid: string } | null>(null), extra = $state(0), modOpen = $state(false);
  const myMod = $derived((mine as { mod?: number } | undefined)?.mod ?? 0);
  const needRoll = $derived(!!mine && mine.init == null && !(rolled && rolled.bid === L?.id) && phase !== 'draft');
  async function rollInit() {
    if (rolling || !L || !mine) return; rolling = true;
    const mod = myMod + extra; let r: Awaited<ReturnType<typeof playerInit>>;
    try { r = await playerInit(me.uid, L.id, mod); } catch { rolling = false; return; }
    const t0 = performance.now(); bsfx.turn();
    await new Promise<void>((res) => { const tick = () => { reel = 1 + Math.floor(Math.random() * 20); if (performance.now() - t0 < 720) setTimeout(tick, 48); else res(); }; tick(); });
    rolled = { total: r.total, die: r.die, nat: r.nat, bid: L.id }; rolling = false; bsfx.lock();
    const rr: Roll = { uid: me.uid, user: me.username, char: me.character?.name ?? '', expr: 'd20' + (mod ? (mod > 0 ? '+' : '') + mod : ''), groups: [{ n: 1, d: 20, vals: [r.die] }], mod, adv: '', total: r.total, nat: r.nat, at: Date.now(), label: 'İnisiyatif' };
    saveRoll(rr).catch(() => {}); postRoll(rr, false, me.character?.name || me.username);
    diceHook().then((h) => { if (h) fetch(h, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(discordPayload(rr)) }).catch(() => {}); });
  }
  // ---------- oyuncu: turu bitir (iki adımlı, yanlışlıkla basılmasın) ----------
  let arm = $state(false), ended = $state(''), aT: ReturnType<typeof setTimeout> | undefined;
  function endTurn() {
    if (!L || ended === L.tk) return;
    if (!arm) { arm = true; clearTimeout(aT); aT = setTimeout(() => (arm = false), 3200); return; }
    arm = false; ended = L.tk; playerEnd(me.uid, L).catch(() => (ended = ''));
  }
  // ---------- DM ----------
  const pcs = $derived(chips.filter((c) => c.kind === 'pc'));
  const npcWait = $derived(chips.filter((c) => c.kind === 'npc' && c.init == null).length);
  const openConsole = () => { openApp('gods'); bat.console = true; };
  async function end() { if (await ask('Savaş bitirilsin mi?', 'Bar bütün ekranlardan kalkar.', 'Bitir')) endCombat(); }
  async function begin() { if (npcWait) rollNpc(); beginRounds(); }
  let pop = $state(''), popX = $state(0), barEl: HTMLDivElement, stripEl: HTMLDivElement | undefined = $state();
  // aktif birim her zaman görünür kalsın
  $effect(() => { const a = active, el = stripEl; if (!a || !el) return; requestAnimationFrame(() => el.querySelector('.ch.act')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })); });
  function chipClick(e: MouseEvent, c: Chip) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), br = barEl.getBoundingClientRect(), w = dm ? 360 : 260;
    popX = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) - br.left;
    pop = pop === c.id ? '' : c.id;
  }
  $effect(() => { if (pop && !chips.some((c) => c.id === pop)) pop = ''; });
  const popC = $derived(chips.find((c) => c.id === pop));
  const pct = (c: Chip) => (c.hp != null && c.mhp ? Math.max(0, Math.min(100, (c.hp / c.mhp) * 100)) : c.band != null ? c.band * 25 : 0);
  const dur = (f: PubFx) => (f.left == null ? '∞' : f.left + 't');
  const pad = (n: number) => String(n).padStart(2, '0');
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (pop = '')} />
{#if on}
<div class="bt" bind:this={barEl} class:min class:mine={myTurn} style:top="{top}px" transition:fly={{ y: -40, duration: 420, easing: cubicOut }} role="region" aria-label="Savaş takibi">
  <div class="glass">
    <i class="edge"></i>
    <div class="rd" title="Tur sayacı">
      <span class="lb mono"><i class="rec"></i>{phase === 'init' ? 'İNİSİYATİF' : 'TUR'}</span>
      {#key round}<b in:fly={{ y: -14, duration: 320, easing: backOut }}>{phase === 'init' ? '··' : pad(round)}</b>{/key}
    </div>

    {#if !min}
      <div class="strip" bind:this={stripEl}>
        {#each chips as c (c.id)}
          {@const isA = phase === 'run' && c.id === active}
          <button class="ch" class:act={isA} class:me={c.uid === me.uid && c.kind === 'pc'} class:hid={c.hid} class:dead={!!c.st} class:wait={c.init == null} class:open={pop === c.id}
            style:--c={c.col} style:--s={c.kind === 'pc' ? 'var(--cy)' : SIDE_COL[c.side as 'enemy']} animate:flip={{ duration: 420, easing: cubicOut }} in:scale={{ start: 0.6, duration: 260 }} onclick={(e) => chipClick(e, c)}
            title="{c.name}{c.init != null ? ' · İnisiyatif ' + c.init : ' · zar bekleniyor'}{c.hid ? ' · GİZLİ (oyuncular görmez)' : ''}">
            <span class="av">{#if c.img}<img src={c.img} alt="" />{:else}{initials(c.name)}{/if}{#if c.hid}<em class="eye"><svg viewBox="0 0 24 24"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM4 4l16 16" /></svg></em>{/if}</span>
            <span class="tx">
              <span class="nm">{c.name}</span>
              <span class="hp" class:band={c.hp == null}><i style:width="{pct(c)}%" class:lo={c.hp == null ? (c.band ?? 4) <= 2 : pct(c) < 35}></i>{#if c.sh}<s></s>{/if}</span>
            </span>
            <span class="ini mono" class:n20={c.nat === 'nat20'} class:n1={c.nat === 'nat1'}>{c.init ?? '?'}</span>
            {#if c.fx.length}<span class="fx">{#each c.fx.slice(0, 4) as f, i (i)}<i style:--fc={f.col} class:sec={f.sec}><svg viewBox="0 0 24 24"><path d={fxPath(f.k)} /></svg><em class="mono">{dur(f)}</em></i>{/each}{#if c.fx.length > 4}<i class="more mono">+{c.fx.length - 4}</i>{/if}</span>{/if}
            {#if c.uid === me.uid && c.kind === 'pc'}<span class="you mono">SEN</span>{/if}
          </button>
        {:else}<span class="none mono">Kadro bekleniyor…</span>{/each}
      </div>
    {:else}
      <div class="mini"><span class="mono">SIRA</span><b style:color={actC?.col}>{phase === 'run' ? (actC?.name ?? (active === '?' ? 'DM' : '—')) : 'İnisiyatif atılıyor'}</b></div>
    {/if}

    <div class="ac">
      {#if !dm}
        {#if needRoll}
          <div class="rollw">
            <button class="cta roll" onclick={rollInit} disabled={rolling}><svg viewBox="0 0 24 24"><path d="M12 2 21 7v10l-9 5-9-5V7zM12 12 21 7M12 12 3 7M12 12v10" /></svg>{#if rolling}<b class="mono reel">{reel}</b>{:else}<span>İNİSİYATİF AT</span><small class="mono">d20{myMod + extra ? (myMod + extra > 0 ? '+' : '') + (myMod + extra) : ''}</small>{/if}</button>
            <button class="mod mono" onclick={() => (modOpen = !modOpen)} title="Ek bonus (yetenek, ekipman)">±</button>
            {#if modOpen}<div class="modp" transition:fade={{ duration: 120 }}><span class="mono">EK BONUS</span><button onclick={() => (extra -= 1)}>−</button><b class="mono">{extra >= 0 ? '+' : ''}{extra}</b><button onclick={() => (extra += 1)}>+</button></div>{/if}
          </div>
        {:else if rolled && rolled.bid === L?.id && mine?.init == null}
          <span class="res mono" in:scale={{ start: 1.6, duration: 300, easing: backOut }} class:n20={rolled.nat === 'nat20'} class:n1={rolled.nat === 'nat1'}>{rolled.total}<small>{rolled.nat === 'nat20' ? 'DOĞAL 20' : rolled.nat === 'nat1' ? 'DOĞAL 1' : 'gönderildi'}</small></span>
        {:else if myTurn}
          <button class="cta end" class:arm onclick={endTurn} disabled={ended === L?.tk}>{ended === L?.tk ? 'BEKLENİYOR…' : arm ? 'ONAYLA · TURU BİTİR' : 'TURU BİTİR'}</button>
        {:else}
          <span class="st"><small class="mono">{phase === 'run' ? 'SIRA' : 'BEKLENİYOR'}</small><b style:color={actC?.col}>{phase === 'run' ? (actC?.name ?? 'DM') : 'İnisiyatif'}</b></span>
        {/if}
      {:else}
        {#if phase === 'init'}
          <span class="st"><small class="mono">ATAN</small><b>{pcs.filter((c) => c.init != null).length}/{pcs.length}</b></span>
          {#if npcWait}<button class="dbtn" onclick={() => rollNpc()} title="Tüm NPC'lere zar at">NPC ZAR ({npcWait})</button>{/if}
          <button class="cta go" onclick={begin}>▶ TUR 1</button>
        {:else if phase === 'run'}
          {#if actC?.kind === 'pc'}<span class="st"><small class="mono">OYUNCU BEKLENİYOR</small><b style:color={actC.col}>{actC.name}</b></span><button class="dbtn" onclick={() => next('DM sırayı zorla geçti')} title="Oyuncu AFK ise">ZORLA GEÇ ⏭</button>
          {:else}<button class="cta go" onclick={() => next()} title="Sıradaki birime geç">SONRAKİ ▶</button>{/if}
        {/if}
        <button class="ico" onclick={openConsole} title="Savaş Konsolu (God's Eye)" aria-label="Konsol"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h16M18 9l3 3-3 3" /></svg></button>
        <button class="ico red" onclick={end} title="Savaşı bitir" aria-label="Bitir"><svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z" /></svg></button>
      {/if}
      <button class="ico" onclick={toggleMin} title={min ? 'Genişlet' : 'Daralt'} aria-label="Daralt">{#if min}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>{:else}<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg>{/if}</button>
    </div>
  </div>

  {#if popC && !min}
    <div class="pop" class:dmp={dm} style:left="{popX}px" transition:fly={{ y: -8, duration: 160 }}>
      {#if dm}<UnitEditor id={popC.id} compact />
      {:else}
        <div class="ph"><b style:color={popC.col}>{popC.name}</b><span class="mono">{popC.init != null ? 'İNİSİYATİF ' + popC.init : 'zar bekleniyor'}</span></div>
        <div class="phd mono">{#if popC.hp != null}CAN {popC.hp}/{popC.mhp}{popC.sh ? ' · KALKAN ' + popC.sh : ''}{:else}{BAND[popC.band ?? 4]}{/if}{popC.st ? ' · ' + (popC.st === 'dead' ? 'ÖLÜ' : 'DEVRE DIŞI') : ''}</div>
        {#each popC.fx as f, i (i)}<div class="pf" style:--fc={f.col}><svg viewBox="0 0 24 24"><path d={fxPath(f.k)} /></svg><span>{f.n}</span><em class="mono">{f.left == null ? 'süresiz' : f.left + ' tur · ' + (f.tick === 'end' ? 'tur sonunda düşer' : 'tur başında düşer')}</em></div>{:else}<small class="mut">Etki yok.</small>{/each}
      {/if}
    </div>
  {/if}

  {#if dm && bat.toasts.length}
    <div class="toasts">{#each bat.toasts as t (t.id)}<div class="tst {t.k}" in:fly={{ x: 30, duration: 240 }} out:fade={{ duration: 200 }}><b class="mono">{t.k === 'fx' ? 'EFEKT BİTTİ' : t.k === 'warn' ? 'UYARI' : 'BİLGİ'}</b><span>{t.t}</span><button onclick={() => (bat.toasts = bat.toasts.filter((x) => x.id !== t.id))} aria-label="Kapat">×</button></div>{/each}</div>
  {/if}
</div>
{/if}

{#if banner}
  <div class="bn {banner}" style:top="{top + 74}px" in:scale={{ start: 1.25, duration: 260, easing: backOut }} out:fade={{ duration: 300 }} aria-live="polite">
    <span class="mono">{banner === 'mine' ? 'TUR ' + pad(round) : banner === 'start' ? 'QORVES_OS · TAKTİK AĞ' : banner === 'round' ? 'YENİ TUR' : 'TAKTİK AĞ'}</span>
    <b>{banner === 'mine' ? 'SIRA SENDE' : banner === 'start' ? 'SAVAŞ BAŞLADI' : banner === 'round' ? 'TUR ' + pad(round) : 'SAVAŞ SONA ERDİ'}</b>
  </div>
{/if}

<style>
  .bt{position:fixed;left:50%;transform:translateX(-50%);z-index:12000;width:max-content;max-width:min(1180px,calc(100vw - 24px));font-family:var(--f-ui);color:var(--tx);transition:top .3s cubic-bezier(.2,.8,.2,1)}
  .glass{position:relative;display:flex;align-items:stretch;gap:0;min-height:62px;
    background:linear-gradient(180deg,rgba(14,18,30,.82),rgba(6,8,14,.86));backdrop-filter:blur(16px) saturate(1.5);-webkit-backdrop-filter:blur(16px) saturate(1.5);
    border:1px solid rgba(0,240,255,.28);box-shadow:0 14px 40px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.06);
    clip-path:polygon(0 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,12px 100%,0 calc(100% - 12px))}
  .min .glass{min-height:44px}
  .edge{position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,transparent,var(--rd) 20%,var(--rd) 30%,transparent 30.5%,transparent 69.5%,var(--cy) 70%,var(--cy) 80%,transparent);opacity:.9;pointer-events:none}
  .mine .glass{border-color:rgba(252,238,10,.65);box-shadow:0 14px 40px rgba(0,0,0,.55),0 0 26px rgba(252,238,10,.22),inset 0 0 24px rgba(252,238,10,.05)}
  .mine .edge{background:linear-gradient(90deg,transparent,var(--ye),transparent);animation:sweep 1.6s ease-in-out infinite}
  @keyframes sweep{0%,100%{opacity:.35}50%{opacity:1}}
  .rd{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:6px 16px 6px 18px;border-right:1px solid rgba(0,240,255,.16);min-width:84px;background:linear-gradient(90deg,rgba(255,42,85,.08),transparent)}
  .lb{display:flex;align-items:center;gap:5px;font-size:9.5px;letter-spacing:.3em;color:#ff7790}
  .rec{width:6px;height:6px;border-radius:50%;background:var(--rd);box-shadow:0 0 8px var(--rd);animation:bl 1.2s steps(2) infinite}
  @keyframes bl{50%{opacity:.15}}
  .rd b{font-family:var(--f-disp);font-weight:900;font-size:26px;line-height:1;letter-spacing:.04em;color:#fff;text-shadow:0 0 14px rgba(255,42,85,.55)}
  .min .rd b{font-size:19px}
  .strip{display:flex;align-items:center;gap:5px;padding:8px 10px;overflow-x:auto;overflow-y:visible;scrollbar-width:none;min-width:120px}
  .strip::-webkit-scrollbar{display:none}
  .ch{position:relative;flex:none;display:flex;align-items:center;gap:7px;height:44px;padding:0 9px 0 5px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07);border-bottom:2px solid var(--s);color:var(--tx);text-align:left;transition:background .2s,border-color .2s,padding .3s,box-shadow .3s,opacity .3s,filter .3s}
  .ch:hover,.ch.open{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.18)}
  .ch.act{padding:0 12px 0 6px;background:linear-gradient(180deg,rgba(252,238,10,.16),rgba(252,238,10,.04));border-color:rgba(252,238,10,.75);border-bottom-color:var(--ye);box-shadow:0 0 18px rgba(252,238,10,.25)}
  .ch.act::before{content:'';position:absolute;left:50%;top:-7px;border:5px solid transparent;border-top-color:var(--ye);transform:translateX(-50%)}
  .ch.me{box-shadow:inset 0 -2px 0 var(--cy)}
  .ch.act.hid{opacity:1;border-style:dashed;border-color:rgba(252,238,10,.8);background:repeating-linear-gradient(135deg,rgba(252,238,10,.12) 0 5px,rgba(180,108,255,.06) 5px 10px)}
  .ch.hid{background:repeating-linear-gradient(135deg,rgba(180,108,255,.09) 0 5px,transparent 5px 10px);border-style:dashed;border-color:rgba(180,108,255,.5);opacity:.72}
  .ch.dead{opacity:.38;filter:grayscale(1)}.ch.dead .nm{text-decoration:line-through}
  .ch.wait .ini{color:var(--mut);animation:bl 1.4s steps(2) infinite}
  .av{position:relative;width:32px;height:32px;flex:none;display:grid;place-items:center;font-family:var(--f-disp);font-weight:800;font-size:11.5px;color:#05060b;background:var(--c);clip-path:polygon(0 0,72% 0,100% 28%,100% 100%,28% 100%,0 72%)}
  .av img{width:100%;height:100%;object-fit:cover}
  .eye{position:absolute;inset:0;display:grid;place-items:center;background:rgba(10,4,20,.6)}.eye svg{width:16px;height:16px;fill:none;stroke:#d9b8ff;stroke-width:2}
  .tx{display:flex;flex-direction:column;gap:4px;min-width:0}
  .nm{max-width:92px;font-size:13px;font-weight:700;letter-spacing:.03em;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .act .nm{max-width:150px;font-size:14px}
  .hp{position:relative;display:block;width:64px;height:4px;background:rgba(255,255,255,.08)}
  .act .hp{width:96px}
  .hp i{position:absolute;inset:0 auto 0 0;background:#39ff8a;box-shadow:0 0 6px rgba(57,255,138,.6);transition:width .4s cubic-bezier(.2,.8,.2,1)}
  .hp i.lo{background:var(--rd);box-shadow:0 0 6px rgba(255,42,85,.7)}
  .hp.band{background:repeating-linear-gradient(90deg,rgba(255,255,255,.1) 0 calc(25% - 1px),transparent calc(25% - 1px) 25%)}
  .hp s{position:absolute;left:0;right:0;top:-3px;height:1.5px;background:var(--cy);box-shadow:0 0 4px var(--cy)}
  .ini{font-family:var(--f-disp);font-weight:800;font-size:15px;min-width:20px;text-align:center;color:#e9f6ff}
  .ini.n20{color:#39ff8a;text-shadow:0 0 8px #39ff8a}.ini.n1{color:var(--rd)}
  .fx{display:flex;gap:2px;margin-left:-2px}
  .fx i{position:relative;width:18px;height:18px;display:grid;place-items:center;background:color-mix(in srgb,var(--fc) 16%,transparent);border:1px solid color-mix(in srgb,var(--fc) 55%,transparent)}
  .fx i.sec{border-style:dashed;opacity:.7}
  .fx svg{width:12px;height:12px;fill:none;stroke:var(--fc);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .fx em{position:absolute;right:-5px;bottom:-6px;font-style:normal;font-size:8.5px;line-height:10px;padding:0 2px;color:#05060b;background:var(--fc)}
  .fx .more{font-style:normal;font-size:9px;color:var(--mut);border-color:rgba(255,255,255,.15);background:none}
  .you{position:absolute;right:3px;top:2px;font-size:7.5px;letter-spacing:.2em;color:var(--cy)}
  .none{padding:0 10px;font-size:11px;color:var(--mut);letter-spacing:.16em}
  .mini{display:flex;align-items:center;gap:9px;padding:0 14px}.mini span{font-size:9.5px;letter-spacing:.28em;color:var(--mut)}.mini b{font-family:var(--f-disp);font-size:13.5px;letter-spacing:.06em;white-space:nowrap}
  .ac{display:flex;align-items:center;gap:6px;padding:8px 12px 8px 12px;border-left:1px solid rgba(0,240,255,.16)}
  .cta{position:relative;display:flex;align-items:center;gap:8px;height:40px;padding:0 16px;font-family:var(--f-disp);font-weight:800;font-size:12.5px;letter-spacing:.14em;color:#05060b;background:var(--ye);border:0;white-space:nowrap;
    clip-path:polygon(0 0,calc(100% - 10px) 0,100% 10px,100% 100%,10px 100%,0 calc(100% - 10px));transition:filter .15s,transform .1s}
  .cta:hover{filter:brightness(1.12) drop-shadow(0 0 8px var(--ye))}.cta:active{transform:translateY(1px)}
  .cta svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}
  .cta small{font-size:11px;opacity:.7;letter-spacing:.06em}
  .cta.roll{animation:pulse 1.3s ease-in-out infinite}
  .cta.roll:disabled{animation:none;filter:none}
  .reel{font-family:var(--f-disp);font-size:20px;min-width:30px;text-align:center}
  .cta.end{background:var(--rd);color:#fff;animation:pulseR 1.1s ease-in-out infinite}
  .cta.end.arm{background:#fff;color:var(--rd);animation:none}
  .cta.end:disabled{animation:none;background:#3a2a32;color:#c99;filter:none}
  .cta.go{background:var(--cy)}
  @keyframes pulse{0%,100%{box-shadow:none;filter:brightness(1)}50%{filter:brightness(1.2) drop-shadow(0 0 10px rgba(252,238,10,.9))}}
  @keyframes pulseR{0%,100%{filter:brightness(1)}50%{filter:brightness(1.25) drop-shadow(0 0 12px rgba(255,42,85,.95))}}
  .rollw{position:relative;display:flex;align-items:center;gap:4px}
  .mod{width:26px;height:40px;color:var(--ye);background:rgba(252,238,10,.06);border:1px solid rgba(252,238,10,.35);font-size:14px}
  .modp{position:absolute;right:0;top:48px;display:flex;align-items:center;gap:6px;padding:7px 9px;background:rgba(8,10,18,.96);border:1px solid rgba(252,238,10,.4);white-space:nowrap}
  .modp span{font-size:9.5px;letter-spacing:.2em;color:var(--mut)}.modp b{min-width:26px;text-align:center;color:var(--ye)}
  .modp button{width:22px;height:22px;color:var(--tx);background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.15)}
  .res{display:flex;flex-direction:column;align-items:center;font-family:var(--f-disp);font-weight:900;font-size:24px;line-height:1;color:var(--ye);text-shadow:0 0 12px rgba(252,238,10,.6);padding:0 6px}
  .res small{font-family:var(--f-mono);font-weight:400;font-size:9px;letter-spacing:.2em;color:var(--mut);text-shadow:none;margin-top:3px}
  .res.n20{color:#39ff8a;text-shadow:0 0 14px #39ff8a}.res.n1{color:var(--rd);text-shadow:0 0 14px var(--rd)}
  .st{display:flex;flex-direction:column;align-items:flex-end;line-height:1.1;padding:0 4px}.st small{font-size:9px;letter-spacing:.24em;color:var(--mut)}.st b{font-family:var(--f-disp);font-size:13px;letter-spacing:.05em;white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis}
  .dbtn{height:34px;padding:0 10px;font-family:var(--f-mono);font-size:11px;letter-spacing:.12em;color:var(--ye);background:rgba(252,238,10,.06);border:1px solid rgba(252,238,10,.35);white-space:nowrap}.dbtn:hover{background:rgba(252,238,10,.16)}
  .ico{width:30px;height:30px;display:grid;place-items:center;color:var(--mut);background:transparent;border:1px solid rgba(255,255,255,.1);transition:color .15s,border-color .15s}
  .ico:hover{color:var(--cy);border-color:rgba(0,240,255,.5)}.ico.red:hover{color:var(--rd);border-color:rgba(255,42,85,.6)}
  .ico svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .pop{position:absolute;top:calc(100% + 8px);z-index:2;width:260px;padding:12px;background:rgba(8,10,18,.95);backdrop-filter:blur(14px);border:1px solid rgba(0,240,255,.3);box-shadow:0 18px 44px rgba(0,0,0,.6);max-height:calc(100vh - 160px);overflow:auto}
  .pop.dmp{width:360px}
  .ph{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.ph b{font-family:var(--f-disp);font-size:14px}.ph span{font-size:10px;letter-spacing:.16em;color:var(--mut)}
  .phd{font-size:11px;letter-spacing:.12em;color:var(--cy);margin:4px 0 8px}
  .pf{display:flex;align-items:center;gap:7px;padding:4px 6px;margin-top:3px;border-left:2px solid var(--fc);background:color-mix(in srgb,var(--fc) 9%,transparent);font-size:13px}
  .pf svg{width:14px;height:14px;fill:none;stroke:var(--fc);stroke-width:1.8}.pf em{margin-left:auto;font-style:normal;font-size:10px;color:var(--mut)}
  .mut{color:var(--mut);font-size:12px}
  .toasts{position:absolute;right:0;top:calc(100% + 8px);display:flex;flex-direction:column;gap:6px;align-items:flex-end}
  .tst{display:flex;align-items:center;gap:10px;max-width:360px;padding:8px 10px 8px 12px;background:rgba(8,10,18,.95);border:1px solid rgba(255,60,242,.5);border-left:3px solid var(--mg);box-shadow:0 10px 30px rgba(0,0,0,.5);font-size:13px}
  .tst b{font-size:9.5px;letter-spacing:.22em;color:var(--mg);white-space:nowrap}
  .tst.warn{border-color:rgba(255,42,85,.5);border-left-color:var(--rd)}.tst.warn b{color:var(--rd)}.tst.info{border-color:rgba(0,240,255,.4);border-left-color:var(--cy)}.tst.info b{color:var(--cy)}
  .tst button{color:var(--mut);background:none;border:0;font-size:16px}
  .bn{position:fixed;left:50%;transform:translateX(-50%);z-index:11999;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 40px 14px;
    background:linear-gradient(90deg,transparent,rgba(5,6,11,.88) 18%,rgba(5,6,11,.88) 82%,transparent)}
  .bn span{font-size:10px;letter-spacing:.5em;color:var(--mut)}
  .bn b{font-family:var(--f-disp);font-weight:900;font-size:34px;letter-spacing:.18em;color:#fff}
  .bn.mine b{color:var(--ye);text-shadow:0 0 24px rgba(252,238,10,.7)}
  .bn.start b{color:var(--rd);text-shadow:0 0 24px rgba(255,42,85,.7);animation:gl .5s steps(3) 2}
  .bn.end b{color:var(--cy);text-shadow:0 0 18px rgba(0,240,255,.6)}
  .bn.round b{font-size:24px;color:#fff}
  @keyframes gl{33%{transform:translateX(-3px);opacity:.7}66%{transform:translateX(3px)}}
</style>
