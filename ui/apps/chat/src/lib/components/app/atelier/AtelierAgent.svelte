<script lang="ts">
	// One agent's conversation, in place of the workshop: its mission, what it did, its report, and
	// a line to write to it.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { ArrowLeft, ArrowUp, Wrench } from '@lucide/svelte';
	import { MarkdownContent } from '#lib/components/app/index.ts';
	import type { AgentDetail, AgentMessage } from '#lib/services/harness.service.ts';
	import { agentsStore as store, isAgentBusy } from '#lib/stores/agents.svelte.ts';
	import { deviceStore } from '#lib/stores/index.ts';
	import { tick, untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	interface Props {
		agent: AgentDetail;
	}

	let { agent }: Props = $props();

	const AT_END_PX = 40;
	const TELL = 'dire_a_gemma';
	const WHO = { gemma: 'Gemma', maison: 'La maison', william: 'Toi' };
	const STATES = {
		arrete: 'Arrêté',
		attend: 'Attend son tour',
		fini: 'A fini',
		rate: 'N’a pas pu finir',
		travaille: 'Travaille'
	};

	let text = $state('');
	let isSending = $state(false);
	let list: HTMLElement | undefined = $state();
	let atEnd = $state(true);

	const busy = $derived(isAgentBusy(agent));
	const results = $derived(
		new Map(agent.messages.filter((m) => m.role === 'tool').map((m) => [m.tool_call_id, m.content]))
	);
	const said = $derived(agent.messages.filter((m) => m.role !== 'tool'));

	$effect(() => {
		void agent;

		if (list && untrack(() => atEnd))
			void tick().then(() => list && (list.scrollTop = list.scrollHeight));
	});

	function handleScroll() {
		if (list) atEnd = list.scrollHeight - list.clientHeight - list.scrollTop < AT_END_PX;
	}

	const fail = (error: unknown) =>
		toast.error(error instanceof Error ? error.message : String(error));

	/** What a call acted on, in one line. */
	function subject(call: NonNullable<AgentMessage['tool_calls']>[number]): string {
		try {
			const value = Object.values(JSON.parse(call.function.arguments)).find(
				(v) => typeof v === 'string'
			);

			return String(value ?? '');
		} catch {
			return '';
		}
	}

	async function send() {
		const wanted = text.trim();

		if (!wanted || isSending) return;

		isSending = true;

		try {
			await store.write(agent.id, wanted);
			text = '';
			atEnd = true;
		} catch (error) {
			fail(error);
		} finally {
			isSending = false;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		// on a phone, Enter goes to the next line
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing || deviceStore.isMobile)
			return;

		event.preventDefault();
		void send();
	}
</script>

<div class="flex min-h-0 flex-1 flex-col gap-3 text-foreground" data-slot="agent">
	<div class="flex shrink-0 items-center gap-1">
		<Button
			aria-label="Retour à l’atelier"
			onclick={() => store.close()}
			size="icon"
			variant="ghost"
		>
			<ArrowLeft class="size-icon" />
		</Button>

		<div class="min-w-0 flex-1">
			<p class="truncate text-body font-semibold">{agent.nom}</p>
			<p class="truncate text-caption text-muted-foreground">
				{STATES[agent.etat]}, {Math.round(agent.jetons / 1000)}k sur {Math.round(
					agent.jetonsMax / 1000
				)}k de mémoire{agent.vitesse ? `, ${agent.vitesse.toFixed(0)} t/s` : ''}
			</p>
		</div>

		{#if busy}
			<Button onclick={() => store.stop(agent.id).catch(fail)} size="xs" variant="outline"
				>Stop</Button
			>
		{/if}
	</div>

	<div
		bind:this={list}
		class="-mr-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pr-2"
		onscroll={handleScroll}
	>
		{#each said as message, i (i)}
			{#if message.role === 'user'}
				<div
					class={[
						'rounded-lg p-2',
						message.qui === 'william' ? 'ml-6 bg-muted' : 'border border-border/60'
					]}
				>
					<p class="text-caption text-muted-foreground">{WHO[message.qui ?? 'gemma']}</p>
					<p class="text-body-sm break-words whitespace-pre-wrap">{message.content}</p>
				</div>
			{:else}
				{#if message.reasoning_content?.trim()}
					<details class="text-muted-foreground">
						<summary class="cursor-pointer text-caption">Pensée</summary>
						<p class="mt-1 text-caption break-words whitespace-pre-wrap">
							{message.reasoning_content.trim()}
						</p>
					</details>
				{/if}

				{#if message.content.trim()}
					<div class="min-w-0 text-body-sm"><MarkdownContent content={message.content} /></div>
				{/if}

				{#each message.tool_calls ?? [] as call (call.id)}
					{#if call.function.name === TELL && subject(call)}
						<div class="mr-6 rounded-lg border border-border/60 p-2" data-slot="agent-tells">
							<p class="text-caption text-muted-foreground">{agent.nom}, à Gemma</p>
							<p class="text-body-sm break-words whitespace-pre-wrap">{subject(call)}</p>
						</div>
					{:else}
						<details class="text-muted-foreground" data-slot="agent-tool">
							<summary class="flex cursor-pointer list-none items-start gap-2 text-caption">
								<Wrench class="mt-0.5 size-3.5 shrink-0" />
								<span class="line-clamp-2 min-w-0 break-words"
									>{call.function.name} {subject(call)}</span
								>
							</summary>
							<pre
								class="mt-1 max-h-60 overflow-auto rounded-md bg-muted/40 p-2 text-caption break-words whitespace-pre-wrap">{results.get(
									call.id
								) ?? 'En cours'}</pre>
						</details>
					{/if}
				{/each}
			{/if}
		{/each}

		{#if agent.enCours && (agent.enCours.contenu || agent.enCours.pensee)}
			{#if agent.enCours.contenu.trim()}
				<div class="min-w-0 text-body-sm"><MarkdownContent content={agent.enCours.contenu} /></div>
			{:else}
				<p class="text-caption break-words whitespace-pre-wrap text-muted-foreground">
					{agent.enCours.pensee.trim().slice(-600)}
				</p>
			{/if}
		{:else if busy}
			<p class="text-caption text-muted-foreground">
				{agent.etat === 'attend'
					? 'Attend que la place se libère…'
					: agent.fait === 'Commence'
						? 'Réfléchit…'
						: agent.fait}
			</p>
		{/if}

		{#if agent.souci}
			<p class="text-caption break-words text-destructive">{agent.souci}</p>
		{/if}
	</div>

	<div class="flex shrink-0 items-end gap-2">
		<textarea
			aria-label={`Écrire à ${agent.nom}`}
			bind:value={text}
			class="field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-lg border border-border bg-transparent px-3 py-2 text-body outline-none focus-visible:border-ring md:text-body-sm"
			onkeydown={handleKeydown}
			placeholder={`Écrire à ${agent.nom}`}
			rows="1"
		></textarea>

		<Button aria-label="Envoyer" disabled={!text.trim() || isSending} onclick={send} size="icon">
			<ArrowUp class="size-icon" />
		</Button>
	</div>
</div>
