<script lang="ts">
	// The mission the user writes, and what the model keeps on the disk to follow it.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { atelierStore as store } from '#lib/stores/atelier.svelte.ts';
	import { chatStore, conversationsStore, settingsStore } from '#lib/stores/index.ts';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	const START =
		'Voici ta mission. Elle est aussi sur le disque, avec ta liste et ton carnet : relis-les avec l’outil « mission » quand tu as un doute. Si le travail a plusieurs étapes, ouvre d’abord ta fiche « mener-un-projet », si tu l’as, puis commence par les mettre dans ta liste, puis coche chacune quand elle est vraiment faite.';

	let text = $state('');
	/** The question on screen: keep the old list for a new mission, or erase everything. */
	let asks = $state<'all' | 'list' | null>(null);

	const id = $derived(conversationsStore.activeConversation?.id ?? '');
	const mission = $derived(store.mission);
	const autoCompact = $derived(settingsStore.config[SETTINGS_KEYS.AGENTIC_AUTO_COMPACT] === true);
	const hasSomething = $derived(
		!!mission && (!!mission.mission || mission.liste.length > 0 || !!mission.carnet)
	);
	const done = $derived(mission?.liste.filter((point) => point.fait).length ?? 0);
	const changed = $derived(text.trim() !== (mission?.mission ?? ''));

	$effect(() => {
		if (store.isMissionOpen) {
			untrack(() => (text = store.mission?.mission ?? ''));
			asks = null;
		}
	});

	async function empty(...vider: ('carnet' | 'liste' | 'mission')[]) {
		asks = null;

		try {
			await store.saveMission(id, { vider });

			if (vider.includes('mission')) text = '';
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}

	function entrust() {
		if (mission && mission.liste.length > 0) asks = 'list';
		else void save(true);
	}

	async function save(start: boolean, newList = false) {
		const conversation = id;

		try {
			await store.saveMission(conversation, {
				mission: text,
				...(newList && { vider: ['liste'] })
			});
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));

			return;
		}

		store.isMissionOpen = false;

		if (start && conversationsStore.activeConversation?.id === conversation) {
			store.isDrawerOpen = false;
			await chatStore.sendMessage(`${START}\n\n${text.trim()}`);
		}
	}

	async function toggle(numero: number, fait: boolean) {
		try {
			await store.saveMission(id, { fait, numero });
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}
</script>

<Dialog.Root bind:open={store.isMissionOpen}>
	<Dialog.Content
		class="max-h-[calc(100dvh-4rem)] md:w-[calc(100vw-4rem)]! md:max-w-2xl!"
		variant="panel"
	>
		<Dialog.Header variant="bar">
			<Dialog.Title>Mission</Dialog.Title>
		</Dialog.Header>

		<Dialog.Description class="sr-only">
			La mission de cette conversation, sa liste à cocher et son carnet
		</Dialog.Description>

		<Dialog.Body class="grid content-start gap-6">
			<div class="grid gap-2">
				<label class="text-body-sm text-muted-foreground" for="atelier-mission">
					Ce qu'elle doit faire, et ce qu'elle ne doit pas toucher. Elle relira ce texte mot pour
					mot après chaque résumé, sans pouvoir le changer.
				</label>

				<textarea
					bind:value={text}
					class="field-sizing-content max-h-80 min-h-28 w-full resize-y rounded-lg border border-border bg-transparent p-3 text-body-sm outline-none focus-visible:border-foreground/40"
					id="atelier-mission"
					placeholder="Trie les photos de G:\Photos par année. Ne supprime rien : les doublons vont dans _doublons."
				></textarea>

				<div class="flex items-center gap-2">
					<Switch
						checked={autoCompact}
						class="scale-75"
						id="atelier-compact"
						onCheckedChange={(on) =>
							settingsStore.updateConfig(SETTINGS_KEYS.AGENTIC_AUTO_COMPACT, on)}
					/>

					<label class="cursor-pointer text-caption text-muted-foreground" for="atelier-compact">
						Résumer la conversation toute seule quand le contexte se remplit (partout)
					</label>
				</div>

				{#if asks === 'list'}
					<div class="grid gap-2 rounded-lg border border-border p-3" role="alert">
						<p class="text-body-sm">
							Elle a déjà une liste ({done} / {mission?.liste.length ?? 0}). On la garde pour cette
							mission ?
						</p>

						<div class="flex flex-wrap justify-end gap-2">
							<Button onclick={() => (asks = null)} size="sm" variant="ghost">Annuler</Button>

							<Button onclick={() => save(true)} size="sm" variant="outline">Garder la liste</Button
							>

							<Button onclick={() => save(true, true)} size="sm">Repartir à neuf</Button>
						</div>
					</div>
				{:else}
					<div class="flex justify-end gap-2">
						<Button disabled={!changed} onclick={() => save(false)} size="sm" variant="ghost">
							Enregistrer
						</Button>

						<Button disabled={!text.trim()} onclick={entrust} size="sm">Lui confier</Button>
					</div>
				{/if}
			</div>

			{#if mission && mission.liste.length > 0}
				<div class="grid gap-1">
					<div class="flex items-center justify-between gap-2">
						<h3 class="text-label">Sa liste ({done} / {mission.liste.length})</h3>

						<Button onclick={() => empty('liste')} size="xs" variant="ghost">Vider la liste</Button>
					</div>

					{#each mission.liste as point (point.numero)}
						<label class="flex cursor-pointer items-start gap-2 text-body-sm">
							<input
								checked={point.fait}
								class="mt-1"
								onchange={(e) => toggle(point.numero, e.currentTarget.checked)}
								type="checkbox"
							/>

							<span
								class={['min-w-0 break-words', point.fait && 'text-muted-foreground line-through']}
							>
								{point.texte}{point.note ? ` (${point.note})` : ''}
							</span>
						</label>
					{/each}
				</div>
			{/if}

			{#if mission?.carnet}
				<div class="grid gap-1">
					<h3 class="text-label">Son carnet</h3>

					<pre
						class="text-caption break-words whitespace-pre-wrap text-muted-foreground">{mission.carnet}</pre>
				</div>
			{/if}

			{#if asks === 'all'}
				<div class="grid gap-2 rounded-lg border border-border p-3" role="alert">
					<p class="text-body-sm">
						Effacer la mission, la liste et le carnet de cette conversation ?
					</p>

					<div class="flex flex-wrap justify-end gap-2">
						<Button onclick={() => (asks = null)} size="sm" variant="ghost">Annuler</Button>

						<Button
							onclick={() => empty('mission', 'liste', 'carnet')}
							size="sm"
							variant="destructive"
						>
							Tout effacer
						</Button>
					</div>
				</div>
			{:else if hasSomething}
				<Button class="justify-self-end" onclick={() => (asks = 'all')} size="sm" variant="ghost">
					Tout remettre à zéro
				</Button>
			{/if}
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
