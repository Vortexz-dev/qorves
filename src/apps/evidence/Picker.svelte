<script lang="ts">
  // Görsel seçici: sanal masaüstündeki kayıtlı görseller/belgeler, bilgisayardan yükleme, adres, pano.
  import { desk, loadItems } from '../../lib/desk.svelte';
  import { media } from '../../lib/media.svelte';
  import { mediaUrl } from '../../lib/live';
  import { session } from '../../lib/session.svelte';
  import { notes, loadNotes } from '../../lib/notes.svelte';
  export type Pick = { kind: 'image'; data: string; name: string } | { kind: 'doc'; name: string; body: string };
  let { pick, close, docs = true }: { pick: (p: Pick) => void; close: () => void; docs?: boolean } = $props();
  let tab = $state<'desk' | 'up' | 'url'>('desk'), url = $state(''), err = $state(''), over = $state(false), q = $state('');
  if (!desk.loaded) void loadItems();
  if (!notes.loaded) void loadNotes();
  const folder = (id: string) => desk.items.find((i) => i.id === id)?.name ?? 'Masaüstü';
  const imgs = $derived(desk.items.filter((i) => i.kind === 'image' && i.src && (!q || i.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')))));
  const dcs = $derived(docs ? [
    ...desk.items.filter((i) => i.kind === 'doc').map((i) => ({ id: i.id, name: i.name, body: i.body ?? '' })),
    ...notes.list.map((n) => ({ id: 'n' + n.id, name: n.title || 'Adsız not', body: n.body })),
  ].filter((d) => !q || d.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))) : []);
  async function fromDesk(src: string, name: string) {
    const d = src.startsWith('media:') ? await mediaUrl(session.user!.uid, src) : src;
    if (!d) { err = 'Görsel okunamadı.'; return; } pick({ kind: 'image', data: d, name });
  }
  function files(fl: FileList | null | undefined) {
    const f = [...(fl ?? [])].find((x) => x.type.startsWith('image/')); if (!f) { err = 'Bir görsel dosyası seç (png, jpg, webp, gif).'; return; }
    const r = new FileReader(); r.onload = () => pick({ kind: 'image', data: r.result as string, name: f.name.replace(/\.[^.]+$/, '') }); r.readAsDataURL(f);
  }
  function fromUrl() { const u = url.trim(); if (!/^https?:\/\//.test(u)) { err = 'Geçerli bir http(s) adresi gir.'; return; } pick({ kind: 'image', data: u, name: u.split('/').pop()?.split('?')[0].slice(0, 60) || 'Görsel' }); }
</script>

<div class="bg" role="presentation" onpointerdown={(e) => e.target === e.currentTarget && close()} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}>
  <div class="pk" role="dialog" aria-label="Görsel seç">
    <header><b>KANIT EKLE</b><span class="mono">kaynak seç</span><button class="x" aria-label="Kapat" onclick={close}>✕</button></header>
    <nav>
      <button class:on={tab === 'desk'} onclick={() => (tab = 'desk')}>Sanal Masaüstü</button>
      <button class:on={tab === 'up'} onclick={() => (tab = 'up')}>Bilgisayardan</button>
      <button class:on={tab === 'url'} onclick={() => (tab = 'url')}>Adres (URL)</button>
    </nav>
    {#if err}<div class="er mono">{err}</div>{/if}
    {#if tab === 'desk'}
      <input class="q" placeholder="Ara…" bind:value={q} />
      <div class="sc">
        {#if imgs.length}<div class="h mono">GÖRSELLER · {imgs.length}</div>{/if}
        <div class="grid">
          {#each imgs as i (i.id)}
            <button class="th" title={i.name} onclick={() => fromDesk(i.src!, i.name)}><img src={media(i.src)} alt="" draggable="false" /><span>{i.name}</span><small class="mono">{i.parent ? folder(i.parent) : 'Masaüstü'}{i.from === 'dm' ? ' · DM' : ''}</small></button>
          {/each}
        </div>
        {#if dcs.length}<div class="h mono">BELGELER & NOTLAR · {dcs.length}</div>
          <div class="dl">{#each dcs as d (d.id)}<button onclick={() => pick({ kind: 'doc', name: d.name, body: d.body })}><b>{d.name}</b><small>{d.body.slice(0, 90)}</small></button>{/each}</div>{/if}
        {#if !imgs.length && !dcs.length}<div class="em mono">{desk.loaded ? 'MASAÜSTÜNDE KAYITLI GÖRSEL YOK' : 'YÜKLENİYOR…'}<small>Görselleri Lightbox'tan “Masaüstüne kaydet” ile ekleyebilir ya da masaüstü simgesini doğrudan panoya sürükleyebilirsin.</small></div>{/if}
      </div>
    {:else if tab === 'up'}
      <label class="drop" class:over ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={(e) => { e.preventDefault(); over = false; files(e.dataTransfer?.files); }}>
        <input type="file" accept="image/*" onchange={(e) => files((e.target as HTMLInputElement).files)} />
        <b>Dosyayı buraya bırak</b><span>ya da tıkla ve seç · otomatik sıkıştırılır (≤ 600 KB)</span>
      </label>
    {:else}
      <div class="ur"><input placeholder="https://…/gorsel.jpg" bind:value={url} onkeydown={(e) => e.key === 'Enter' && fromUrl()} /><button class="btn" onclick={fromUrl}>Ekle</button></div>
      <p class="nt">Adres paylaşılır; görsel karşı sunucudan yüklenir. Kalıcı olması için dosyayı yüklemen daha güvenli.</p>
    {/if}
  </div>
</div>

<style>
  .bg{position:absolute;inset:0;z-index:50;background:rgba(2,4,8,.6);backdrop-filter:blur(3px);display:grid;place-items:center}
  .pk{width:min(680px,92%);max-height:86%;display:flex;flex-direction:column;background:#070b14;border:1px solid rgba(255,42,85,.5);box-shadow:0 20px 60px rgba(0,0,0,.7),0 0 30px rgba(255,42,85,.12)}
  header{display:flex;align-items:baseline;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line)}
  header b{font-family:var(--f-disp);letter-spacing:.2em;color:#ff2a55;font-size:14px}header span{font-size:10px;letter-spacing:.25em;color:var(--mut);flex:1}
  .x{background:none;border:0;color:var(--mut);font-size:16px}.x:hover{color:#fff}
  nav{display:flex;border-bottom:1px solid var(--line)}nav button{flex:1;background:none;border:0;padding:10px;color:var(--mut);font-family:var(--f-ui);font-size:14px;border-bottom:2px solid transparent}
  nav button.on{color:#fff;border-bottom-color:#ff2a55;background:rgba(255,42,85,.06)}
  .er{color:#ff2a55;font-size:11px;padding:8px 16px;letter-spacing:.1em}
  .q{margin:12px 16px 0;background:rgba(0,0,0,.4);border:1px solid var(--line);color:var(--tx);padding:7px 10px;font-family:var(--f-ui);outline:0}
  .sc{overflow:auto;padding:8px 16px 16px}
  .h{font-size:10px;letter-spacing:.25em;color:var(--cy);margin:10px 0 8px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
  .th{display:flex;flex-direction:column;gap:3px;padding:6px;background:#0d1220;border:1px solid rgba(255,255,255,.08);text-align:left;color:var(--tx)}
  .th:hover{border-color:#ff2a55;transform:translateY(-2px)}.th img{width:100%;aspect-ratio:4/3;object-fit:cover;background:#000}
  .th span{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.th small{font-size:9.5px;color:var(--mut);letter-spacing:.1em}
  .dl{display:flex;flex-direction:column;gap:6px}.dl button{display:flex;flex-direction:column;text-align:left;padding:8px 10px;background:#0d1220;border:1px solid rgba(255,255,255,.08);color:var(--tx)}
  .dl button:hover{border-color:#ffb020}.dl small{color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .em{padding:30px 10px;text-align:center;color:var(--mut);font-size:11px;letter-spacing:.2em;display:flex;flex-direction:column;gap:10px}.em small{letter-spacing:0;font-family:var(--f-ui);font-size:13px}
  .drop{margin:16px;padding:46px 20px;border:2px dashed rgba(255,42,85,.4);display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;color:var(--mut);position:relative}
  .drop.over,.drop:hover{border-color:#ff2a55;background:rgba(255,42,85,.06);color:#fff}.drop input{position:absolute;inset:0;opacity:0;cursor:pointer}.drop b{color:#fff;font-size:16px}
  .ur{display:flex;gap:8px;padding:16px}.ur input{flex:1;background:rgba(0,0,0,.4);border:1px solid var(--line);color:var(--tx);padding:8px 10px;outline:0}
  .nt{padding:0 16px 16px;color:var(--mut);font-size:13px}
</style>
