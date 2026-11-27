<script lang="ts">
  // God's Eye · SAVAŞ KONSOLU (yalnız DM): kadro kur, NPC inisiyatifi at, savaşı başlat/ilerlet/bitir, birim ve efekt yönet.
  import { onMount } from 'svelte';
  import { bat, startDm, mutate, addUnits, rollNpc, startCombat, beginRounds, endCombat, next } from './store.svelte';
  import { order, uid8, SIDE, SIDE_COL, fxPath, tbOf, type Unit, type Side, type Link } from './model';
  import { players, watchScenes, colorOf, type Scene } from '../../../lib/gods';
  import { watchPresence, isOnline, LIVE, type Presence } from '../../../lib/live';
  import { ask } from '../../../lib/confirm.svelte';
  import { sfx } from '../../../lib/sfx';
  import UnitEditor from './UnitEditor.svelte';
  onMount(() => startDm());
  let pls = $state<{ uid: string; name: string; user: string; avatar: string }[]>([]), pres = $state<Presence[]>([]), scenes = $state<Scene[]>([]);
  onMount(() => { if (LIVE) players().then((l) => (pls = l)).catch(() => {}); const a = watchPresence((l) => (pres = l)); let b = () => {}; if (LIVE) b = watchScenes((l) => (scenes = l)); return () => { a(); b(); }; });
  const b = $derived(bat.dm);
  const ord = $derived(order(b?.units ?? []));
  let sel = $state(''), showLog = $state(localStorage.getItem('qv.bat.log') !== '0');
  const selU = $derived(b?.units.find((u) => u.id === sel) ? sel : '');
  const inB = (uid: string) => !!b?.units.some((u) => u.uid === uid);
  const modOf = (uid: string) => +(localStorage.getItem('qv.bat.mod.' + uid) ?? 0) || 0;
  function pcUnit(p: { uid: string; name: string; avatar: string }): Unit {
    const mod = modOf(p.uid);
    return { id: 'p_' + p.uid.slice(0, 10) + uid8().slice(-3), kind: 'pc', uid: p.uid, name: p.name, col: colorOf(p.uid), side: 'ally', hp: 10, mhp: 10, sh: 0, ac: 10, mod, init: null, tb: tbOf({ mod, kind: 'pc' }), hid: false, st: '', fx: [], ...(p.avatar && p.avatar.length < 6000 ? { img: p.avatar } : {}) };
  }
  const addPc = (p: (typeof pls)[number]) => { if (!inB(p.uid)) { addUnits([pcUnit(p)]); sfx.click(); } };
  const addAllPc = () => { const l = pls.filter((p) => !inB(p.uid)).map(pcUnit); if (l.length) { addUnits(l); sfx.granted(); } };
  // ---------- NPC formu ----------
  type Tpl = { name: string; side: Side; hp: number; ac: number; sh: number; mod: number; hid: boolean };
  let f = $state<Tpl & { n: number; link: string; sync: boolean }>({ name: '', side: 'enemy', hp: 20, ac: 12, sh: 0, mod: 1, hid: false, n: 1, link: '', sync: true });
  let tpls = $state<Tpl[]>(JSON.parse(localStorage.getItem('qv.bat.tpl') ?? '[]'));
  const layers = $derived(scenes.flatMap((s) => s.layers.filter((l) => l.k !== 'draw').map((l) => ({ v: s.id + '|' + l.id, label: `${s.name} › ${l.name}` }))));
  const NCOL: Record<Side, string[]> = { enemy: ['#ff2a55', '#ff5c7a', '#ff8a00', '#e0244a'], ally: ['#39ff8a', '#00f0ff', '#7df9ff'], neutral: ['#fcee0a', '#d4b26a', '#b46cff'] };
  function addNpc() {
    const name = f.name.trim().slice(0, 36); if (!name) return; const n = Math.max(1, Math.min(12, f.n | 0));
    const ln = layers.find((l) => l.v === f.link); const link: Link | undefined = ln ? { sid: f.link.split('|')[0], lid: f.link.split('|')[1], label: ln.label, sync: f.sync } : undefined;
    const us: Unit[] = Array.from({ length: n }, (_, i) => ({ id: 'n_' + uid8(), kind: 'npc', name: n > 1 ? `${name} ${i + 1}` : name, col: NCOL[f.side][i % NCOL[f.side].length], side: f.side, hp: f.hp, mhp: f.hp, sh: f.sh, ac: f.ac, mod: f.mod, init: null, tb: tbOf({ mod: f.mod, kind: 'npc' }), hid: f.hid, st: '', fx: [], ...(link && i === 0 ? { link } : {}) }));
    addUnits(us); sfx.granted();
    const t: Tpl = { name, side: f.side, hp: f.hp, ac: f.ac, sh: f.sh, mod: f.mod, hid: f.hid };
    tpls = [t, ...tpls.filter((x) => x.name !== name)].slice(0, 14); localStorage.setItem('qv.bat.tpl', JSON.stringify(tpls));
    f.name = ''; f.n = 1; f.link = '';
  }
  const useTpl = (t: Tpl) => { f = { ...f, ...t }; sfx.click(); };
  const dropTpl = (t: Tpl) => { tpls = tpls.filter((x) => x !== t); localStorage.setItem('qv.bat.tpl', JSON.stringify(tpls)); };
  // ---------- akış ----------
  const pcs = $derived(b?.units.filter((u) => u.kind === 'pc') ?? []);
  const rolled = $derived(pcs.filter((u) => u.init != null).length);
  const npcWait = $derived(b?.units.filter((u) => u.kind === 'npc' && u.init == null).length ?? 0);
  const act = $derived(b?.units.find((u) => u.id === b.active));
  async function end() { if (await ask('Savaş bitirilsin mi?', 'Bar bütün ekranlardan kalkar; kadro ve kayıt temizlenir.', 'Bitir')) endCombat(); }
  async function begin() {
    const miss = pcs.filter((u) => u.init == null).map((u) => u.name);
    if (miss.length && !(await ask('Herkes atmadı', `${miss.join(', ')} henüz inisiyatif atmadı. Sıranın sonuna yerleşirler; atınca yerlerine geçerler.`, 'Yine de başlat', false))) return;
    if (npcWait) rollNpc(); beginRounds();
  }
  const pctOf = (u: Unit) => (u.mhp ? Math.max(0, Math.min(100, (u.hp / u.mhp) * 100)) : 0);
  const ago = (t: number) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
</script>

<div class="cs">
  <header>
    <div class="ph mono" class:on={b?.phase === 'run'} class:ini={b?.phase === 'init'}><i></i>{b?.phase === 'run' ? `CANLI · TUR ${b.round}` : b?.phase === 'init' ? 'İNİSİYATİF' : 'TASLAK'}</div>
    <input class="enc" placeholder="Çatışmanın adı (ör. Titulus İskelesi Pususu)" value={b?.name ?? ''} onchange={(e) => mutate((x) => { x.name = (e.target as HTMLInputElement).value.slice(0, 60); })} />
    <label class="ck" title="Kapalıyken oyuncular düşman canını yalnız Sağlam/Yaralı/Kritik olarak görür"><input type="checkbox" checked={b?.showHp ?? false} onchange={(e) => mutate((x) => { x.showHp = (e.target as HTMLInputElement).checked; })} /> Düşman canını oyunculara sayıyla göster</label>
  </header>

  <div class="cols">
    <section class="roster">
      <h4 class="mono">OYUNCULAR <button class="lnk" onclick={addAllPc} disabled={!pls.some((p) => !inB(p.uid))}>tümünü ekle</button></h4>
      <div class="pl">
        {#each pls as p (p.uid)}
          {@const on = isOnline(pres.find((x) => x.uid === p.uid))}
          <div class="pr" class:in={inB(p.uid)}>
            <span class="dot" class:on title={on ? 'Çevrimiçi' : 'Çevrimdışı'}></span>
            <span class="pn"><b>{p.name}</b><small>@{p.user}</small></span>
            <button class="add" onclick={() => addPc(p)} disabled={inB(p.uid)} aria-label="Ekle">{inB(p.uid) ? '✓' : '+'}</button>
          </div>
        {:else}<small class="mut">Oyuncu listesi yükleniyor…</small>{/each}
      </div>

      <h4 class="mono">NPC / DÜŞMAN EKLE</h4>
      <div class="nf">
        <div class="r2"><input class="inp" placeholder="Ad (ör. Arasaka Muhafızı)" bind:value={f.name} maxlength="36" onkeydown={(e) => e.key === 'Enter' && addNpc()} /><label class="nx" title="Adet: birden fazlaysa numaralanır">×<input type="number" min="1" max="12" bind:value={f.n} /></label></div>
        <div class="sides">{#each Object.entries(SIDE) as [k, v] (k)}<button class:on={f.side === k} style:--c={SIDE_COL[k as Side]} onclick={() => (f.side = k as Side)}>{v}</button>{/each}</div>
        <div class="r4">
          <label><span>CAN</span><input class="inp" type="number" min="1" max="9999" bind:value={f.hp} /></label>
          <label><span>ZIRH</span><input class="inp" type="number" min="0" max="99" bind:value={f.ac} /></label>
          <label><span>KALKAN</span><input class="inp" type="number" min="0" max="999" bind:value={f.sh} /></label>
          <label><span>İNİS.</span><input class="inp" type="number" min="-20" max="30" bind:value={f.mod} /></label>
        </div>
        <select class="inp" bind:value={f.link} title="İsteğe bağlı: God's Eye haritasındaki bir katmana bağla"><option value="">⌖ Harita katmanı bağlama (isteğe bağlı)</option>{#each layers as l (l.v)}<option value={l.v}>{l.label}</option>{/each}</select>
        <div class="r2">
          <button class="hid" class:on={f.hid} onclick={() => (f.hid = !f.hid)}>{f.hid ? '◌ GİZLİ GİRER' : '◉ GÖRÜNÜR GİRER'}</button>
          {#if f.link}<label class="ck"><input type="checkbox" bind:checked={f.sync} /> Katmanı eşitle</label>{/if}
          <button class="btn small" onclick={addNpc} disabled={!f.name.trim()}>+ EKLE</button>
        </div>
        {#if tpls.length}<div class="tpl">{#each tpls as t (t.name)}<span class="tp" style:--c={SIDE_COL[t.side]}><button onclick={() => useTpl(t)} title="{SIDE[t.side]} · CAN {t.hp} · ZIRH {t.ac} · İNİS {t.mod >= 0 ? '+' : ''}{t.mod}{t.hid ? ' · gizli' : ''}">{t.name}</button><button class="x" onclick={() => dropTpl(t)} aria-label="Unut">×</button></span>{/each}</div>{/if}
      </div>
    </section>

    <section class="order">
      <h4 class="mono">İNİSİYATİF SIRASI <span class="ct">{ord.length} birim</span>{#if npcWait}<button class="lnk ye" onclick={() => rollNpc()}>Tüm NPC'lere zar at ({npcWait})</button>{/if}</h4>
      <div class="ol">
        {#each ord as u, i (u.id)}
          <div class="ou" class:sel={selU === u.id} class:act={b?.phase === 'run' && b.active === u.id} class:hid={u.hid} class:dead={!!u.st} style:--c={u.col} role="button" tabindex="0" onclick={() => (sel = sel === u.id ? '' : u.id)} onkeydown={(e) => e.key === 'Enter' && (sel = u.id)}>
            <span class="ix mono">{String(i + 1).padStart(2, '0')}</span>
            <span class="in mono" class:n20={u.nat === 'nat20'} class:n1={u.nat === 'nat1'}>{u.init ?? '—'}</span>
            <span class="av">{#if u.img}<img src={u.img} alt="" />{:else}{u.name.slice(0, 1).toLocaleUpperCase('tr')}{/if}</span>
            <span class="nm"><b>{u.name}</b><small style:color={u.kind === 'pc' ? 'var(--cy)' : SIDE_COL[u.side]}>{u.kind === 'pc' ? 'OYUNCU' : SIDE[u.side]}{u.hid ? ' · GİZLİ' : ''}{u.st === 'dead' ? ' · ÖLÜ' : u.st === 'down' ? ' · DEVRE DIŞI' : ''}{u.kind === 'pc' && u.init == null && b?.phase !== 'draft' ? ' · zar bekleniyor' : ''}</small></span>
            <span class="fxl">{#each u.fx as x (x.id)}<i style:--fc={x.col} title="{x.n}{x.left != null ? ' · ' + x.left + ' tur' : ' · süresiz'}"><svg viewBox="0 0 24 24"><path d={fxPath(x.k)} /></svg>{#if x.left != null}<em>{x.left}</em>{/if}</i>{/each}</span>
            <span class="hpm"><span class="mono">{u.hp}/{u.mhp}{u.sh ? ' +' + u.sh : ''}</span><i><b style:width="{pctOf(u)}%" class:lo={pctOf(u) < 35}></b></i></span>
            {#if u.kind === 'npc' && u.init == null}<button class="rl" onclick={(e) => { e.stopPropagation(); rollNpc([u.id]); }} title="d20 {u.mod >= 0 ? '+' : ''}{u.mod}">ZAR</button>{/if}
          </div>
        {:else}<div class="empty"><b>Kadro boş.</b><span>Soldan oyuncuları ve düşmanları ekle. Gizli birimler oyuncuların barında hiç görünmez.</span></div>{/each}
      </div>

      <div class="flow">
        {#if !b || b.phase === 'draft'}
          <span class="hint">Başlatınca bar bütün ekranlarda belirir, oyunculardan inisiyatif istenir.</span>
          <button class="btn go" onclick={startCombat} disabled={!ord.length}>⚔ SAVAŞ BAŞLAT</button>
        {:else if b.phase === 'init'}
          <span class="hint mono">{rolled}/{pcs.length} oyuncu attı{npcWait ? ` · ${npcWait} NPC bekliyor` : ''}</span>
          <button class="btn ghost" onclick={end}>İptal</button>
          <button class="btn go" onclick={begin}>▶ 1. TURU BAŞLAT</button>
        {:else}
          <span class="hint"><b class="mono">TUR {b.round}</b> · Sıra: <b style:color={act?.col}>{act?.name ?? '—'}</b>{act?.kind === 'pc' ? ' · oyuncunun TURU BİTİR demesi bekleniyor' : ''}</span>
          <button class="btn ghost red" onclick={end}>Savaşı bitir</button>
          {#if act?.kind === 'pc'}<button class="btn ghost" onclick={() => next('DM sırayı zorla geçti')} title="Oyuncu AFK ise">Zorla geç ⏭</button>{:else}<button class="btn go" onclick={() => next()}>SONRAKİ ▶</button>{/if}
        {/if}
      </div>

      <div class="log">
        <button class="lh mono" onclick={() => { showLog = !showLog; localStorage.setItem('qv.bat.log', showLog ? '1' : '0'); }}>SAVAŞ KAYDI {showLog ? '▾' : '▸'}</button>
        {#if showLog}<div class="ll">{#each b?.log ?? [] as l (l.at + l.t)}<div class="le {l.k}"><time class="mono">{ago(l.at)}</time><span>{l.t}</span></div>{:else}<small class="mut">Kayıt yok.</small>{/each}</div>{/if}
      </div>
    </section>

    <section class="ed">
      {#if selU}<UnitEditor id={selU} />{:else}<div class="empty"><b>Birim seç</b><span>Sıradan bir birime tıkla: can, kalkan, gizlilik, durum ve süreli efektler burada. Barda da birime tıklayarak hızlı düzenleyebilirsin.</span></div>{/if}
    </section>
  </div>
</div>

<style>
  .cs{display:flex;flex-direction:column;height:100%;min-height:0;gap:12px;padding:14px 16px;color:var(--tx)}
  header{display:flex;align-items:center;gap:14px}
  .ph{display:flex;align-items:center;gap:8px;font-size:11px;letter-spacing:.24em;padding:6px 10px;border:1px solid rgba(255,255,255,.15);color:var(--mut);white-space:nowrap}
  .ph i{width:7px;height:7px;border-radius:50%;background:var(--mut)}
  .ph.ini{color:var(--ye);border-color:rgba(252,238,10,.5)}.ph.ini i{background:var(--ye);animation:bl 1s steps(2) infinite}
  .ph.on{color:#ff6d88;border-color:rgba(255,42,85,.6)}.ph.on i{background:var(--rd);box-shadow:0 0 8px var(--rd);animation:bl 1.2s steps(2) infinite}
  @keyframes bl{50%{opacity:.2}}
  .enc{flex:1;min-width:0;background:transparent;border:0;border-bottom:1px solid var(--line);color:var(--tx);font-family:var(--f-disp);font-size:16px;font-weight:700;letter-spacing:.06em;padding:4px 0;outline:none}
  .enc:focus{border-color:var(--ye)}
  .ck{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--mut);white-space:nowrap}
  .cols{flex:1;min-height:0;display:grid;grid-template-columns:290px 1fr 330px;gap:14px}
  section{min-height:0;display:flex;flex-direction:column;gap:8px;overflow:auto;padding-right:2px}
  h4{display:flex;align-items:center;gap:8px;font-size:10.5px;letter-spacing:.28em;color:var(--cy);font-weight:400;padding-bottom:5px;border-bottom:1px solid var(--line)}
  .ct{color:var(--mut);letter-spacing:.1em}
  .lnk{margin-left:auto;font-family:var(--f-mono);font-size:10.5px;letter-spacing:.1em;color:var(--cy);background:none;border:0;border-bottom:1px dashed currentColor;padding:0}
  .lnk.ye{color:var(--ye)}.lnk:disabled{opacity:.35}
  .pl{display:flex;flex-direction:column;gap:3px}
  .pr{display:flex;align-items:center;gap:9px;padding:6px 8px;background:rgba(255,255,255,.025);border:1px solid transparent}
  .pr.in{border-color:rgba(0,240,255,.2);background:rgba(0,240,255,.05)}
  .dot{width:7px;height:7px;border-radius:50%;background:#3a4452}.dot.on{background:#39ff8a;box-shadow:0 0 6px #39ff8a}
  .pn{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.15}.pn b{font-size:14px}.pn small{font-family:var(--f-mono);font-size:10.5px;color:var(--mut)}
  .add{width:26px;height:26px;color:var(--cy);background:rgba(0,240,255,.07);border:1px solid rgba(0,240,255,.35);font-size:15px}.add:disabled{color:#39ff8a;border-color:rgba(57,255,138,.3);background:none}
  .nf{display:flex;flex-direction:column;gap:7px}
  .nf .inp{padding:7px 9px;font-size:13.5px}
  .r2{display:flex;gap:6px;align-items:center}.r2 .btn{margin-left:auto}
  .nx{display:flex;align-items:center;gap:2px;font-family:var(--f-mono);color:var(--mut)}.nx input{width:44px;background:rgba(0,240,255,.04);border:1px solid var(--line);color:var(--tx);font:inherit;padding:6px 4px;text-align:center;outline:none}
  .sides{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
  .sides button{font-family:var(--f-mono);font-size:11px;letter-spacing:.1em;padding:6px 0;color:var(--mut);background:transparent;border:1px solid rgba(255,255,255,.12)}
  .sides button.on{color:var(--c);border-color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent)}
  .r4{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}.r4 label{display:flex;flex-direction:column;gap:2px}.r4 span{font-family:var(--f-mono);font-size:9.5px;letter-spacing:.16em;color:var(--mut)}.r4 .inp{padding:6px 6px}
  .hid{font-family:var(--f-mono);font-size:10.5px;letter-spacing:.1em;padding:7px 9px;color:var(--mut);background:transparent;border:1px solid rgba(255,255,255,.14)}.hid.on{color:#05060b;background:#b46cff;border-color:#b46cff}
  .btn.small{padding:8px 14px;font-size:12px}
  .tpl{display:flex;flex-wrap:wrap;gap:4px;padding-top:4px}
  .tp{display:flex;border:1px solid color-mix(in srgb,var(--c) 40%,transparent)}.tp button{background:none;border:0;color:var(--tx);font-size:12px;padding:3px 7px}.tp .x{color:var(--mut);padding:3px 5px;border-left:1px solid rgba(255,255,255,.08)}.tp button:hover{background:color-mix(in srgb,var(--c) 14%,transparent)}
  .ol{display:flex;flex-direction:column;gap:3px}
  .ou{position:relative;display:grid;grid-template-columns:24px 34px 30px 1fr auto 96px auto;align-items:center;gap:9px;padding:6px 9px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.05);border-left:2px solid var(--c);transition:background .15s,border-color .15s}
  .ou:hover{background:rgba(255,255,255,.05)}.ou.sel{border-color:rgba(252,238,10,.55);border-left-color:var(--ye);background:rgba(252,238,10,.06)}
  .ou.act{box-shadow:inset 0 0 0 1px var(--ye),0 0 18px rgba(252,238,10,.18)}.ou.act::after{content:'';position:absolute;left:-8px;top:50%;border:5px solid transparent;border-left-color:var(--ye);transform:translateY(-50%)}
  .ou.hid{background:repeating-linear-gradient(135deg,rgba(180,108,255,.06) 0 6px,transparent 6px 12px)}.ou.hid .av{outline:1px dashed #b46cff;outline-offset:2px}
  .ou.dead{opacity:.45;filter:grayscale(.8)}.ou.dead b{text-decoration:line-through}
  .ix{font-size:10.5px;color:var(--mut)}
  .in{font-family:var(--f-disp);font-size:17px;font-weight:800;text-align:center;color:var(--tx)}.in.n20{color:#39ff8a;text-shadow:0 0 8px #39ff8a}.in.n1{color:var(--rd)}
  .av{width:30px;height:30px;display:grid;place-items:center;overflow:hidden;font-family:var(--f-disp);font-weight:800;font-size:12px;color:#05060b;background:var(--c);clip-path:polygon(0 0,75% 0,100% 25%,100% 100%,25% 100%,0 75%)}.av img{width:100%;height:100%;object-fit:cover}
  .nm{min-width:0;display:flex;flex-direction:column;line-height:1.15}.nm b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nm small{font-family:var(--f-mono);font-size:9.5px;letter-spacing:.14em}
  .fxl{display:flex;gap:3px}.fxl i{position:relative;width:20px;height:20px;display:grid;place-items:center;background:color-mix(in srgb,var(--fc) 14%,transparent);border:1px solid color-mix(in srgb,var(--fc) 50%,transparent)}
  .fxl svg{width:13px;height:13px;fill:none;stroke:var(--fc);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
  .fxl em{position:absolute;right:-4px;bottom:-5px;font-style:normal;font-family:var(--f-mono);font-size:9px;color:#05060b;background:var(--fc);padding:0 2px;line-height:11px}
  .hpm{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--mut);text-align:right}
  .hpm i{display:block;height:4px;background:rgba(255,255,255,.07)}.hpm b{display:block;height:100%;background:#39ff8a;transition:width .3s}.hpm b.lo{background:var(--rd)}
  .rl{font-family:var(--f-mono);font-size:10.5px;letter-spacing:.12em;color:var(--ye);background:rgba(252,238,10,.07);border:1px solid rgba(252,238,10,.4);padding:4px 7px}
  .empty{display:flex;flex-direction:column;gap:6px;padding:22px 16px;border:1px dashed var(--line);color:var(--mut);font-size:13px}.empty b{color:var(--tx);font-family:var(--f-disp);letter-spacing:.08em}
  .flow{display:flex;align-items:center;gap:8px;padding:10px;margin-top:auto;background:rgba(0,240,255,.035);border:1px solid var(--line)}
  .hint{flex:1;font-size:13px;color:var(--mut)}.hint b{color:var(--tx)}
  .btn.go{background:var(--ye)}.btn.ghost.red{color:#ff6d88;box-shadow:inset 0 0 0 1px rgba(255,42,85,.6)}
  .log{display:flex;flex-direction:column;gap:4px}
  .lh{align-self:flex-start;font-size:10.5px;letter-spacing:.26em;color:var(--cy);background:none;border:0;padding:2px 0}
  .ll{max-height:170px;overflow:auto;display:flex;flex-direction:column;gap:1px}
  .le{display:flex;gap:9px;font-size:12.5px;padding:2px 4px;color:#b7c6d6}.le time{font-size:10.5px;color:var(--mut);flex:none;padding-top:1px}
  .le.fx{color:#ff9cf6}.le.round{color:var(--ye)}.le.warn{color:#ff6d88}.le.roll{color:var(--cy)}
  .ed{background:rgba(255,255,255,.02);border:1px solid var(--line);padding:12px}
  .mut{color:var(--mut);font-size:12px}
</style>
