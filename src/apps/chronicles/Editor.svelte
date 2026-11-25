<script lang="ts">
  // DM düzenleyici: taslak yaz, kilitli satırlar {k.anahtar}, JSON içe/dışa aktar. Kaydetmek yayımlamaz.
  import { fmt, empty, cid, slug, saveChronicle, clean, UNIVERSE, type Chronicle } from '../../lib/chronicles';
  import { KEY_LABEL } from '../../lib/knowledge';
  import { cs } from './audio';
  let { c, onclose, onsaved, taken }: { c: Chronicle | null; onclose: () => void; onsaved: (id: string) => void; taken: (id: string) => boolean } = $props();
  const base = c ?? empty(1);
  let n = $state(base.n), campaignName = $state(base.campaignName), title = $state(base.title), teaser = $state(base.teaser), recap = $state(base.recap);
  let date = $state(new Date(base.date + 3 * 3600e3).toISOString().slice(0, 10)), announce = $state(base.announce !== false);
  let story = $state(fmt.story.out(base.story)), events = $state(fmt.events.out(base.events)), chars = $state(fmt.chars.out(base.chars)), npcs = $state(fmt.npcs.out(base.npcs)), loot = $state(fmt.loot.out(base.loot)), threads = $state(fmt.threads.out(base.threads));
  let err = $state(''), busy = $state(false), json = $state(''), showJson = $state(false), help = $state(false);
  function build(): Chronicle {
    const campaign = slug(campaignName);
    return clean({ ...base, id: cid(UNIVERSE, campaign, n), universe: UNIVERSE, campaign, campaignName: campaignName.trim() || 'Ana Kampanya', n: Math.max(1, Math.round(n)), title: title.trim(), teaser: teaser.trim(), recap: recap.trim(),
      date: Date.parse(date + 'T12:00:00+03:00') || Date.now(), announce, story: fmt.story.parse(story), events: fmt.events.parse(events), chars: fmt.chars.parse(chars), npcs: fmt.npcs.parse(npcs), loot: fmt.loot.parse(loot), threads: fmt.threads.parse(threads) });
  }
  async function save() {
    err = ''; const x = build();
    if (!x.title) { err = 'Başlık gerekli.'; cs.error(); return; }
    if (x.id !== c?.id && taken(x.id)) { err = `Bu kampanyada Session ${x.n} zaten var.`; cs.error(); return; }
    busy = true;
    try { await saveChronicle(c ? { ...x, status: c.status, publishedAt: c.publishedAt, announcedAt: c.announcedAt } : x, c?.id); cs.publish(); onsaved(x.id); }
    catch (e) { err = 'Kaydedilemedi: ' + String((e as Error).message ?? e); cs.error(); } finally { busy = false; }
  }
  function exportJson() { json = JSON.stringify(build(), null, 2); showJson = true; cs.click(); }
  function importJson() {
    try {
      const o = JSON.parse(json) as Partial<Chronicle>;
      if (o.n) n = o.n; if (o.campaignName) campaignName = o.campaignName; title = o.title ?? title; teaser = o.teaser ?? teaser; recap = o.recap ?? recap;
      if (o.date) date = new Date(o.date + 3 * 3600e3).toISOString().slice(0, 10); if (o.announce !== undefined) announce = o.announce;
      if (o.story) story = fmt.story.out(o.story); if (o.events) events = fmt.events.out(o.events); if (o.chars) chars = fmt.chars.out(o.chars);
      if (o.npcs) npcs = fmt.npcs.out(o.npcs); if (o.loot) loot = fmt.loot.out(o.loot); if (o.threads) threads = fmt.threads.out(o.threads);
      showJson = false; err = ''; cs.decrypt();
    } catch (e) { err = 'JSON okunamadı: ' + String((e as Error).message); cs.error(); }
  }
</script>
<div class="ed">
  <header><b class="mono">{c ? `DÜZENLE · SESSION ${c.n}` : 'YENİ TASLAK'}</b><span class="sp"></span>
    <button class="ghost mono" onclick={() => (help = !help)}>Biçim</button><button class="ghost mono" onclick={exportJson}>JSON</button><button class="ghost mono" onclick={onclose}>Kapat</button></header>
  {#if help}
    <div class="help">
      <p><b>Satır biçimi:</b> alanları <span class="mono">|</span> ile ayır. Bilgi kilidi için satır sonuna anahtar ekle: <span class="mono">{'{k.elf}'}</span>. Hikâyede paragraf başına yazılır. Kilitli satır yalnız o bilgiye sahip oyunculara görünür; <span class="mono">{'{k.dm}'}</span> hiçbir oyuncuya görünmez.</p>
      <p class="keys">{#each Object.entries(KEY_LABEL) as [k, l] (k)}<span class="mono" title={l}>{k}</span>{/each}</p>
    </div>
  {/if}
  {#if showJson}
    <div class="jw"><textarea class="mono" bind:value={json} spellcheck="false" rows="16"></textarea><div class="row"><button onclick={importJson}>İçe aktar</button><button class="ghost" onclick={() => (showJson = false)}>Vazgeç</button></div></div>
  {/if}
  <div class="fs">
    <div class="r3"><label><span>Session no</span><input type="number" min="1" bind:value={n} /></label><label><span>Kampanya</span><input bind:value={campaignName} maxlength="40" /></label><label><span>Oynanma tarihi</span><input type="date" bind:value={date} /></label></div>
    <label><span>Başlık</span><input bind:value={title} maxlength="90" placeholder="Örn. Corvallis'te Kırık Mühür" /></label>
    <label><span>Kısa tanıtım (Discord duyurusunda da görünür)</span><input bind:value={teaser} maxlength="220" /></label>
    <label><span>Önceki bölümde</span><textarea rows="3" bind:value={recap}></textarea></label>
    <label><span>Hikâye · paragraflar arasında boş satır</span><textarea rows="9" bind:value={story}></textarea></label>
    <label><span>Önemli olaylar · <em class="mono">saat/etiket | olay</em></span><textarea rows="5" bind:value={events}></textarea></label>
    <label><span>Karakter gelişimi · <em class="mono">karakter | gelişme</em></span><textarea rows="4" bind:value={chars}></textarea></label>
    <label><span>Tanışılan NPC'ler · <em class="mono">ad | rol | not</em></span><textarea rows="4" bind:value={npcs}></textarea></label>
    <label><span>Ganimet ve para · <em class="mono">kim | eşya | BK</em></span><textarea rows="4" bind:value={loot}></textarea></label>
    <label><span>Açık konular · çözülen için başa <em class="mono">[x]</em></span><textarea rows="4" bind:value={threads}></textarea></label>
    <label class="ck"><input type="checkbox" bind:checked={announce} /> Yayımlanınca Discord Announcements kanalına bir kez duyur</label>
  </div>
  <footer>{#if err}<span class="err mono">{err}</span>{/if}<span class="sp"></span><span class="nt mono">Kaydetmek yayımlamaz · taslak yalnız sende görünür</span><button disabled={busy} onclick={save}>{busy ? 'Kaydediliyor…' : 'Taslağı kaydet'}</button></footer>
</div>
<style>
  .ed{position:absolute;top:46px;right:0;bottom:0;width:min(640px,100%);z-index:8;display:flex;flex-direction:column;background:rgba(10,7,9,.97);border-left:1px solid rgba(255,176,74,.4);box-shadow:-30px 0 60px rgba(0,0,0,.6);animation:sl .35s cubic-bezier(.2,.8,.2,1)}
  @keyframes sl{from{transform:translateX(40px);opacity:0}}
  header,footer{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid rgba(255,176,74,.2)}footer{border-top:1px solid rgba(255,176,74,.2);border-bottom:0}
  header b{font-size:12px;letter-spacing:.26em;color:#ffb04a}.sp{flex:1}
  .fs{flex:1;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
  label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#a89b8c}label em{font-style:normal;color:#ffb04a}
  .r3{display:grid;grid-template-columns:110px 1fr 150px;gap:10px}
  input,textarea{background:rgba(255,176,74,.04);border:1px solid rgba(255,176,74,.25);color:#f3e9dc;padding:7px 9px;font:inherit;font-size:14px;font-family:var(--f-ui)}
  textarea{resize:vertical;line-height:1.45}input:focus,textarea:focus{outline:none;border-color:#ffb04a;box-shadow:0 0 0 1px rgba(255,176,74,.3)}
  .ck{flex-direction:row;align-items:center;gap:8px;font-size:13px;color:#e6ded3}
  button{background:#ffb04a;color:#120a06;border:0;padding:8px 16px;font-family:var(--f-disp);font-size:11px;letter-spacing:.16em;cursor:var(--cur-p)}button:disabled{opacity:.5}
  button.ghost{background:none;color:#ffb04a;border:1px solid rgba(255,176,74,.4);padding:5px 10px;font-size:10px}
  .help{padding:10px 16px;font-size:13px;color:#cfc3b4;border-bottom:1px solid rgba(255,176,74,.15)}.help p{margin:0 0 6px}
  .keys{display:flex;flex-wrap:wrap;gap:4px}.keys span{font-size:10px;border:1px solid rgba(0,240,255,.3);color:#00f0ff;padding:1px 5px}
  .jw{padding:10px 16px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid rgba(255,176,74,.15)}.jw textarea{font-size:11.5px;font-family:var(--f-mono)}.row{display:flex;gap:8px}
  .err{color:#ff7aa8;font-size:11px}.nt{font-size:10px;color:#7d7268;letter-spacing:.1em}
</style>
