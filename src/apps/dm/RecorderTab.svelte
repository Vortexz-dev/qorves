<script lang="ts">
  // Discord Recorder: PC'deki QorvesRecorder.exe'yi yönetir. Tüm durumlar bottan gelir (iyimser gösterim yok).
  import { onMount } from 'svelte';
  import { rec, watchRec, fresh, cmdWait, type Cmd } from '../../lib/recorder.svelte';
  import { sess } from '../../lib/sess.svelte';
  import { ask } from '../../lib/confirm.svelte';
  import { sfx } from '../../lib/sfx';
  onMount(watchRec);
  let busy = $state(''), msg = $state(''), bad = $state(false), ch = $state(''), nIn = $state(0), camp = $state('Ana Kampanya');
  $effect(() => { if (sess.ready && !nIn) nIn = sess.n || 1; });
  const s = $derived(rec.s);
  const on = $derived(fresh());
  const v = $derived(on ? s?.voice ?? null : null);
  const ready = $derived(on && s?.discord.state === 'ready');
  const joined = $derived(ready && v?.state === 'ready');
  const recording = $derived(on && !!s?.rec);
  const processing = $derived(on && !!s?.proc);
  const light = $derived(!on ? 'off' : s?.phase === 'error' || s?.discord.state !== 'ready' ? 'warn' : recording ? 'rec' : 'on');
  const elapsed = $derived(s?.rec ? Math.max(0, Math.floor((rec.now - s.rec.startedAt) / 1000)) : 0);
  const hms = (t: number) => [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x) => String(x).padStart(2, '0')).join(':');
  const ago = $derived(rec.seenAt ? Math.round((rec.now - rec.seenAt) / 1000) : null);
  $effect(() => { if (!ch && s?.channels?.length) ch = (s.voice?.id ?? s.channels.find((c) => c.n > 0)?.id ?? s.channels[0].id); });
  async function run(type: Cmd, label: string, extra = {}) {
    if (busy) return; busy = type; msg = label + '…'; bad = false; sfx.click();
    try { msg = await cmdWait(type, extra, type === 'join' ? 45000 : 30000); sfx.granted(); }
    catch (e) { msg = String((e as Error).message ?? e); bad = true; sfx.error(); }
    finally { busy = ''; }
  }
  async function stop() { if (await ask('Session bitsin mi?', `Session ${s?.rec?.n} kaydı durur, ses yazıya dökülür ve TXT sana Discord'dan DM olarak gelir.`, 'Bitir', true)) run('stop', 'Kayıt durduruluyor'); }
  async function quit() { if (await ask('Bot kapansın mı?', recording ? 'Kayıt sürüyor! Kapatırsan kayıt durur; ses dosyaları korunur, sonra işleyebilirsin.' : 'PC\'deki QorvesRecorder kendini düzgünce kapatır. Yeniden açmak için Qorves klasöründeki exe\'ye çift tıkla.', 'Kapat', true)) run('shutdown', 'Kapatılıyor'); }
  const fmt = (ms: number) => new Date(ms).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
</script>
<div class="rc">
  <header>
    <div class={'lt ' + light}><i></i></div>
    <div class="hd">
      <h3>DISCORD RECORDER</h3>
      <span class="mono st">
        {#if !rec.loaded}DURUM OKUNUYOR…
        {:else if !s || !on}BAĞLI DEĞİL{#if s?.phase === 'offline'} · BOT KAPATILDI{:else if ago !== null && s} · SON SİNYAL {ago} SN ÖNCE{/if}
        {:else if s.discord.state === 'notoken'}TOKEN YOK
        {:else if s.discord.state !== 'ready'}DISCORD'A BAĞLANIYOR{#if s.discord.err} · {s.discord.err}{/if}
        {:else}ÇEVRİMİÇİ · {s.discord.tag} · DURUM: <b>{s.presence}</b>{/if}
      </span>
    </div>
    {#if on}<button class="btn ghost small" disabled={!!busy} onclick={quit}>Botu Durdur</button>{/if}
  </header>

  {#if !on}
    <section class="off">
      <p><b>Botu Başlat</b> tarayıcıdan yapılamaz (güvenlik). Bilgisayarında <span class="mono">D:\Games\FRP\Qorves\QorvesRecorder.exe</span> dosyasına çift tıkla; pencere açılmaz, arka planda çalışır. Birkaç saniye içinde ışık yeşile döner.</p>
      <p class="nt">Işık yalnız bottan taze sinyal geldiğinde yanar. Çalışıyor görünmüyorsa <span class="mono">QorvesRecorder\logs\recorder.log</span> dosyasına bak.</p>
    </section>
  {:else if s}
    <div class="grid">
      <section>
        <h4 class="mono">1 · SES KANALI</h4>
        <select class="inp" bind:value={ch} disabled={recording || !!busy || !ready}>
          {#each s.channels as c (c.id)}<option value={c.id}>{c.guild} · {c.name}{c.n ? ` (${c.n} kişi)` : ''}</option>{:else}<option value="">Bot hiçbir sunucuda değil</option>{/each}
        </select>
        <div class="row">
          <button class="btn" disabled={!ready || !ch || recording || !!busy || (joined && v?.id === ch)} onclick={() => run('join', 'Kanala katılıyor', { arg: ch })}>Ses Kanalına Katıl</button>
          <button class="btn ghost small" disabled={!ready || !!busy} onclick={() => run('refresh', 'Kanallar yenileniyor')}>Yenile</button>
          {#if v && !recording}<button class="btn ghost small" disabled={!!busy} onclick={() => run('leave', 'Kanaldan çıkıyor')}>Ayrıl</button>{/if}
        </div>
        {#if v}
          <p class="vc"><i class={v.state}></i><b>{v.name}</b> · {v.state === 'ready' ? 'BAĞLI' : v.state === 'reconnecting' ? 'YENİDEN BAĞLANIYOR' : 'BAĞLANIYOR'}{#if v.dave !== null} · {v.dave ? 'DAVE uçtan uca şifreli' : 'şifreleme: standart'}{/if}</p>
          {#if s.members.length}<div class="mem">{#each s.members as m (m.id)}<span class="mono">{m.name}</span>{/each}</div>{/if}
        {/if}
      </section>

      <section>
        <h4 class="mono">2 · SESSION</h4>
        {#if recording && s.rec}
          <div class="live"><i></i><b class="mono">KAYIT · Session {s.rec.n}</b><span class="mono t">{hms(elapsed)}</span></div>
          <p class="nt">{s.rec.users.length} konuşmacı · {s.rec.mb} MB{#if s.rec.gaps} · {s.rec.gaps} kopma{/if}{#if s.rec.down} · <b class="warn">BAĞLANTI KOPTU, YENİDEN BAĞLANIYOR</b>{/if}</p>
          {#if s.rec.users.length}<div class="mem">{#each s.rec.users as u (u.id)}<span class="mono">{u.name}</span>{/each}</div>{/if}
          <button class="btn danger" disabled={!!busy} onclick={stop}>Session Bitir</button>
        {:else}
          <div class="row">
            <label class="field n"><span>Session no</span><input class="inp" type="number" min="1" bind:value={nIn} /></label>
            <label class="field"><span>Kampanya</span><input class="inp" maxlength="60" bind:value={camp} /></label>
          </div>
          <button class="btn" disabled={!joined || processing || !!busy || !nIn} onclick={() => run('start', 'Kayıt başlatılıyor', { n: Math.round(nIn), campaign: camp.trim() || 'Ana Kampanya' })}>Session Başlat</button>
          <p class="nt">{#if !joined}Önce bot ses kanalına katılmalı.{:else if processing}Önceki oturum işleniyor.{:else}Session no, sitedeki oturum sayacından gelir ({sess.n}). Kayıt başlayınca botun Discord durumu <b>KAYIT ALIYOR</b> olur.{/if}</p>
        {/if}
        {#if s.proc}<div class="proc"><span class="mono">İŞLENİYOR · Session {s.proc.n}</span><small>{s.proc.step}</small><div class="bar"><i style:width={s.proc.pct + '%'}></i></div></div>{/if}
      </section>

      <section>
        <h4 class="mono">WHISPER</h4>
        <p class="ws"><i class={s.whisper.state}></i>{s.whisper.state === 'ready' ? s.whisper.msg : s.whisper.state === 'downloading' ? `${s.whisper.msg} · %${s.whisper.pct}` : s.whisper.state === 'error' ? 'Hata: ' + s.whisper.msg : 'Hazırlanıyor'}</p>
        {#if s.whisper.state === 'downloading'}<div class="bar"><i style:width={s.whisper.pct + '%'}></i></div>{/if}
        <p class="nt">Ham ses: {s.audioMB} MB (son 2 oturum saklanır, en fazla 1 GB).</p>
        {#if s.err}<p class="msg bad mono">{s.err}</p>{/if}
      </section>

      <section class="wide">
        <h4 class="mono">TRANSKRİPTLER</h4>
        {#each s.pending as p (p.id)}
          <div class="tr"><b>Session {p.n}</b><span class="mono">{fmt(p.startedAt)}</span><span class="warn mono">İŞLENMEDİ</span><button class="btn small" disabled={!!busy || processing || recording} onclick={() => run('process', 'İşleniyor', { arg: p.id })}>İşle</button></div>
        {/each}
        {#each s.transcripts as t (t.id)}
          <div class="tr"><b>{t.file}</b><span class="mono">{fmt(t.at)} · {t.lines} satır</span>
            {#if t.dmOk}<span class="ok mono">DM GÖNDERİLDİ</span>{:else}<span class="warn mono" title={t.err}>DM GİTMEDİ</span><button class="btn small" disabled={!!busy} onclick={() => run('resend', 'Gönderiliyor', { arg: t.id })}>Tekrar gönder</button>{/if}
            {#if t.audio}<button class="btn small" title="Ham ses hâlâ duruyor: yeni sürümle baştan yazıya dökülür, yeni bir TXT olarak kaydedilip DM'lenir (eski TXT silinmez)." disabled={!!busy || processing || recording} onclick={() => run('process', 'Yeniden işleniyor', { arg: t.id })}>Yeniden işle</button>{/if}</div>
        {:else}{#if !s.pending.length}<p class="nt">Henüz transkript yok. Dosyalar PC'de <span class="mono">D:\Games\FRP\Qorves\Sessions\</span> klasörüne kaydedilir.</p>{/if}{/each}
      </section>
    </div>
  {/if}
  {#if msg}<p class="msg mono" class:bad>{msg}</p>{/if}
</div>
<style>
  .rc{display:flex;flex-direction:column;gap:12px;padding:14px 18px;height:100%;overflow:auto}
  header{display:flex;align-items:center;gap:14px;padding-bottom:12px;border-bottom:1px solid var(--line)}
  .hd{flex:1;min-width:0}h3{margin:0;font-family:var(--f-disp);letter-spacing:.24em;font-size:15px;color:#fff}
  .st{font-size:10.5px;letter-spacing:.14em;color:var(--mut)}.st b{color:#fff}
  .lt{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(255,255,255,.15)}
  .lt i{width:12px;height:12px;border-radius:50%;background:#3a3f4a}
  .lt.on i{background:#39ff8a;box-shadow:0 0 12px #39ff8a,0 0 24px rgba(57,255,138,.5)}
  .lt.rec i{background:#ff2a55;box-shadow:0 0 12px #ff2a55;animation:pl 1.2s infinite}
  .lt.warn i{background:#fcee0a;box-shadow:0 0 10px #fcee0a}
  @keyframes pl{50%{opacity:.35}}
  .off p{max-width:640px;font-size:14px;line-height:1.55;margin:0 0 8px}
  .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
  section{display:flex;flex-direction:column;gap:9px;min-width:0}.wide{grid-column:1/-1}
  h4{font-size:10.5px;letter-spacing:.25em;color:var(--ye);margin:2px 0}
  .row{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}
  .field{display:flex;flex-direction:column;gap:4px;font-size:11px;color:var(--mut);flex:1}.field.n{flex:0 0 96px}
  .nt{font-size:12.5px;color:var(--mut);margin:0;line-height:1.45}
  .vc{margin:0;font-size:13px;display:flex;align-items:center;gap:6px}.vc i,.ws i{width:8px;height:8px;border-radius:50%;background:#fcee0a;display:inline-block;margin-right:4px}
  .vc i.ready,.ws i.ready{background:#39ff8a}.ws i.error{background:#ff2a55}
  .ws{margin:0;font-size:13px}
  .mem{display:flex;flex-wrap:wrap;gap:5px}.mem span{font-size:11px;padding:2px 7px;border:1px solid var(--line);color:#cfe}
  .live{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid rgba(255,42,85,.5);background:rgba(255,42,85,.08)}
  .live i{width:10px;height:10px;border-radius:50%;background:#ff2a55;animation:pl 1.2s infinite}.live b{color:#ff6b81;letter-spacing:.14em;font-size:12px}.live .t{margin-left:auto;font-size:18px;color:#fff}
  .proc{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border:1px solid rgba(0,240,255,.35)}.proc span{font-size:11px;color:var(--cy);letter-spacing:.14em}.proc small{color:var(--mut)}
  .bar{height:4px;background:rgba(255,255,255,.08)}.bar i{display:block;height:100%;background:var(--cy);box-shadow:0 0 8px var(--cy);transition:width .4s}
  .tr{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:12px;align-items:center;padding:7px 10px;border:1px solid var(--line);font-size:13px}
  .tr .mono{font-size:11px;color:var(--mut)}.ok{color:#39ff8a!important}.warn{color:#fcee0a!important}
  .msg{font-size:11.5px;color:var(--cy);margin:0}.msg.bad{color:#ff6b81}
  .rc :global(.btn.danger){background:rgba(255,42,85,.16);border:1px solid #ff2a55;color:#ffd0d8;box-shadow:0 0 14px rgba(255,42,85,.35)}.rc :global(.btn.danger:hover){background:#ff2a55;color:#fff}
</style>
