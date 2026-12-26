<script lang="ts">
	// What runs on the PC and what each program takes, with a way to close one. Only the user
	// closes programs here: the model has no tool for it.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Dialog from '@ggml-org/llama-ui/ui/dialog';
	import { DialogConfirmation } from '#lib/components/app/index.ts';
	import { HarnessService, type MachineProgram } from '#lib/services/harness.service.ts';
	import { atelierStore as store } from '#lib/stores/atelier.svelte.ts';
	import { gib, heatClass, memory, shortCardName, whole } from '#lib/utils/machine-format.ts';
	import { toast } from 'svelte-sonner';

	type Sort = 'charge' | 'memoire' | 'video';

	const SORTS: { label: string; value: Sort }[] = [
		{ label: 'RAM', value: 'memoire' },
		{ label: 'VRAM', value: 'video' },
		{ label: 'Processeur', value: 'charge' }
	];
	/** Programs with a window or that take this much show at first, in MiB. */
	const SHOWN_MEMORY = 150;
	const ENGINE = 'llama-server';

	let sort = $state<Sort>('memoire');
	let showAll = $state(false);
	let asked = $state<{ force: boolean; program: MachineProgram } | null>(null);

	const machine = $derived(store.machine);
	const videoOf = (p: MachineProgram) => Object.values(p.video).reduce((a, b) => a + b, 0);
	const valueOf = (p: MachineProgram) => (sort === 'video' ? videoOf(p) : (p[sort] ?? 0));
	const sorted = $derived((store.programs ?? []).toSorted((a, b) => valueOf(b) - valueOf(a)));
	const shown = $derived(
		showAll
			? sorted
			: sorted.filter((p) => p.titres.length > 0 || p.memoire >= SHOWN_MEMORY || videoOf(p) > 0)
	);

	$effect(() => {
		if (store.isMachineOpen) return store.watchPrograms();
	});

	async function close() {
		if (!asked) return;

		const { force, program } = asked;

		asked = null;

		try {
			const { insister, message } = await HarnessService.closeProgram(program, force);

			if (insister) asked = { force: true, program };
			else toast.success(message);

			await store.readPrograms();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}
</script>

<Dialog.Root bind:open={store.isMachineOpen}>
	<Dialog.Content
		class="max-h-[calc(100dvh-4rem)] md:w-[calc(100vw-4rem)]! md:max-w-3xl!"
		variant="panel"
	>
		<Dialog.Header variant="bar">
			<Dialog.Title>Machine</Dialog.Title>
		</Dialog.Header>

		<Dialog.Description class="sr-only">
			L'état du PC et les programmes ouverts
		</Dialog.Description>

		<Dialog.Body class="grid gap-5">
			{#if machine}
				<div class="grid gap-x-8 gap-y-3 text-body-sm md:grid-cols-2">
					{#each machine.cartes as card (card.numero)}
						<div>
							<p class="text-label">
								Carte {card.numero} : {shortCardName(card.nom)}
								<span class="tabular-nums {heatClass(card)}">{card.temperature ?? '?'} °C</span>
							</p>

							<p class="text-muted-foreground tabular-nums">
								{gib(card.memoire)} / {gib(card.memoireTotale)} Go, charge {card.charge ?? '?'} %,
								{whole(card.watts)} W sur {whole(card.wattsMax)}
							</p>

							<p class="text-muted-foreground tabular-nums">
								{whole(card.mhz)} MHz, mémoire {whole(card.mhzMemoire)} MHz, ventilateur
								{whole(card.ventilateur)} %
							</p>
						</div>
					{/each}

					<div>
						<p class="text-label">{machine.processeur.nom}</p>

						<p class="text-muted-foreground tabular-nums">
							Charge {machine.processeur.charge ?? '?'} %, RAM {gib(machine.memoire.utilisee)} /
							{gib(machine.memoire.totale)} Go
						</p>
					</div>

					{#if machine.disques.length > 0}
						<div>
							<p class="text-label">Disques</p>

							{#each machine.disques as disk (disk.chemin)}
								<p class="text-muted-foreground tabular-nums">
									{disk.chemin} {disk.libre} Go libres sur {disk.total}
								</p>
							{/each}
						</div>
					{/if}
				</div>
			{/if}

			<div class="flex flex-wrap items-center gap-1">
				<span class="mr-1 text-body-sm text-muted-foreground">Trier par</span>

				{#each SORTS as { label, value } (value)}
					<Button
						aria-pressed={sort === value}
						onclick={() => (sort = value)}
						size="xs"
						variant={sort === value ? 'secondary' : 'ghost'}
					>
						{label}
					</Button>
				{/each}
			</div>

			{#if store.programs}
				<ul class="flex flex-col divide-y divide-border/40" data-slot="atelier-programs">
					{#each shown as program (program.nom)}
						<li class="flex items-center gap-3 py-2">
							<div class="min-w-0 flex-1">
								<p class="truncate text-body-sm">
									{program.nom}{program.processus.length > 1 ? ` ×${program.processus.length}` : ''}

									{#if program.role}
										<span class="text-muted-foreground">· {program.role}</span>
									{/if}
								</p>

								{#if program.titres.length > 0}
									<p class="truncate text-caption text-muted-foreground" title={program.titres.join('\n')}>
										{program.titres.join(' · ')}
									</p>
								{/if}
							</div>

							<div class="shrink-0 text-right text-caption text-muted-foreground tabular-nums">
								<p>
									{memory(program.memoire)}{program.charge === null
										? ''
										: ` · ${program.charge.toLocaleString('fr-FR')} %`}
								</p>

								{#if videoOf(program) > 0}
									<p>
										VRAM {Object.entries(program.video)
											.map(([card, mib]) => `${memory(mib)} (carte ${card})`)
											.join(' + ')}
									</p>
								{/if}
							</div>

							<div class="w-16 shrink-0 text-right">
								{#if program.protege}
									<span class="text-caption text-muted-foreground/70">protégé</span>
								{:else}
									<Button onclick={() => (asked = { force: false, program })} size="xs" variant="ghost">
										Fermer
									</Button>
								{/if}
							</div>
						</li>
					{/each}
				</ul>

				{#if !showAll && sorted.length > shown.length}
					<Button class="justify-self-start" onclick={() => (showAll = true)} size="xs" variant="ghost">
						Tout voir ({sorted.length - shown.length} de plus)
					</Button>
				{/if}
			{:else}
				<p class="text-body-sm text-muted-foreground">
					{store.programsError || 'Je regarde ce qui tourne…'}
				</p>
			{/if}
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>

<DialogConfirmation
	cancelText="Laisser ouvert"
	confirmText={asked?.force ? 'Forcer' : 'Fermer'}
	description={asked?.force
		? 'Il n’a pas répondu à la demande polie. Forcé, il perd ce qui n’est pas enregistré.'
		: asked?.program.nom === ENGINE
			? 'C’est le moteur : Gemma s’arrêtera, et il faudra la relancer.'
			: 'Ce qui n’est pas enregistré peut être perdu.'}
	onCancel={() => (asked = null)}
	onConfirm={close}
	open={asked !== null}
	title={asked?.force ? `Forcer ${asked.program.nom} à se fermer ?` : `Fermer ${asked?.program.nom ?? ''} ?`}
	variant="destructive"
/>
