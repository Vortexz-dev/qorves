<script lang="ts">
  // LOCUS · Demir Kervan gemi içi (M3): iki güverte, oda oda pişmiş ışık, kayar kapılar, efektler. Ekranlar canlı gemi kaydından beslenir.
  import { onMount } from 'svelte';
  import { ShipScene, type Prompt, type FlightInfo } from './ship/engine';
  import { COLORS } from './ship/mp';
  import { RACE_GROUPS, RACES } from '../../../../lib/data/character';
  import { SMOODS, SMOOD_ORDER, type SMood } from './ship/moods';
  import type { ShipData } from './ship/screens';
  import { watchShip } from '../../../../ship/live';
  import { stats, part, BRAND, chassisOf, startDoc, type ShipDoc, type Engine, type Core } from '../../../../ship/sys';
  import { wm } from '../../../../desktop/wm.svelte';
  import { session } from '../../../../lib/session.svelte';
  import { backend } from '../../../../lib/backend';

  let host: HTMLDivElement; let scene: ShipScene | null = null;
  let ready = $state(false), prog = $state(0), label = $state('BAŞLATILIYOR'), fail = $state('');
  let fps = $state(0), calls = $state(0), tris = $state(0), locked = $state(false), hud = $state(true), help = $state(true);
  let mood = $state<SMood>('park'), prompt = $state<Prompt>({ key: '', text: '' }), room = $state(''), toast = $state('');
  const qStore = localStorage.getItem('qv.locus.q'); let quality = $state<'auto' | 'high' | 'low'>(qStore === 'high' || qStore === 'low' ? qStore : 'auto');
  // v5: flight status (pilot hints) + avatar look (race + suit colour, seen by other players)
  let flight = $state<FlightInfo | null>(null), lookOpen = $state(false);
  function initLook() {
    try { const v = JSON.parse(localStorage.getItem('qv.locus.look') || 'null'); if (v && typeof v.r === 'string' && typeof v.c === 'number') return v as { r: string; c: number }; } catch { /* */ }
    const cr = String(session.user?.character?.race ?? '').trim().toLocaleLowerCase('tr-TR'); const m = RACES.find((x) => x.id === cr || x.label.toLocaleLowerCase('tr-TR') === cr);
    return { r: m?.id ?? 'insan', c: -1 };
  }
  let look = $state(initLook());
  function setLook(r: string, c: number) { look = { r, c }; localStorage.setItem('qv.locus.look', JSON.stringify(look)); scene?.setLook(r, c < 0 ? 0 : c); }
  const PH: Record<string, string> = { off: 'MOTORLAR KAPALI', boot: 'MOTORLAR ÇALIŞIYOR', idle: 'SEYİR', spool: 'SIÇRAMA ŞARJI', jump: 'HİPER SIÇRAMA', exit: 'VARIŞ', down: 'MOTORLAR KAPANIYOR' };
  const brand = (id: string) => (BRAND[id] ?? id).replace(/\s*\(.*\)\s*/, '');
  const fmt = (n: number) => n.toLocaleString('tr-TR');
  function toData(d: ShipDoc): Partial<ShipData> {
    let st; try { st = stats(d); } catch { return {}; }
    const eng = part(d.engine) as Engine | null, core = part(d.core) as Core | null, ch = chassisOf(d);
    return { name: d.name || 'Demir Kervan', chassis: `${ch?.name ?? 'T1 Outrider'}`, engine: eng ? `${brand(eng.brand)} ${eng.model}` : d.engine, core: core ? `${brand(core.brand)} ${core.model}` : d.core,
      armor: st.armor, shield: st.shield, thrust: st.thrust, powerDraw: st.powerDraw, powerOutput: st.powerOutput, skarnit: st.skarnit, skarnitMax: st.skarnitMax, mass: st.mass, maxMass: st.maxMass, cargoUsed: st.cargoUsed, cargoCap: st.cargoCap, warnings: st.warnings };
  }
  const base: ShipData = { name: 'Demir Kervan', chassis: 'T1 Outrider', engine: 'Anvilheart Twin', core: 'Emberhold', armor: 0, shield: 0, thrust: 0, powerDraw: 0, powerOutput: 1, skarnit: 0, skarnitMax: 1, mass: 0, maxMass: 1, cargoUsed: 0, cargoCap: 1, warnings: [], mood: 'park', moodLabel: SMOODS.park.label, t: 0, doors: {}, room: '' };

  onMount(() => {
    const data: ShipData = { ...base, doors: {}, ...toData(startDoc()) };
    try {
      scene = new ShipScene(host, {
        progress: (p, l) => { prog = p; label = l; },
        ready: () => (ready = true),
        stats: (f, c, t) => { fps = f; calls = c; tris = t; },
        lock: (on) => { locked = on; if (on) help = false; },
        prompt: (p) => (prompt = p),
        room: (n) => (room = n),
        deck: (l) => { toast = l; setTimeout(() => (toast = ''), 2600); },
        error: (m) => (fail = m),
        flight: (f) => (flight = f),
        mood: (m) => (mood = m),
      }, { quality, data, look: { ...look }, net: backend.kind === 'firebase' && session.user ? { uid: session.user.uid, name: session.user.character?.name || session.user.username } : null });
    } catch (e) { fail = String((e as Error)?.message ?? e); }
    if (new URLSearchParams(location.search).has('qc')) (window as unknown as { __kv: unknown }).__kv = scene;
    const stop = watchShip((s) => { if (s) scene?.setData(toData(s)); });
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.key === 'Escape') { if (scene && (scene.locked || performance.now() - scene.lastUnlock < 600)) { e.stopImmediatePropagation(); } return; }
      if (e.code === 'KeyH') hud = !hud;
      else if (/^Digit[1-4]$/.test(e.code)) setMood(SMOOD_ORDER[Number(e.code.slice(5)) - 1]);
    };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); stop(); scene?.dispose(); scene = null; };
  });
  $effect(() => { const m = wm.coreMin; scene?.pauseExt(!!m); });
  function setMood(m: SMood) { mood = m; scene?.setMood(m); }
  function setQ(q: 'auto' | 'high' | 'low') { quality = q; localStorage.setItem('qv.locus.q', q); scene?.setQuality(q); }
  const accent = $derived(SMOODS[mood].accent);
</script>

<div class="kv" style={`--ac:${accent}`} data-kervan={ready ? 'ready' : 'loading'}>
  <div class="gl" bind:this={host}></div>

  {#if fail}
    <div class="load"><b>Gemi açılamadı</b><span class="mono">{fail.slice(0, 180)}</span><small>Tarayıcıda donanım hızlandırma (WebGL 2) açık olmalı.</small></div>
  {:else if !ready}
    <div class="load">
      <div class="k mono">DEMİR KERVAN · GEMİ İÇİ</div>
      <div class="bar"><i style={`width:${Math.round(prog * 100)}%`}></i></div>
      <div class="l mono"><span>{label}</span><span>%{Math.round(prog * 100)}</span></div>
    </div>
  {/if}

  {#if ready && hud}
    {#if !prompt.text || prompt.text !== 'KALK'}<div class="cross"></div>{/if}
    <header class="tl">
      <h1>Demir Kervan</h1>
      <div class="sub mono">{room.toLocaleUpperCase('tr-TR') || 'GEMİ'} · T1 OUTRIDER · {SMOODS[mood].hint}</div>
    </header>
    <aside class="tr mono">
      <div class="perf"><b class:warn={fps < 40}>{fps}</b><span>FPS</span><em>{calls} çağrı · {fmt(Math.round(tris / 1000))}k üçgen</em></div>
      <div class="seg">{#each [['auto', 'Oto'], ['high', 'Yüksek'], ['low', 'Düşük']] as [q, l] (q)}<button class:on={quality === q} onclick={() => setQ(q as 'auto' | 'high' | 'low')}>{l}</button>{/each}</div>
      <button class="lookb" class:on={lookOpen} onclick={() => (lookOpen = !lookOpen)}><i style={`background:${COLORS[look.c < 0 ? 0 : look.c]}`}></i>Görünüm</button>
      {#if lookOpen}
        <div class="look">
          <label for="kv-race">Irk</label>
          <select id="kv-race" value={look.r} onchange={(e) => setLook((e.currentTarget as HTMLSelectElement).value, look.c)}>
            {#each RACE_GROUPS as g (g.group)}<optgroup label={g.group}>{#each g.races as r (r.id)}<option value={r.id}>{r.label}</option>{/each}</optgroup>{/each}
          </select>
          <span class="lbl">Tulum rengi</span>
          <div class="sw">{#each COLORS as c, i (c)}<button aria-label={`Renk ${i + 1}`} class:on={(look.c < 0 ? 0 : look.c) === i} style={`background:${c}`} onclick={() => setLook(look.r, i)}></button>{/each}</div>
          <small>Diğer oyuncular seni bu görünümle görür.</small>
        </div>
      {/if}
    </aside>
    {#if flight && (flight.pilot || flight.ph !== 'off')}
      <div class="fl mono" class:hot={flight.ph === 'spool' || flight.ph === 'jump'}>
        <div class="st"><b>{PH[flight.ph]}</b>{#if flight.ph !== 'off'}<span>{flight.loc}</span>{/if}</div>
        {#if flight.ph !== 'off' && flight.ph !== 'down'}<div class="th"><i style={`width:${Math.round(flight.th * 100)}%`}></i></div><div class="row"><span>İTKİ %{Math.round(flight.th * 100)}</span><span>{flight.ph === 'jump' ? '—' : flight.speed} m/s</span></div>{/if}
        {#if flight.pilot}
          <div class="hk">
            {#if flight.ph === 'off'}<span><kbd>G</kbd> motorları çalıştır</span>{:else}<span><kbd>G</kbd> motorları durdur</span>{/if}
            {#if flight.ph === 'idle'}<span><kbd>W</kbd>/<kbd>S</kbd> itki</span><span><kbd>J</kbd> hiper sıçrama</span>{/if}
            <span>Soldaki panele bak · <kbd>F</kbd>/tık anahtar</span>
          </div>
        {/if}
      </div>
    {/if}
    {#if prompt.text}<div class="prompt mono"><kbd>{prompt.key}</kbd> {prompt.text}</div>{/if}
    {#if toast}<div class="toast mono">{toast}</div>{/if}
    <nav class="moods">
      {#each SMOOD_ORDER as m, i (m)}<button class:on={mood === m} style={`--mc:${SMOODS[m].accent}`} onclick={() => setMood(m)}><i></i><span>{SMOODS[m].label}</span><kbd class="mono">{i + 1}</kbd></button>{/each}
    </nav>
    <div class="keys mono"><span><kbd>W A S D</kbd> yürü</span><span><kbd>Shift</kbd> koş</span><span><kbd>Fare</kbd> bak</span><span><kbd>Sağ tık</kbd> yakınlaş</span><span><kbd>F</kbd> etkileşim</span><span><kbd>G</kbd> motor (pilot)</span><span><kbd>B</kbd> kepenkler</span><span><kbd>1–4</kbd> mod</span><span><kbd>H</kbd> arayüz</span></div>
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
  .toast{position:absolute;left:50%;top:64px;transform:translateX(-50%);font-size:10.5px;letter-spacing:.14em;color:var(--ac);background:rgba(11,12,14,.6);padding:6px 10px;pointer-events:none}
  kbd{font-family:inherit;font-size:10px;border:1px solid rgba(236,232,222,.35);padding:1px 5px;margin-right:4px;color:#ece8de}
  .moods{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:6px}
  .moods button{display:flex;align-items:center;gap:7px;font:inherit;font-size:11px;color:#d8d4ca;background:rgba(11,12,14,.6);border:1px solid rgba(236,232,222,.14);padding:7px 10px;cursor:pointer}
  .moods button i{width:7px;height:7px;border-radius:50%;background:var(--mc);opacity:.55}
  .moods button.on{border-color:var(--mc);color:#fff}.moods button.on i{opacity:1;box-shadow:0 0 8px var(--mc)}
  .moods kbd{margin:0 0 0 2px;opacity:.6}
  .keys{position:absolute;left:18px;bottom:18px;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:10px;color:#a8a49a;max-width:320px;text-shadow:0 1px 6px #000}
  .hint{position:absolute;left:50%;top:64px;transform:translateX(-50%);font-size:10.5px;letter-spacing:.08em;color:#d8d4ca;background:rgba(11,12,14,.55);padding:6px 10px;pointer-events:none}.hint.dim{opacity:.6;top:auto;bottom:14px}
  .lookb{display:flex;align-items:center;gap:6px;font:inherit;font-size:10px;letter-spacing:.08em;color:#d8d4ca;background:rgba(11,12,14,.55);border:1px solid rgba(236,232,222,.18);padding:5px 9px;cursor:pointer}.lookb.on{border-color:var(--ac)}
  .lookb i{width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
  .look{display:grid;gap:6px;width:220px;padding:10px;background:rgba(11,12,14,.86);border:1px solid rgba(236,232,222,.16);font-size:10.5px;text-align:left;justify-items:start}
  .look label,.look .lbl{letter-spacing:.14em;color:#a8a49a;font-size:9.5px}
  .look select{width:100%;font:inherit;font-size:11px;color:#ece8de;background:#16181b;border:1px solid rgba(236,232,222,.2);padding:4px}
  .look .sw{display:flex;flex-wrap:wrap;gap:5px}.look .sw button{width:18px;height:18px;border:1px solid rgba(0,0,0,.6);cursor:pointer;padding:0}.look .sw button.on{outline:2px solid #ece8de;outline-offset:1px}
  .look small{color:#8a8a84;font-size:9.5px}
  .fl{position:absolute;left:18px;bottom:64px;width:260px;padding:9px 11px;background:rgba(11,12,14,.62);border-left:2px solid #ffb35c;font-size:10px;color:#d8d4ca;display:grid;gap:6px;pointer-events:none}
  .fl.hot{border-left-color:#8fb4ff}
  .fl .st{display:flex;justify-content:space-between;gap:8px;letter-spacing:.14em}.fl .st b{color:#ffb35c;font-weight:600}.fl.hot .st b{color:#8fb4ff}.fl .st span{color:#a8a49a}
  .fl .th{height:3px;background:#2c2d31}.fl .th i{display:block;height:100%;background:#ffb35c;transition:width .2s}
  .fl .row{display:flex;justify-content:space-between;color:#a8a49a}
  .fl .hk{display:flex;flex-wrap:wrap;gap:3px 10px;color:#a8a49a}
  @media (max-width:900px){.keys{display:none}.moods button span{display:none}}
</style>
