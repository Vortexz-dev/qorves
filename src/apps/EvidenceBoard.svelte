<script lang="ts">
  /*
   * RedThread — ortak kanıt panosu (Q-Mağaza, isteğe bağlı). Sonsuz ızgara, kartlar, raptiye-ip bağları,
   * canlı ortak düzenleme (Firestore evidenceBoards/*), çoklu dosya (vaka panoları), arama, geri al, PNG/JSON.
   */
  import { onMount, tick, untrack } from 'svelte';
  import type { Win } from '../desktop/wm.svelte';
  import { session } from '../lib/session.svelte';
  import { ask } from '../lib/confirm.svelte';
  import { openImage } from '../lib/lightbox.svelte';
  import { desk, placeItem } from '../lib/desk.svelte';
  import { notes, updateNote } from '../lib/notes.svelte';
  import { LIVE } from '../lib/live';
  import CardView from './evidence/Card.svelte';
  import Picker, { type Pick } from './evidence/Picker.svelte';
  import { type Card, type CardType, type Link, type LinkStyle, COLORS, TYPES, hexOf, STATUS, LIM } from './evidence/types';
  import { ev, busy, MAIN, nid, watchBoards, openBoard, ensureMain, createBoard, renameBoard, deleteBoard, importBoard, addCard, addLink, patchCards,
    patchLink, deleteCards, deleteLink, commit, undo, redo, pushHist, writeFields, snapCard, putBlob, blobAsync, presence, editing, PRES_MS, type Op } from './evidence/store.svelte';
  import { linkGeom, pinOf } from './evidence/geom';
  import { compress, fx, download, fmtAgo } from './evidence/util';
  import { exportPng } from './evidence/exportPng';
  import { IC } from './evidence/icons';
  const focusMe = (n: HTMLInputElement) => { setTimeout(() => n.focus(), 30); };

  let { win }: { arg?: string; win?: Win } = $props();
  const user = session.user!;
  const me = { uid: user.uid, name: user.character?.name || user.username, col: ['#ff2a55', '#00f0ff', '#ffb020', '#2bff9a', '#a974ff', '#ff3cf2', '#fcee0a'][[...user.uid].reduce((a, c) => a + c.charCodeAt(0), 0) % 7] };
  const isDM = user.role === 'dm';

  let root: HTMLDivElement | undefined = $state(), vp: HTMLDivElement | undefined = $state();
  let vw = $state(900), vh = $state(600);
  let cam = $state({ x: 0, y: 0, z: 1 });
  let bid = $state(localStorage.getItem('rt.bid') || MAIN);
  let sel = $state<string[]>([]);
  const selSet = $derived(new Set(sel));
  let editId = $state(''), selLink = $state('');
  let menu = $state<null | { x: number; y: number; kind: 'bg' | 'card' | 'tab'; wx: number; wy: number; id?: string; from?: string }>(null);
  let lmenu = $state<null | { id: string; x: number; y: number }>(null);
  let connectFrom = $state('');
  let tmp = $state<null | { ax: number; ay: number; bx: number; by: number }>(null);
  let marquee = $state<null | { x0: number; y0: number; x1: number; y1: number }>(null);
  let picker = $state<null | { at?: { x: number; y: number }; card?: string; docs: boolean }>(null);
  let search = $state(false), q = $state(''), fType = $state<CardType | ''>(''), fCol = $state('');
  let hl = $state(''), help = $state(false), xmenu = $state(false), working = $state(''), dropOver = $state(false);
  let newTab = $state<null | string>(null), renTab = $state('');
  let panning = $state(false), spaceDown = $state(false);
  let ptr = { x: 0, y: 0 };

  const cards = $derived(Object.values(ev.cards));
  const links = $derived(Object.values(ev.links));
  const zones = $derived(cards.filter((c) => c.t === 'zone'));
  const plain = $derived(cards.filter((c) => c.t !== 'zone'));
  const board = $derived(ev.boards.find((b) => b.id === bid));
  const online = $derived(ev.pres.filter((p) => Date.now() - p.last < PRES_MS || p.uid === me.uid));
  const whoEdits = $derived(Object.fromEntries(online.filter((p) => p.edit && p.uid !== me.uid).map((p) => [p.edit, p])));
  const maxZ = () => Math.max(0, ...cards.map((c) => c.z ?? 0));
  const norm = (s: string) => s.toLocaleLowerCase('tr');
  const filterOn = $derived(search && !!(q.trim() || fType || fCol));
  const matches = $derived(cards.filter((c) => (!fType || c.t === fType) && (!fCol || c.col === fCol) &&
    (!q.trim() || norm([c.title, c.body, c.role, c.ref, c.src, ...(c.tags ?? []), c.status ? STATUS[c.status].label : ''].join(' ')).includes(norm(q.trim())))));
  const matchSet = $derived(new Set(matches.map((c) => c.id)));
  $effect(() => { if (win) win.title = board?.name ?? ''; });

  // ---------- pano aboneliği ----------
  onMount(() => { void ensureMain(me.uid, me.name); return watchBoards(); });
  $effect(() => {
    const b = bid;
    return untrack(() => {
      localStorage.setItem('rt.bid', b);
      const u = openBoard(b), stop = presence({ uid: me.uid, name: me.name, col: me.col });
      sel = []; editId = ''; selLink = ''; menu = null; lmenu = null;
      const saved = localStorage.getItem('rt.cam.' + b); let fitted = !!saved;
      if (saved) cam = JSON.parse(saved);
      const w = $effect.root(() => { $effect(() => { if (ev.ready && !fitted) { fitted = true; void tick().then(() => untrack(() => fit(false))); } }); });
      return () => { u(); stop(); w(); };
    });
  });
  let camT: ReturnType<typeof setTimeout> | undefined;
  $effect(() => { const c = { ...cam }; clearTimeout(camT); camT = setTimeout(() => localStorage.setItem('rt.cam.' + bid, JSON.stringify(c)), 400); });
  // Silinen pano: ana panoya dön
  $effect(() => { if (ev.boards.length && !ev.boards.some((b) => b.id === bid)) bid = MAIN; });

  // ---------- koordinatlar ----------
  const rr = () => vp!.getBoundingClientRect();
  function toWorld(cx: number, cy: number) { const r = rr(); return { x: (cx - r.left - cam.x) / cam.z, y: (cy - r.top - cam.y) / cam.z }; }
  function local(cx: number, cy: number) { const r = root!.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; }
  function zoomAt(f: number, sx: number, sy: number) {
    const z = Math.min(3, Math.max(0.12, cam.z * f)); if (z === cam.z) return;
    cam = { z, x: sx - ((sx - cam.x) / cam.z) * z, y: sy - ((sy - cam.y) / cam.z) * z };
  }
  let fly = 0;
  function flyTo(t: { x: number; y: number; z: number }, anim = true) {
    cancelAnimationFrame(fly); if (!anim || document.documentElement.classList.contains('rm')) { cam = t; return; }
    const s = { ...cam }, t0 = performance.now();
    const step = (n: number) => { const k = Math.min(1, (n - t0) / 420), e = 1 - Math.pow(1 - k, 3);
      cam = { x: s.x + (t.x - s.x) * e, y: s.y + (t.y - s.y) * e, z: s.z + (t.z - s.z) * e }; if (k < 1) fly = requestAnimationFrame(step); };
    fly = requestAnimationFrame(step);
  }
  function bounds(list = cards) {
    if (!list.length) return null;
    return { x0: Math.min(...list.map((c) => c.x)), y0: Math.min(...list.map((c) => c.y)), x1: Math.max(...list.map((c) => c.x + c.w)), y1: Math.max(...list.map((c) => c.y + (c.fold ? 44 : c.h))) };
  }
  function fit(anim = true) {
    const b = bounds(); if (!b) { flyTo({ x: vw / 2, y: vh / 2, z: 1 }, anim); return; }
    const z = Math.min(1.2, Math.max(0.12, Math.min(vw / (b.x1 - b.x0 + 160), vh / (b.y1 - b.y0 + 160))));
    flyTo({ z, x: vw / 2 - ((b.x0 + b.x1) / 2) * z, y: vh / 2 - ((b.y0 + b.y1) / 2) * z }, anim);
  }
  const resetView = () => flyTo({ x: vw / 2, y: vh / 2, z: 1 });
  function jump(c: Card) {
    const z = Math.max(cam.z, 0.9); flyTo({ z, x: vw / 2 - (c.x + c.w / 2) * z, y: vh / 2 - (c.y + c.h / 2) * z });
    sel = [c.id]; hl = c.id; setTimeout(() => hl === c.id && (hl = ''), 2900); fx.tick();
  }
  const center = () => toWorld(rr().left + vw / 2, rr().top + vh / 2);

  // ---------- jest yardımcı ----------
  function gesture(mv: (e: PointerEvent) => void, up: (e: PointerEvent) => void) {
    const u = (e: PointerEvent) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); up(e); };
    addEventListener('pointermove', mv); addEventListener('pointerup', u); addEventListener('pointercancel', u);
  }
  function closeMenus() { menu = null; lmenu = null; xmenu = false; }
  function startPan(e: PointerEvent, clickClears: boolean) {
    const s = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; let moved = false; panning = true; cancelAnimationFrame(fly);
    gesture((m) => { if (!moved && Math.hypot(m.clientX - s.x, m.clientY - s.y) < 3) return; moved = true; cam = { ...cam, x: s.cx + m.clientX - s.x, y: s.cy + m.clientY - s.y }; },
      () => { panning = false; if (!moved && clickClears) { sel = []; selLink = ''; endEdit(); } });
  }
  function bgDown(e: PointerEvent) {
    root?.focus({ preventScroll: true }); closeMenus();
    if (connectFrom) { connectFrom = ''; return; }
    if (e.button === 2) return;
    if (e.button === 1 || spaceDown || (e.button === 0 && !e.shiftKey)) { e.preventDefault(); startPan(e, e.button === 0); return; }
    if (e.button === 0 && e.shiftKey) {
      const a = toWorld(e.clientX, e.clientY), base = [...sel]; marquee = { x0: a.x, y0: a.y, x1: a.x, y1: a.y };
      gesture((m) => { const b = toWorld(m.clientX, m.clientY); marquee = { ...marquee!, x1: b.x, y1: b.y }; }, () => {
        const m = marquee!, x0 = Math.min(m.x0, m.x1), x1 = Math.max(m.x0, m.x1), y0 = Math.min(m.y0, m.y1), y1 = Math.max(m.y0, m.y1);
        const hit = cards.filter((c) => c.x < x1 && c.x + c.w > x0 && c.y < y1 && c.y + c.h > y0 && !(c.t === 'zone' && !(c.x >= x0 && c.y >= y0 && c.x + c.w <= x1 && c.y + c.h <= y1))).map((c) => c.id);
        sel = [...new Set([...base, ...hit])]; marquee = null;
      });
    }
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault(); const r = rr();
    if (e.shiftKey && !e.ctrlKey) { cam = { ...cam, x: cam.x - (e.deltaY || e.deltaX), y: cam.y }; return; }
    const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; zoomAt(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
  }

  // ---------- kart etkileşimi ----------
  function inside(z: Card, c: Card) { const cx = c.x + c.w / 2, cy = c.y + c.h / 2; return c.id !== z.id && cx > z.x && cx < z.x + z.w && cy > z.y && cy < z.y + z.h; }
  function cardDown(e: PointerEvent, c: Card, mode: 'move' | 'resize' | 'port') {
    e.stopPropagation(); root?.focus({ preventScroll: true }); closeMenus(); selLink = '';
    if (e.button === 1) { e.preventDefault(); startPan(e, false); return; }
    if (e.button !== 0) return;
    if (spaceDown) { startPan(e, false); return; }
    if (connectFrom) { if (connectFrom !== c.id) link(connectFrom, c.id); connectFrom = ''; return; }
    if (editId === c.id) return;
    if (editId) endEdit();
    if (mode === 'port') return startString(e, c);
    if (mode === 'resize') {
      const before = snapCard(c.id)!, s = toWorld(e.clientX, e.clientY); busy.add(c.id); sel = [c.id];
      const minW = c.t === 'sticky' ? 120 : 160, minH = c.t === 'zone' ? 120 : 90;
      gesture((m) => { const p = toWorld(m.clientX, m.clientY); const k = ev.cards[c.id]; if (!k) return; k.w = Math.round(Math.max(minW, before.w + p.x - s.x)); k.h = Math.round(Math.max(minH, before.h + p.y - s.y)); },
        () => { busy.delete(c.id); const k = ev.cards[c.id]; if (k && (k.w !== before.w || k.h !== before.h)) { patchCards([{ id: c.id, p: { w: k.w, h: k.h }, before }]); fx.paper(); } });
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) { sel = selSet.has(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id]; fx.tick(); return; }
    if (!selSet.has(c.id)) sel = [c.id];
    // sürüklenecek grup: seçili + seçili bölgelerin içindekiler (sabitler hariç)
    const ids = new Set(sel.filter((id) => ev.cards[id] && !ev.cards[id].lock));
    for (const id of [...ids]) { const z = ev.cards[id]; if (z?.t === 'zone') for (const k of cards) if (!k.lock && inside(z, k)) ids.add(k.id); }
    if (!ids.size) { if (c.lock) fx.tick(); return; }
    const before = new Map([...ids].map((id) => [id, snapCard(id)!])), s = { x: e.clientX, y: e.clientY }; let moved = false;
    gesture((m) => {
      const dx = (m.clientX - s.x) / cam.z, dy = (m.clientY - s.y) / cam.z;
      if (!moved) { if (Math.hypot(m.clientX - s.x, m.clientY - s.y) < 4) return; moved = true; ids.forEach((id) => busy.add(id)); fx.unpin(); }
      for (const [id, b] of before) { const k = ev.cards[id]; if (k) { k.x = Math.round(b.x + dx); k.y = Math.round(b.y + dy); } }
    }, () => {
      ids.forEach((id) => busy.delete(id)); if (!moved) return;
      const top = maxZ() + 1;
      patchCards([...before].filter(([id]) => ev.cards[id]).map(([id, b]) => ({ id, before: b, p: { x: ev.cards[id].x, y: ev.cards[id].y, ...(id === c.id && c.t !== 'zone' ? { z: top } : {}) } })));
      fx.pin();
    });
  }
  function startString(e: PointerEvent, c: Card) {
    const a = pinOf(c), p = toWorld(e.clientX, e.clientY); tmp = { ax: a.x, ay: a.y, bx: p.x, by: p.y }; fx.unpin();
    gesture((m) => { const q2 = toWorld(m.clientX, m.clientY); tmp = { ...tmp!, bx: q2.x, by: q2.y }; }, (u) => {
      tmp = null;
      const el = document.elementsFromPoint(u.clientX, u.clientY).map((x) => (x as HTMLElement).closest?.('[data-card]') as HTMLElement | null).find((x) => x && x.dataset.card !== c.id);
      if (el) { link(c.id, el.dataset.card!); return; }
      const w = toWorld(u.clientX, u.clientY), l = local(u.clientX, u.clientY);
      if (Math.hypot(w.x - a.x, w.y - a.y) > 30) menu = { kind: 'bg', x: l.x, y: l.y, wx: w.x, wy: w.y, from: c.id };
    });
  }
  function link(a: string, b: string) {
    const ex = links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    if (ex) { selLink = ex.id; fx.tick(); return; }
    const l: Link = { id: nid(), a, b, col: 'red', style: 'solid', curve: true, label: '', arrow: false, by: me.uid, at: Date.now(), upd: Date.now() };
    addLink(l); selLink = l.id; fx.string();
  }

  // ---------- kart oluştur / düzenle ----------
  function newCard(t: CardType, wx: number, wy: number, extra: Partial<Card> = {}, edit = true, from = '') {
    const T = TYPES[t], now = Date.now();
    const zMin = Math.min(0, ...zones.map((z) => z.z ?? 0));
    const c: Card = { id: nid(), t, x: Math.round(wx - (t === 'zone' ? 20 : T.w / 2)), y: Math.round(wy - 20), w: T.w, h: T.h, z: t === 'zone' ? zMin - 1 : maxZ() + 1, col: T.col,
      title: t === 'zone' ? 'Yeni bölge' : t === 'note' ? 'Yeni not' : '', body: '', ...(t === 'person' ? { status: 'unknown' as const } : {}), ...(t === 'evidence' ? { ver: false, ref: '#' + now.toString(36).slice(-4).toUpperCase() } : {}),
      by: me.uid, byName: me.name, at: now, upd: now, ...extra };
    const ops: Op[] = [{ k: 'c', id: c.id, b: null, a: c }];
    if (from && ev.cards[from]) { const l: Link = { id: nid(), a: from, b: c.id, col: 'red', style: 'solid', curve: true, label: '', arrow: false, by: me.uid, at: now, upd: now }; ops.push({ k: 'l', id: l.id, b: null, a: l }); }
    commit(ops); fx.paper(); if (from) fx.string();
    sel = [c.id];
    if (t === 'image' && !extra.img) picker = { card: c.id, docs: false };
    else if (edit && t !== 'image') startEdit(c.id);
    return c.id;
  }
  let editBefore: Card | null = null, pend: Partial<Card> = {}, pendT: ReturnType<typeof setTimeout> | undefined;
  function startEdit(id: string) {
    const c = ev.cards[id]; if (!c) return; if (c.lock) { fx.tick(); return; }
    if (editId && editId !== id) endEdit();
    editBefore = snapCard(id); editId = id; busy.add(id); editing(id);
  }
  function field(p: Partial<Card>) {
    const c = ev.cards[editId]; if (!c) return; Object.assign(c, p); pend = { ...pend, ...p };
    if ('ver' in p) fx.stamp();
    clearTimeout(pendT); const id = editId; pendT = setTimeout(() => flush(id), 800);
  }
  function flush(id: string) { clearTimeout(pendT); if (Object.keys(pend).length && ev.cards[id]) void writeFields(id, pend); pend = {}; }
  function endEdit() {
    if (!editId) return; const id = editId; flush(id); busy.delete(id); editId = ''; editing('');
    const a = snapCard(id); if (a && editBefore && JSON.stringify({ ...a, upd: 0 }) !== JSON.stringify({ ...editBefore, upd: 0 })) pushHist([{ k: 'c', id, b: editBefore, a }]);
    editBefore = null;
  }
  function dup(ids = sel) {
    const map: Record<string, string> = {}, ops: Op[] = [], now = Date.now(); let z = maxZ();
    for (const id of ids) { const c = ev.cards[id]; if (!c) continue; const n = { ...snapCard(id)!, id: nid(), x: c.x + 36, y: c.y + 36, z: c.t === 'zone' ? c.z : ++z, lock: false, by: me.uid, byName: me.name, at: now, upd: now }; map[id] = n.id; ops.push({ k: 'c', id: n.id, b: null, a: n }); }
    for (const l of links) if (map[l.a] && map[l.b]) { const n = { ...l, id: nid(), a: map[l.a], b: map[l.b], at: now, upd: now }; ops.push({ k: 'l', id: n.id, b: null, a: n }); }
    commit(ops); sel = Object.values(map); fx.paper();
  }
  async function del(ids = sel) {
    const list = ids.filter((id) => ev.cards[id]); if (!list.length) return;
    const locked = list.filter((id) => ev.cards[id].lock);
    if (list.length > 3 || locked.length) { if (!(await ask(list.length + ' kart silinsin mi?', (locked.length ? locked.length + ' tanesi sabitlenmiş. ' : '') + 'Bağlı ipler de kalkar. Ctrl+Z ile geri alabilirsin.', 'Sil'))) return; }
    if (list.includes(editId)) { editId = ''; editing(''); }
    deleteCards(list); sel = []; fx.crumple();
  }
  const setCol = (ids: string[], col: string) => { patchCards(ids.filter((id) => ev.cards[id]).map((id) => ({ id, p: { col } }))); fx.tick(); };
  const toggle = (ids: string[], k: 'lock' | 'fold') => { const v = !ev.cards[ids[0]]?.[k]; patchCards(ids.filter((id) => ev.cards[id]).map((id) => ({ id, p: { [k]: v } }))); k === 'lock' ? (v ? fx.pin() : fx.unpin()) : fx.paper(); };
  function order(ids: string[], front: boolean) {
    const list = ids.map((id) => ev.cards[id]).filter(Boolean); let z = front ? maxZ() : Math.min(...cards.filter((c) => c.t !== 'zone').map((c) => c.z));
    patchCards(list.map((c) => ({ id: c.id, p: { z: front ? ++z : --z } })));
  }
  function wrapZone(ids = sel) {
    const b = bounds(ids.map((id) => ev.cards[id]).filter(Boolean)); if (!b) return;
    const id = newCard('zone', 0, 0, { x: b.x0 - 40, y: b.y0 - 70, w: b.x1 - b.x0 + 80, h: b.y1 - b.y0 + 110 }, true);
    void id;
  }

  // ---------- görseller ----------
  async function placeImage(data: string, name: string, at?: { x: number; y: number }, card?: string) {
    working = 'Görsel sıkıştırılıyor…';
    try {
      let ref = data;
      if (!/^https?:/.test(data)) { const d = await compress(data); ref = await putBlob(d, me.uid); }
      if (card && ev.cards[card]) { patchCards([{ id: card, p: { img: ref, ...(ev.cards[card].t === 'image' && !ev.cards[card].title ? { title: name.slice(0, LIM.title) } : {}) } }]); }
      else { const p = at ?? center(); newCard('image', p.x, p.y, { img: ref, title: name.slice(0, LIM.title) }, false); }
      fx.pin();
    } catch (e) { ev.err = (e as Error).message || 'Görsel eklenemedi'; fx.tick(); setTimeout(() => (ev.err = ''), 3500); }
    working = '';
  }
  function picked(p: Pick) {
    const pk = picker!; picker = null;
    if (p.kind === 'doc') { const at = pk.at ?? center(); newCard('evidence', at.x, at.y, { title: p.name.slice(0, LIM.title), body: p.body.slice(0, LIM.body), src: 'Saha' }, false); return; }
    void placeImage(p.data, p.name, pk.at, pk.card);
  }
  function osDrop(e: DragEvent) {
    e.preventDefault(); dropOver = false; const at = toWorld(e.clientX, e.clientY);
    const f = [...(e.dataTransfer?.files ?? [])].filter((x) => x.type.startsWith('image/'));
    f.forEach((file, i) => { const r = new FileReader(); r.onload = () => void placeImage(r.result as string, file.name.replace(/\.[^.]+$/, ''), { x: at.x + i * 40, y: at.y + i * 40 }); r.readAsDataURL(file); });
    if (!f.length) { const u = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain'); if (u && /^https?:\/\/\S+\.(png|jpe?g|webp|gif)(\?\S*)?$/i.test(u.trim())) void placeImage(u.trim(), 'Görsel', at); }
  }
  function onPaste(e: ClipboardEvent) {
    if (editId || (e.target as HTMLElement)?.closest?.('input,textarea')) return;
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); const r = new FileReader(); r.onload = () => void placeImage(r.result as string, 'Yapıştırılan görsel', ptr); r.readAsDataURL(f); return; }
    const t = e.clipboardData?.getData('text/plain')?.trim(); if (t) { e.preventDefault(); newCard('sticky', ptr.x, ptr.y, { body: t.slice(0, LIM.body) }, false); }
  }
  // Sanal masaüstü / Klasör penceresinden simge sürükleyip panoya bırakma
  let deskDrag: null | { src: string; name: string; kind: string; ox: string; oy: string; el: HTMLElement } = null;
  function deskDown(e: PointerEvent) {
    deskDrag = null; const t = e.target as HTMLElement; if (e.button !== 0 || !t.closest?.('[data-desk],[data-explorer]')) return;
    const el = t.closest('button.icon, button.it') as HTMLElement | null; if (!el) return;
    const img = el.querySelector('img') as HTMLImageElement | null, name = el.querySelector('.lb')?.textContent?.trim() ?? '';
    const kind = img ? 'image' : el.classList.contains('doc') ? 'doc' : el.classList.contains('note') ? 'note' : '';
    if (kind) deskDrag = { src: img?.src ?? '', name, kind, ox: el.style.left, oy: el.style.top, el };
  }
  function deskUp(e: PointerEvent) {
    const d = deskDrag; deskDrag = null; if (!d || !vp || !root) return;
    const top = document.elementFromPoint(e.clientX, e.clientY);
    // simge, pencerenin altında kalsa da imleç panonun üstündeyse
    const hits = document.elementsFromPoint(e.clientX, e.clientY);
    if (!hits.includes(vp) || (top && !root.contains(top) && !d.el.contains(top))) return;
    const at = toWorld(e.clientX, e.clientY);
    if (d.kind === 'image' && d.src && !d.src.startsWith('data:image/gif;base64,R0lGOD')) void placeImage(d.src, d.name || 'Görsel', at);
    else if (d.kind === 'doc') { const it = desk.items.find((i) => i.kind === 'doc' && i.name === d.name); newCard('evidence', at.x, at.y, { title: d.name.slice(0, LIM.title), body: (it?.body ?? '').slice(0, LIM.body), src: 'Saha' }, false); }
    else if (d.kind === 'note') { const n = notes.list.find((x) => (x.title || 'Adsız not') === d.name); newCard('note', at.x, at.y, { title: d.name.slice(0, LIM.title), body: (n?.body ?? '').slice(0, LIM.body) }, false); }
    else return;
    // masaüstü simgesini eski yerine geri koy (kopya bırakılır, simge yerinde kalır)
    const ox = parseFloat(d.ox), oy = parseFloat(d.oy);
    if (d.el.matches('[data-desk] button.icon') && Number.isFinite(ox) && Number.isFinite(oy)) setTimeout(() => {
      const it = desk.items.find((i) => i.name === d.name && (i.kind === d.kind)); if (it) placeItem(it.id, ox, oy);
      else if (d.kind === 'note') { const n = notes.list.find((x) => (x.title || 'Adsız not') === d.name); if (n) updateNote(n.id, { x: ox, y: oy }, true); }
    }, 60);
  }
  onMount(() => {
    addEventListener('pointerdown', deskDown, true); addEventListener('pointerup', deskUp, true);
    return () => { removeEventListener('pointerdown', deskDown, true); removeEventListener('pointerup', deskUp, true); endEdit(); };
  });

  // ---------- klavye ----------
  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest?.('input,textarea,select')) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (e.key === ' ') { e.preventDefault(); spaceDown = true; return; }
    if (mod && k === 'z') { e.preventDefault(); endEdit(); if (e.shiftKey ? redo() : undo()) fx.tick(); return; }
    if (mod && k === 'y') { e.preventDefault(); endEdit(); if (redo()) fx.tick(); return; }
    if (mod && k === 'f') { e.preventDefault(); search = true; return; }
    if (mod && k === 'd') { e.preventDefault(); dup(); return; }
    if (mod && k === 'a') { e.preventDefault(); sel = cards.map((c) => c.id); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (selLink) { deleteLink(selLink); selLink = ''; fx.snap(); } else void del(); return; }
    if (e.key === 'Escape') { if (connectFrom) connectFrom = ''; else if (menu || lmenu) closeMenus(); else { sel = []; selLink = ''; } return; }
    if (e.key === 'Enter' && sel.length === 1) { e.preventDefault(); startEdit(sel[0]); return; }
    if (k === 'f' && !mod) { fit(); return; }
    if (k === '0' && !mod) { resetView(); return; }
    if ((k === '+' || k === '=') && !mod) { zoomAt(1.2, vw / 2, vh / 2); return; }
    if (k === '-' && !mod) { zoomAt(1 / 1.2, vw / 2, vh / 2); return; }
    if (e.key.startsWith('Arrow') && sel.length) {
      e.preventDefault(); const s = e.shiftKey ? 40 : 8, dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
      patchCards(sel.filter((id) => ev.cards[id] && !ev.cards[id].lock).map((id) => ({ id, p: { x: ev.cards[id].x + dx, y: ev.cards[id].y + dy } })));
    }
  }

  // ---------- menüler ----------
  function ctxBg(e: MouseEvent) { e.preventDefault(); const w = toWorld(e.clientX, e.clientY), l = local(e.clientX, e.clientY); lmenu = null; menu = { kind: 'bg', x: l.x, y: l.y, wx: w.x, wy: w.y }; }
  function ctxCard(e: MouseEvent, c: Card) { if (!selSet.has(c.id)) sel = [c.id]; const w = toWorld(e.clientX, e.clientY), l = local(e.clientX, e.clientY); lmenu = null; menu = { kind: 'card', x: l.x, y: l.y, wx: w.x, wy: w.y, id: c.id }; }
  function linkDown(e: PointerEvent, l: Link) {
    e.stopPropagation(); if (e.button === 1) { startPan(e, false); return; }
    selLink = l.id; sel = []; const p = local(e.clientX, e.clientY); menu = null; lmenu = { id: l.id, x: p.x, y: p.y }; fx.tick();
  }
  const mpos = (m: { x: number; y: number }, w = 250, h = 420) => `left:${Math.max(6, Math.min(m.x, (root?.clientWidth ?? 900) - w - 6))}px;top:${Math.max(46, Math.min(m.y, (root?.clientHeight ?? 600) - h))}px`;
  const lm = $derived(lmenu ? ev.links[lmenu.id] : null);

  // ---------- panolar ----------
  async function addBoard() { const n = (newTab ?? '').trim(); newTab = null; if (!n) return; const id = await createBoard(n, me.uid, me.name); bid = id; fx.paper(); }
  async function dropBoard(id: string) {
    const b = ev.boards.find((x) => x.id === id); if (!b || id === MAIN) return;
    if (!isDM && b.by !== me.uid) { ev.err = 'Bu dosyayı yalnız açan kişi ya da DM silebilir.'; setTimeout(() => (ev.err = ''), 3000); return; }
    if (!(await ask(`"${b.name}" silinsin mi?`, 'Panodaki bütün kartlar, ipler ve görseller herkes için kalıcı olarak silinir. Bu geri alınamaz.', 'Kalıcı sil'))) return;
    working = 'Dosya siliniyor…'; if (bid === id) bid = MAIN; await deleteBoard(id).catch(() => {}); working = ''; fx.crumple();
  }

  // ---------- dışa aktar ----------
  async function png() {
    xmenu = false; working = 'PNG hazırlanıyor…';
    try { const b = await exportPng(board?.name ?? 'Pano', cards, links, (id) => blobAsync(id ?? '')); download(`RedThread_${(board?.name ?? 'pano').replace(/[^\wğüşöçıİĞÜŞÖÇ-]+/g, '_')}.png`, b); }
    catch (e) { ev.err = (e as Error).message; setTimeout(() => (ev.err = ''), 3000); }
    working = '';
  }
  async function json() {
    xmenu = false; working = 'JSON hazırlanıyor…'; const bl: Record<string, string> = {};
    for (const c of cards) if (c.img && !/^https?:/.test(c.img)) bl[c.img] = await blobAsync(c.img);
    download(`RedThread_${(board?.name ?? 'pano').replace(/[^\wğüşöçıİĞÜŞÖÇ-]+/g, '_')}.json`, new Blob([JSON.stringify({ app: 'RedThread', v: 1, name: board?.name, at: Date.now(), cards, links, blobs: bl })], { type: 'application/json' }));
    working = '';
  }
  async function importJson(f?: File) {
    xmenu = false; if (!f) return; working = 'İçe aktarılıyor…';
    try { const d = JSON.parse(await f.text()); if (d.app !== 'RedThread' || !Array.isArray(d.cards)) throw new Error('Geçersiz RedThread dosyası'); bid = await importBoard(d, me.uid, me.name); fx.paper(); }
    catch (e) { ev.err = (e as Error).message; setTimeout(() => (ev.err = ''), 3500); }
    working = '';
  }

  // ---------- mini harita ----------
  const MW = 190, MH = 124;
  const mm = $derived.by(() => {
    const v = { x0: -cam.x / cam.z, y0: -cam.y / cam.z, x1: (vw - cam.x) / cam.z, y1: (vh - cam.y) / cam.z };
    const b = bounds() ?? v; const x0 = Math.min(b.x0, v.x0) - 80, y0 = Math.min(b.y0, v.y0) - 80, x1 = Math.max(b.x1, v.x1) + 80, y1 = Math.max(b.y1, v.y1) + 80;
    const s = Math.min(MW / (x1 - x0), MH / (y1 - y0)); return { x0, y0, s, v, ox: (MW - (x1 - x0) * s) / 2, oy: (MH - (y1 - y0) * s) / 2 };
  });
  function mmDown(e: PointerEvent) {
    e.stopPropagation(); const el = e.currentTarget as SVGElement;
    const go = (m: PointerEvent) => { const r = el.getBoundingClientRect(); const wx = (m.clientX - r.left - mm.ox) / mm.s + mm.x0, wy = (m.clientY - r.top - mm.oy) / mm.s + mm.y0; cam = { ...cam, x: vw / 2 - wx * cam.z, y: vh / 2 - wy * cam.z }; };
    go(e); gesture(go, () => {});
  }
  const grid = $derived(40 * cam.z);
  const TYPE_ORDER: CardType[] = ['note', 'person', 'evidence', 'image', 'sticky', 'zone'];
  
</script>

<svelte:window onkeyup={(e) => { if (e.key === ' ') spaceDown = false; }} />
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="rt" bind:this={root} tabindex="0" role="application" aria-label="RedThread kanıt panosu" onkeydown={onKey} onpaste={onPaste}
  onpointermove={(e) => { if (vp) ptr = toWorld(e.clientX, e.clientY); }}>
  <!-- üst çubuk -->
  <div class="top">
    <div class="brand"><span class="logo" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="5" cy="6" r="2.4"/><circle cx="19" cy="7" r="2.4"/><circle cx="12" cy="18" r="2.4"/><path d="M5 6 Q12 12 19 7 M19 7 Q16 14 12 18 M5 6 Q7 14 12 18"/></svg></span><b>RED<em>THREAD</em></b></div>
    <div class="tabs">
      {#each ev.boards.filter((b) => !b.arch) as b (b.id)}
        {#if renTab === b.id}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="tabin" value={b.name} autofocus maxlength="60" onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { void renameBoard(b.id, (e.target as HTMLInputElement).value.trim() || b.name); renTab = ''; } if (e.key === 'Escape') renTab = ''; }} onblur={(e) => { void renameBoard(b.id, (e.target as HTMLInputElement).value.trim() || b.name); renTab = ''; }} />
        {:else}
          <button class="tab" class:on={b.id === bid} title={'Açan: ' + b.byName} onclick={() => { if (bid !== b.id) { endEdit(); bid = b.id; fx.paper(); } }} ondblclick={() => (renTab = b.id)}
            oncontextmenu={(e) => { e.preventDefault(); const l = local(e.clientX, e.clientY); menu = { kind: 'tab', x: l.x, y: l.y + 10, wx: 0, wy: 0, id: b.id }; }}>{b.name}</button>
        {/if}
      {/each}
      {#if newTab !== null}
        <!-- svelte-ignore a11y_autofocus -->
        <input class="tabin" placeholder="Dosya adı…" autofocus maxlength="60" bind:value={newTab} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') void addBoard(); if (e.key === 'Escape') newTab = null; }} onblur={() => void addBoard()} />
      {:else}<button class="tab add" title="Yeni vaka dosyası" onclick={() => (newTab = '')}>+</button>{/if}
    </div>
    <div class="pres">
      {#each online as p (p.uid)}<span class="av" style:--p={p.col} title={p.name + (p.uid === me.uid ? ' (sen)' : '') + (p.edit ? ' · düzenliyor' : '')}>{p.name.slice(0, 1).toUpperCase()}</span>{/each}
      <small class="mono">{online.length} ÇEVRİMİÇİ</small>
    </div>
    <div class="tools">
      <button class="ib" title="Geri al (Ctrl+Z)" disabled={!ev.undo.length} onclick={() => { endEdit(); undo(); fx.tick(); }}>{@html IC.undo}</button>
      <button class="ib" title="Yinele (Ctrl+Y)" disabled={!ev.redo.length} onclick={() => { redo(); fx.tick(); }}>{@html IC.redo}</button>
      <button class="ib" class:on={search} title="Ara ve süz (Ctrl+F)" onclick={() => (search = !search)}>{@html IC.search}</button>
      <div class="xw"><button class="ib" class:on={xmenu} title="Dışa / içe aktar" onclick={() => (xmenu = !xmenu)}>{@html IC.export}</button>
        {#if xmenu}<div class="xm"><button onclick={png}>PNG olarak indir</button><button onclick={json}>JSON yedeği indir</button>
          <label>JSON içe aktar (yeni dosya)<input type="file" accept="application/json,.json" onchange={(e) => importJson((e.target as HTMLInputElement).files?.[0])} /></label></div>{/if}</div>
      <button class="ib" class:on={help} title="Kısayollar" onclick={() => (help = !help)}>{@html IC.help}</button>
    </div>
  </div>

  <!-- tuval -->
  <div class="vp" class:pan={panning || spaceDown} class:conn={!!connectFrom} class:over={dropOver} bind:this={vp} bind:clientWidth={vw} bind:clientHeight={vh}
    style:--g="{grid}px" style:--G="{grid * 5}px" style:--gx="{cam.x}px" style:--gy="{cam.y}px" style:--ga={grid < 12 ? 0 : 1}
    role="presentation" onpointerdown={bgDown} oncontextmenu={ctxBg} onwheel={onWheel}
    ondblclick={(e) => { if (e.target === vp) { const w = toWorld(e.clientX, e.clientY); newCard('note', w.x, w.y + 20); } }}
    ondragover={(e) => { e.preventDefault(); dropOver = true; }} ondragleave={() => (dropOver = false)} ondrop={osDrop}>
    <div class="world" style:transform="translate({cam.x}px,{cam.y}px) scale({cam.z})">
      {#each zones as c (c.id)}
        <CardView {c} sel={selSet.has(c.id)} edit={editId === c.id} dim={filterOn && !matchSet.has(c.id)} hl={hl === c.id} who={whoEdits[c.id]} target={!!connectFrom}
          down={(e, m) => cardDown(e, c, m)} dbl={() => startEdit(c.id)} ctx={(e) => ctxCard(e, c)} {field} pickImg={() => (picker = { card: c.id, docs: false })} done={endEdit} viewImg={(s) => openImage(s, c.title)} />
      {/each}
      {#each plain as c (c.id)}
        <CardView {c} sel={selSet.has(c.id)} edit={editId === c.id} dim={filterOn && !matchSet.has(c.id)} hl={hl === c.id} who={whoEdits[c.id]} target={!!connectFrom}
          down={(e, m) => cardDown(e, c, m)} dbl={() => startEdit(c.id)} ctx={(e) => ctxCard(e, c)} {field} pickImg={() => (picker = { card: c.id, docs: false })} done={endEdit} viewImg={(s) => openImage(s, c.title)} />
      {/each}
      <svg class="strings" width="1" height="1" aria-hidden="true">
        {#each links as l (l.id)}
          {@const A = ev.cards[l.a]}{@const B = ev.cards[l.b]}
          {#if A && B}
            {@const G = linkGeom(A, B, l.curve)}
            {@const dim = filterOn && !(matchSet.has(l.a) || matchSet.has(l.b))}
            <g class="ln" class:sl={selLink === l.id} class:dim style:--l={hexOf(l.col)}>
              <path class="sh" d={G.d} />
              <path class="st {l.style}" d={G.d} />
              {#if l.arrow}<polygon points="9,0 -6,-6 -6,6" transform="translate({G.arrow.x},{G.arrow.y}) rotate({(G.arrow.ang * 180) / Math.PI})" />{/if}
              <path class="hit" d={G.d} role="presentation" onpointerdown={(e) => linkDown(e, l)} oncontextmenu={(e) => { e.preventDefault(); e.stopPropagation(); }} />
            </g>
          {/if}
        {/each}
        {#if tmp}<path class="tmp" d="M{tmp.ax},{tmp.ay} Q{(tmp.ax + tmp.bx) / 2},{(tmp.ay + tmp.by) / 2 + Math.min(140, 20 + Math.hypot(tmp.bx - tmp.ax, tmp.by - tmp.ay) * 0.16)} {tmp.bx},{tmp.by}" /><circle class="tmpd" cx={tmp.bx} cy={tmp.by} r="6" />{/if}
        {#if marquee}<rect class="mq" x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} />{/if}
      </svg>
      {#each links as l (l.id)}
        {@const A = ev.cards[l.a]}{@const B = ev.cards[l.b]}
        {#if A && B && l.label}{@const G = linkGeom(A, B, l.curve)}
          <button class="lbl mono" class:sl={selLink === l.id} class:dim={filterOn && !(matchSet.has(l.a) || matchSet.has(l.b))} style:left="{G.mx}px" style:top="{G.my}px" style:--l={hexOf(l.col)}
            onpointerdown={(e) => linkDown(e, l)}>{l.label}</button>
        {/if}
      {/each}
    </div>
    {#if ev.ready && !cards.length}
      <div class="empty"><b>BOŞ DOSYA</b><span>Sağ tıkla ve kart oluştur · çift tıkla hızlı not · masaüstünden görsel sürükle · Ctrl+V ile görsel yapıştır</span></div>
    {/if}
    {#if !ev.ready}<div class="empty"><span class="mono">BAĞLANIYOR…</span></div>{/if}
  </div>

  <!-- hızlı ekle -->
  <div class="dock">
    {#each TYPE_ORDER as t (t)}<button title={TYPES[t].label} style:--c={hexOf(TYPES[t].col)} onclick={() => { const c0 = center(); newCard(t, c0.x + (Math.random() - 0.5) * 60, c0.y + (Math.random() - 0.5) * 60); }}><i>{@html IC[t]}</i><span>{TYPES[t].short}</span></button>{/each}
  </div>

  <!-- yakınlaştırma -->
  <div class="zoom mono">
    <button title="Uzaklaş (−)" onclick={() => zoomAt(1 / 1.2, vw / 2, vh / 2)}>−</button>
    <button class="pc" title="%100 (0)" onclick={resetView}>{Math.round(cam.z * 100)}%</button>
    <button title="Yakınlaş (+)" onclick={() => zoomAt(1.2, vw / 2, vh / 2)}>+</button>
    <button title="Hepsini sığdır (F)" onclick={() => fit()}>{@html IC.fit}</button>
  </div>

  <!-- mini harita -->
  <svg class="mini" width={MW} height={MH} role="presentation" onpointerdown={mmDown}>
    <g transform="translate({mm.ox},{mm.oy})">
      {#each cards as c (c.id)}<rect x={(c.x - mm.x0) * mm.s} y={(c.y - mm.y0) * mm.s} width={Math.max(2, c.w * mm.s)} height={Math.max(2, (c.fold ? 44 : c.h) * mm.s)}
        fill={c.t === 'zone' ? 'none' : hexOf(c.col)} stroke={c.t === 'zone' ? hexOf(c.col) : 'none'} opacity={c.t === 'zone' ? 0.6 : filterOn && !matchSet.has(c.id) ? 0.2 : 0.8} />{/each}
      <rect class="mv" x={(mm.v.x0 - mm.x0) * mm.s} y={(mm.v.y0 - mm.y0) * mm.s} width={(mm.v.x1 - mm.v.x0) * mm.s} height={(mm.v.y1 - mm.v.y0) * mm.s} />
    </g>
  </svg>

  <!-- durum -->
  <div class="stat mono">
    <span class="live" class:off={!LIVE}>{LIVE ? '● CANLI' : '○ YEREL'}</span>
    <span>{cards.length} KART · {links.length} İP</span>
    {#if sel.length > 1}<span class="cy">{sel.length} SEÇİLİ</span>{/if}
    {#if connectFrom}<span class="rd">İP ÇEKİLİYOR · HEDEF KARTA TIKLA · ESC İPTAL</span>{/if}
    {#if working}<span class="ye">{working}</span>{/if}
    {#if ev.err}<span class="rd">{ev.err}</span>{/if}
    {#if board && !working && !ev.err && !connectFrom}<span class="mt">DOSYA: {board.byName} · {fmtAgo(board.at)}</span>{/if}
  </div>

  <!-- arama -->
  {#if search}
    <aside class="srch">
      <header><b>ARA / SÜZ</b><button class="x" aria-label="Kapat" onclick={() => { search = false; q = ''; fType = ''; fCol = ''; }}>✕</button></header>
      <input use:focusMe placeholder="İsim, not, etiket, ref…" bind:value={q} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && matches[0]) jump(matches[0]); if (e.key === 'Escape') search = false; }} />
      <div class="fl">{#each TYPE_ORDER as t (t)}<button class:on={fType === t} onclick={() => (fType = fType === t ? '' : t)}>{TYPES[t].short}</button>{/each}</div>
      <div class="fl">{#each COLORS as c (c.id)}<button class="sw" class:on={fCol === c.id} style:--c={c.hex} title={c.name} aria-label={c.name} onclick={() => (fCol = fCol === c.id ? '' : c.id)}></button>{/each}</div>
      <div class="res">
        {#each (filterOn ? matches : cards).slice(0, 80) as c (c.id)}
          <button onclick={() => jump(c)} style:--c={hexOf(c.col)}><small class="mono">{TYPES[c.t].short}{c.ref ? ' · ' + c.ref : ''}</small><b>{c.title || 'Adsız'}</b>{#if c.body}<span>{c.body.slice(0, 70)}</span>{/if}</button>
        {:else}<div class="none mono">SONUÇ YOK</div>{/each}
      </div>
    </aside>
  {/if}

  <!-- sağ tık menüleri -->
  {#if menu}
    <div class="menu" style={mpos(menu)} role="menu" tabindex="-1" onpointerdown={(e) => e.stopPropagation()}>
      {#if menu.kind === 'bg'}
        <div class="mh mono">{menu.from ? 'YENİ KART + İP' : 'KART OLUŞTUR'}</div>
        {#each TYPE_ORDER as t (t)}<button onclick={() => { const m = menu!; menu = null; newCard(t, m.wx, m.wy, {}, true, m.from ?? ''); }}><i style:color={hexOf(TYPES[t].col)}>{@html IC[t]}</i>{TYPES[t].label}</button>{/each}
        {#if !menu.from}
          <hr />
          <button onclick={() => { const m = menu!; menu = null; picker = { at: { x: m.wx, y: m.wy }, docs: true }; }}><i>{@html IC.upload}</i>Masaüstünden / dosyadan ekle…</button>
          <hr />
          <button onclick={() => { menu = null; fit(); }}><i>{@html IC.fit}</i>Hepsini sığdır<small>F</small></button>
          <button disabled={!ev.undo.length} onclick={() => { menu = null; undo(); }}><i>{@html IC.undo}</i>Geri al<small>Ctrl+Z</small></button>
        {/if}
      {:else if menu.kind === 'card' && menu.id && ev.cards[menu.id]}
        {@const c = ev.cards[menu.id]}{@const ids = selSet.has(c.id) && sel.length > 1 ? sel : [c.id]}
        {#if ids.length > 1}<div class="mh mono">{ids.length} KART SEÇİLİ</div>{/if}
        <div class="sws">{#each COLORS as k (k.id)}<button class="sw" class:on={c.col === k.id} style:--c={k.hex} title={k.name} aria-label={k.name} onclick={() => { menu = null; setCol(ids, k.id); }}></button>{/each}</div>
        {#if ids.length === 1}
          <button disabled={c.lock} onclick={() => { menu = null; startEdit(c.id); }}><i>{@html IC.edit}</i>Düzenle<small>Enter</small></button>
          <button onclick={() => { menu = null; connectFrom = c.id; fx.unpin(); }}><i>{@html IC.link}</i>Bağla (ip çek)…</button>
          {#if c.t === 'person' || c.t === 'image'}<button disabled={c.lock} onclick={() => { menu = null; picker = { card: c.id, docs: false }; }}><i>{@html IC.image}</i>{c.img ? 'Görseli değiştir' : 'Görsel ekle'}</button>{/if}
          {#if c.t === 'evidence'}<button disabled={c.lock} onclick={() => { menu = null; patchCards([{ id: c.id, p: { ver: !c.ver } }]); fx.stamp(); }}><i>{@html IC.check}</i>{c.ver ? 'Doğrulanmadı yap' : 'Doğrulandı damgala'}</button>{/if}
          {#if c.img}<button onclick={() => { menu = null; void blobAsync(c.img!).then((s) => s && openImage(s, c.title)); }}><i>{@html IC.expand}</i>Görseli büyüt</button>{/if}
        {:else}
          <button onclick={() => { menu = null; wrapZone(ids); }}><i>{@html IC.zone}</i>Seçimi bölgeye al</button>
        {/if}
        <button onclick={() => { menu = null; dup(ids); }}><i>{@html IC.copy}</i>Çoğalt<small>Ctrl+D</small></button>
        <button onclick={() => { menu = null; toggle(ids, 'lock'); }}><i>{@html IC.lock}</i>{c.lock ? 'Sabitlemeyi kaldır' : 'Sabitle (kilitle)'}</button>
        {#if c.t !== 'zone'}<button onclick={() => { menu = null; toggle(ids, 'fold'); }}><i>{@html IC.fold}</i>{c.fold ? 'Aç' : 'Katla'}</button>
          <button onclick={() => { menu = null; order(ids, true); }}><i>{@html IC.up}</i>Öne getir</button><button onclick={() => { menu = null; order(ids, false); }}><i>{@html IC.down}</i>Arkaya gönder</button>{/if}
        <hr />
        <button class="dg" onclick={() => { menu = null; void del(ids); }}><i>{@html IC.trash}</i>Sil{ids.length > 1 ? ` (${ids.length})` : ''}<small>Del</small></button>
      {:else if menu.kind === 'tab' && menu.id}
        {@const id = menu.id}
        <button onclick={() => { menu = null; renTab = id; }}><i>{@html IC.edit}</i>Yeniden adlandır</button>
        <button class="dg" disabled={id === MAIN} onclick={() => { menu = null; void dropBoard(id); }}><i>{@html IC.trash}</i>Dosyayı sil</button>
      {/if}
    </div>
  {/if}
  {#if lmenu && lm}
    <div class="menu lmenu" style={mpos(lmenu, 270, 300)} role="menu" tabindex="-1" onpointerdown={(e) => e.stopPropagation()}>
      <div class="mh mono">İP · {ev.cards[lm.a]?.title || '?'} → {ev.cards[lm.b]?.title || '?'}</div>
      <input class="li" placeholder="Etiket: “finanse ediyor”, “aynı gece görüldü”…" maxlength={LIM.label} value={lm.label}
        onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { patchLink(lm.id, { label: (e.target as HTMLInputElement).value.trim() }); lmenu = null; } if (e.key === 'Escape') lmenu = null; }}
        onchange={(e) => patchLink(lm.id, { label: (e.target as HTMLInputElement).value.trim() })} />
      <div class="sws">{#each COLORS as k (k.id)}<button class="sw" class:on={lm.col === k.id} style:--c={k.hex} title={k.name} aria-label={k.name} onclick={() => { patchLink(lm.id, { col: k.id }); fx.string(); }}></button>{/each}</div>
      <div class="seg">{#each [['solid', 'Düz'], ['dashed', 'Kesik'], ['dotted', 'Noktalı']] as [s, n] (s)}<button class:on={lm.style === s} onclick={() => patchLink(lm.id, { style: s as LinkStyle })}>{n}</button>{/each}</div>
      <div class="seg"><button class:on={lm.curve} onclick={() => patchLink(lm.id, { curve: !lm.curve })}>Sarkık ip</button><button class:on={lm.arrow} onclick={() => patchLink(lm.id, { arrow: !lm.arrow })}>Yön oku</button>
        <button onclick={() => { patchLink(lm.id, { a: lm.b, b: lm.a }); fx.tick(); }}>⇄ Ters</button></div>
      <hr />
      <button class="dg" onclick={() => { deleteLink(lm.id); lmenu = null; selLink = ''; fx.snap(); }}><i>{@html IC.trash}</i>İpi kes<small>Del</small></button>
    </div>
  {/if}

  {#if help}
    <div class="help" role="presentation" onpointerdown={() => (help = false)}>
      <div class="hp"><b>KISAYOLLAR</b>
        <dl>
          <dt>Sağ tık</dt><dd>Kart oluştur / kart menüsü</dd><dt>Çift tık (boşluk)</dt><dd>Hızlı not</dd><dt>Çift tık (kart)</dt><dd>Düzenle</dd>
          <dt>Sürükle (boşluk)</dt><dd>Kaydır · orta tuş / Space+sürükle de olur</dd><dt>Shift+sürükle</dt><dd>Seçim kutusu</dd><dt>Shift/Ctrl+tık</dt><dd>Seçime ekle</dd>
          <dt>Kart sağındaki nokta</dt><dd>Sürükle → ip bağla · boşluğa bırak → yeni kart + ip</dd><dt>İpe tıkla</dt><dd>Renk, stil, etiket, ok, sil</dd>
          <dt>Tekerlek</dt><dd>Yakınlaş · Shift+tekerlek yatay kaydır</dd><dt>F / 0 / + / −</dt><dd>Sığdır / %100 / yakınlaş / uzaklaş</dd>
          <dt>Ctrl+Z / Ctrl+Y</dt><dd>Geri al / yinele</dd><dt>Ctrl+D · Del</dt><dd>Çoğalt · sil</dd><dt>Ok tuşları</dt><dd>Seçimi kaydır (Shift: büyük adım)</dd>
          <dt>Ctrl+F</dt><dd>Ara ve süz</dd><dt>Ctrl+V</dt><dd>Görsel / metin yapıştır</dd><dt>Masaüstü simgesi</dt><dd>Panoya sürükle → görsel kartı</dd>
        </dl>
        <small class="mono">Bölgeyi taşıyınca içindeki kartlar da gelir. Pano herkesle ortaktır; değişiklikler canlı yansır.</small>
      </div>
    </div>
  {/if}

  {#if picker}<Picker docs={picker.docs} pick={picked} close={() => (picker = null)} />{/if}
</div>

<style>
  .rt{position:absolute;inset:0;overflow:hidden;background:#05070d;outline:0;font-family:var(--f-ui);color:var(--tx);user-select:none}
  /* üst çubuk */
  .top{position:absolute;left:0;right:0;top:0;height:42px;z-index:20;display:flex;align-items:center;gap:12px;padding:0 10px;background:linear-gradient(180deg,rgba(9,12,20,.97),rgba(9,12,20,.88));border-bottom:1px solid rgba(255,42,85,.28);backdrop-filter:blur(6px)}
  .brand{display:flex;align-items:center;gap:7px;flex:none}.brand b{font-family:var(--f-disp);font-size:13px;letter-spacing:.2em;color:#ff2a55}.brand em{font-style:normal;color:#e8eef5}
  .logo svg{width:22px;height:22px;fill:#ff2a55;stroke:#ff2a55;stroke-width:1.1}.logo svg path{fill:none}
  .tabs{display:flex;gap:2px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
  .tab{flex:none;max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:none;border:0;border-bottom:2px solid transparent;color:var(--mut);padding:11px 12px 9px;font-size:14px;font-family:var(--f-ui)}
  .tab:hover{color:#fff}.tab.on{color:#fff;border-bottom-color:#ff2a55;background:linear-gradient(0deg,rgba(255,42,85,.12),transparent)}
  .tab.add{color:#ff2a55;font-size:18px;padding:6px 12px}
  .tabin{width:160px;background:rgba(0,0,0,.5);border:1px solid #ff2a55;color:#fff;padding:5px 8px;font-family:var(--f-ui);font-size:14px;outline:0;align-self:center}
  .pres{display:flex;align-items:center;gap:3px;flex:none}.pres small{font-size:9.5px;letter-spacing:.18em;color:var(--mut);margin-left:6px}
  .av{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;color:#000;background:var(--p);box-shadow:0 0 0 2px #090c14,0 0 10px color-mix(in srgb,var(--p) 50%,transparent);margin-left:-6px}
  .av:first-child{margin-left:0}
  .tools{display:flex;gap:2px;flex:none}
  .ib{width:32px;height:30px;background:none;border:1px solid transparent;color:var(--tx);font-size:16px;display:grid;place-items:center}
  .ib:hover:not(:disabled){border-color:rgba(255,42,85,.5);color:#fff}.ib:disabled{opacity:.3}.ib.on{border-color:#ff2a55;color:#ff2a55}
  .xw{position:relative}.xm{position:absolute;right:0;top:34px;z-index:40;width:220px;background:#070b14;border:1px solid rgba(255,42,85,.5);display:flex;flex-direction:column;padding:4px 0;box-shadow:0 12px 30px rgba(0,0,0,.6)}
  .xm button,.xm label{background:none;border:0;color:var(--tx);text-align:left;padding:8px 14px;font-size:14px;position:relative;cursor:pointer}
  .xm button:hover,.xm label:hover{background:rgba(255,42,85,.12)}.xm input{position:absolute;inset:0;opacity:0;cursor:pointer}
  /* tuval */
  .vp{position:absolute;inset:42px 0 0;overflow:hidden;cursor:grab;touch-action:none;
    background-color:#070a12;
    background-image:
      radial-gradient(ellipse at 50% 40%,rgba(255,42,85,.05),transparent 65%),
      linear-gradient(rgba(0,240,255,calc(.045 * var(--ga))) 1px,transparent 1px),linear-gradient(90deg,rgba(0,240,255,calc(.045 * var(--ga))) 1px,transparent 1px),
      linear-gradient(rgba(0,240,255,.1) 1px,transparent 1px),linear-gradient(90deg,rgba(0,240,255,.1) 1px,transparent 1px);
    background-size:100% 100%,var(--g) var(--g),var(--g) var(--g),var(--G) var(--G),var(--G) var(--G);
    background-position:0 0,var(--gx) var(--gy),var(--gx) var(--gy),var(--gx) var(--gy),var(--gx) var(--gy)}
  .vp::after{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,.55));z-index:5}
  .vp.pan{cursor:grabbing}.vp.conn{cursor:crosshair}
  .vp.over{box-shadow:inset 0 0 0 2px #ff2a55,inset 0 0 60px rgba(255,42,85,.2)}
  .world{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
  .strings{position:absolute;left:0;top:0;overflow:visible;z-index:90000;pointer-events:none}
  .ln .st{fill:none;stroke:var(--l);stroke-width:2.4;stroke-linecap:round;filter:drop-shadow(0 0 3px color-mix(in srgb,var(--l) 55%,transparent))}
  .ln .st.dashed{stroke-dasharray:11 7}.ln .st.dotted{stroke-dasharray:1.5 7;stroke-width:3}
  .ln .sh{fill:none;stroke:#000;stroke-width:3;opacity:.4;transform:translate(3px,6px);filter:blur(2px)}
  .ln polygon{fill:var(--l)}
  .ln .hit{fill:none;stroke:transparent;stroke-width:12;pointer-events:stroke;cursor:pointer}
  .ln:hover .st,.ln.sl .st{stroke-width:3.4;filter:drop-shadow(0 0 7px var(--l))}
  .ln.dim{opacity:.12}
  .tmp{fill:none;stroke:#ff2a55;stroke-width:2.4;stroke-dasharray:6 5;animation:dash .6s linear infinite}.tmpd{fill:#ff2a55;opacity:.8}
  @keyframes dash{to{stroke-dashoffset:-22}}
  .mq{fill:rgba(0,240,255,.06);stroke:#00f0ff;stroke-width:1;stroke-dasharray:4 3;vector-effect:non-scaling-stroke}
  .lbl{position:absolute;transform:translate(-50%,-50%);z-index:90001;background:#05060bf0;border:1px solid var(--l);color:var(--l);font-size:11.5px;letter-spacing:.06em;padding:2px 8px;white-space:nowrap;cursor:pointer}
  .lbl:hover,.lbl.sl{background:var(--l);color:#000}.lbl.dim{opacity:.15}
  .empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;pointer-events:none;z-index:6;text-align:center;padding:20px}
  .empty b{font-family:var(--f-disp);letter-spacing:.4em;color:rgba(255,42,85,.7);font-size:18px}.empty span{color:var(--mut);font-size:14px;max-width:440px}
  /* dock */
  .dock{position:absolute;left:10px;top:54px;z-index:15;display:flex;flex-direction:column;gap:4px}
  .dock button{width:46px;padding:6px 0 4px;background:rgba(7,10,18,.9);border:1px solid rgba(255,255,255,.08);border-left:2px solid var(--c);color:var(--tx);display:flex;flex-direction:column;align-items:center;gap:1px}
  .dock button:hover{border-color:var(--c);box-shadow:0 0 12px color-mix(in srgb,var(--c) 35%,transparent);transform:translateX(2px)}
  .dock i{font-style:normal;width:18px;height:18px;color:var(--c)}.dock span{font-family:var(--f-mono);font-size:7.5px;letter-spacing:.08em;color:var(--mut)}
  /* zoom + mini */
  .zoom{position:absolute;left:10px;bottom:34px;z-index:15;display:flex;background:rgba(7,10,18,.92);border:1px solid rgba(255,255,255,.1)}
  .zoom button{background:none;border:0;color:var(--tx);width:32px;height:30px;font-size:15px}.zoom .pc{width:52px;font-size:11px;letter-spacing:.1em;color:var(--cy)}
  .zoom button:hover{background:rgba(255,42,85,.15);color:#fff}
  .mini{position:absolute;right:10px;bottom:34px;z-index:15;background:rgba(5,7,13,.92);border:1px solid rgba(255,42,85,.35);cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.5)}
  .mini .mv{fill:rgba(255,255,255,.05);stroke:#fff;stroke-width:1;opacity:.8}
  .stat{position:absolute;left:0;right:0;bottom:0;height:24px;z-index:15;display:flex;align-items:center;gap:16px;padding:0 12px;font-size:10px;letter-spacing:.16em;color:var(--mut);background:rgba(5,7,13,.94);border-top:1px solid rgba(255,255,255,.06);white-space:nowrap;overflow:hidden}
  .live{color:#2bff9a}.live.off{color:#ffb020}.cy{color:var(--cy)}.rd{color:#ff2a55}.ye{color:var(--ye)}.mt{margin-left:auto}
  /* arama */
  .srch{position:absolute;right:0;top:42px;bottom:24px;width:290px;z-index:25;background:rgba(6,9,16,.97);border-left:1px solid rgba(255,42,85,.35);display:flex;flex-direction:column;gap:8px;padding:12px;animation:sl .18s both}
  @keyframes sl{from{transform:translateX(20px);opacity:0}}
  .srch header{display:flex;justify-content:space-between;align-items:center}.srch header b{font-family:var(--f-disp);font-size:12px;letter-spacing:.25em;color:#ff2a55}
  .x{background:none;border:0;color:var(--mut)}.x:hover{color:#fff}
  .srch input{background:rgba(0,0,0,.5);border:1px solid var(--line);color:#fff;padding:8px 10px;font-family:var(--f-ui);font-size:14px;outline:0}.srch input:focus{border-color:#ff2a55}
  .fl{display:flex;flex-wrap:wrap;gap:4px}.fl button{font-family:var(--f-mono);font-size:9.5px;letter-spacing:.1em;padding:3px 7px;background:none;border:1px solid rgba(255,255,255,.12);color:var(--mut)}
  .fl button.on{border-color:#ff2a55;color:#fff;background:rgba(255,42,85,.15)}
  .sw{width:20px;height:20px;border-radius:50%;background:var(--c)!important;border:2px solid #05060b!important;box-shadow:0 0 0 1px rgba(255,255,255,.15);padding:0!important}
  .sw.on{box-shadow:0 0 0 2px #fff,0 0 10px var(--c)}
  .res{flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px}
  .res button{text-align:left;background:#0b101c;border:0;border-left:3px solid var(--c);padding:7px 10px;color:var(--tx);display:flex;flex-direction:column;gap:1px}
  .res button:hover{background:#121a2c}.res small{font-size:9px;letter-spacing:.18em;color:var(--c)}.res b{font-size:14px}.res span{font-size:12.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .none{color:var(--mut);font-size:10px;letter-spacing:.2em;text-align:center;padding:20px}
  /* menü */
  .menu{position:absolute;z-index:60;min-width:230px;padding:5px 0;background:rgba(6,9,16,.98);border:1px solid rgba(255,42,85,.55);box-shadow:0 14px 40px rgba(0,0,0,.65),0 0 20px rgba(255,42,85,.1);animation:mi .12s both}
  @keyframes mi{from{opacity:0;transform:translateY(-4px)}}
  .menu > button{display:flex;align-items:center;gap:10px;width:100%;padding:7px 14px;background:none;border:0;color:var(--tx);text-align:left;font-size:14px}
  .menu > button:hover:not(:disabled){background:rgba(255,42,85,.13);color:#fff}.menu > button:disabled{opacity:.35}
  .menu i{font-style:normal;width:16px;height:16px;flex:none;color:var(--mut)}.menu i :global(svg),.ib :global(svg),.dock i :global(svg),.zoom :global(svg){width:100%;height:100%;display:block}.ib :global(svg){width:17px;height:17px}.zoom :global(svg){width:15px;height:15px;margin:auto}.menu small{margin-left:auto;font-family:var(--f-mono);font-size:10px;color:var(--mut)}
  .menu .dg{color:#ff2a55}.menu .dg i{color:#ff2a55}.menu hr{border:0;border-top:1px solid rgba(255,255,255,.08);margin:4px 0}
  .mh{font-size:9.5px;letter-spacing:.22em;color:#ff2a55;padding:6px 14px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px}
  .sws{display:flex;gap:7px;padding:7px 14px}
  .lmenu{width:270px}.li{display:block;width:calc(100% - 24px);margin:4px 12px;background:rgba(0,0,0,.5);border:1px solid rgba(255,42,85,.4);color:#fff;padding:7px 9px;font-family:var(--f-mono);font-size:12px;outline:0;box-sizing:border-box}
  .seg{display:flex;gap:4px;padding:4px 12px}.seg button{flex:1;background:none;border:1px solid rgba(255,255,255,.12);color:var(--mut);padding:5px 4px;font-size:12.5px}
  .seg button.on{border-color:#ff2a55;color:#fff;background:rgba(255,42,85,.15)}.seg button:hover{color:#fff}
  .help{position:absolute;inset:0;z-index:70;background:rgba(2,4,8,.55);display:grid;place-items:center}
  .hp{width:min(560px,92%);background:#070b14;border:1px solid rgba(255,42,85,.5);padding:18px 20px;display:flex;flex-direction:column;gap:10px}
  .hp b{font-family:var(--f-disp);letter-spacing:.25em;color:#ff2a55;font-size:13px}
  .hp dl{display:grid;grid-template-columns:auto 1fr;gap:5px 16px;margin:0;font-size:13.5px}.hp dt{font-family:var(--f-mono);font-size:11.5px;color:var(--cy)}.hp dd{margin:0;color:var(--tx)}
  .hp small{color:var(--mut);font-size:11px;letter-spacing:.04em}
</style>
