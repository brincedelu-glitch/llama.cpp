<script lang="ts">
	// The switch: where her tools work. Only the user turns it; the harness enforces it.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import type { Place } from '#lib/services/harness.service.ts';
	import { placeStore } from '#lib/stores/place.svelte.ts';
	import { toast } from 'svelte-sonner';

	const PLACES: { icon: string; label: string; mode: Place }[] = [
		{ icon: '', label: 'Bulle', mode: 'bulle' },
		{ icon: '🔓', label: 'PC libre', mode: 'pc' },
		{ icon: '⛔', label: 'Éteints', mode: 'eteint' }
	];
	const DURATIONS = [
		{ label: '30 min', minutes: 30 },
		{ label: '2 heures', minutes: 120 },
		{ label: 'Jusqu’à ce que je referme', minutes: null }
	];
	const CLOCK_MS = 10_000;

	let isChoosing = $state(false);
	let isTurning = $state(false);
	let now = $state(Date.now());

	const place = $derived(placeStore.state);
	const minutesLeft = $derived(
		place?.fin ? Math.max(1, Math.ceil((place.fin - now) / 60_000)) : null
	);

	$effect(() => {
		if (!place?.fin) return;

		now = Date.now();

		const timer = setInterval(() => (now = Date.now()), CLOCK_MS);

		return () => clearInterval(timer);
	});

	async function turn(mode: Place, minutes: number | null = null) {
		isTurning = true;

		try {
			await placeStore.turn(mode, minutes);
			isChoosing = false;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			isTurning = false;
		}
	}

	function handlePlace(mode: Place) {
		if (mode === 'pc') isChoosing = !isChoosing;
		else void turn(mode);
	}
</script>

{#if place}
	<section class="flex shrink-0 flex-col gap-2" data-slot="atelier-place">
		<div
			aria-label="Où travaillent ses outils"
			class="grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-1"
			role="group"
		>
			{#each PLACES as { icon, label, mode } (mode)}
				<button
					aria-pressed={place.mode === mode}
					class={[
						'cursor-pointer rounded-md px-1 py-1.5 text-caption whitespace-nowrap disabled:opacity-60',
						place.mode !== mode && 'text-muted-foreground hover:text-foreground',
						place.mode === mode && mode !== 'pc' && 'bg-background text-foreground shadow-sm',
						place.mode === mode &&
							mode === 'pc' &&
							'bg-amber-500/20 text-foreground ring-1 ring-amber-500/60'
					]}
					disabled={isTurning}
					onclick={() => handlePlace(mode)}
					type="button"
				>
					{#if icon}
						{icon}
					{:else}
						<!-- drawn: Windows 10 has no emoji for it -->
						<svg
							aria-hidden="true"
							class="inline size-3.5 align-[-0.15em]"
							fill="none"
							viewBox="0 0 16 16"
						>
							<circle
								class="fill-sky-400/25 stroke-sky-400"
								cx="8"
								cy="8"
								r="6.5"
								stroke-width="1.2"
							/>
							<path
								class="stroke-sky-200"
								d="M4.6 7.2a3.6 3.6 0 0 1 2.6-2.6"
								stroke-linecap="round"
								stroke-width="1.4"
							/>
						</svg>
					{/if}
					{label}
				</button>
			{/each}
		</div>

		{#if isChoosing}
			<div class="flex flex-col gap-2 rounded-lg border border-amber-500/50 p-2">
				<p class="text-caption text-muted-foreground">
					Ses outils agiront sur ton vrai PC, avec les permissions que tu as choisies. À la
					fermeture, ce qu'elle y a lancé et qui tourne encore s'arrête.
				</p>

				<div class="flex flex-wrap gap-1">
					{#each DURATIONS as { label, minutes } (label)}
						<Button
							disabled={isTurning}
							onclick={() => turn('pc', minutes)}
							size="xs"
							variant="outline"
						>
							{label}
						</Button>
					{/each}
				</div>
			</div>
		{:else}
			<p class="text-caption text-muted-foreground">
				{#if place.mode === 'pc'}
					Ton PC lui est ouvert{minutesLeft
						? `, encore ${minutesLeft} min`
						: ' jusqu’à ce que tu refermes'}.
				{:else if place.mode === 'eteint'}
					Elle discute, sans aucun outil.
				{:else if place.erreur}
					<span class="text-destructive">{place.erreur}</span>
				{:else}
					Dans son Linux à elle, sans te demander. Dossier partagé : {place.atelier}
				{/if}
			</p>
		{/if}
	</section>
{/if}
