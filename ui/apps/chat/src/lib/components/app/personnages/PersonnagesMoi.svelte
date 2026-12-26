<script lang="ts">
	// Who the characters talk to: the name and the description new conversations start with.
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { ChevronRight } from '@lucide/svelte';
	import { charactersStore as store } from '#lib/stores/characters.svelte.ts';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	let nom = $state('');
	let description = $state('');

	const changed = $derived(nom.trim() !== store.user.nom || description !== store.user.description);

	$effect(() => {
		const user = store.user;

		untrack(() => {
			nom = user.nom;
			description = user.description;
		});
	});

	async function save() {
		try {
			await store.saveUser({ description, nom });
			toast.success('C’est noté pour les prochaines conversations');
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}
</script>

<details class="group shrink-0 border-t border-border/50 pt-2">
	<summary class="flex cursor-pointer list-none items-center gap-2 rounded-md px-1 py-1 text-body-sm text-muted-foreground hover:bg-muted/50">
		<span class="min-w-0 flex-1 truncate">Qui je suis pour eux{store.user.nom ? ` : ${store.user.nom}` : ''}</span>

		<ChevronRight class="size-icon-sm shrink-0 transition-transform group-open:rotate-90" />
	</summary>

	<div class="grid gap-2 pt-2">
		<input
			bind:value={nom}
			aria-label="Ton nom"
			class="h-9 rounded-lg border border-border bg-transparent px-3 text-body-sm outline-none focus-visible:border-foreground/40"
			maxlength="200"
			placeholder="Ton nom"
		/>

		<textarea
			bind:value={description}
			aria-label="Ta description"
			class="field-sizing-content max-h-40 min-h-20 resize-y rounded-lg border border-border bg-transparent p-3 text-body-sm outline-none focus-visible:border-foreground/40"
			placeholder="Ta description, si tu veux qu'ils te connaissent"
		></textarea>

		<Button class="justify-self-end" disabled={!changed} onclick={save} size="sm">Enregistrer</Button>
	</div>
</details>
