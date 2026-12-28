<script lang="ts">
	// Beside the chat: the workshop, or the characters, one at a time. A column, or a phone's
	// drawer, and the keys that open them.
	import AtelierMachineDialog from './AtelierMachineDialog.svelte';
	import AtelierMissionDialog from './AtelierMissionDialog.svelte';
	import AtelierPanel from './AtelierPanel.svelte';
	import AtelierStatus from './AtelierStatus.svelte';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import { Feather, Hammer, X } from '@lucide/svelte';
	import GlassKey from '#lib/components/app/actions/GlassKey.svelte';
	import { ActionIcon } from '#lib/components/app/index.ts';
	import PersonnageFiche from '#lib/components/app/personnages/PersonnageFiche.svelte';
	import PersonnagesPanel from '#lib/components/app/personnages/PersonnagesPanel.svelte';
	import { ROUTES } from '#lib/constants/index.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { atelierStore as store } from '#lib/stores/atelier.svelte.ts';
	import { charactersStore } from '#lib/stores/characters.svelte.ts';
	import { placeStore } from '#lib/stores/place.svelte.ts';
	import { deviceStore, uiStore } from '#lib/stores/index.ts';
	import { page } from '$app/state';

	const hasAtelier = $derived(agentMode.enabled && page.route.id === ROUTES.CHAT);
	const hasCharacters = $derived(
		charactersStore.available && (page.route.id === ROUTES.CHAT || page.route.id === ROUTES.START)
	);
	const opened = $derived(
		hasCharacters && charactersStore.isOpen
			? 'characters'
			: hasAtelier && store.isOpen
				? 'atelier'
				: null
	);

	// the key turns amber while the PC is open to her, so that it is never forgotten open
	const atelierLabel = $derived(placeStore.isPcOpen ? "l'atelier (PC libre)" : "l'atelier");

	$effect(() => {
		if (hasAtelier) return placeStore.watch();
	});

	// what a swipe on the page may open
	$effect(() => {
		store.isAvailable = hasAtelier;

		return () => (store.isAvailable = false);
	});

	function toggleAtelier() {
		if (opened !== 'atelier' && charactersStore.isOpen) {
			charactersStore.setOpen(false);

			if (store.isOpen) return;
		}

		store.toggle();
	}

	const toggleCharacters = () => charactersStore.setOpen(opened !== 'characters');
</script>

{#snippet keys()}
	{#if hasCharacters}
		<ActionIcon
			class={opened === 'characters' ? 'bg-muted text-foreground' : ''}
			icon={Feather}
			onclick={toggleCharacters}
			tooltip={opened === 'characters' ? 'Fermer les personnages' : 'Ouvrir les personnages'}
		/>
	{/if}

	{#if hasAtelier}
		<ActionIcon
			class={[
				opened === 'atelier' && 'bg-muted text-foreground',
				placeStore.isPcOpen && 'text-amber-500!'
			]
				.filter(Boolean)
				.join(' ')}
			icon={Hammer}
			onclick={toggleAtelier}
			tooltip={`${opened === 'atelier' ? 'Fermer' : 'Ouvrir'} ${atelierLabel}`}
		/>
	{/if}
{/snippet}

{#if deviceStore.isMobile}
	{#if !uiStore.isComposerExpanded}
		<div class="sidebar-reveal-pin-top fixed top-(--corner-control-top) right-4 z-20 flex gap-2">
			{#if hasCharacters}
				<GlassKey label="Personnages" onclick={() => (charactersStore.isDrawerOpen = true)}>
					<Feather class="size-5" />
				</GlassKey>
			{/if}

			{#if hasAtelier}
				<GlassKey label="Atelier" onclick={() => (store.isDrawerOpen = true)}>
					<Hammer class={placeStore.isPcOpen ? 'size-5 text-amber-500' : 'size-5'} />
				</GlassKey>
			{/if}
		</div>
	{/if}

	{#if hasCharacters}
		<Drawer.Root bind:open={charactersStore.isDrawerOpen}>
			<Drawer.Content>
				<Drawer.Header>
					<Drawer.Title class="text-center">Personnages</Drawer.Title>

					<Drawer.Description class="sr-only"
						>Tes personnages et leurs conversations</Drawer.Description
					>
				</Drawer.Header>

				<div class="flex h-[75dvh] flex-col px-4 pb-6"><PersonnagesPanel /></div>
			</Drawer.Content>
		</Drawer.Root>
	{/if}

	{#if hasAtelier}
		<!-- from the side the swipe comes from; a swipe back to the right closes it -->
		<Drawer.Root bind:open={store.isDrawerOpen} direction="right" shouldScaleBackground={false}>
			<Drawer.Content class="w-[88vw]! max-w-sm pt-[env(safe-area-inset-top)]">
				<Drawer.Header>
					<Drawer.Title class="flex items-center justify-center gap-3"
						>Atelier <AtelierStatus /></Drawer.Title
					>

					<Drawer.Description class="sr-only"
						>Ce que fait le modèle, et l'état du PC</Drawer.Description
					>
				</Drawer.Header>

				<div class="flex min-h-0 flex-1 flex-col px-4 pb-6"><AtelierPanel /></div>
			</Drawer.Content>
		</Drawer.Root>
	{/if}
{:else if opened}
	<aside
		aria-label={opened === 'atelier' ? 'Atelier' : 'Personnages'}
		class="sticky top-0 flex h-dvh w-80 shrink-0 flex-col self-start border-l border-border/50 px-4 pt-[calc(var(--titlebar-area-height)+0.75rem)] pb-6"
	>
		<div class="mb-2 flex shrink-0 items-center gap-1">
			<h2 class="text-body font-semibold">{opened === 'atelier' ? 'Atelier' : 'Personnages'}</h2>

			{#if opened === 'atelier'}
				<div class="ml-2"><AtelierStatus /></div>
			{/if}

			<div class="ml-auto flex items-center gap-1">
				{@render keys()}

				<ActionIcon
					icon={X}
					onclick={opened === 'atelier' ? toggleAtelier : toggleCharacters}
					tooltip="Fermer"
				/>
			</div>
		</div>

		{#if opened === 'atelier'}
			<AtelierPanel />
		{:else}
			<PersonnagesPanel />
		{/if}
	</aside>
{:else if hasAtelier || hasCharacters}
	<div class="fixed top-[calc(var(--titlebar-area-height)+0.75rem)] right-4 z-20 flex gap-1">
		{@render keys()}
	</div>
{/if}

{#if hasAtelier}
	<AtelierMachineDialog />

	<AtelierMissionDialog />
{/if}

{#if charactersStore.available}
	<PersonnageFiche />
{/if}
