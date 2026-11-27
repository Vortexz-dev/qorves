<script lang="ts">
  // DM: tek birimin canlı düzenleyicisi (can/kalkan, gizlilik, durum, inisiyatif, süreli efektler). Konsol ve bar ortak kullanır.
  import { bat, editUnit, damage, setHidden, setState, removeUnit, rollNpc, nudge } from './store.svelte';
  import { FX, fxPath, SIDE, SIDE_COL, durTxt, uid8, log, type Side, type Tick } from './model';
  import { ask } from '../../../lib/confirm.svelte';
  let { id, compact = false }: { id: string; compact?: boolean } = $props();
  const u = $derived(bat.dm?.units.find((x) => x.id === id) ?? null);
  let amt = $state(5), fk = $state('stun'), fname = $state(''), fdur = $state<number | null>(2), ftick = $state<Tick>('end'), fsec = $state(false), fnote = $state(''), fcol = $state('#ff3cf2');
  const pick = $derived(FX.find((f) => f.k === fk));
  const num = (e: Event) => +(e.target as HTMLInputElement).value;
  function addFx() {
    if (!u) return; const n = fk === 'custom' ? fname.trim().slice(0, 32) : pick!.n; if (!n) return;
    editUnit(u.id, (x, b) => { x.fx = [...x.fx, { id: uid8(), k: fk, n, left: fdur, tick: ftick, col: fk === 'custom' ? fcol : pick!.col, at: Date.now(), ...(fnote.trim() ? { note: fnote.trim().slice(0, 120) } : {}), ...(fsec ? { sec: true } : {}) }];
      log(b, 'fx', `${x.name}: ${n} (${durTxt(fdur)}${fdur != null ? ftick === 'end' ? ', kendi turunun sonunda düşer' : ', kendi turunun başında düşer' : ''})`); });
    fname = ''; fnote = '';
  }
  const fxDur = (fid: string, d: number) => editUnit(id, (x) => { const f = x.fx.find((y) => y.id === fid); if (f && f.left != null) f.left = Math.max(1, f.left + d); });
  const fxDel = (fid: string) => editUnit(id, (x, b) => { const f = x.fx.find((y) => y.id === fid); x.fx = x.fx.filter((y) => y.id !== fid); if (f) log(b, 'fx', `${x.name}: ${f.n} kaldırıldı`); });
  async function del() { if (u && (await ask('Birim çıkarılsın mı?', `"${u.name}" savaştan tamamen çıkarılacak.`, 'Çıkar'))) removeUnit(u.id); }
  const pct = $derived(u && u.mhp ? Math.max(0, Math.min(100, (u.hp / u.mhp) * 100)) : 0);
</script>
{#if u}
<div class="ue" class:compact>
  <div class="hd">
    <span class="av" style:--c={u.col}>{u.name.slice(0, 1).toLocaleUpperCase('tr')}</span>
    <input class="nm" value={u.name} onchange={(e) => { const v = (e.target as HTMLInputElement).value.trim().slice(0, 40); if (v) editUnit(u.id, (x) => (x.name = v)); }} aria-label="Ad" />
    <span class="kd mono" style:color={u.kind === 'pc' ? 'var(--cy)' : SIDE_COL[u.side]}>{u.kind === 'pc' ? 'OYUNCU' : SIDE[u.side].toLocaleUpperCase('tr')}</span>
  </div>

  <div class="hp">
    <div class="bar"><i style:width="{pct}%" class:lo={pct < 35}></i>{#if u.sh}<b class="shb" style:width="{Math.min(100, (u.sh / Math.max(1, u.mhp)) * 100)}%"></b>{/if}</div>
    <div class="hpv mono"><b>{u.hp}</b>/<input type="number" min="0" max="9999" value={u.mhp} onchange={(e) => editUnit(u.id, (x) => { x.mhp = Math.max(0, num(e)); x.hp = Math.min(x.hp, x.mhp || x.hp); })} aria-label="Azami can" />{#if u.sh}<span class="sh">+{u.sh} KLK</span>{/if}</div>
  </div>
  <div class="dmg">
    <input class="inp" type="number" min="1" max="999" bind:value={amt} aria-label="Miktar" />
    <button class="b red" onclick={() => damage(u.id, Math.abs(amt) || 1)} title="Önce kalkandan düşer">HASAR</button>
    <button class="b grn" onclick={() => damage(u.id, -(Math.abs(amt) || 1))}>İYİLEŞTİR</button>
    <button class="b" onclick={() => editUnit(u.id, (x, b) => { x.sh = Math.max(0, x.sh + (Math.abs(amt) || 1)); log(b, 'hp', `${x.name} +${Math.abs(amt) || 1} kalkan`); })}>+KALKAN</button>
  </div>

  <div class="grid">
    <label><span>CAN</span><input class="inp" type="number" min="0" max="9999" value={u.hp} onchange={(e) => editUnit(u.id, (x) => { x.hp = Math.max(0, num(e)); if (x.hp > 0 && x.st === 'down') x.st = ''; })} /></label>
    <label><span>KALKAN</span><input class="inp" type="number" min="0" max="999" value={u.sh} onchange={(e) => editUnit(u.id, (x) => (x.sh = Math.max(0, num(e))))} /></label>
    <label><span>ZIRH</span><input class="inp" type="number" min="0" max="99" value={u.ac} onchange={(e) => editUnit(u.id, (x) => (x.ac = num(e)))} /></label>
    <label><span>İNİS. MOD</span><input class="inp" type="number" min="-20" max="30" value={u.mod} onchange={(e) => editUnit(u.id, (x) => { x.mod = num(e); if (x.kind === 'pc' && x.uid) localStorage.setItem('qv.bat.mod.' + x.uid, String(x.mod)); })} /></label>
    <label><span>İNİSİYATİF</span><input class="inp" type="number" min="-20" max="99" placeholder="—" value={u.init ?? ''} onchange={(e) => { const v = (e.target as HTMLInputElement).value; editUnit(u.id, (x, b) => { x.init = v === '' ? null : +v; log(b, 'roll', `${x.name} inisiyatif elle: ${v || '—'}`); }); }} /></label>
    <div class="io">
      {#if u.kind === 'npc'}<button class="b" onclick={() => rollNpc([u.id])} title="d20 + mod">ZAR</button>{/if}
      <button class="b" onclick={() => nudge(u.id, -1)} title="Sırada öne al" aria-label="Öne">▲</button><button class="b" onclick={() => nudge(u.id, 1)} title="Sırada geri al" aria-label="Geri">▼</button>
    </div>
  </div>

  <div class="tg">
    {#if u.kind === 'npc'}<select class="inp" value={u.side} onchange={(e) => editUnit(u.id, (x) => (x.side = (e.target as HTMLSelectElement).value as Side))}>{#each Object.entries(SIDE) as [k, v] (k)}<option value={k}>{v}</option>{/each}</select>{/if}
    <button class="t" class:on={u.hid} onclick={() => setHidden(u.id, !u.hid)}>{u.hid ? '◌ GİZLİ · AÇIĞA ÇIKAR' : '◉ GÖRÜNÜR · GİZLE'}</button>
    <button class="t warn" class:on={u.st === 'down'} onclick={() => setState(u.id, u.st === 'down' ? '' : 'down')}>DEVRE DIŞI</button>
    <button class="t red" class:on={u.st === 'dead'} onclick={() => setState(u.id, u.st === 'dead' ? '' : 'dead')}>ÖLÜ</button>
  </div>
  {#if u.link}<small class="lk mono">⌖ {u.link.label}{u.link.sync ? ' · haritayla eşit' : ''}</small>{/if}

  <div class="fxs">
    <span class="cap mono">DURUM ETKİLERİ</span>
    {#each u.fx as f (f.id)}
      <div class="fx" style:--c={f.col} title={f.note ?? ''}>
        <svg viewBox="0 0 24 24"><path d={fxPath(f.k)} /></svg>
        <span class="fn">{f.n}{#if f.sec}<em> · gizli</em>{/if}{#if f.note}<em> · {f.note}</em>{/if}</span>
        <span class="tt mono" title={f.tick === 'end' ? 'Kendi turunun sonunda 1 düşer' : 'Kendi turunun başında 1 düşer'}>{f.tick === 'end' ? 'SON' : 'BAŞ'}</span>
        {#if f.left != null}<button onclick={() => fxDur(f.id, -1)} aria-label="Azalt">−</button><b class="mono">{f.left}t</b><button onclick={() => fxDur(f.id, 1)} aria-label="Arttır">+</button>{:else}<b class="mono">∞</b>{/if}
        <button class="x" onclick={() => fxDel(f.id)} aria-label="Kaldır">×</button>
      </div>
    {:else}<small class="mut">Etki yok.</small>{/each}
    <div class="pre">
      {#each FX as p (p.k)}<button class:on={fk === p.k} style:--c={p.col} onclick={() => (fk = p.k)} title="{p.n} · {p.hint}"><svg viewBox="0 0 24 24"><path d={p.d} /></svg>{#if !compact}<span>{p.n}</span>{/if}</button>{/each}
      <button class:on={fk === 'custom'} style:--c={fcol} onclick={() => (fk = 'custom')} title="Özel etki"><svg viewBox="0 0 24 24"><path d={fxPath('custom')} /></svg>{#if !compact}<span>Özel</span>{/if}</button>
    </div>
    {#if fk === 'custom'}<div class="row"><input class="inp" placeholder="Etki adı (ör. EMP Şoku)" bind:value={fname} maxlength="32" /><input type="color" bind:value={fcol} title="Renk" /></div>{/if}
    <div class="row">
      <div class="durs">{#each [1, 2, 3, 5, 10] as d (d)}<button class:on={fdur === d} onclick={() => (fdur = d)}>{d}t</button>{/each}<button class:on={fdur === null} onclick={() => (fdur = null)}>Süresiz</button>
        <input class="inp n" type="number" min="1" max="99" value={fdur ?? ''} placeholder="#" onchange={(e) => { const v = num(e); fdur = v > 0 ? Math.min(99, v) : null; }} aria-label="Özel süre" /></div>
    </div>
    <div class="row">
      <select class="inp" bind:value={ftick} title="Süre, etkilenen birimin KENDİ turunun sonunda ya da başında 1 azalır"><option value="end">Tur sonunda düşer</option><option value="start">Tur başında düşer</option></select>
      <label class="ck"><input type="checkbox" bind:checked={fsec} /> Oyunculardan gizle</label>
    </div>
    <div class="row"><input class="inp" placeholder="Not (isteğe bağlı: 1d4 ateş, DC 14 CON…)" bind:value={fnote} maxlength="120" /><button class="btn small" onclick={addFx} disabled={fk === 'custom' && !fname.trim()}>+ ETKİ</button></div>
  </div>
  {#if !compact}<button class="rm mono" onclick={del}>Savaştan çıkar</button>{/if}
</div>
{/if}
<style>
  .ue{display:flex;flex-direction:column;gap:10px;font-size:13.5px}
  .hd{display:flex;align-items:center;gap:10px}
  .av{width:30px;height:30px;flex:none;display:grid;place-items:center;font-family:var(--f-disp);font-weight:800;font-size:13px;color:#05060b;background:var(--c);clip-path:polygon(0 0,75% 0,100% 25%,100% 100%,25% 100%,0 75%)}
  .nm{flex:1;min-width:0;background:transparent;border:0;border-bottom:1px solid var(--line);color:var(--tx);font-family:var(--f-disp);font-size:15px;font-weight:700;letter-spacing:.04em;padding:3px 0;outline:none}
  .nm:focus{border-color:var(--ye)}
  .kd{font-size:10px;letter-spacing:.24em}
  .hp{display:flex;align-items:center;gap:10px}
  .bar{position:relative;flex:1;height:8px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08)}
  .bar i{position:absolute;inset:0 auto 0 0;background:linear-gradient(90deg,#1fd67a,#39ff8a);box-shadow:0 0 10px rgba(57,255,138,.5);transition:width .35s cubic-bezier(.2,.8,.2,1)}
  .bar i.lo{background:linear-gradient(90deg,#c4143a,#ff2a55);box-shadow:0 0 10px rgba(255,42,85,.6)}
  .shb{position:absolute;right:0;top:-3px;height:2px;background:var(--cy);box-shadow:0 0 6px var(--cy)}
  .hpv{display:flex;align-items:center;gap:3px;font-size:13px;color:var(--mut)}.hpv b{color:var(--tx);font-size:16px}
  .hpv input{width:52px;background:transparent;border:0;border-bottom:1px dashed var(--line);color:var(--mut);font:inherit;outline:none}
  .sh{color:var(--cy);margin-left:6px;font-size:11px}
  .dmg{display:grid;grid-template-columns:64px 1fr 1fr 1fr;gap:6px}
  .dmg .inp{padding:6px 8px;font-size:14px}
  .b{font-family:var(--f-mono);font-size:11.5px;letter-spacing:.12em;color:var(--cy);background:rgba(0,240,255,.06);border:1px solid rgba(0,240,255,.3);padding:6px 8px;transition:background .15s,color .15s}
  .b:hover{background:rgba(0,240,255,.16)}
  .b.red{color:#ff6d88;border-color:rgba(255,42,85,.45);background:rgba(255,42,85,.08)}.b.red:hover{background:rgba(255,42,85,.2)}
  .b.grn{color:#39ff8a;border-color:rgba(57,255,138,.4);background:rgba(57,255,138,.06)}.b.grn:hover{background:rgba(57,255,138,.18)}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .grid label{display:flex;flex-direction:column;gap:3px}.grid span{font-family:var(--f-mono);font-size:10px;letter-spacing:.18em;color:var(--mut)}
  .grid .inp{padding:5px 8px;font-size:14px}
  .io{display:flex;gap:4px;align-items:flex-end}.io .b{flex:1;padding:7px 4px}
  .compact .grid{grid-template-columns:repeat(3,1fr)}
  .tg{display:flex;flex-wrap:wrap;gap:6px}.tg select{width:auto;padding:5px 26px 5px 8px;font-size:13px}
  .t{font-family:var(--f-mono);font-size:11px;letter-spacing:.12em;padding:6px 9px;color:var(--mut);background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.12)}
  .t.on{color:#05060b;background:#b46cff;border-color:#b46cff}
  .t.warn.on{background:var(--ye);border-color:var(--ye)}.t.red.on{background:var(--rd);border-color:var(--rd);color:#fff}
  .lk{color:var(--mut);font-size:11px}
  .fxs{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--line);padding-top:9px}
  .cap{font-size:10px;letter-spacing:.26em;color:var(--cy)}
  .fx{display:flex;align-items:center;gap:7px;padding:5px 7px;background:color-mix(in srgb,var(--c) 9%,transparent);border-left:2px solid var(--c)}
  .fx svg,.pre svg{width:16px;height:16px;flex:none;fill:none;stroke:var(--c);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .fn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tx)}.fn em{color:var(--mut);font-style:normal;font-size:12px}
  .tt{font-size:9px;letter-spacing:.14em;color:var(--mut);border:1px solid rgba(255,255,255,.14);padding:1px 4px}
  .fx b{min-width:26px;text-align:center;color:var(--c);font-size:13px}
  .fx button{width:20px;height:20px;line-height:1;color:var(--mut);background:transparent;border:1px solid rgba(255,255,255,.12)}.fx button:hover{color:var(--tx);border-color:var(--c)}
  .fx .x:hover{color:var(--rd);border-color:var(--rd)}
  .pre{display:flex;flex-wrap:wrap;gap:4px}
  .pre button{display:flex;align-items:center;gap:5px;padding:4px 7px;font-size:12px;color:var(--mut);background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.1);transition:all .15s}
  .pre button:hover{color:var(--tx);border-color:var(--c)}
  .pre button.on{color:var(--tx);border-color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);box-shadow:0 0 10px color-mix(in srgb,var(--c) 30%,transparent)}
  .row{display:flex;gap:6px;align-items:center}.row .inp{padding:6px 8px;font-size:13px}
  .row input[type=color]{width:34px;height:32px;background:none;border:1px solid var(--line);padding:2px}
  .durs{display:flex;gap:3px;flex-wrap:wrap;align-items:center}
  .durs button{font-family:var(--f-mono);font-size:11.5px;padding:5px 8px;color:var(--mut);background:transparent;border:1px solid rgba(255,255,255,.12)}
  .durs button.on{color:#05060b;background:var(--ye);border-color:var(--ye)}
  .durs .n{width:52px}
  .ck{display:flex;align-items:center;gap:5px;font-size:12.5px;color:var(--mut);white-space:nowrap}
  .btn.small{padding:7px 12px;font-size:12px;white-space:nowrap}
  .mut{color:var(--mut);font-size:12px}
  .rm{align-self:flex-start;font-size:11px;letter-spacing:.14em;color:#ff6d88;background:none;border:0;border-bottom:1px dashed rgba(255,42,85,.4);padding:2px 0}
</style>
