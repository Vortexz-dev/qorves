<script lang="ts">
  import type { Card, Pres, Status } from './types';
  import { hexOf, STATUS, SOURCES, TYPES, LIM } from './types';
  import { blob } from './store.svelte';
  import { md } from './util';
  let { c, sel = false, edit = false, dim = false, hl = false, who, target = false, down, dbl, ctx, field, pickImg, done, viewImg }: {
    c: Card; sel?: boolean; edit?: boolean; dim?: boolean; hl?: boolean; who?: Pres; target?: boolean;
    down: (e: PointerEvent, mode: 'move' | 'resize' | 'port') => void; dbl: () => void; ctx: (e: MouseEvent) => void;
    field: (p: Partial<Card>) => void; pickImg: () => void; done: () => void; viewImg: (src: string) => void;
  } = $props();
  const col = $derived(hexOf(c.col));
  const tilt = $derived(c.t === 'sticky' ? ((parseInt(c.id.slice(-3), 36) % 7) - 3) * 0.6 : 0);
  const src = $derived(blob(c.img));
  const stop = (e: Event) => e.stopPropagation();
  const v = (e: Event) => (e.target as HTMLInputElement).value;
  function focusFirst(n: HTMLElement) { setTimeout(() => { const i = n.querySelector('input,textarea') as HTMLInputElement | null; i?.focus(); if (i && ['Yeni not', 'Yeni bölge'].includes(i.value)) i.select(); }, 30); }
  function key(e: KeyboardEvent) { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); done(); } }
</script>

<div class="cd {c.t}" class:sel class:edit class:dim class:hl class:lock={c.lock} class:fold={c.fold} class:tgt={target} data-card={c.id}
  style:left="{c.x}px" style:top="{c.y}px" style:width="{c.w}px" style:height="{c.fold ? 44 : c.h}px" style:--c={col} style:--tilt="{tilt}deg"
  style:z-index={c.t === 'zone' ? c.z : 1000 + c.z} style:--who={who?.col ?? 'transparent'}
  role="presentation" onpointerdown={(e) => down(e, 'move')} ondblclick={(e) => { stop(e); dbl(); }} oncontextmenu={(e) => { e.preventDefault(); stop(e); ctx(e); }}>
  {#if c.t !== 'zone'}<i class="pin" aria-hidden="true"></i>{/if}
  {#if who}<span class="who mono" style:background={who.col}>{who.name} düzenliyor</span>{/if}

  {#if edit}
    <div class="ed" use:focusFirst onpointerdown={stop} onkeydown={key} role="presentation">
      <input class="ti" value={c.title} maxlength={LIM.title} placeholder={c.t === 'person' ? 'İsim' : c.t === 'zone' ? 'Bölge adı' : 'Başlık'} oninput={(e) => field({ title: v(e) })} />
      {#if c.t === 'person'}
        <input value={c.role ?? ''} maxlength={LIM.role} placeholder="Rol / hizip" oninput={(e) => field({ role: v(e) })} />
        <div class="chips">{#each Object.entries(STATUS) as [k, s] (k)}<button class:on={c.status === k} style:--s={s.hex} onclick={() => field({ status: k as Status })}>{s.label}</button>{/each}</div>
      {/if}
      {#if c.t === 'evidence'}
        <div class="row"><input value={c.ref ?? ''} maxlength={LIM.ref} placeholder="Ref / dosya no" oninput={(e) => field({ ref: v(e) })} />
          <select value={c.src ?? ''} onchange={(e) => field({ src: v(e) })}><option value="">Kaynak…</option>{#each SOURCES as s (s)}<option>{s}</option>{/each}</select></div>
        <label class="tg"><input type="checkbox" checked={!!c.ver} onchange={(e) => field({ ver: (e.target as HTMLInputElement).checked })} /> Doğrulandı</label>
      {/if}
      {#if c.t === 'person' || c.t === 'image'}<button class="btn sm" onclick={pickImg}>{c.img ? 'Görseli değiştir' : 'Görsel ekle'}</button>{/if}
      {#if c.t !== 'image'}<textarea value={c.body} maxlength={LIM.body} placeholder={c.t === 'zone' ? 'Açıklama (isteğe bağlı)' : '**kalın**, *eğik*, - liste, [ ] görev, ==vurgu=='} oninput={(e) => field({ body: v(e) })}></textarea>{/if}
      <input class="tags" value={(c.tags ?? []).join(', ')} placeholder="Etiketler: virgülle ayır" oninput={(e) => field({ tags: v(e).split(',').map((x) => x.trim().slice(0, LIM.tag)).filter(Boolean).slice(0, LIM.tags) })} />
      <div class="ft"><span class="mono">Ctrl+Enter / Esc</span><button class="btn sm" onclick={done}>Tamam</button></div>
    </div>
  {:else if c.t === 'zone'}
    <div class="zh"><b>{c.title || 'Bölge'}</b>{#if c.body}<small>{c.body}</small>{/if}</div>
  {:else}
    <header><span class="ty mono">{TYPES[c.t].short}{#if c.ref} · {c.ref}{/if}</span>{#if c.lock}<span class="lk mono" title="Sabit">⌖ SABİT</span>{/if}</header>
    {#if c.t === 'image'}
      <figure class="ph" ondblclick={(e) => { if (src) { stop(e); viewImg(src); } }}>
        {#if src}<img {src} alt={c.title} draggable="false" />{:else if c.img}<span class="ld mono">YÜKLENİYOR…</span>{:else}<span class="ld mono">GÖRSEL YOK · ÇİFT TIKLA</span>{/if}
      </figure>
      <div class="cap">{c.title || 'Adsız görsel'}</div>
    {:else}
      {#if c.t === 'person'}
        <div class="pp">
          <figure class="av" ondblclick={(e) => { if (src) { stop(e); viewImg(src); } }}>{#if src}<img {src} alt="" draggable="false" />{:else}<svg viewBox="0 0 40 40"><circle cx="20" cy="15" r="7"/><path d="M6 38c2-9 8-13 14-13s12 4 14 13"/></svg>{/if}</figure>
          <div class="pi"><b class="nm">{c.title || 'Bilinmeyen'}</b>{#if c.role}<small>{c.role}</small>{/if}
            {#if c.status}<span class="st mono" style:--s={STATUS[c.status].hex}>{STATUS[c.status].label.toUpperCase()}</span>{/if}</div>
        </div>
      {:else}<b class="tt">{c.title || (c.t === 'sticky' ? '' : 'Adsız')}</b>{/if}
      {#if c.t === 'evidence'}<div class="meta mono">{#if c.src}<span class="src">{c.src}</span>{/if}</div>{/if}
      {#if !c.fold}<div class="bd">{@html md(c.body)}</div>{/if}
      {#if c.t === 'evidence'}<span class="stamp mono" class:ok={c.ver}>{c.ver ? 'DOĞRULANDI' : 'DOĞRULANMADI'}</span>{/if}
    {/if}
    {#if c.tags?.length && !c.fold}<div class="tgs mono">{#each c.tags as t (t)}<span>#{t}</span>{/each}</div>{/if}
  {/if}
  {#if !c.lock && !edit}
    <span class="port" title="Sürükle: bağla" role="presentation" onpointerdown={(e) => { stop(e); down(e, 'port'); }}></span>
    {#if !c.fold}<span class="rs" role="presentation" onpointerdown={(e) => { stop(e); down(e, 'resize'); }}></span>{/if}
  {/if}
</div>

<style>
  .cd{position:absolute;box-sizing:border-box;background:linear-gradient(180deg,#111829,#0b101c);border:1px solid rgba(255,255,255,.08);border-top:3px solid var(--c);color:var(--tx);
    box-shadow:0 10px 28px rgba(0,0,0,.55),0 2px 0 rgba(0,0,0,.4);display:flex;flex-direction:column;padding:16px 12px 10px;transform:rotate(var(--tilt));
    transition:box-shadow .15s,opacity .2s,outline-color .15s;outline:2px solid transparent;outline-offset:3px;touch-action:none;user-select:none;overflow:hidden;cursor:var(--cur)}
  .cd:hover{box-shadow:0 14px 36px rgba(0,0,0,.65),0 0 0 1px color-mix(in srgb,var(--c) 40%,transparent)}
  .cd.sel{outline-color:var(--c);box-shadow:0 14px 40px rgba(0,0,0,.7),0 0 22px color-mix(in srgb,var(--c) 35%,transparent)}
  .cd.tgt:hover{outline:2px dashed var(--c);outline-offset:6px}
  .cd.dim{opacity:.18}
  .cd.hl{animation:hl 1.4s ease-out 2}
  @keyframes hl{0%{box-shadow:0 0 0 0 var(--c)}60%{box-shadow:0 0 0 22px transparent}}
  .cd.edit{z-index:99999!important;overflow:auto;cursor:auto;user-select:text}
  .who{position:absolute;right:6px;top:-1px;font-size:9px;letter-spacing:.12em;color:#000;padding:2px 6px;z-index:3}
  .cd:has(.who){outline:2px solid var(--who)}
  .pin{position:absolute;left:50%;top:3px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 12%,var(--c) 30%,color-mix(in srgb,var(--c) 45%,#000) 100%);
    box-shadow:0 3px 4px rgba(0,0,0,.6);z-index:2;pointer-events:none}
  header{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px}
  .ty{font-size:9.5px;letter-spacing:.22em;color:var(--c);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .lk{font-size:9px;letter-spacing:.15em;color:var(--mut)}
  .tt{font-family:var(--f-ui);font-size:17px;font-weight:600;line-height:1.15;color:#f1fbff;word-break:break-word}
  .bd{font-size:14px;line-height:1.38;color:#c3d6e6;overflow:hidden;flex:1;margin-top:5px;word-break:break-word;mask-image:linear-gradient(#000 calc(100% - 18px),transparent)}
  .bd :global(p){margin:0 0 3px}.bd :global(ul){margin:2px 0 4px;padding-left:16px}.bd :global(h4){font-family:var(--f-disp);font-size:12px;letter-spacing:.08em;color:var(--c);margin:4px 0}
  .bd :global(code){font-family:var(--f-mono);font-size:12px;background:rgba(0,240,255,.08);padding:0 3px}.bd :global(mark){background:color-mix(in srgb,var(--c) 35%,transparent);color:#fff}
  .bd :global(li.ck){list-style:none;margin-left:-16px}.bd :global(li.ck)::before{content:'☐ ';color:var(--c)}.bd :global(li.ck.on){text-decoration:line-through;opacity:.6}.bd :global(li.ck.on)::before{content:'☑ '}
  .tgs{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;font-size:10px;color:var(--c);opacity:.85}
  /* post-it */
  .sticky{background:linear-gradient(170deg,color-mix(in srgb,var(--c) 92%,#fff) ,var(--c));border:0;color:#16121a;padding-top:18px;box-shadow:2px 12px 20px rgba(0,0,0,.55)}
  .sticky::after{content:'';position:absolute;right:0;bottom:0;width:22px;height:22px;background:linear-gradient(135deg,transparent 50%,rgba(0,0,0,.18) 50%)}
  .sticky .tt{color:#16121a}.sticky .bd{color:#231c26;font-size:15px}.sticky .ty{color:#16121a99}.sticky .tgs{color:#16121a}
  .sticky .bd :global(code){background:rgba(0,0,0,.1)}
  /* kişi */
  .pp{display:flex;flex-direction:column;align-items:stretch;gap:8px}
  .av{margin:0;height:120px;background:repeating-linear-gradient(45deg,rgba(255,255,255,.02) 0 6px,transparent 6px 12px),#070a12;border:1px solid rgba(255,255,255,.08);display:grid;place-items:center;overflow:hidden;position:relative}
  .av img{width:100%;height:100%;object-fit:cover;filter:saturate(.85) contrast(1.05)}
  .av svg{width:54px;height:54px;fill:none;stroke:var(--mut);stroke-width:1.6}
  .pi{display:flex;flex-direction:column;gap:2px}.nm{font-family:var(--f-disp);font-size:14px;letter-spacing:.08em;color:#fff;text-transform:uppercase}.pi small{color:var(--mut);font-size:13px}
  .st{align-self:flex-start;margin-top:3px;font-size:10px;letter-spacing:.2em;color:var(--s);border:1px solid var(--s);padding:2px 7px;background:color-mix(in srgb,var(--s) 12%,transparent)}
  /* kanıt */
  .evidence .bd{padding-bottom:20px}.evidence{background:linear-gradient(180deg,#141410,#0d0e0b);border-top-color:var(--c)}
  .meta{font-size:10px;letter-spacing:.14em;margin-top:4px}.src{color:#000;background:var(--c);padding:1px 6px}
  .stamp{position:absolute;right:10px;bottom:12px;font-size:11px;letter-spacing:.22em;color:#ffb020;border:2px solid currentColor;padding:2px 8px;transform:rotate(-8deg);opacity:.75;pointer-events:none;mix-blend-mode:screen}
  .stamp.ok{color:#2bff9a}
  /* görsel (polaroid) */
  .image{background:#e9edf2;border:0;border-top:3px solid var(--c);padding:16px 10px 8px;color:#111}
  .ph{flex:1;margin:0;background:#0b0e17;display:grid;place-items:center;overflow:hidden;min-height:40px}
  .ph img{width:100%;height:100%;object-fit:cover}
  .ld{font-size:10px;letter-spacing:.2em;color:var(--mut)}
  .cap{font-family:var(--f-ui);font-weight:600;font-size:14px;padding-top:6px;color:#1c2230;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .image .ty{color:#1c2230aa}.image .tgs{color:#1c2230}
  /* bölge */
  .zone{background:color-mix(in srgb,var(--c) 7%,transparent);border:1.5px dashed color-mix(in srgb,var(--c) 70%,transparent);box-shadow:none;padding:0;overflow:visible;
    background-image:linear-gradient(135deg,color-mix(in srgb,var(--c) 10%,transparent),transparent 40%)}
  .zone:hover{box-shadow:none}
  .zh{display:flex;flex-direction:column;gap:2px;padding:10px 14px 10px 34px;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 22%,transparent),transparent);align-self:flex-start;min-width:50%}
  .zh b{font-family:var(--f-disp);font-size:15px;letter-spacing:.16em;color:var(--c);text-transform:uppercase}.zh small{color:var(--mut);font-size:13px}
  .zone::before{content:'';position:absolute;left:12px;top:12px;width:12px;height:12px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 12%,var(--c) 30%,#000 120%)}
  /* uçlar */
  .port{position:absolute;right:-1px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;background:#05060b;border:2px solid var(--c);opacity:0;transition:opacity .15s,transform .15s;cursor:crosshair;z-index:4}
  .cd:hover .port,.cd.sel .port{opacity:1}.port:hover{transform:scale(1.3);box-shadow:0 0 10px var(--c)}
  .rs{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;z-index:4;background:linear-gradient(135deg,transparent 55%,var(--c) 55% 62%,transparent 62% 72%,var(--c) 72% 79%,transparent 79%);opacity:.0;transition:opacity .15s}
  .cd:hover .rs,.cd.sel .rs{opacity:.8}
  /* düzenleme */
  .ed{display:flex;flex-direction:column;gap:6px;color:var(--tx)}
  .ed input,.ed textarea,.ed select{background:rgba(0,0,0,.45);border:1px solid rgba(0,240,255,.25);color:#e6f2ff;font-family:var(--f-ui);font-size:14px;padding:5px 8px;outline:0;width:100%;box-sizing:border-box}
  .ed input:focus,.ed textarea:focus{border-color:var(--c)}
  .ed .ti{font-weight:600;font-size:16px}.ed textarea{min-height:90px;resize:vertical;font-family:var(--f-mono);font-size:12.5px;line-height:1.45}
  .ed .row{display:flex;gap:6px}.ed .tags{font-family:var(--f-mono);font-size:11.5px}
  .chips{display:flex;flex-wrap:wrap;gap:4px}.chips button{font-family:var(--f-mono);font-size:10px;letter-spacing:.1em;padding:3px 7px;background:none;border:1px solid color-mix(in srgb,var(--s) 50%,transparent);color:var(--s)}
  .chips button.on{background:var(--s);color:#000}
  .tg{display:flex;gap:6px;align-items:center;font-size:13px}.tg input{width:auto}
  .ft{display:flex;justify-content:space-between;align-items:center;font-size:10px;color:var(--mut);letter-spacing:.1em}
  .sm{padding:4px 12px;font-size:12px}
  .sticky .ed input,.sticky .ed textarea,.image .ed input{background:rgba(255,255,255,.55);color:#111;border-color:rgba(0,0,0,.25)}
  .sticky .ed,.image .ed{color:#111}
</style>
