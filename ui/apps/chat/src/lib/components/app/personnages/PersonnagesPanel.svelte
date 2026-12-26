<script lang="ts">
	// The characters: find one, open its card, go on with a conversation or start one.
	import PersonnageAvatar from './PersonnageAvatar.svelte';
	import PersonnagesMoi from './PersonnagesMoi.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { ChevronRight, ImagePlus, LoaderCircle, Plus, SquarePen, UserRoundPen } from '@lucide/svelte';
	import { RouterService } from '#lib/services/router.service.ts';
	import { charactersStore as store } from '#lib/stores/characters.svelte.ts';
	import { conversationsStore } from '#lib/stores/index.ts';
	import type { Character } from '#lib/types/characters.js';
	import { goto } from '#lib/utils/navigation.ts';
	import { toast } from 'svelte-sonner';

	const SHOWN_CONVERSATIONS = 5;
	const ACCEPT = 'image/png,image/jpeg,image/webp,application/json,.json';
	const when = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
	const DAY_MS = 86_400_000;

	let busy = $state('');
	let dragging = $state(false);
	let query = $state('');
	let showAll = $state(false);
	let picker: HTMLInputElement | undefined = $state();

	const plain = (text: string) =>
		text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');
	const shown = $derived(
		store.list.filter((character) =>
			plain([character.nom, ...character.tags].join(' ')).includes(plain(query.trim()))
		)
	);
	const activeId = $derived(conversationsStore.activeConversation?.id);

	function lastTime(character: Character): string {
		const conversations = store.conversationsOf(character.id);

		if (conversations.length === 0) return 'Aucune conversation';

		const midnight = new Date();

		midnight.setHours(0, 0, 0, 0);
		const days = Math.ceil((midnight.getTime() - conversations[0].lastModified) / DAY_MS);
		const count = `${conversations.length} conversation${conversations.length > 1 ? 's' : ''}`;

		return `${count}, ${when.format(-Math.max(0, days), 'day')}`;
	}

	async function attempt(what: string, work: () => Promise<unknown>) {
		if (busy) return;

		busy = what;

		try {
			await work();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			busy = '';
		}
	}

	const importFiles = (files: File[]) =>
		attempt('import', async () => {
			for (const file of files) {
				try {
					const character = await store.importFile(file);

					store.expanded = character.id;
					query = '';
					toast.success(`${character.nom} est arrivé`);
				} catch (error) {
					toast.error(error instanceof Error ? error.message : String(error));
				}
			}
		});

	const start = (id: string) =>
		attempt(id, async () => {
			await store.startConversation(id);
			store.isDrawerOpen = false;
		});

	async function open(id: string) {
		store.isDrawerOpen = false;
		await goto(RouterService.chat(id));
	}

	function toggle(id: string) {
		showAll = false;
		store.expanded = store.expanded === id ? null : id;
	}

	function edit(id: string) {
		store.isDrawerOpen = false;
		store.editing = id;
	}

	// a file dropped here is a character: neither the chat nor the import of conversations takes it
	function handleDrag(event: DragEvent) {
		if (!event.dataTransfer?.types.includes('Files')) return;

		event.preventDefault();
		event.stopPropagation();
		dragging = event.type !== 'dragleave' || panel?.contains(event.relatedTarget as Node | null) === true;
	}

	function handleDrop(event: DragEvent) {
		event.preventDefault();
		event.stopPropagation();
		dragging = false;
		void importFiles([...(event.dataTransfer?.files ?? [])]);
	}

	let panel: HTMLElement | undefined = $state();
</script>

<input
	bind:this={picker}
	accept={ACCEPT}
	class="hidden"
	multiple
	onchange={(event) => {
		const files = [...(event.currentTarget.files ?? [])];

		event.currentTarget.value = '';
		void importFiles(files);
	}}
	type="file"
/>

<div
	bind:this={panel}
	aria-label="Personnages"
	class={[
		'flex min-h-0 flex-1 flex-col gap-3 rounded-xl text-foreground',
		dragging && 'outline-2 outline-offset-4 outline-dashed outline-foreground/40'
	]}
	data-slot="personnages"
	ondragenter={handleDrag}
	ondragleave={handleDrag}
	ondragover={handleDrag}
	ondrop={handleDrop}
	role="region"
>
	<div class="flex shrink-0 gap-2">
		<input
			bind:value={query}
			aria-label="Chercher un personnage"
			class="h-9 min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 text-body-sm outline-none focus-visible:border-foreground/40"
			placeholder="Chercher"
			type="search"
		/>

		<Button aria-label="Importer une fiche" disabled={!!busy} onclick={() => picker?.click()} size="icon" title="Importer une fiche (PNG ou JSON)" variant="outline">
			{#if busy === 'import'}
				<LoaderCircle class="animate-spin" />
			{:else}
				<ImagePlus />
			{/if}
		</Button>

		<Button aria-label="Créer un personnage" onclick={() => edit('new')} size="icon" title="Créer un personnage" variant="outline">
			<Plus />
		</Button>
	</div>

	{#if store.activeIsOutdated}
		<div class="grid shrink-0 gap-2 rounded-lg bg-muted/50 p-3 text-body-sm">
			<p>Cette conversation garde l'ancienne fiche.</p>

			<Button
				class="justify-self-start"
				disabled={!!busy}
				onclick={() => attempt('update', () => store.updateActiveConversation())}
				size="xs"
				title="Le modèle relira toute la conversation au prochain message"
				variant="outline"
			>
				La mettre à jour
			</Button>
		</div>
	{/if}

	<div class="-mr-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2">
		{#each shown as character (character.id)}
			{@const isExpanded = store.expanded === character.id}
			<section class="border-b border-border/50 last:border-0">
				<button
					aria-expanded={isExpanded}
					class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-muted/50"
					data-slot="personnage"
					onclick={() => toggle(character.id)}
					type="button"
				>
					<PersonnageAvatar name={character.nom} src={character.avatar} />

					<span class="min-w-0 flex-1">
						<span class="block truncate text-body-sm font-medium">{character.nom}</span>

						<span class="block truncate text-caption text-muted-foreground">{lastTime(character)}</span>
					</span>

					<ChevronRight class={['size-icon-sm shrink-0 text-muted-foreground transition-transform', isExpanded && 'rotate-90']} />
				</button>

				{#if isExpanded}
					{@const conversations = store.conversationsOf(character.id)}
					<div class="grid gap-1 pb-3 pl-14">
						<div class="mb-1 flex gap-2">
							<Button class="flex-1" disabled={!!busy} onclick={() => start(character.id)} size="sm">
								{#if busy === character.id}<LoaderCircle class="animate-spin" />{:else}<SquarePen />{/if}
								Nouvelle
							</Button>

							<Button onclick={() => edit(character.id)} size="sm" variant="outline">
								<UserRoundPen /> Fiche
							</Button>
						</div>

						{#each showAll ? conversations : conversations.slice(0, SHOWN_CONVERSATIONS) as conversation (conversation.id)}
							<button
								class={[
									'cursor-pointer truncate rounded-md px-2 py-1 text-left text-body-sm hover:bg-muted/50 max-md:py-2',
									conversation.id === activeId ? 'bg-muted/60 text-foreground' : 'text-muted-foreground'
								]}
								onclick={() => open(conversation.id)}
								title={conversation.name}
								type="button"
							>
								{conversation.name}
							</button>
						{/each}

						{#if !showAll && conversations.length > SHOWN_CONVERSATIONS}
							<Button class="justify-self-start" onclick={() => (showAll = true)} size="xs" variant="ghost">
								Voir les {conversations.length - SHOWN_CONVERSATIONS} autres
							</Button>
						{/if}
					</div>
				{/if}
			</section>
		{:else}
			<p class="py-6 text-center text-body-sm text-muted-foreground">
				{store.list.length > 0 ? 'Personne de ce nom.' : 'Dépose ici une fiche SillyTavern en PNG, ou crée un personnage avec le +.'}
			</p>
		{/each}
	</div>

	<PersonnagesMoi />
</div>
