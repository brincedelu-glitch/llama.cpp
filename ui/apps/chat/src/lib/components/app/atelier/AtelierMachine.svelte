<script lang="ts">
	// The PC in three thin lines; a click opens the detailed view.
	import { atelierStore } from '#lib/stores/atelier.svelte.ts';
	import { gib, heatClass, shortCardName, share, whole } from '#lib/utils/machine-format.ts';

	const machine = $derived(atelierStore.machine);

	$effect(() => atelierStore.watchMachine());
</script>

{#snippet bar(percent: number)}
	<span class="h-1 min-w-6 flex-1 overflow-hidden rounded-full bg-muted">
		<span
			style:width="{percent}%"
			class="block h-full rounded-full bg-foreground/50 transition-[width] duration-500 motion-reduce:transition-none"
		></span>
	</span>
{/snippet}

{#if machine}
	<button
		aria-label="Détails de la machine"
		class="-mx-2 flex shrink-0 cursor-pointer flex-col gap-1 rounded-lg px-2 py-1.5 text-left text-[0.6875rem] leading-4 text-muted-foreground tabular-nums hover:bg-muted/50"
		data-slot="atelier-machine"
		onclick={() => (atelierStore.isMachineOpen = true)}
		title="Voir les détails"
		type="button"
	>
		{#each machine.cartes as card (card.numero)}
			<span class="flex w-full items-center gap-1.5">
				<span class="w-12 shrink-0 text-foreground">{shortCardName(card.nom)}</span>

				<span class="w-7 shrink-0 {heatClass(card)}">{card.temperature ?? '?'}°</span>

				{@render bar(share(card.memoire, card.memoireTotale))}

				<span class="shrink-0">{gib(card.memoire)}/{gib(card.memoireTotale)} Go</span>

				<span class="w-8 shrink-0 text-right">{card.charge ?? '?'} %</span>

				<span class="w-9 shrink-0 text-right">{whole(card.watts)} W</span>
			</span>
		{/each}

		<span class="flex w-full items-center gap-1.5">
			<span class="w-12 shrink-0 text-foreground">RAM</span>

			<span class="w-7 shrink-0"></span>

			{@render bar(share(machine.memoire.utilisee, machine.memoire.totale))}

			<span class="shrink-0">{gib(machine.memoire.utilisee)}/{gib(machine.memoire.totale)} Go</span>

			<span class="w-[4.5rem] shrink-0 text-right">CPU {machine.processeur.charge ?? '?'} %</span>
		</span>
	</button>
{/if}
