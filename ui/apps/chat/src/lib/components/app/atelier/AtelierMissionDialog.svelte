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
		'Voici ta mission. Elle est aussi sur le disque, avec ta liste et ton carnet : relis-les avec l’outil « mission » quand tu as un doute. Si le travail a plusieurs étapes, commence par les mettre dans ta liste, puis coche chacune quand elle est vraiment faite.';

	let text = $state('');

	const id = $derived(conversationsStore.activeConversation?.id ?? '');
	const mission = $derived(store.mission);
	const autoCompact = $derived(settingsStore.config[SETTINGS_KEYS.AGENTIC_AUTO_COMPACT] === true);
	const changed = $derived(text.trim() !== (mission?.mission ?? ''));

	$effect(() => {
		if (store.isMissionOpen) untrack(() => (text = store.mission?.mission ?? ''));
	});

	async function save(start: boolean) {
		const conversation = id;

		try {
			await store.saveMission(conversation, { mission: text });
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

		<Dialog.Body class="grid gap-6">
			<div class="grid gap-2">
				<label class="text-body-sm text-muted-foreground" for="atelier-mission">
					Ce qu'elle doit faire, et ce qu'elle ne doit pas toucher. Elle relira ce texte mot pour mot
					après chaque résumé, sans pouvoir le changer.
				</label>

				<textarea
					id="atelier-mission"
					bind:value={text}
					class="field-sizing-content max-h-80 min-h-28 w-full resize-y rounded-lg border border-border bg-transparent p-3 text-body-sm outline-none focus-visible:border-foreground/40"
					placeholder="Trie les photos de G:\Photos par année. Ne supprime rien : les doublons vont dans _doublons."
				></textarea>

				<div class="flex items-center gap-2">
					<Switch
						checked={autoCompact}
						class="scale-75"
						id="atelier-compact"
						onCheckedChange={(on) => settingsStore.updateConfig(SETTINGS_KEYS.AGENTIC_AUTO_COMPACT, on)}
					/>

					<label class="cursor-pointer text-caption text-muted-foreground" for="atelier-compact">
						Résumer la conversation toute seule quand le contexte se remplit (partout)
					</label>
				</div>

				<div class="flex justify-end gap-2">
					<Button disabled={!changed} onclick={() => save(false)} size="sm" variant="ghost">
						Enregistrer
					</Button>

					<Button disabled={!text.trim()} onclick={() => save(true)} size="sm">Lui confier</Button>
				</div>
			</div>

			{#if mission && mission.liste.length > 0}
				<div class="grid gap-1">
					<h3 class="text-label">Sa liste</h3>

					{#each mission.liste as point (point.numero)}
						<label class="flex cursor-pointer items-start gap-2 text-body-sm">
							<input
								checked={point.fait}
								class="mt-1"
								onchange={(e) => toggle(point.numero, e.currentTarget.checked)}
								type="checkbox"
							/>

							<span class={['min-w-0 break-words', point.fait && 'text-muted-foreground line-through']}>
								{point.texte}{point.note ? ` (${point.note})` : ''}
							</span>
						</label>
					{/each}
				</div>
			{/if}

			{#if mission?.carnet}
				<div class="grid gap-1">
					<h3 class="text-label">Son carnet</h3>

					<pre class="text-caption break-words whitespace-pre-wrap text-muted-foreground">{mission.carnet}</pre>
				</div>
			{/if}
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
