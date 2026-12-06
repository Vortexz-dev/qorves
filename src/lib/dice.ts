// Zar ifadeleri: "2d6+3", "d20-2", "3d8+1d4+2". Avantaj/dezavantaj tek d20 için: 2d20, en iyi/en kötü tutulur.
import type { Roll } from './live';
export const DICE = [4, 6, 8, 10, 12, 20, 100] as const;
export interface Parsed { groups: { n: number; d: number; sign: 1 | -1 }[]; mod: number }
export function parse(expr: string): Parsed | null {
  const s = expr.replace(/\s+/g, '').toLowerCase().replace(/^\+/, ''); if (!s) return null;
  const re = /([+-]?)(\d*)d(\d+)|([+-]?)(\d+)/gy; const out: Parsed = { groups: [], mod: 0 }; let m: RegExpExecArray | null, pos = 0;
  while (pos < s.length && (m = re.exec(s))) {
    if (m.index !== pos) return null; pos = re.lastIndex;
    if (m[3]) { const n = m[2] ? +m[2] : 1, d = +m[3]; if (n < 1 || n > 30 || ![2, 3, 4, 6, 8, 10, 12, 20, 100].includes(d)) return null; out.groups.push({ n, d, sign: m[1] === '-' ? -1 : 1 }); }
    else { const v = +m[5]; if (v > 999) return null; out.mod += m[4] === '-' ? -v : v; }
  }
  if (pos !== s.length || !out.groups.length || out.groups.reduce((a, g) => a + g.n, 0) > 40) return null;
  return out;
}
const rnd = (d: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return 1 + (a[0] % d); };
export function roll(p: Parsed, adv: '' | 'adv' | 'dis'): Pick<Roll, 'groups' | 'mod' | 'adv' | 'total' | 'nat'> {
  const single20 = p.groups.length === 1 && p.groups[0].n === 1 && p.groups[0].d === 20;
  const useAdv = adv && single20 ? adv : '';
  let total = p.mod, nat: Roll['nat'] = '';
  const groups = p.groups.map((g) => {
    if (useAdv) { const a = rnd(20), b = rnd(20), k = useAdv === 'adv' ? Math.max(a, b) : Math.min(a, b); total += k * g.sign; if (k === 20) nat = 'nat20'; if (k === 1) nat = 'nat1'; return { n: 2, d: 20, vals: [a, b], keep: [useAdv === 'adv' ? (a >= b ? 0 : 1) : (a <= b ? 0 : 1)] }; }
    const vals = Array.from({ length: g.n }, () => rnd(g.d)); total += vals.reduce((x, y) => x + y, 0) * g.sign;
    if (g.d === 20 && g.n === 1) { if (vals[0] === 20) nat = 'nat20'; if (vals[0] === 1) nat = 'nat1'; }
    return { n: g.n * g.sign, d: g.d, vals };
  });
  return { groups, mod: p.mod, adv: useAdv, total, nat };
}
export const fmtMod = (m: number) => (m > 0 ? '+' + m : m < 0 ? String(m) : '');
/** Atışın tek satırlık dökümü: "2d6 [3, 5] +2" (avantajda atılan ikili ve tutulan işaretli). */
export function breakdown(r: Roll, md = false) {
  const g = r.groups.map((x) => {
    const sg = x.n < 0 ? '−' : '', vs = x.vals.map((v, i) => (x.keep ? (x.keep.includes(i) ? (md ? `**${v}**` : `${v}`) : (md ? `~~${v}~~` : `(${v})`)) : `${v}`)).join(', ');
    return `${sg}${x.keep ? '2d20' : Math.abs(x.n) + 'd' + x.d} [${vs}]`;
  }).join(' + ');
  return g + (r.mod ? ' ' + (r.mod > 0 ? '+ ' + r.mod : '− ' + Math.abs(r.mod)) : '');
}
/** Oyuncu girdisi (etiket/isim) Discord'da etiket/biçim bozmasın. */
const clean = (t: string, n: number) => t.replace(/([`*_~|>\\])/g, '\\$1').replace(/@/g, '@\u200b').replace(/\s+/g, ' ').trim().slice(0, n);
/** Discord kanalına gömülü mesaj (webhook). Sade: başlıkta kim/ne, büyük toplam, altında zar dökümü. */
export function discordPayload(r: Roll, world?: string) {
  const who = clean(r.char || r.user, 60), lab = r.label ? clean(r.label, 60) : '';
  const color = r.nat === 'nat20' ? 0x39ff8a : r.nat === 'nat1' ? 0xff2a55 : 0x00f0ff;
  const tag = r.nat === 'nat20' ? '✦ DOĞAL 20' : r.nat === 'nat1' ? '✖ DOĞAL 1' : '';
  const adv = r.adv === 'adv' ? ' · avantaj' : r.adv === 'dis' ? ' · dezavantaj' : '';
  const title = `🎲 ${who}${lab ? ' — ' + lab : ''}`;
  const desc = `# ${r.total}${tag ? '  ' + tag : ''}\n\`${clean(r.expr, 60)}\`${adv}\n${breakdown(r, true).slice(0, 900)}`;
  const foot = [r.char && r.user !== r.char ? 'Oyuncu: ' + clean(r.user, 40) : '', world].filter(Boolean).join(' · ');
  return { username: 'Qorves Zar Atıcı', allowed_mentions: { parse: [] as string[] }, embeds: [{ title, description: desc, color, footer: { text: 'Qorves Zar Atıcı' + (foot ? ' · ' + foot : '') }, timestamp: new Date(r.at).toISOString() }] };
}
/** Webhook'a gönder; 429'da retry_after kadar bekleyip bir kez daha dener. */
export async function postHook(url: string, body: unknown): Promise<boolean> {
  for (let k = 0; k < 2; k++) {
    try {
      const x = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (x.ok) return true;
      if (x.status === 429 && k === 0) { const j = await x.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.min(5000, Math.ceil((+j.retry_after || 1) * 1000)))); continue; }
      return false;
    } catch { if (k === 1) return false; await new Promise((ok) => setTimeout(ok, 800)); }
  }
  return false;
}
