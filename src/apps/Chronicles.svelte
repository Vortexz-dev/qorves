<script lang="ts">
  // CHRONICLES: oturum günlükleri arşivi (tam ekran). Oyuncu yayımlananları okur; DM taslak yazar, onaylayıp yayımlar.
  import { onMount } from 'svelte';
  import { session } from '../lib/session.svelte';
  import { ambient } from '../lib/sfx';
  import { ask } from '../lib/confirm.svelte';
  import { loadKb } from '../lib/kb.svelte';
  import { watchChronicles, loadGated, mergeGated, publish, unpublish, reannounce, removeChronicle, myKeys, type Chronicle } from '../lib/chronicles';
  import { rec, watchRec, fresh } from '../lib/recorder.svelte';
  import { chronLink } from '../lib/chronlink.svelte';
  import Bg from './chronicles/Bg.svelte';
  import Intro from './chronicles/Intro.svelte';
  import Reader from './chronicles/Reader.svelte';
  import Editor from './chronicles/Editor.svelte';
  import { cs } from './chronicles/audio';
  import { coreBack } from '../desktop/wm.svelte';
  const isDM = session.user?.role === 'dm';
  let intro = $state(true), all = $state<Chronicle[]>([]), loaded = $state(false), camp = $state(''), cur = $state(''), full = $state<Chronicle | null>(null);
  let edit = $state<Chronicle | null | 'new'>(null), flash = $state(''), dir = $state<'f' | 'b'>('f'), keys: string[] = [];
  const camps = $derived([...new Map(all.map((c) => [c.campaign, c.campaignName || c.campaign])).entries()]);
  const list = $derived(all.filter((c) => c.campaign === camp).sort((a, b) => a.n - b.n));
  const sel = $derived(list.find((c) => c.id === cur) ?? null);
  const idx = $derived(sel ? list.indexOf(sel) : -1);
  const pubList = $derived(list.filter((c) => c.status === 'published'));
  const prevOf = (c: Chronicle) => list.filter((x) => x.n < c.n && (isDM || x.status === 'published')).at(-1) ?? null;
  const nextOf = (c: Chronicle) => list.find((x) => x.n > c.n) ?? null;
  onMount(() => {
    const stopA = ambient('chronicles');
    if (session.user) { loadKb(session.user); if (!isDM) myKeys(session.user.uid).then((k) => (keys = k)); }
    const stopW = watchChronicles(isDM, (l) => {
      all = l; loaded = true;
      if (chronLink.s) { const t = l.find((c) => c.n === chronLink.s && (!chronLink.c || c.campaign === chronLink.c)); if (t) { camp = t.campaign; cur = t.id; chronLink.s = 0; } }
      if (!camp || !l.some((c) => c.campaign === camp)) camp = l.find((c) => c.status === 'published')?.campaign ?? l[0]?.campaign ?? '';
      if (!cur || !l.some((c) => c.id === cur)) { const inC = l.filter((c) => c.campaign === camp).sort((a, b) => b.n - a.n); cur = (inC.find((c) => c.status === 'published') ?? inC[0])?.id ?? ''; }
    });
    const stopR = isDM ? watchRec() : () => {};
    return () => { stopA(); stopW(); stopR(); };
  });
  // ESC: önce düzenleyiciyi kapatır
  $effect(() => { coreBack.go = edit ? () => (edit = null) : null; return () => { coreBack.go = null; }; });
  // seçili oturum + kilitli bölümler
  let reqN = 0;
  $effect(() => {
    const s = sel; if (!s) { full = null; return; }
    const my = ++reqN; full = s;
    loadGated(s.id, isDM, keys).then((g) => { if (my === reqN && g.length) full = mergeGated(s, g); });
  });
  function go(id: string, fwd: boolean) { if (id === cur) return; dir = fwd ? 'f' : 'b'; cs.rewind(fwd); cur = id; }
  function pickCamp(k: string) { if (k === camp) return; cs.section(); camp = k; const l = all.filter((c) => c.campaign === k).sort((a, b) => b.n - a.n); cur = (l.find((c) => c.status === 'published') ?? l[0])?.id ?? ''; }
  const say = (m: string) => { flash = m; setTimeout(() => flash === m && (flash = ''), 4200); };
  async function doPublish() {
    if (!sel) return;
    if (!(await ask(`Session ${sel.n} yayımlansın mı?`, 'Oyuncular Chronicles\'ta görür.' + (sel.announce !== false ? ' Discord Announcements kanalına bir kez duyuru gider.' : ' Duyuru kapalı.'), 'Yayımla', false))) return;
    try { await publish(sel.id); cs.publish(); say(sel.announce === false ? 'Yayımlandı.' : fresh() ? 'Yayımlandı · bot duyuruyu gönderiyor.' : 'Yayımlandı · bot şu an kapalı; açıldığında duyuruyu bir kez gönderecek.'); }
    catch (e) { cs.error(); say('Hata: ' + String((e as Error).message ?? e)); }
  }
  async function doUnpublish() { if (sel && (await ask('Taslağa alınsın mı?', 'Oyuncular artık bu oturumu göremez. Discord duyurusu geri alınmaz.', 'Taslağa al', true))) { await unpublish(sel.id); cs.click(); say('Taslağa alındı.'); } }
  async function doDelete() { if (sel && (await ask(`Session ${sel.n} silinsin mi?`, 'Bu Chronicle kaydı kalıcı olarak silinir.', 'Sil', true))) { const id = sel.id; cur = ''; await removeChronicle(id); cs.error(); say('Silindi.'); } }
  const annHint = (e?: string | null) => (!e ? '' : /kanal|access|50001|50013|permission/i.test(e) ? `${e} — Discord'da duyuru kanalının izinlerinde QORVES Recorder botuna "Kanalı Gör" ve "Mesaj Gönder" ver, sonra "Tekrar duyur"a bas.` : e);
  const annState = $derived(!sel || sel.status !== 'published' ? '' : sel.announce === false ? 'DUYURU KAPALI' : sel.announceErr ? 'DUYURU HATASI' : sel.announcedAt ? (sel.announceMsg ? 'DUYURULDU' : 'DUYURULUYOR') : 'DUYURU BEKLİYOR');
  const fmtD = (ms: number) => new Date(ms).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });
  void rec;
</script>

<div class="chr">
  <Bg />
  {#if intro}<Intro ondone={() => (intro = false)} />{/if}
  {#if !intro}
    <aside class="rail">
      <div class="brand"><span class="mono">QORVES</span><b>CHRONICLES</b><small class="mono">OTURUM ARŞİVİ</small></div>
      {#if camps.length > 1}<div class="camps">{#each camps as [k, nm] (k)}<button class:on={camp === k} onclick={() => pickCamp(k)} onmouseenter={cs.hover}>{nm}</button>{/each}</div>
      {:else if camps.length}<div class="camp1 mono">{camps[0][1]}</div>{/if}
      <ol class="tl">
        {#each list as c, i (c.id)}
          <li style:--i={i}><button class:on={c.id === cur} class:draft={c.status === 'draft'} onclick={() => go(c.id, c.n > (sel?.n ?? 0))} onmouseenter={cs.hover}>
            <span class="no mono">S·{String(c.n).padStart(2, '0')}</span><span class="tt">{c.title || 'Adsız'}</span><span class="dt mono">{c.status === 'draft' ? 'TASLAK' : fmtD(c.date)}</span>
          </button></li>
        {/each}
      </ol>
    {#if isDM}
        <div class="dmbar"><span class="dh mono">DM KONSOLU</span><div class="chips">
          {#if sel}<span class={'chip mono ' + sel.status}>{sel.status === 'published' ? 'YAYINDA' : 'TASLAK'}</span>{#if annState}<span class="chip mono ann" class:bad={!!sel.announceErr} title={annHint(sel.announceErr)}>{annState}</span>{/if}{/if}</div>
          <button onclick={() => { cs.click(); edit = 'new'; }} onmouseenter={cs.hover}>Yeni</button>
          {#if sel}
            <button onclick={() => { cs.click(); edit = full; }} onmouseenter={cs.hover}>Düzenle</button>
            {#if sel.status === 'draft'}<button class="pub" onclick={doPublish}>Yayımla</button>{:else}<button onclick={doUnpublish}>Taslağa al</button>{/if}
            {#if sel.announceErr}<button onclick={() => reannounce(sel!.id).then(() => say('Duyuru yeniden denenecek.'))}>Tekrar duyur</button>{/if}
            <button class="del" onclick={doDelete} aria-label="Sil">Sil</button>
          {/if}
        </div>
      {/if}
      <div class="cnt mono">{pubList.length} KAYIT{#if isDM && list.length > pubList.length} · {list.length - pubList.length} TASLAK{/if}</div>
    </aside>

    <main class="stage">
      {#if !loaded}<div class="empty mono">ARŞİV TARANIYOR…</div>
      {:else if !full}
        <div class="empty"><b>ARŞİV BOŞ</b><span>{isDM ? 'İlk Chronicle taslağını oluştur. Yayımlayana kadar yalnız sen görürsün.' : 'Henüz yayımlanmış bir oturum kaydı yok. İlk bölüm yayımlandığında burada olacak.'}</span>
          {#if isDM}<button class="act" onclick={() => { cs.click(); edit = 'new'; }}>YENİ TASLAK</button>{/if}</div>
      {:else}
        {#key full.id}<div class={'swap ' + dir}><Reader c={full} prev={prevOf(full)} next={isDM ? nextOf(full) : pubList.find((x) => x.n > full!.n) ?? null} {go} total={isDM ? list.length : pubList.length} /></div>{/key}
      {/if}
    </main>

    {#if flash}<div class="flash mono">{flash}</div>{/if}
    {#if edit}<Editor c={edit === 'new' ? null : edit} onclose={() => (edit = null)} onsaved={(id) => { edit = null; cur = id; const t = all.find((c) => c.id === id); if (t) camp = t.campaign; say('Taslak kaydedildi.'); }} taken={(id) => all.some((c) => c.id === id)} />{/if}
  {/if}
</div>

<style>
  .chr{position:absolute;inset:0;background:radial-gradient(ellipse at 70% 30%,#170c10 0%,#07060a 55%,#030305 100%);color:#efe6da;font-family:var(--f-ui);overflow:hidden}
  .rail{position:absolute;left:0;top:0;bottom:0;width:290px;z-index:4;display:flex;flex-direction:column;padding:62px 0 14px;background:linear-gradient(90deg,rgba(8,6,9,.92),rgba(8,6,9,.7));border-right:1px solid rgba(255,176,74,.18);animation:rl .7s cubic-bezier(.2,.8,.2,1) both}
  @keyframes rl{from{transform:translateX(-40px);opacity:0}}
  .brand{display:flex;flex-direction:column;padding:0 22px 16px;border-bottom:1px solid rgba(255,176,74,.15)}
  .brand span{font-size:10px;letter-spacing:.5em;color:#ff7aa8}.brand b{font-family:var(--f-disp);font-weight:800;font-size:24px;letter-spacing:.14em;color:#ffcf8a;text-shadow:0 0 16px rgba(255,140,60,.5),2px 0 rgba(255,40,140,.35),-2px 0 rgba(0,240,255,.35)}.brand small{font-size:9.5px;letter-spacing:.42em;color:#7d7268;margin-top:2px}
  .camps{display:flex;flex-wrap:wrap;gap:4px;padding:12px 18px 2px}.camps button{background:none;border:1px solid rgba(255,176,74,.25);color:#bfae98;font-size:11.5px;padding:3px 9px;cursor:var(--cur-p)}.camps button.on{background:#ffb04a;color:#120a06;border-color:#ffb04a}
  .camp1{padding:12px 22px 0;font-size:10px;letter-spacing:.3em;color:#bfae98}
  .tl{list-style:none;margin:10px 0 0;padding:0 10px 0 22px;flex:1;overflow:auto;position:relative;scrollbar-width:thin;scrollbar-color:rgba(255,176,74,.3) transparent}
  .tl::before{content:'';position:absolute;left:30px;top:8px;bottom:8px;width:1px;background:linear-gradient(rgba(255,176,74,.5),rgba(255,60,140,.3),transparent)}
  .tl li{animation:li .45s calc(.3s + var(--i) * 45ms) both}@keyframes li{from{opacity:0;transform:translateX(-12px)}}
  .tl button{position:relative;width:100%;display:grid;grid-template-columns:52px 1fr;grid-template-rows:auto auto;column-gap:10px;text-align:left;background:none;border:0;padding:9px 8px 9px 22px;color:#cfc3b4;cursor:var(--cur-p);transition:background .2s}
  .tl button::before{content:'';position:absolute;left:4px;top:15px;width:7px;height:7px;transform:rotate(45deg);border:1.5px solid #ffb04a;background:#0a0709;transition:all .2s}
  .tl button:hover{background:rgba(255,176,74,.06)}
  .tl button.on{background:linear-gradient(90deg,rgba(255,176,74,.16),transparent)}.tl button.on::before{background:#ffb04a;box-shadow:0 0 12px #ffb04a}
  .tl button.draft::before{border-style:dashed;border-color:#fcee0a}.tl button.draft .dt{color:#fcee0a}
  .no{grid-row:1/3;font-size:15px;color:#ffb04a;letter-spacing:.06em;align-self:center}.on .no{color:#fff;text-shadow:0 0 10px rgba(255,176,74,.9)}
  .tt{font-size:14.5px;font-weight:600;color:#efe6da;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dt{font-size:9.5px;letter-spacing:.2em;color:#7d7268}
  .cnt{padding:10px 22px 0;font-size:9.5px;letter-spacing:.3em;color:#6d635b;border-top:1px solid rgba(255,176,74,.12)}
  .stage{position:absolute;left:290px;right:0;top:0;bottom:0;z-index:2}
  .swap{position:absolute;inset:0}
  .swap.f{animation:sf .55s cubic-bezier(.2,.8,.2,1) both}.swap.b{animation:sb .55s cubic-bezier(.2,.8,.2,1) both}
  @keyframes sf{0%{opacity:0;transform:translateX(50px) skewX(-4deg);filter:blur(6px) hue-rotate(40deg)}40%{opacity:1;filter:blur(0) hue-rotate(0)}100%{transform:none}}
  @keyframes sb{0%{opacity:0;transform:translateX(-50px) skewX(4deg);filter:blur(6px) hue-rotate(-40deg)}40%{opacity:1;filter:none}100%{transform:none}}
  .empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;color:#8f8478;font-size:15px;padding:40px}
  .empty b{font-family:var(--f-disp);font-size:28px;letter-spacing:.3em;color:#ffcf8a;text-shadow:0 0 20px rgba(255,140,60,.5)}
  .act,.dmbar button{background:none;border:1px solid rgba(255,176,74,.45);color:#ffcf8a;font-family:var(--f-disp);font-size:10.5px;letter-spacing:.16em;padding:7px 14px;cursor:var(--cur-p);transition:all .2s}
  .act:hover,.dmbar button:hover{background:#ffb04a;color:#120a06}
  .dmbar{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:12px 18px;border-top:1px solid rgba(255,176,74,.15);background:rgba(255,176,74,.03)}.dh{grid-column:1/-1;font-size:9.5px;letter-spacing:.34em;color:#ff7aa8}.chips{grid-column:1/-1;display:flex;gap:5px;flex-wrap:wrap;min-height:0}.chips:empty{display:none}.dmbar button{padding:7px 8px}
  .dmbar .pub{background:#ffb04a;color:#120a06;box-shadow:0 0 16px rgba(255,176,74,.5)}.dmbar .del{border-color:rgba(255,42,85,.5);color:#ff6b81}.dmbar .del:hover{background:#ff2a55;color:#fff}
  .chip{font-size:9.5px;letter-spacing:.2em;padding:3px 8px;border:1px solid}.chip.draft{color:#fcee0a;border-color:rgba(252,238,10,.5)}.chip.published{color:#7dffb0;border-color:rgba(125,255,176,.5)}.chip.ann{color:#00f0ff;border-color:rgba(0,240,255,.4)}.chip.ann.bad{color:#ff6b81;border-color:rgba(255,42,85,.5)}
  .flash{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);z-index:9;background:rgba(18,10,6,.95);border:1px solid #ffb04a;color:#ffcf8a;font-size:11.5px;letter-spacing:.12em;padding:10px 18px;animation:fl .3s both}
  @keyframes fl{from{opacity:0;transform:translate(-50%,10px)}}
</style>
