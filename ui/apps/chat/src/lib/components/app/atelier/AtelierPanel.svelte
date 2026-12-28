<script lang="ts">
	// What the model is doing and has done in this conversation, and the PC it does it on.
	import AtelierAgent from './AtelierAgent.svelte';
	import AtelierAgents from './AtelierAgents.svelte';
	import AtelierDrawer from './AtelierDrawer.svelte';
	import AtelierMachine from './AtelierMachine.svelte';
	import AtelierMission from './AtelierMission.svelte';
	import AtelierPlace from './AtelierPlace.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Check, CircleDashed, LoaderCircle } from '@lucide/svelte';
	import {
		agenticStore,
		backgroundTasksStore,
		chatStore,
		conversationsStore
	} from '#lib/stores/index.ts';
	import { agentsStore } from '#lib/stores/agents.svelte.ts';
	import { atelierStore } from '#lib/stores/atelier.svelte.ts';
	import type { DatabaseMessage } from '#lib/types/index.ts';
	import { atelierSteps } from '#lib/utils/atelier-steps.ts';
	import { collectToolActivity } from '#lib/utils/tool-call-phrasing.ts';
	import { untrack } from 'svelte';

	/** Steps shown at first, the latest ones. */
	const SHOWN_STEPS = 30;
	/** This close to the end counts as the end. */
	const AT_END_PX = 24;
	/** How much of what a tool answered shows under its step. */
	const RESULT_CHARS = 3000;

	let showAll = $state(false);

	const id = $derived(conversationsStore.activeConversation?.id ?? '');
	const isRunning = $derived(chatStore.isLoading || (id !== '' && agenticStore.isRunning(id)));
	const steps = $derived(
		atelierSteps(conversationsStore.activeMessages as DatabaseMessage[], isRunning)
	);
	const shown = $derived(showAll ? steps : steps.slice(-SHOWN_STEPS));
	const modified = $derived(
		collectToolActivity(
			steps.filter((s) => s.result !== undefined).map((s) => ({ arguments: s.args, name: s.name }))
		).modified
	);
	// an agent runs as a task too, and has its own card
	const tasks = $derived(backgroundTasksStore.tasks.filter(({ id }) => !agentsStore.isAgent(id)));

	const doneCount = $derived(steps.filter((s) => s.result !== undefined).length);

	let list: HTMLElement | undefined = $state();
	// the latest step stays in view until the reader goes back up
	let atEnd = $state(true);

	$effect(() => {
		void id;
		showAll = false;
		atEnd = true;
	});

	$effect(() => {
		void shown;

		if (list && untrack(() => atEnd)) list.scrollTop = list.scrollHeight;
	});

	// a finished tool may have changed the list or the notebook
	$effect(() => {
		void doneCount;
		void atelierStore.readMission(id);
	});

	$effect(() => void agentsStore.follow(id));

	function handleScroll() {
		if (list) atEnd = list.scrollHeight - list.clientHeight - list.scrollTop < AT_END_PX;
	}
</script>

{#if agentsStore.opened}
	<AtelierAgent agent={agentsStore.opened} />
{:else}
	<!-- what does not fit is one scroll away; the steps keep a scroll of their own, with room to read -->
	<div
		class="-mr-2 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-2 text-foreground"
		data-slot="atelier-scroll"
	>
		<AtelierPlace />

		<AtelierMachine />

		<AtelierMission />

		<AtelierAgents />

		{#if tasks.length > 0}
			<section class="flex max-h-28 shrink-0 flex-col gap-1 overflow-y-auto">
				<div class="flex items-center justify-between">
					<h3 class="text-label">Tâches de fond</h3>

					<Button
						onclick={() => (backgroundTasksStore.dialogOpen = true)}
						size="xs"
						variant="ghost"
					>
						Voir
					</Button>
				</div>

				{#each tasks as task (task.id)}
					<p class="shrink-0 truncate text-body-sm text-muted-foreground" title={task.command}>
						{task.description || task.command}
					</p>
				{/each}
			</section>
		{/if}

		{#if modified.length > 0}
			<AtelierDrawer count={modified.length} title="Fichiers changés">
				{#each modified as path (path)}
					<!-- the end of a path says the most -->
					<p
						class="shrink-0 truncate text-left font-mono text-caption text-muted-foreground [direction:rtl]"
						title={path}
					>
						<bdi>{path}</bdi>
					</p>
				{/each}
			</AtelierDrawer>
		{/if}

		<section class="flex min-h-72 shrink-0 grow basis-0 flex-col gap-1">
			<h3 class="text-label">Étapes{steps.length > 0 ? ` (${steps.length})` : ''}</h3>

			<div
				bind:this={list}
				class="-mr-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2"
				data-slot="atelier-steps"
				onscroll={handleScroll}
			>
				{#if !showAll && steps.length > SHOWN_STEPS}
					<Button
						class="self-start"
						onclick={() => ((atEnd = false), (showAll = true))}
						size="xs"
						variant="ghost"
					>
						Voir les {steps.length - SHOWN_STEPS} plus anciennes
					</Button>
				{/if}

				{#each shown as step (step.id)}
					<details class="group" data-slot="atelier-step">
						<summary
							class="flex cursor-pointer list-none items-start gap-2 rounded-md py-1 hover:bg-muted/50"
						>
							{#if step.running}
								<LoaderCircle class="mt-0.5 size-icon-sm shrink-0 animate-spin" />
							{:else if step.result === undefined}
								<CircleDashed class="mt-0.5 size-icon-sm shrink-0 text-muted-foreground/60" />
							{:else}
								<Check class="mt-0.5 size-icon-sm shrink-0 text-muted-foreground/60" />
							{/if}

							<span
								class={[
									'min-w-0 text-body-sm break-words group-not-open:line-clamp-2',
									!step.running && 'text-muted-foreground'
								]}
							>
								{step.label}
							</span>
						</summary>

						<pre
							class="my-1 max-h-60 overflow-auto rounded-md bg-muted/40 p-2 text-caption break-words whitespace-pre-wrap">{step.result ===
							undefined
								? step.args
								: step.result.trim().slice(0, RESULT_CHARS) || 'Rien.'}</pre>
					</details>
				{:else}
					<p class="text-body-sm text-muted-foreground">Ses outils apparaîtront ici.</p>
				{/each}
			</div>
		</section>
	</div>
{/if}
