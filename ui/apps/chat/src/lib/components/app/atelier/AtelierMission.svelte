<script lang="ts">
	// Where the mission stands, in two lines; the whole of it opens in a dialog.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { atelierStore as store } from '#lib/stores/atelier.svelte.ts';

	const mission = $derived(store.mission);
	const done = $derived(mission?.liste.filter((p) => p.fait).length ?? 0);
	const next = $derived(mission?.liste.find((p) => !p.fait));
</script>

{#if mission}
	<section class="flex shrink-0 flex-col gap-1" data-slot="atelier-mission">
		<div class="flex items-center justify-between gap-2">
			<h3 class="text-label">
				Mission{mission.liste.length > 0 ? ` (${done} / ${mission.liste.length})` : ''}
			</h3>

			<Button onclick={() => (store.isMissionOpen = true)} size="xs" variant="ghost">
				{mission.mission || mission.liste.length > 0 || mission.carnet ? 'Ouvrir' : 'Écrire'}
			</Button>
		</div>

		{#if mission.liste.length > 0}
			<div class="h-1 overflow-hidden rounded-full bg-muted">
				<div style:width="{(100 * done) / mission.liste.length}%" class="h-full rounded-full bg-foreground/50"></div>
			</div>
		{/if}

		{#if next}
			<p class="truncate text-caption text-muted-foreground" title={next.texte}>
				Ensuite : {next.texte}
			</p>
		{:else if mission.mission}
			<p class="line-clamp-2 text-caption text-muted-foreground">{mission.mission}</p>
		{/if}
	</section>
{/if}
