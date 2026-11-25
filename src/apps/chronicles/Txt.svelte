<script lang="ts">
  // Metin içindeki Codex adlarını tıklanabilir yapar (Codex etiket penceresi açılır).
  import { linkify, kb } from '../../lib/kb.svelte';
  import { openTag } from '../../lib/tags.svelte';
  import { cs } from './audio';
  let { t }: { t: string } = $props();
  const parts = $derived(kb.ready ? linkify(t) : [t]);
</script>
{#each parts as p, i (i)}{#if typeof p === 'string'}{p}{:else}<button class="lk" onclick={() => { cs.click(); openTag(p.id); }} onmouseenter={cs.hover}>{p.text}</button>{/if}{/each}
<style>
  .lk{background:none;border:0;padding:0;font:inherit;color:#ffcf8a;border-bottom:1px dashed rgba(255,176,74,.6);cursor:var(--cur-p)}
  .lk:hover{color:#fff;border-bottom-color:#fff;text-shadow:0 0 10px rgba(255,150,60,.8)}
</style>
