<script lang="ts">
  // DENEYSEL 3D VİTRİN — Hangar Bay 07 · Demir Kervan. Three.js ile gerçek zamanlı, yürünebilir hangar. Gemi bilgileri canlı gemi kaydından (Docked & Loaded) okunur.
  import { onMount } from 'svelte';
  import { HangarScene, type HotId, type HotView, type Quality, type CamMode } from './engine';
  import { MOODS, MOOD_ORDER, type Mood } from './moods';
  import { watchShip, watchShipLog, type ShipLog } from '../../../../ship/live';
  import { stats, part, BRAND, chassisOf, startDoc, type ShipDoc, type Engine, type Core, type TrailerDef } from '../../../../ship/sys';
  import { session } from '../../../../lib/session.svelte';
  import { wm, coreBack, openApp } from '../../../../desktop/wm.svelte';

  const isDM = session.user?.role === 'dm';
  let host: HTMLDivElement, scene: HangarScene | null = null;
  let ready = $state(false), boot = $state<string[]>([]), fps = $state(0), calls = $state(0), tris = $state(0);
  let hot = $state<HotView[]>([]), focus = $state<HotId | null>(null), locked = $state(false), panel = $state<HotId | null>(null), hud = $state(true);
  let mood = $state<Mood>('normal'), quality = $state<Quality>(localStorage.getItem('qv.lab3d.q') === 'mid' ? 'mid' : 'high'), mode = $state<CamMode>('walk'), auto = $state(false), help = $state(true);
  let doc = $state<ShipDoc>(startDoc()), log = $state<ShipLog[]>([]), fail = $state('');
  const st = $derived(stats(doc));
  const eng = $derived(part(doc.engine) as Engine | null), core = $derived(part(doc.core) as Core | null), ch = $derived(chassisOf(doc));
  const trs = $derived(doc.trailers.map((t) => part(t.id) as TrailerDef | null).filter((x): x is TrailerDef => !!x));
  const brand = (id: string) => (BRAND[id] ?? id).replace(/\s*\(.*\)\s*/, '');
  const shipOpts = (d: ShipDoc) => ({ trailers: d.trailers.map((t) => part(t.id) as TrailerDef | null).filter((x): x is TrailerDef => !!x).map((t) => ({ label: (BRAND[t.brand] ?? t.brand).replace(/\s*\((.*)\)/, (_, a: string) => ' · ' + a.split(' ')[0]), model: `${t.model} · ${t.type}`, red: t.brand.startsWith('ara') })) });
  const accent = $derived(MOODS[mood].accent);
  const fmt = (n: number, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d });
  const HOT: Record<HotId, { t: string; code: string }> = {
    ramp: { t: 'Biniş Rampası', code: 'HB07 · RMP-01' }, engine: { t: 'Motor & Çekirdek', code: 'HB07 · PWR-02' }, cargo: { t: 'Kargo Manifestosu', code: 'HB07 · MNF-03' },
    viewport: { t: 'Gözlem Ağzı', code: 'HB07 · FLD-04' }, comms: { t: 'İletişim Konsolu', code: 'HB07 · COM-05' },
  };
  const BOOT = ['HANGAR BAY 07 · BAĞLANTI KURULUYOR', 'GÜVERTE ZEMİNİ · YANSIMA HARİTASI', 'KAYITLI GEMİ · DEMİR KERVAN', 'IŞIK HACİMLERİ DERLENİYOR', 'KUVVET ALANI DEVREDE'];

  onMount(() => {
    let alive = true; BOOT.forEach((l, i) => setTimeout(() => alive && !ready && (boot = [...boot, l]), 160 + i * 280));
    try {
      scene = new HangarScene(host, {
        stats: (f, c, t) => { fps = f; calls = c; tris = t; },
        hot: (l, f) => { hot = l; focus = f; },
        lock: (on) => { locked = on; if (on) help = false; },
        open: (id) => openPanel(id),
        ready: () => setTimeout(() => alive && (ready = true), 250),
      }, { quality, ship: shipOpts(doc) });
    } catch (e) { fail = String((e as Error)?.message ?? e); }
    const stopS = watchShip((s) => { if (s) { doc = s; scene?.setShip(shipOpts(s)); } });
    const stopL = isDM ? watchShipLog((l) => (log = l.slice(0, 6))) : () => {};
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') { if (panel) { e.stopImmediatePropagation(); closePanel(); return; } if (scene && (scene.locked || performance.now() - scene.lastUnlock < 600)) { e.stopImmediatePropagation(); return; } return; }
      if (e.code === 'KeyV') setMode(mode === 'walk' ? 'orbit' : 'walk');
      else if (e.code === 'KeyH') hud = !hud;
      else if (/^Digit[1-4]$/.test(e.code)) setMood(MOOD_ORDER[Number(e.code.slice(5)) - 1]);
    };
    addEventListener('keydown', key, true);
    return () => { alive = false; removeEventListener('keydown', key, true); stopS(); stopL(); scene?.dispose(); scene = null; if (coreBack.go === closePanel) coreBack.go = null; };
  });
  $effect(() => { const m = wm.coreMin; scene?.pauseExt(m); });
  function openPanel(id: HotId) { panel = id; scene?.unlock(); coreBack.go = closePanel; }
  function closePanel() { panel = null; if (coreBack.go === closePanel) coreBack.go = null; }
  function setMood(m: Mood) { mood = m; scene?.setMood(m); }
  function setQ(q: Quality) { quality = q; localStorage.setItem('qv.lab3d.q', q); scene?.setQuality(q); }
  function setMode(m: CamMode) { mode = m; scene?.setMode(m); if (m === 'orbit') panel = panel; }
  function setAuto(on: boolean) { auto = on; scene?.setAuto(on); }
  function go(id: HotId) { scene?.goto(id); mode = 'walk'; }
  const integrity = $derived(mood === 'alarm' ? 100 : mood === 'launch' ? 100 : mood === 'night' ? 62 : 84);
</script>

<div class="lab" style={`--ac:${accent}`} class:locked>
  <div class="gl" bind:this={host}></div>

  {#if fail}
    <div class="boot"><b>3D sahne açılamadı</b><span class="mono">{fail.slice(0, 160)}</span><small>Tarayıcıda donanım hızlandırma (WebGL 2) açık olmalı.</small></div>
  {:else if !ready}
    <div class="boot"><div class="mark mono">DENEYSEL 3D VİTRİN</div><ul class="mono">{#each boot as l, i (i)}<li>{l}</li>{/each}</ul><div class="bar"><i style={`width:${(boot.length / BOOT.length) * 100}%`}></i></div></div>
  {/if}

  {#if ready && hud}
    <!-- etkileşim noktaları -->
    <div class="hots">
      {#each hot as h (h.id)}{#if h.on && (mode === 'orbit' || h.d < 22)}
        <button class="hp" class:f={focus === h.id} style={`transform:translate(${h.x}px,${h.y}px)`} onclick={() => openPanel(h.id)} tabindex="-1">
          <i></i><span><b>{HOT[h.id].t}</b><em class="mono">{fmt(h.d)} m</em></span>{#if focus === h.id}<kbd class="mono">E · İNCELE</kbd>{/if}
        </button>
      {/if}{/each}
    </div>
    {#if mode === 'walk'}<div class="cross" class:f={!!focus}></div>{/if}

    <header class="tl">
      <div class="badge mono">DENEYSEL 3D VİTRİN</div>
      <h1>Hangar Bay 07</h1><div class="sub mono">DEMİR KERVAN · {ch.name} · {MOODS[mood].hint}</div>
    </header>
    <aside class="tr mono">
      <div class="perf"><b class:warn={fps < 50}>{fps}</b><span>FPS</span><em>{calls} çağrı · {fmt(tris / 1000)}k üçgen</em></div>
      <div class="seg"><button class:on={quality === 'high'} onclick={() => setQ('high')}>Yüksek</button><button class:on={quality === 'mid'} onclick={() => setQ('mid')}>Orta</button></div>
      <div class="seg"><button class:on={mode === 'walk'} onclick={() => setMode('walk')}>Yürüyüş</button><button class:on={mode === 'orbit'} onclick={() => setMode('orbit')}>Yörünge</button></div>
      {#if mode === 'orbit'}<label class="chk"><input type="checkbox" checked={auto} onchange={(e) => setAuto((e.currentTarget as HTMLInputElement).checked)} /> Sinematik dönüş</label>{/if}
    </aside>

    <nav class="moods">
      {#each MOOD_ORDER as m, i (m)}<button class:on={mood === m} style={`--mc:${MOODS[m].accent}`} onclick={() => setMood(m)}><i></i><span>{MOODS[m].label}</span><kbd class="mono">{i + 1}</kbd></button>{/each}
    </nav>

    <div class="bl mono">
      <div class="goto"><span>GİT</span>{#each Object.keys(HOT) as id (id)}<button onclick={() => go(id as HotId)} title={HOT[id as HotId].t}>{HOT[id as HotId].t}</button>{/each}</div>
      <div class="keys">{#if mode === 'walk'}<span><kbd>W A S D</kbd> yürü</span><span><kbd>Shift</kbd> koş</span><span><kbd>Fare</kbd> bak</span><span><kbd>E</kbd> incele</span>{:else}<span><kbd>Sol tık</kbd> döndür</span><span><kbd>Sağ tık</kbd> kaydır</span><span><kbd>Tekerlek</kbd> yakınlaş</span>{/if}<span><kbd>V</kbd> kamera</span><span><kbd>1–4</kbd> mod</span><span><kbd>H</kbd> arayüz</span></div>
    </div>
    {#if mode === 'walk' && !locked && !panel && help}<div class="hint mono">Tıkla: fareyi kilitle (ESC bırakır) · Basılı tutup sürükle: serbest bakış</div>{/if}
  {/if}
  {#if ready && !hud}<div class="hint mono dim">H · arayüzü geri getir</div>{/if}

  {#if panel}
    <div class="pn" role="dialog" tabindex="-1" aria-label={HOT[panel].t}>
      <header><span class="mono code">{HOT[panel].code}</span><h2>{HOT[panel].t}</h2><button class="x" onclick={closePanel} aria-label="Kapat">×</button></header>
      <div class="body">
        {#if panel === 'ramp'}
          <dl><dt>Gemi</dt><dd>{doc.name}</dd><dt>Şasi</dt><dd>{ch.name} · {ch.id}</dd><dt>Kabin zırhı</dt><dd>{st.armor}</dd><dt>Kalkan</dt><dd>{st.shield}{st.regen ? ` · +${st.regen}/tur` : ''}</dd><dt>Dorse</dt><dd>{trs.length ? trs.map((t) => t.model).join(', ') : 'Takılı değil'}</dd><dt>Rampa</dt><dd class:bad={mood === 'alarm' || mood === 'launch'}>{mood === 'alarm' ? 'Kilitli · alarm protokolü' : mood === 'launch' ? 'Kapalı · kalkış hazırlığı' : 'Açık · basınç eşit'}</dd></dl>
          <div class="rooms">{#each ['Kokpit', 'Oturma alanı', 'Uyku odası', 'Tuvalet', 'Kabin ambarı', 'Motor bölmesi', 'Çekirdek odası'] as r (r)}<span>{r}</span>{/each}</div>
        {:else if panel === 'engine'}
          <dl><dt>Motor</dt><dd>{eng ? `${brand(eng.brand)} · ${eng.model}` : doc.engine}</dd><dt>İtki</dt><dd>{fmt(st.thrust)}</dd><dt>Çekirdek</dt><dd>{core ? `${brand(core.brand)} · ${core.model}` : doc.core}</dd>
            <dt>Güç</dt><dd class:bad={st.powerDraw > st.powerOutput}>{fmt(st.powerDraw)} / {fmt(st.powerOutput)}</dd><dt>Skarnit</dt><dd>{fmt(st.skarnit, 1)} / {fmt(st.skarnitMax)}</dd><dt>Manevra</dt><dd>{st.band} · {fmt(st.mobility)}</dd><dt>Kütle</dt><dd>{fmt(st.mass)} / {fmt(st.maxMass)} t</dd></dl>
          <div class="meter"><span>Motor gücü</span><b style={`width:${Math.round(MOODS[mood].engine * 100)}%`}></b><em>{Math.round(MOODS[mood].engine * 100)}%</em></div>
          {#if st.warnings.length}<ul class="warn">{#each st.warnings as w (w)}<li>{w}</li>{/each}</ul>{/if}
        {:else if panel === 'cargo'}
          <div class="meter"><span>Doluluk</span><b style={`width:${Math.min(100, Math.round((st.cargoUsed / Math.max(1, st.cargoCap)) * 100))}%`}></b><em>{fmt(st.cargoUsed)} / {fmt(st.cargoCap)}</em></div>
          <dl>{#each st.holds as h (h.loc)}<dt>{h.name}</dt><dd>{fmt(h.used)} / {fmt(h.cap)}{isDM && h.hidden ? ` · gizli ${fmt(h.hiddenUsed)}/${fmt(h.hidden)}` : ''}</dd>{/each}</dl>
          {@const items = doc.cargo.filter((c) => isDM || !c.hidden)}
          {#if items.length}<ul class="cargo">{#each items as c (c.id)}<li><span>{c.name}</span><em class="mono">{fmt(c.mass, 1)} t{c.hazardous ? ' · TEHLİKELİ' : ''}{isDM && c.hidden ? ' · GİZLİ' : ''}</em></li>{/each}</ul>{:else}<p class="mut">Manifesto boş. Yük, Docked &amp; Loaded'dan eklenir.</p>{/if}
        {:else if panel === 'viewport'}
          <dl><dt>Alan bütünlüğü</dt><dd>%{integrity}</dd><dt>Alan durumu</dt><dd>{mood === 'launch' ? 'Tam güç · çıkış koridoru açık' : mood === 'alarm' ? 'Takviyeli · çıkış kapalı' : mood === 'night' ? 'Tasarruf modu' : 'Normal'}</dd><dt>İç basınç</dt><dd>1,00 atm</dd><dt>Dış trafik</dt><dd>16 temas</dd></dl>
          <p class="mut">Dışarıdaki gezegen ve trafik temsilîdir; kampanyada belirli bir yer değildir.</p>
        {:else if panel === 'comms'}
          {#if isDM && log.length}
            <p class="lab2 mono">TERSANE KAYDI (yalnız DM)</p><ul class="cargo">{#each log as l (l.id)}<li><span>{l.text}</span><em class="mono">{l.name} · {new Date(l.at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</em></li>{/each}</ul>
          {:else}
            <ul class="cargo"><li><span>Liman kontrol · Hangar 07 kalkış sırasında</span><em class="mono">KANAL 07</em></li><li><span>Gümrük taraması beklemede</span><em class="mono">OTOMATİK</em></li><li><span>Rıhtım ücreti hesabı açık</span><em class="mono">LİMAN</em></li></ul>
          {/if}
          <dl><dt>Kanal</dt><dd>Liman Kontrol · 07</dd><dt>Sinyal</dt><dd>{mood === 'alarm' ? 'Acil durum bandı' : 'Temiz'}</dd></dl>
        {/if}
      </div>
      <footer><button class="act" onclick={() => openApp('ship')}>Docked &amp; Loaded'da aç</button><button class="act ghost" onclick={closePanel}>Kapat · ESC</button></footer>
    </div>
  {/if}
</div>

<style>
  .lab{position:absolute;inset:0;overflow:hidden;background:#000;color:#dfe8ee;--ac:#33e6ff}
  .gl{position:absolute;inset:0}
  .lab.locked .gl{cursor:none}
  .boot{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:radial-gradient(ellipse at 50% 60%,#0b1219 0%,#020305 70%);z-index:4;transition:opacity .6s}
  .boot .mark{font-size:11px;letter-spacing:.42em;color:var(--ac);border:1px solid color-mix(in srgb,var(--ac) 45%,transparent);padding:6px 14px}
  .boot ul{list-style:none;margin:0;padding:0;min-height:118px;width:min(420px,80vw);font-size:12px;letter-spacing:.14em;color:#8fa6b5}
  .boot li{padding:3px 0;border-bottom:1px solid rgba(143,166,181,.08)}.boot li:last-child{color:#e8f4fa}
  .boot .bar{width:min(420px,80vw);height:2px;background:rgba(255,255,255,.08)}.boot .bar i{display:block;height:100%;background:var(--ac);transition:width .3s}
  .boot b{font-size:18px}.boot small{color:#8fa6b5}
  .hots{position:absolute;inset:0;pointer-events:none;z-index:2}
  .hp{position:absolute;left:0;top:0;pointer-events:auto;display:flex;align-items:center;gap:8px;background:none;border:0;padding:0;color:#e8f2f8;cursor:pointer;font:inherit;will-change:transform}
  .hp i{width:11px;height:11px;margin:-5.5px 0 0 -5.5px;transform:rotate(45deg);border:1.5px solid var(--ac);background:rgba(0,0,0,.4);box-shadow:0 0 10px color-mix(in srgb,var(--ac) 60%,transparent)}
  .hp span{display:flex;flex-direction:column;line-height:1.15;padding:3px 8px 3px 6px;border-left:1px solid color-mix(in srgb,var(--ac) 50%,transparent);background:linear-gradient(90deg,rgba(3,6,10,.72),rgba(3,6,10,0));opacity:.78}
  .hp b{font-size:12px;font-weight:700;letter-spacing:.06em}.hp em{font-style:normal;font-size:10.5px;color:#9fb3c0}
  .hp.f i{background:var(--ac);width:13px;height:13px}.hp.f span{opacity:1}
  .hp kbd{font-size:10.5px;letter-spacing:.16em;color:#05070a;background:var(--ac);padding:3px 7px}
  .cross{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;pointer-events:none;z-index:2;opacity:.65}
  .cross::before,.cross::after{content:'';position:absolute;background:#e8f2f8}.cross::before{left:8.5px;top:4px;width:1px;height:10px}.cross::after{top:8.5px;left:4px;height:1px;width:10px}
  .cross.f{opacity:1}.cross.f::before,.cross.f::after{background:var(--ac)}
  .tl{position:absolute;left:24px;top:62px;z-index:3;pointer-events:none;text-shadow:0 1px 8px rgba(0,0,0,.8)}
  .badge{display:inline-block;font-size:10px;letter-spacing:.34em;color:#05070a;background:var(--ac);padding:4px 9px 3px;margin-bottom:10px}
  .tl h1{margin:0;font-size:26px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#f1f5f8}
  .tl .sub{margin-top:4px;font-size:11px;letter-spacing:.12em;color:#a9bac6;text-transform:uppercase}
  .tr{position:absolute;right:18px;top:60px;z-index:3;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
  .perf{display:grid;grid-template-columns:auto auto;column-gap:6px;align-items:baseline;text-align:right;padding:6px 10px;background:rgba(3,6,10,.6);border-right:2px solid var(--ac)}
  .perf b{font-size:22px;color:#f1f5f8;font-weight:700}.perf b.warn{color:#ffb347}.perf span{font-size:10px;letter-spacing:.2em;color:#9fb3c0}.perf em{grid-column:1/3;font-style:normal;font-size:10px;color:#7f93a1}
  .seg{display:flex;background:rgba(3,6,10,.6);border:1px solid rgba(255,255,255,.1)}
  .seg button,.goto button{font:inherit;font-size:11px;letter-spacing:.1em;color:#a9bac6;background:none;border:0;padding:6px 11px;cursor:pointer}
  .seg button.on{color:#05070a;background:var(--ac)}.seg button:not(.on):hover,.goto button:hover{color:#fff;background:rgba(255,255,255,.06)}
  .chk{font-size:11px;color:#a9bac6;display:flex;gap:6px;align-items:center;cursor:pointer}
  .moods{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);z-index:3;display:flex;gap:2px;background:rgba(3,6,10,.62);padding:3px;border:1px solid rgba(255,255,255,.08)}
  .moods button{display:flex;align-items:center;gap:8px;font:inherit;font-size:12px;font-weight:700;letter-spacing:.06em;color:#b6c4ce;background:none;border:0;padding:8px 14px;cursor:pointer;border-bottom:2px solid transparent}
  .moods button i{width:7px;height:7px;background:var(--mc);box-shadow:0 0 8px var(--mc)}
  .moods button kbd{font-size:10px;color:#6f8290}
  .moods button.on{color:#fff;border-bottom-color:var(--mc);background:rgba(255,255,255,.05)}.moods button:hover{color:#fff}
  .bl{position:absolute;left:20px;bottom:20px;z-index:3;display:flex;flex-direction:column;gap:8px;max-width:calc(50vw - 300px)}
  .goto{display:flex;flex-wrap:wrap;align-items:center;background:rgba(3,6,10,.55);border-left:2px solid var(--ac)}
  .goto span{font-size:10px;letter-spacing:.26em;color:var(--ac);padding:0 8px 0 10px}.goto button{font-size:10.5px;padding:5px 8px}
  .keys{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:10.5px;color:#8fa2ae}
  .keys kbd{font:inherit;color:#e6eef3;border:1px solid rgba(255,255,255,.18);padding:1px 5px;margin-right:4px}
  .hint{position:absolute;left:50%;bottom:84px;transform:translateX(-50%);z-index:3;font-size:11px;letter-spacing:.1em;color:#d5e1e8;background:rgba(3,6,10,.6);padding:7px 14px;pointer-events:none}
  .hint.dim{bottom:20px;opacity:.5}
  .pn{position:absolute;right:18px;top:200px;width:min(390px,calc(100vw - 36px));max-height:calc(100% - 290px);z-index:5;display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(6,10,15,.92),rgba(4,7,11,.88));border:1px solid color-mix(in srgb,var(--ac) 30%,transparent);box-shadow:0 20px 60px rgba(0,0,0,.6);animation:pin .28s cubic-bezier(.2,.8,.2,1)}
  .pn::before{content:'';position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,transparent 1px 3px)}
  .pn::after{content:'';position:absolute;left:-1px;top:-1px;width:22px;height:22px;border-left:2px solid var(--ac);border-top:2px solid var(--ac);pointer-events:none}
  @keyframes pin{from{opacity:0;transform:translateX(18px)}}
  .pn header{display:grid;grid-template-columns:1fr auto;padding:14px 14px 10px 16px;border-bottom:1px solid rgba(255,255,255,.07)}
  .pn .code{font-size:10px;letter-spacing:.26em;color:var(--ac)}.pn h2{grid-column:1;margin:4px 0 0;font-size:17px;letter-spacing:.06em;text-transform:uppercase}
  .pn .x{grid-row:1/3;grid-column:2;align-self:start;background:none;border:0;color:#9fb3c0;font-size:22px;line-height:1;cursor:pointer;padding:0 2px}.pn .x:hover{color:#fff}
  .body{padding:12px 16px 6px;overflow:auto}
  dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0 0 10px;font-size:12.5px}
  dt{color:#8fa2ae;letter-spacing:.04em}dd{margin:0;text-align:right;color:#eef4f7;font-weight:600}dd.bad{color:#ff6a6a}
  .rooms{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}.rooms span{font-size:10.5px;padding:3px 7px;border:1px solid rgba(255,255,255,.12);color:#b6c4ce}
  .meter{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:10px;margin:2px 0 12px;font-size:11px;color:#8fa2ae}
  .meter b{height:4px;background:var(--ac);box-shadow:0 0 8px var(--ac);justify-self:start;min-width:2px;transition:width .6s}.meter em{font-style:normal;color:#eef4f7}
  .warn{margin:0 0 8px;padding:0;list-style:none;font-size:11.5px;color:#ffb347}.warn li::before{content:'▲ ';font-size:9px}
  .cargo{list-style:none;margin:0 0 10px;padding:0;font-size:12px}.cargo li{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.05)}.cargo em{font-style:normal;font-size:10.5px;color:#8fa2ae;white-space:nowrap}
  .mut{font-size:11.5px;color:#8fa2ae;margin:4px 0 10px}.lab2{font-size:10px;letter-spacing:.2em;color:var(--ac);margin:0 0 4px}
  .pn footer{display:flex;gap:6px;padding:10px 14px 14px;border-top:1px solid rgba(255,255,255,.07)}
  .act{font:inherit;font-size:11.5px;font-weight:700;letter-spacing:.08em;color:#05070a;background:var(--ac);border:0;padding:8px 12px;cursor:pointer}.act.ghost{background:none;color:#b6c4ce;border:1px solid rgba(255,255,255,.14)}
  @media (max-width:900px){.bl{max-width:none;bottom:74px}.moods{bottom:12px}.moods button span{display:none}}
</style>
