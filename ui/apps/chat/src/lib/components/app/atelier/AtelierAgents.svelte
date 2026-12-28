<script lang="ts">
	// How many agents she may send to work, and a card for each: a tap opens its conversation.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import {
		ChevronRight,
		CircleAlert,
		CircleCheck,
		CircleStop,
		Hourglass,
		LoaderCircle
	} from '@lucide/svelte';
	import AtelierDrawer from './AtelierDrawer.svelte';
	import type { Agent } from '#lib/services/harness.service.ts';
	import { agentsStore as store, isAgentBusy } from '#lib/stores/agents.svelte.ts';
	import { toast } from 'svelte-sonner';

	const CHOICES = [
		{ label: 'Aucun', max: 0 },
		{ label: 'Un', max: 1 },
		{ label: 'Deux', max: 2 },
		{ label: 'Trois', max: 3 }
	];

	const ASK_MS = 4000;

	let isEmptying = $state(false);
	let isSetting = $state(false);

	const setting = $derived(store.state);
	// the third only where the engine has room for it, or once it is chosen
	const choices = $derived(
		CHOICES.filter(({ max }) => max < 3 || (setting?.places ?? 1) > 3 || setting?.max === 3)
	);
	const working = $derived(store.agents.filter(isAgentBusy));
	const ended = $derived(store.agents.filter((agent) => !isAgentBusy(agent)));

	const say = (error: unknown) =>
		toast.error(error instanceof Error ? error.message : String(error));

	const ICONS = {
		arrete: CircleStop,
		attend: Hourglass,
		fini: CircleCheck,
		rate: CircleAlert,
		travaille: LoaderCircle
	};

	function line({ etat, fait, souci }: Agent): string {
		if (etat === 'fini') return 'A rendu son rapport';

		if (etat === 'arrete') return souci || 'Arrêté';

		if (etat === 'rate') return souci || 'N’a pas pu finir';

		if (etat === 'attend') return 'Attend son tour';

		return fait === 'Commence' ? 'Réfléchit' : fait;
	}

	/** Twice, the second soon after the first: their conversations go with them. */
	function empty() {
		if (isEmptying) store.empty().catch(say);

		isEmptying = !isEmptying;
	}

	$effect(() => {
		if (!isEmptying) return;

		const timer = setTimeout(() => (isEmptying = false), ASK_MS);

		return () => clearTimeout(timer);
	});

	async function choose(max: number) {
		isSetting = true;

		try {
			await store.setMax(max);
		} catch (error) {
			say(error);
		} finally {
			isSetting = false;
		}
	}
</script>

{#snippet card(agent: Agent)}
	{@const Icon = ICONS[agent.etat]}
	<li
		class="flex items-center gap-1 rounded-lg border border-border/60 pr-1"
		data-slot="agent-card"
	>
		<button
			class="flex min-w-0 flex-1 cursor-pointer items-start gap-2 p-2 text-left"
			onclick={() => store.open(agent.id).catch(say)}
			type="button"
		>
			<Icon
				class={[
					'mt-0.5 size-icon-sm shrink-0',
					agent.etat === 'travaille' ? 'animate-spin' : 'text-muted-foreground/60'
				].join(' ')}
			/>

			<span class="flex min-w-0 flex-1 flex-col gap-1">
				<span class="flex items-baseline gap-2">
					<span class="truncate text-body-sm font-medium">{agent.nom}</span>
					<span class="ml-auto shrink-0 text-caption text-muted-foreground">
						{Math.round(agent.jetons / 1000)}k / {Math.round(agent.jetonsMax / 1000)}k
					</span>
				</span>

				{#if agent.vitesse}
					<span class="text-caption text-muted-foreground tabular-nums" data-slot="agent-speed">
						{agent.vitesse.toFixed(0)} t/s
					</span>
				{/if}

				<span class="line-clamp-2 text-caption break-words text-muted-foreground"
					>{line(agent)}</span
				>

				{#if isAgentBusy(agent)}
					<span class="h-0.5 overflow-hidden rounded-full bg-muted">
						<span
							style:width="{Math.min(100, (100 * agent.jetons) / agent.jetonsMax)}%"
							class="block h-full rounded-full bg-foreground/50"
						></span>
					</span>
				{/if}
			</span>

			{#if !isAgentBusy(agent)}
				<ChevronRight class="mt-0.5 size-icon-sm shrink-0 text-muted-foreground/60" />
			{/if}
		</button>

		{#if isAgentBusy(agent)}
			<Button
				aria-label={`Arrêter ${agent.nom}`}
				onclick={() => store.stop(agent.id).catch(say)}
				size="xs"
				variant="ghost"
			>
				Stop
			</Button>
		{/if}
	</li>
{/snippet}

{#if setting}
	<section class="flex shrink-0 flex-col gap-2" data-slot="atelier-agents">
		<div class="flex items-center justify-between gap-2">
			<h3 class="text-label">Agents</h3>

			<div
				aria-label="Agents qu’elle peut envoyer à la fois"
				class="flex gap-0.5 rounded-lg bg-muted/50 p-0.5"
				role="group"
			>
				{#each choices as { label, max } (max)}
					<button
						aria-pressed={setting.max === max}
						class={[
							'cursor-pointer rounded-md px-2 py-1 text-caption disabled:opacity-60',
							setting.max === max
								? 'bg-background text-foreground shadow-sm'
								: 'text-muted-foreground hover:text-foreground'
						]}
						disabled={isSetting}
						onclick={() => choose(max)}
						type="button"
					>
						{label}
					</button>
				{/each}
			</div>
		</div>

		{#if setting.max > 0 && store.agents.length === 0}
			<p class="text-caption text-muted-foreground">
				Elle peut confier des recherches et des lectures à {setting.max === 1
					? 'une autre elle'
					: 'd’autres elles'}.
				{setting.recherche === 0 ? 'Sans Internet : aucun serveur de recherche n’est connu.' : ''}
			</p>
		{/if}

		{#if working.length > 0}
			<ul class="flex flex-col gap-1.5">
				{#each working as agent (agent.id)}
					{@render card(agent)}
				{/each}
			</ul>
		{/if}

		{#if ended.length > 0}
			<AtelierDrawer count={ended.length} title="Ont fini">
				<ul class="flex flex-col gap-1.5">
					{#each ended as agent (agent.id)}
						{@render card(agent)}
					{/each}
				</ul>

				<Button
					class="self-start"
					onclick={empty}
					size="xs"
					variant={isEmptying ? 'destructive' : 'ghost'}
				>
					{isEmptying ? 'Oui, oublier ces agents' : 'Vider le tiroir'}
				</Button>
			</AtelierDrawer>
		{/if}
	</section>
{/if}
