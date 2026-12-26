<script lang="ts">
	// A character's card, to read, change, create or delete.
	import PersonnageAvatar from './PersonnageAvatar.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { LoaderCircle, Plus, Trash2, X } from '@lucide/svelte';
	import { CharactersService } from '#lib/services/characters.service.ts';
	import { charactersStore as store } from '#lib/stores/characters.svelte.ts';
	import type { CharacterCard } from '#lib/types/characters.js';
	import { emptyCard } from '#lib/utils/character-card.ts';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	const FIELDS = [
		{ help: 'Qui il est, à quoi il ressemble.', key: 'description', label: 'Description' },
		{ key: 'personality', label: 'Personnalité' },
		{ help: 'Où et comment vous vous rencontrez.', key: 'scenario', label: 'Scénario' },
		{ help: 'Ce qu’il dit pour ouvrir la conversation.', key: 'first_mes', label: 'Premier message' }
	] as const;
	const FIELD_CLASS =
		'field-sizing-content max-h-96 min-h-16 w-full resize-y rounded-lg border border-border bg-transparent p-3 text-body-sm outline-none focus-visible:border-foreground/40';

	let card = $state<CharacterCard | null>(null);
	let tools = $state(false);
	let picture = $state<File | null>(null);
	let preview = $state('');
	let before = '';
	let busy = $state(false);
	/** What is asked before it is done */
	let asking = $state<'' | 'delete' | 'leave'>('');

	const id = $derived(store.editing && store.editing !== 'new' ? store.editing : undefined);
	const character = $derived(store.get(id));
	const conversationCount = $derived(id ? store.conversationsOf(id).length : 0);

	const fail = (error: unknown) => toast.error(error instanceof Error ? error.message : String(error));
	const snapshot = () => JSON.stringify([card, tools]);
	const isChanged = () => !!card && (snapshot() !== before || !!picture);

	$effect(() => {
		const wanted = store.editing;

		if (wanted) untrack(() => void read(wanted));
	});

	$effect(() => {
		const file = picture;

		if (!file) {
			preview = '';

			return;
		}

		const url = URL.createObjectURL(file);

		preview = url;

		return () => URL.revokeObjectURL(url);
	});

	async function read(wanted: string) {
		card = null;
		picture = null;
		tools = false;
		asking = '';

		if (wanted === 'new') {
			card = emptyCard();
		} else {
			try {
				const full = await CharactersService.read(wanted);

				if (store.editing !== wanted) return;

				card = full.carte;
				tools = full.outils;
			} catch (error) {
				fail(error);
				store.editing = null;

				return;
			}
		}

		before = snapshot();
	}

	function close(force = false) {
		if (!force && isChanged()) asking = 'leave';
		else store.editing = null;
	}

	async function run(work: () => Promise<unknown>) {
		busy = true;

		try {
			await work();
			store.editing = null;
		} catch (error) {
			fail(error);
		} finally {
			busy = false;
		}
	}

	const save = () =>
		run(async () => {
			const saved = await store.save(
				id,
				{ carte: $state.snapshot(card) as CharacterCard, outils: tools },
				picture ?? undefined
			);

			store.expanded = saved.id;
		});

	const remove = (withConversations: boolean) =>
		run(() => store.remove(id!, withConversations));
</script>

<Dialog.Root bind:open={() => store.editing !== null, (open) => !open && close()}>
	<Dialog.Content class="max-h-[calc(100dvh-4rem)] md:w-[calc(100vw-4rem)]! md:max-w-3xl!" variant="panel">
		<Dialog.Header variant="bar">
			<Dialog.Title>{id ? (character?.nom ?? 'Fiche') : 'Nouveau personnage'}</Dialog.Title>
		</Dialog.Header>

		<Dialog.Description class="sr-only">La fiche du personnage</Dialog.Description>

		<Dialog.Body class="grid content-start gap-5">
			{#if card}
				{@const data = card.data}
				<div class="flex items-center gap-4">
					<label class="group relative cursor-pointer" title="Changer l'image">
						{#if preview}
							<img alt="" class="size-20 rounded-full object-cover object-top" src={preview} />
						{:else}
							<PersonnageAvatar class="size-20 text-title" name={data.name || '?'} src={character?.avatar} />
						{/if}

						<span class="mt-1 block text-center text-caption text-muted-foreground group-hover:text-foreground">Changer</span>

						<input
							accept="image/png,image/jpeg,image/webp"
							aria-label="Changer l'image"
							class="sr-only"
							onchange={(event) => {
								picture = event.currentTarget.files?.[0] ?? picture;
								event.currentTarget.value = '';
							}}
							type="file"
						/>
					</label>

					<label class="grid min-w-0 flex-1 gap-1 text-label">
						Nom
						<input
							bind:value={data.name}
							class="h-10 rounded-lg border border-border bg-transparent px-3 text-body outline-none focus-visible:border-foreground/40"
							maxlength="200"
						/>
					</label>
				</div>

				{#each FIELDS as field (field.key)}
					<label class="grid gap-1 text-label">
						{field.label}
						{#if 'help' in field}<span class="text-caption font-normal text-muted-foreground">{field.help}</span>{/if}

						<textarea bind:value={data[field.key]} class={FIELD_CLASS}></textarea>
					</label>
				{/each}

				<div class="grid gap-2">
					<p class="text-label">Autres premiers messages</p>

					{#each data.alternate_greetings as _, n (n)}
						<div class="flex items-start gap-2">
							<textarea bind:value={data.alternate_greetings[n]} aria-label="Autre premier message {n + 1}" class={FIELD_CLASS}></textarea>

							<Button aria-label="Retirer ce message" onclick={() => data.alternate_greetings.splice(n, 1)} size="icon" variant="ghost"><X /></Button>
						</div>
					{/each}

					<Button class="justify-self-start" onclick={() => data.alternate_greetings.push('')} size="sm" variant="outline">
						<Plus /> En ajouter un
					</Button>
				</div>

				<label class="grid gap-1 text-label">
					Exemples de dialogue
					<textarea bind:value={data.mes_example} class={FIELD_CLASS}></textarea>
				</label>

				<label class="grid gap-1 text-label">
					System prompt
					<span class="text-caption font-normal text-muted-foreground">Posé au début de chaque nouvelle conversation, avant le reste de la fiche.</span>

					<textarea bind:value={data.system_prompt} class={FIELD_CLASS}></textarea>
				</label>

				<label class="grid gap-1 text-label">
					Consignes finales
					<textarea bind:value={data.post_history_instructions} class={FIELD_CLASS}></textarea>
				</label>

				<div class="flex items-start gap-3">
					<Switch bind:checked={tools} id="personnage-outils" />

					<label class="cursor-pointer text-label" for="personnage-outils">
						Donner les outils du PC à ce personnage
						<span class="block text-caption font-normal text-muted-foreground">Fichiers, commandes, recherche. À laisser éteint pour une fiche téléchargée.</span>
					</label>
				</div>

				{#if data.creator_notes.trim()}
					<details class="text-body-sm text-muted-foreground">
						<summary class="cursor-pointer">Notes de son créateur</summary>

						<p class="mt-2 break-words whitespace-pre-wrap">{data.creator_notes}</p>
					</details>
				{/if}

				<p class="text-caption text-muted-foreground">
					{'{{char}}'} devient son nom, {'{{user}}'} le tien. Les conversations déjà commencées gardent leur version.
				</p>
			{:else}
				<LoaderCircle class="mx-auto my-10 animate-spin text-muted-foreground" />
			{/if}
		</Dialog.Body>

		<Dialog.Footer class="flex-row flex-wrap items-center justify-end gap-2 border-t border-border/50 px-4 py-3">
			{#if asking === 'leave'}
				<p class="mr-auto text-body-sm">Fermer sans enregistrer ?</p>

				<Button onclick={() => (asking = '')} size="sm" variant="outline">Rester</Button>

				<Button onclick={() => close(true)} size="sm" variant="destructive">Fermer</Button>
			{:else if asking === 'delete'}
				<p class="mr-auto text-body-sm">
					Supprimer {character?.nom} ?
					<span class="block text-caption text-muted-foreground">Une copie reste sur le PC, dans la corbeille de la maison.</span>
				</p>

				<Button onclick={() => (asking = '')} size="sm" variant="outline">Annuler</Button>

				<Button disabled={busy} onclick={() => remove(false)} size="sm" variant="destructive">
					{conversationCount > 0 ? 'Le personnage seul' : 'Supprimer'}
				</Button>

				{#if conversationCount > 0}
					<Button disabled={busy} onclick={() => remove(true)} size="sm" variant="destructive">
						Avec {conversationCount > 1 ? `ses ${conversationCount} conversations` : 'sa conversation'}
					</Button>
				{/if}
			{:else}
				{#if id}
					<Button class="mr-auto" onclick={() => (asking = 'delete')} size="sm" variant="ghost"><Trash2 /> Supprimer</Button>
				{/if}

				<Button onclick={() => close()} size="sm" variant="outline">Annuler</Button>

				<Button disabled={busy || !card?.data.name.trim()} onclick={save} size="sm">
					{#if busy}<LoaderCircle class="animate-spin" />{/if}
					Enregistrer
				</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
